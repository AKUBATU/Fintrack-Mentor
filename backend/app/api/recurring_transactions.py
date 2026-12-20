import calendar
from datetime import date, timedelta

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from sqlalchemy.orm.exc import StaleDataError

from ..core.db import get_db
from ..models.expense import Expense
from ..models.recurring_transaction import RecurringTransaction
from ..schemas.recurring_transaction import (
    RecordRecurringTransaction,
    RecordedRecurringTransaction,
    RecurringTransactionCreate,
    RecurringTransactionOut,
    RecurringTransactionUpdate,
)
from ..services.fund_account_service import account_rows
from .deps import get_current_user
from .expenses import to_expense_out


router = APIRouter(prefix="/recurring-transactions", tags=["recurring-transactions"])


def _next_due(current: date, frequency: str, recurrence_day: int) -> date:
    if frequency == "weekly":
        return current + timedelta(days=7)
    if frequency == "monthly":
        year = current.year + (1 if current.month == 12 else 0)
        month = 1 if current.month == 12 else current.month + 1
        return date(year, month, min(recurrence_day, calendar.monthrange(year, month)[1]))
    year = current.year + 1
    return date(year, current.month, min(recurrence_day, calendar.monthrange(year, current.month)[1]))


def _get_row(db: Session, user_id: int, recurring_id: int, lock: bool = False):
    query = db.query(RecurringTransaction).filter(
        RecurringTransaction.user_id == user_id,
        RecurringTransaction.id == recurring_id,
    )
    return (query.with_for_update() if lock else query).first()


@router.get("", response_model=list[RecurringTransactionOut])
def list_recurring_transactions(db: Session = Depends(get_db), user=Depends(get_current_user)):
    return db.query(RecurringTransaction).filter(
        RecurringTransaction.user_id == user.id,
    ).order_by(RecurringTransaction.is_active.desc(), RecurringTransaction.next_due_date, RecurringTransaction.id).all()


@router.post("", response_model=RecurringTransactionOut)
def create_recurring_transaction(payload: RecurringTransactionCreate, db: Session = Depends(get_db), user=Depends(get_current_user)):
    if payload.fund_source not in {row["source"] for row in account_rows(db, user.id)}:
        raise HTTPException(422, "Sumber saldo tidak tersedia")
    row = RecurringTransaction(
        user_id=user.id,
        recurrence_day=payload.next_due_date.day,
        **payload.model_dump(),
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return row


def _commit_change(db: Session):
    try:
        db.commit()
    except StaleDataError as exc:
        db.rollback()
        raise HTTPException(409, "Jadwal sudah berubah. Muat ulang data.") from exc


@router.patch("/{recurring_id}", response_model=RecurringTransactionOut)
def update_recurring_transaction(recurring_id: int, payload: RecurringTransactionUpdate, db: Session = Depends(get_db), user=Depends(get_current_user)):
    row = _get_row(db, user.id, recurring_id)
    if not row:
        raise HTTPException(404, "Transaksi rutin tidak ditemukan")
    data = payload.model_dump(exclude_unset=True)
    if data.pop("version") != row.version:
        raise HTTPException(409, "Jadwal sudah berubah. Muat ulang data.")
    if any(value is None and key != "subcategory" for key, value in data.items()):
        raise HTTPException(422, "Data jadwal tidak lengkap")
    if "fund_source" in data and data["fund_source"] not in {item["source"] for item in account_rows(db, user.id)}:
        raise HTTPException(422, "Sumber saldo tidak tersedia")
    due = data.get("next_due_date", row.next_due_date)
    if due != row.next_due_date or data.get("frequency", row.frequency) != row.frequency:
        row.recurrence_day = due.day
    for key, value in data.items():
        setattr(row, key, value)
    _commit_change(db)
    db.refresh(row)
    return row


@router.delete("/{recurring_id}")
def delete_recurring_transaction(recurring_id: int, db: Session = Depends(get_db), user=Depends(get_current_user)):
    row = _get_row(db, user.id, recurring_id)
    if not row:
        raise HTTPException(404, "Transaksi rutin tidak ditemukan")
    db.delete(row)
    _commit_change(db)
    return {"ok": True}


@router.post("/{recurring_id}/record", response_model=RecordedRecurringTransaction)
def record_recurring_transaction(recurring_id: int, payload: RecordRecurringTransaction, db: Session = Depends(get_db), user=Depends(get_current_user)):
    row = _get_row(db, user.id, recurring_id, lock=True)
    if not row:
        raise HTTPException(404, "Transaksi rutin tidak ditemukan")
    if payload.version != row.version:
        raise HTTPException(409, "Jadwal sudah berubah atau sudah dicatat. Muat ulang data.")
    if not row.is_active:
        raise HTTPException(409, "Aktifkan transaksi rutin sebelum mencatatnya")
    if row.fund_source not in {item["source"] for item in account_rows(db, user.id)}:
        raise HTTPException(422, "Sumber saldo tidak tersedia")
    transaction = Expense(
        user_id=user.id,
        date=payload.date,
        amount=row.amount,
        transaction_type=row.transaction_type,
        category=row.category,
        subcategory=row.subcategory,
        payment_method=row.payment_method,
        fund_source=row.fund_source,
        merchant=row.merchant or row.name,
        notes=row.notes,
    )
    db.add(transaction)
    row.next_due_date = _next_due(row.next_due_date, row.frequency, row.recurrence_day)
    try:
        db.flush()
        result = RecordedRecurringTransaction(transaction=to_expense_out(transaction).model_dump(), recurring_transaction=row)
        db.commit()
        return result
    except StaleDataError as exc:
        db.rollback()
        raise HTTPException(409, "Jadwal sudah berubah. Muat ulang data.") from exc
