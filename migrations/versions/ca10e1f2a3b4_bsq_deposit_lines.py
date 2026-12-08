"""bsq: typed lines and cash back on Make Deposits

Revision ID: ca10e1f2a3b4
Revises: ca09d0e1f2a3
"""

import sqlalchemy as sa
from alembic import op

revision = "ca10e1f2a3b4"
down_revision = "ca09d0e1f2a3"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "bsq_deposit_lines",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("transaction_id", sa.Integer(), sa.ForeignKey("transactions.id"), nullable=False),
        sa.Column("account_id", sa.Integer(), sa.ForeignKey("accounts.id"), nullable=False),
        sa.Column("received_from", sa.String(200), nullable=False),
        sa.Column("memo", sa.String(500), nullable=False),
        sa.Column("check_number", sa.String(50), nullable=False),
        sa.Column("method", sa.String(50), nullable=False),
        sa.Column("amount", sa.Numeric(15, 2), nullable=False),
    )
    op.create_index("ix_bsq_deposit_lines_transaction_id", "bsq_deposit_lines", ["transaction_id"])


def downgrade() -> None:
    op.drop_index("ix_bsq_deposit_lines_transaction_id", table_name="bsq_deposit_lines")
    op.drop_table("bsq_deposit_lines")
