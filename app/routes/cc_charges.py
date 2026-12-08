# ============================================================================
# Credit Card Charges — Enter credit card expenses
# DR Expense Account, CR Credit Card Payable (2100)
# ============================================================================

from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.accounts import Account
from app.schemas.cc_charges import CCChargeCreate
from app.services.accounting import create_journal_entry, get_cc_account_id
from app.services.bank_posting import void_document
from app.services.bank_register import voided_transaction_ids
from app.services.closing_date import check_closing_date
<<<<<<< HEAD
from app.services.purchase_posting import (
    get_itc_account_id,
    is_itc_line,
    itc_amount_of,
    resolve_job,
    split_lines_out,
    split_paid_amount,
    split_purchase_lines,
)
=======
from app.services import pending_attachments
from app.services.purchase_posting import refuse_control_account
>>>>>>> v2.32.3
from app.models.transactions import Transaction

router = APIRouter(prefix="/api/cc-charges", tags=["cc-charges"])


@router.get("")
def list_cc_charges(db: Session = Depends(get_db)):
    """List credit card charge transactions."""
    txns = (
        db.query(Transaction)
        .filter(Transaction.source_type == "cc_charge")
        .order_by(Transaction.date.desc())
        .all()
    )
    voided = voided_transaction_ids(db, [t.id for t in txns])
    ids = {ln.account_id for t in txns for ln in t.lines}
    names = (
        {a.id: a.name for a in db.query(Account).filter(Account.id.in_(ids)).all()}
        if ids
        else {}
    )
    results = []
    for txn in txns:
        expense_line = next(
            (ln for ln in txn.lines if ln.debit > 0 and not is_itc_line(ln)), None
        )
        card_line = next(
            (ln for ln in txn.lines if ln.credit > 0 and ln.account is not None and ln.account.bank_kind),
            None,
        ) or next((ln for ln in txn.lines if ln.credit > 0), None)
        split = split_lines_out(db, txn)
        results.append(
            {
                "id": txn.id,
                "transaction_id": txn.id,
                "date": txn.date.isoformat(),
                "description": txn.description or "",
                "reference": txn.reference or "",
                # bsq: what was charged to the card, HST included
                "amount": float(card_line.credit) if card_line else 0,
                "tax_amount": float(itc_amount_of(txn)),
                "account_name": (
                    f"Split ({len(split)} lines)" if len(split) > 1
                    else (names.get(expense_line.account_id, "") if expense_line else "")
                ),
                "lines": split,  # bsq
                "card_account_id": card_line.account_id if card_line else None,
                "card_account_name": (
                    names.get(card_line.account_id, "") if card_line else ""
                ),
                "status": "void" if txn.id in voided else "recorded",
                "replaces_id": txn.replaces_id,
                "replaced_by_id": txn.replaced_by_id,
            }
        )
    return results


@router.post("", status_code=201)
def create_cc_charge(data: CCChargeCreate, db: Session = Depends(get_db)):
    check_closing_date(db, data.date)
    # files attached on the form before this save (#796): checked before
    # anything is written, attached with the charge below
    pending = pending_attachments.take(db, data.pending_attachments)

    cc_account_id = data.card_account_id or get_cc_account_id(db)
    if not cc_account_id:
        raise HTTPException(
            status_code=400, detail="Credit Card account (2100) not found"
        )
    card = db.query(Account).filter(Account.id == cc_account_id).first()
    if not card:
        raise HTTPException(status_code=404, detail="Card account not found")
    if card.account_type.value != "liability":
        raise HTTPException(
            status_code=400,
            detail=f"{card.name} is not a credit-card (liability) account",
        )

<<<<<<< HEAD
=======
    expense_account = db.query(Account).filter(Account.id == data.account_id).first()
    if not expense_account:
        raise HTTPException(status_code=404, detail="Expense account not found")
    # never A/R, A/P, Undeposited Funds or Inventory (#785)
    refuse_control_account(expense_account, "The card charge")

>>>>>>> v2.32.3
    amount = Decimal(str(data.amount))
    if amount <= 0:
        raise HTTPException(status_code=400, detail="Amount must be positive")
    line_desc = data.memo or data.payee or ""

    if data.lines:
        # bsq: split over several expense types and customers
        journal_lines, itc = split_purchase_lines(
            db, amount, data.tax_amount, data.lines, line_desc, cc_account_id
        )
        header_job = None
    else:
        expense_account = (
            db.query(Account).filter(Account.id == data.account_id).first()
            if data.account_id
            else None
        )
        if not expense_account:
            raise HTTPException(status_code=404, detail="Expense account not found")
        net, itc = split_paid_amount(db, amount, data.tax_amount)
        journal_lines = [
            {
                "account_id": expense_account.id,
                "debit": net,
                "credit": Decimal("0"),
                "description": line_desc,
                **(
                    {"function": data.function}
                    if "function" in data.model_fields_set
                    else {}
                ),
            }
        ]
        header_job = resolve_job(db, data.job_id, data.customer_id)
    if itc:
        journal_lines.append(
            {
                "account_id": get_itc_account_id(db),
                "debit": itc,
                "credit": Decimal("0"),
                "description": "HST input tax credit",
            }
        )
    journal_lines.append(
        {
            "account_id": cc_account_id,
            "debit": Decimal("0"),
            "credit": amount,
            "description": line_desc,
        }
    )

    desc = f"CC Charge: {data.payee}" if data.payee else "Credit Card Charge"
    txn = create_journal_entry(
        db,
        data.date,
        desc,
        journal_lines,
        source_type="cc_charge",
        reference=data.reference or "",
        class_id=data.class_id,
        job_id=header_job,
    )
    db.flush()
    pending_attachments.bind(db, pending, "cc_charge", txn.id)

    db.commit()
    return {"status": "ok", "transaction_id": txn.id, "amount": float(amount)}


@router.post("/{charge_id}/void")
def void_cc_charge(charge_id: int, db: Session = Depends(get_db)):
    """Reverse a charge: the original stays, a mirror image cancels it."""
    txn = (
        db.query(Transaction)
        .filter(Transaction.id == charge_id, Transaction.source_type == "cc_charge")
        .first()
    )
    if not txn:
        raise HTTPException(status_code=404, detail="Charge not found")
    if txn.id in voided_transaction_ids(db, [txn.id]):
        raise HTTPException(status_code=400, detail="Charge is already void")
    reversal = void_document(db, txn, "cc_charge_void")
    db.commit()
    return {
        "status": "void",
        "transaction_id": txn.id,
        "void_transaction_id": reversal.id,
    }


@router.post("/{charge_id}/replace")
def replace_cc_charge(
    charge_id: int, data: CCChargeCreate, db: Session = Depends(get_db)
):
    """Change a card charge (#689): void it and post `data` in its place,
    the two linked, under the void's refusals."""
    from app.services.replace_transaction import replace

    return replace(db, "cc_charge", charge_id, data)
