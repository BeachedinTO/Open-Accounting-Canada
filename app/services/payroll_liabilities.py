# ============================================================================
# bsq: paying payroll liabilities. Processing a pay run credits Payroll
# Liabilities with everything to be remitted. As in QuickBooks, the cheque
# that pays it lists the payroll items, so the cheque's total is the sum of
# its items and no expense account (or job) is involved:
#   CPP - Employee / CPP - Company / Second CPP ... / EI ... / Federal Income
#   Tax (federal plus Ontario, as one payment to the Receiver General) /
#   WSIB Premium (to WSIB, not the Receiver General)
# What is owing for an item = what the processed pay stubs accrued (opening
# year-to-date runs excluded, as in the PD7A) less what liability cheques
# already paid; a voided cheque no longer counts.
# Posting: DR Payroll Liabilities (one line per item), CR the bank.
# ============================================================================

from datetime import date
from decimal import ROUND_HALF_UP, Decimal

from fastapi import HTTPException
from sqlalchemy.orm import Session

from app.models.accounts import Account, AccountType
from app.models.contacts import Vendor
from app.models.payroll import PayRun, PayRunStatus, PayrollLiabilityPayment, PayStub
from app.models.transactions import Transaction
from app.services import payroll_ca_runs as runs
from app.services.accounting import create_journal_entry
from app.services.closing_date import check_closing_date

D = Decimal
CENT = D("0.01")

SOURCE_TYPE = "expense"            # shows in Write Cheques & Expenses
VOID_SOURCE_TYPE = "expense_void"

# (code, name, who it is paid to, the stub amounts that make it up)
ITEMS = [
    ("cpp_employee", "CPP - Employee", "rg", ("cpp",)),
    ("cpp_company", "CPP - Company", "rg", ("employer_cpp",)),
    ("cpp2_employee", "Second CPP - Employee", "rg", ("cpp2",)),
    ("cpp2_company", "Second CPP - Company", "rg", ("employer_cpp2",)),
    ("ei_employee", "EI - Employee", "rg", ("ei",)),
    ("ei_company", "EI - Company", "rg", ("employer_ei",)),
    ("income_tax", "Federal Income Tax", "rg", ("federal_tax", "state_tax")),  # includes Ontario
    ("wsib", "WSIB Premium", "wsib", ("wsib",)),
]
LABELS = {c: n for c, n, _, _ in ITEMS}


def _r(x) -> Decimal:
    return D(x).quantize(CENT, rounding=ROUND_HALF_UP)


def _accrued(db: Session, start: date | None, end: date) -> dict:
    q = (db.query(PayStub, PayRun).join(PayRun, PayRun.id == PayStub.pay_run_id)
         .filter(PayRun.region == runs.REGION, PayRun.status == PayRunStatus.PROCESSED,
                 PayRun.is_opening.is_(False), PayRun.pay_date <= end))
    if start is not None:
        q = q.filter(PayRun.pay_date >= start)
    out = {c: D(0) for c in LABELS}
    for stub, _ in q.all():
        for code, _n, _to, fields in ITEMS:
            out[code] += sum((D(getattr(stub, f) or 0) for f in fields), D(0))
    return {c: _r(v) for c, v in out.items()}


def _paid(db: Session) -> dict:
    """Paid by liability cheques that have not been voided."""
    voided = {r[0] for r in db.query(Transaction.source_id).filter(Transaction.source_type == VOID_SOURCE_TYPE).all()}
    out = {c: D(0) for c in LABELS}
    for p in db.query(PayrollLiabilityPayment).all():
        if p.transaction_id in voided:
            continue
        if p.item in out:
            out[p.item] += D(p.amount or 0)
    return out


def balances(db: Session, period_start: date, period_end: date) -> list[dict]:
    """Each item: what the period accrued, and what is owing up to its end."""
    in_period = _accrued(db, period_start, period_end)
    to_date = _accrued(db, None, period_end)
    paid = _paid(db)
    rows = []
    for code, name, to, _f in ITEMS:
        owing = _r(to_date[code] - paid[code])
        rows.append({"item": code, "name": name, "pay_to": to,
                     "accrued": float(in_period[code]), "owing": float(max(owing, D(0)))})
    return rows


def liability_account(db: Session) -> Account:
    return runs.accounts(db)["liability"]


def pay(db: Session, *, date_: date, paid_from_account_id: int, vendor_id: int | None, payee: str | None,
        reference: str | None, memo: str | None, period_start: date | None, period_end: date | None,
        lines: list[dict]) -> Transaction:
    """Post a liability cheque for the items in `lines` ({item, amount})."""
    check_closing_date(db, date_)
    bank = db.get(Account, paid_from_account_id)
    if bank is None:
        raise HTTPException(status_code=404, detail="Paid-from account not found")
    if bank.account_type not in (AccountType.ASSET, AccountType.LIABILITY):
        raise HTTPException(status_code=400, detail="Paid-from must be a bank, cash, or credit card account")
    vendor = db.get(Vendor, vendor_id) if vendor_id else None
    if vendor_id and vendor is None:
        raise HTTPException(status_code=404, detail="Vendor not found")
    payee = (payee or "").strip() or (vendor.name if vendor else "")
    if not payee:
        raise HTTPException(status_code=400, detail="Choose who the cheque is paid to.")

    clean, seen = [], set()
    for ln in lines:
        code, amount = ln["item"], _r(ln["amount"])
        if code not in LABELS:
            raise HTTPException(status_code=400, detail=f"Unknown payroll item: {code}")
        if code in seen:
            raise HTTPException(status_code=400, detail=f"{LABELS[code]} is listed twice.")
        seen.add(code)
        if amount == 0:
            continue
        if amount < 0:
            raise HTTPException(status_code=400, detail=f"{LABELS[code]}: the amount can't be negative.")
        clean.append((code, amount))
    if not clean:
        raise HTTPException(status_code=400, detail="Enter an amount for at least one payroll item.")
    total = sum((a for _, a in clean), D(0))

    liab = liability_account(db)
    period = (f" {period_start:%b %d} - {period_end:%b %d, %Y}" if period_start and period_end else "")
    z = D(0)
    journal = [{"account_id": liab.id, "debit": a, "credit": z, "description": f"{LABELS[c]}{period}"}
               for c, a in clean]
    journal.append({"account_id": bank.id, "debit": z, "credit": total,
                    "description": (memo or "").strip() or f"{payee}: payroll liabilities{period}"})
    txn = create_journal_entry(db, date_, f"Expense: {payee}", journal, source_type=SOURCE_TYPE,
                               source_id=vendor.id if vendor else None, reference=reference or "")
    for code, amount in clean:
        db.add(PayrollLiabilityPayment(transaction_id=txn.id, item=code, amount=amount,
                                       period_start=period_start, period_end=period_end))
    db.flush()
    return txn


def payments_for(db: Session, txn_id: int) -> list[PayrollLiabilityPayment]:
    return (db.query(PayrollLiabilityPayment).filter(PayrollLiabilityPayment.transaction_id == txn_id)
            .order_by(PayrollLiabilityPayment.id).all())
