# bsq: what was typed on Make Deposits beside the posting (who it came from,
# cheque number, method), and the cash back taken.
from sqlalchemy import Column, ForeignKey, Integer, Numeric, String

from app.database import Base


class DepositLine(Base):
    __tablename__ = "bsq_deposit_lines"

    id = Column(Integer, primary_key=True)
    transaction_id = Column(Integer, ForeignKey("transactions.id"), nullable=False, index=True)
    account_id = Column(Integer, ForeignKey("accounts.id"), nullable=False)
    received_from = Column(String(200), nullable=False, default="")
    memo = Column(String(500), nullable=False, default="")
    check_number = Column(String(50), nullable=False, default="")
    method = Column(String(50), nullable=False, default="")
    amount = Column(Numeric(15, 2), nullable=False)  # cash back is negative
