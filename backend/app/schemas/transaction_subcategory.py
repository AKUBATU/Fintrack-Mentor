from typing import Literal

from pydantic import BaseModel, Field


class TransactionSubcategoryCreate(BaseModel):
    transaction_type: Literal["income", "expense"]
    category: str = Field(min_length=1, max_length=80)
    name: str = Field(min_length=1, max_length=80)


class TransactionSubcategoryOut(TransactionSubcategoryCreate):
    id: int
