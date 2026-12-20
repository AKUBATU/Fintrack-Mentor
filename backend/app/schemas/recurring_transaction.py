from datetime import date as Date
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


class RecurringTransactionBase(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, allow_inf_nan=False)
    name: str = Field(min_length=1, max_length=120)
    transaction_type: Literal["income", "expense"] = "expense"
    amount: float = Field(gt=0)
    category: str = Field(min_length=1, max_length=80)
    subcategory: str | None = Field(default=None, max_length=80)
    payment_method: str = Field(min_length=1, max_length=40)
    fund_source: str = Field(min_length=1, max_length=20)
    merchant: str = Field(default="", max_length=120)
    notes: str = Field(default="", max_length=500)
    frequency: Literal["weekly", "monthly", "yearly"]
    next_due_date: Date
    is_active: bool = True


class RecurringTransactionCreate(RecurringTransactionBase):
    pass


class RecurringTransactionUpdate(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, allow_inf_nan=False)
    version: int = Field(gt=0)
    name: str | None = Field(default=None, min_length=1, max_length=120)
    transaction_type: Literal["income", "expense"] | None = None
    amount: float | None = Field(default=None, gt=0)
    category: str | None = Field(default=None, min_length=1, max_length=80)
    subcategory: str | None = Field(default=None, max_length=80)
    payment_method: str | None = Field(default=None, min_length=1, max_length=40)
    fund_source: str | None = Field(default=None, min_length=1, max_length=20)
    merchant: str | None = Field(default=None, max_length=120)
    notes: str | None = Field(default=None, max_length=500)
    frequency: Literal["weekly", "monthly", "yearly"] | None = None
    next_due_date: Date | None = None
    is_active: bool | None = None


class RecurringTransactionOut(RecurringTransactionBase):
    id: int
    version: int
    model_config = ConfigDict(from_attributes=True)


class RecordRecurringTransaction(BaseModel):
    date: Date
    version: int = Field(gt=0)


class RecordedRecurringTransaction(BaseModel):
    transaction: dict
    recurring_transaction: RecurringTransactionOut
