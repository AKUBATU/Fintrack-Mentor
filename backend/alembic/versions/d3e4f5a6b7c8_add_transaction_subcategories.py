"""add transaction subcategories

Revision ID: d3e4f5a6b7c8
Revises: c2d3e4f5a6b7
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "d3e4f5a6b7c8"
down_revision: Union[str, None] = "c2d3e4f5a6b7"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("expenses", sa.Column("subcategory", sa.String(length=80), nullable=True))
    op.create_table(
        "transaction_subcategories",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("user_id", sa.Integer(), nullable=False),
        sa.Column("transaction_type", sa.String(length=10), nullable=False),
        sa.Column("category", sa.String(length=80), nullable=False),
        sa.Column("name", sa.String(length=80), nullable=False),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "user_id", "transaction_type", "category", "name",
            name="uq_user_subcategory_type_category_name",
        ),
    )
    op.create_index(
        "ix_transaction_subcategories_user_id",
        "transaction_subcategories",
        ["user_id"],
    )


def downgrade() -> None:
    op.drop_index("ix_transaction_subcategories_user_id", table_name="transaction_subcategories")
    op.drop_table("transaction_subcategories")
    op.drop_column("expenses", "subcategory")
