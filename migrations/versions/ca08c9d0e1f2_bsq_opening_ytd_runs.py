"""bsq: opening year-to-date pay runs

A pay run that only carries year-to-date amounts brought over from
QuickBooks (no paycheques, no bank entry) counts for year-to-date and the
T4s, never for a month's PD7A remittance or WSIB. Existing ones are the
processed Canadian runs with no journal entry.

Revision ID: ca08c9d0e1f2
Revises: ca07b8c9d0e1
"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "ca08c9d0e1f2"
down_revision: Union[str, None] = "ca07b8c9d0e1"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table("pay_runs") as b:
        b.add_column(sa.Column("is_opening", sa.Boolean(), nullable=False, server_default=sa.false()))
    op.execute(
        "UPDATE pay_runs SET is_opening = 1 WHERE region = 'CA' AND transaction_id IS NULL "
        "AND status IN ('PROCESSED', 'processed')"
    )


def downgrade() -> None:
    with op.batch_alter_table("pay_runs") as b:
        b.drop_column("is_opening")
