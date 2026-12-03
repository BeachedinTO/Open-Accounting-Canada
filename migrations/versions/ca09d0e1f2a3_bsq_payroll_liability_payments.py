"""bsq: payroll liability cheques

Paying CPP, EI and income tax to the Receiver General (or WSIB) is a
cheque against Payroll Liabilities made up of payroll items, as in
QuickBooks. This table keeps which items each such cheque paid.

Revision ID: ca09d0e1f2a3
Revises: ca08c9d0e1f2
"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "ca09d0e1f2a3"
down_revision: Union[str, None] = "ca08c9d0e1f2"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "payroll_liability_payments",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("transaction_id", sa.Integer(), sa.ForeignKey("transactions.id"), nullable=False),
        sa.Column("item", sa.String(30), nullable=False),
        sa.Column("amount", sa.Numeric(15, 2), nullable=False),
        sa.Column("period_start", sa.Date(), nullable=True),
        sa.Column("period_end", sa.Date(), nullable=True),
    )
    op.create_index("ix_payroll_liability_payments_id", "payroll_liability_payments", ["id"])
    op.create_index("ix_payroll_liability_payments_transaction_id", "payroll_liability_payments", ["transaction_id"])


def downgrade() -> None:
    op.drop_index("ix_payroll_liability_payments_transaction_id", table_name="payroll_liability_payments")
    op.drop_index("ix_payroll_liability_payments_id", table_name="payroll_liability_payments")
    op.drop_table("payroll_liability_payments")
