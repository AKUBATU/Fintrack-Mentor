from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from ..core.db import get_db
from ..models.transaction_subcategory import TransactionSubcategory
from ..schemas.transaction_subcategory import TransactionSubcategoryCreate, TransactionSubcategoryOut
from .deps import get_current_user


router = APIRouter(prefix="/transaction-subcategories", tags=["transaction-subcategories"])


@router.get("", response_model=list[TransactionSubcategoryOut])
def list_subcategories(db: Session = Depends(get_db), user=Depends(get_current_user)):
    return (
        db.query(TransactionSubcategory)
        .filter(TransactionSubcategory.user_id == user.id)
        .order_by(TransactionSubcategory.category, TransactionSubcategory.name)
        .all()
    )


@router.post("", response_model=TransactionSubcategoryOut)
def create_subcategory(
    payload: TransactionSubcategoryCreate,
    db: Session = Depends(get_db),
    user=Depends(get_current_user),
):
    category = " ".join(payload.category.split()).strip()
    name = " ".join(payload.name.split()).strip().title()
    existing = db.query(TransactionSubcategory).filter(
        TransactionSubcategory.user_id == user.id,
        TransactionSubcategory.transaction_type == payload.transaction_type,
        TransactionSubcategory.category == category,
        TransactionSubcategory.name == name,
    ).first()
    if existing:
        raise HTTPException(409, "Subkategori sudah tersedia")
    row = TransactionSubcategory(
        user_id=user.id,
        transaction_type=payload.transaction_type,
        category=category,
        name=name,
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return row


@router.delete("/{subcategory_id}")
def delete_subcategory(
    subcategory_id: int,
    db: Session = Depends(get_db),
    user=Depends(get_current_user),
):
    row = db.query(TransactionSubcategory).filter(
        TransactionSubcategory.user_id == user.id,
        TransactionSubcategory.id == subcategory_id,
    ).first()
    if not row:
        raise HTTPException(404, "Subkategori tidak ditemukan")
    db.delete(row)
    db.commit()
    return {"ok": True}
