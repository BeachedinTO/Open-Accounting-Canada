# ============================================================================
# Purchase postings — where a line on a bill, a PO turning into a bill, or a
# vendor credit posts, and what the sales tax on it does. One place, so the
# three documents can't drift apart.
#
# Accounts. A line posts to the account chosen on it, else its item's expense
# account, else (construction mode, a line with a cost code or cost type) the
# code's account or its cost type's default account, else the vendor's
# default expense account. Nothing further: the old
# last resort was account number "6000", which the seeded chart names
# Advertising & Marketing, so a sign shop's panels and a bakery's flour were
# booked as advertising and the P&L showed no cost of goods (2.17.3
# exploratory: skytech W-H5, macbase1 F8). A line nothing names is refused
# with a sentence that says what to choose.
#
# Tax. Sales tax a supplier charges is part of what the purchase cost — a US
# business can't reclaim it — so it is spread over the lines it was charged
# on, in proportion to their amounts, and posts with them (to the expense,
# cost-of-goods or inventory account each line already uses). It never
# touches 2200 Sales Tax Payable, which holds the tax the business collected
# from its own customers and owes the state: debiting it with tax paid to a
# supplier made Pay Sales Tax offer $0.33 where $59.57 was owed (macbase1 F9).
#
<<<<<<< HEAD
# bsq (Canada): with the setting `purchase_tax_recoverable` on, tax on a
# purchase is GST/HST the business claims back as an input tax credit. It is
# then NOT part of the cost: the lines post at their pre-tax amounts and the
# whole tax posts to 1350 HST Recoverable (ITCs), an asset, debited on a bill
# and credited on a vendor credit. It still never touches 2200. Off (the
# default), everything above is unchanged.
# ============================================================================
=======
# Use tax (construction). On a job whose contractor pays the tax on its
# materials (the job's Sales tax setting), a material line on a bill the
# vendor charged no sales tax on owes use tax: the bill's own journal adds DR
# the line's job-cost account (job, section, cost type) / CR 2220 Use Tax
# Payable, at the company's use-tax rate. A line's Use tax box accrues it on
# anything else; voiding or editing the bill reverses or re-posts it with
# the rest of the journal. The rate is kept on the bill line when the tax
# first accrues (BillLine.use_tax_rate), and every re-post uses it: changing
# the setting later never moves a bill already booked.
#
# Controls (#785). A bill, quick entry, memorized bill, expense or card
# charge line may post to a balance-sheet account (a loan, an escrow, an
# owner's equity, #766), never to Accounts Receivable, Accounts Payable,
# Undeposited Funds or Inventory: the documents that own those post to them.
# A bill line on 1200 turned up in Make Deposits as a payment to deposit, and
# one on 1300 raised the Balance Sheet's Inventory with no item received
# (#785). A bill made from a purchase order (To Bill) is a new bill and is
# refused the same way. A line already saved on one of them keeps it through
# an edit that leaves the line's account alone; a bookkeeper moves it. A
# purchase order itself and vendor credits resolve as they did.
>>>>>>> v2.32.3

from decimal import Decimal
from typing import Optional, Sequence

from fastapi import HTTPException
from sqlalchemy.orm import Session

from app.models.accounts import Account
from app.services.accounting import _q, quantize_to

COST_Q = Decimal("0.0001")  # unit costs carry four places (InventoryMovement)


def spread(total, amounts: Sequence) -> list[Decimal]:
    """Split `total` over `amounts` in proportion, exact to the cent.

    Each share is first cut down to whole cents, then the cents still left
    go one each to the shares that lost the most in the cut (ties to the
    larger amount, then the earlier line). The shares always add up to
    `total`, and none is negative — which "round each share and give the
    remainder to one line" can't promise: $0.06 over ten $1 lines and a
    1-cent line rounds every $1 share up to a cent and leaves -$0.04 for
    the line that absorbs the difference.

    Amounts of zero or less take no share. Returns one Decimal per amount.
    """
    weights = [Decimal(str(a or 0)) for a in amounts]
    total = _q(total)
    denom = sum((w for w in weights if w > 0), Decimal("0"))
    if total == 0 or denom <= 0:
        return [Decimal("0.00") for _ in weights]
    sign = 1 if total > 0 else -1
    cents = int(abs(total) * 100)
    exact = [(cents * w / denom) if w > 0 else Decimal("0") for w in weights]
    shares = [int(x) for x in exact]  # whole cents, rounded down
    leftover = cents - sum(shares)
    order = sorted(
        (i for i, w in enumerate(weights) if w > 0),
        key=lambda i: (-(exact[i] - shares[i]), -weights[i], i),
    )
    for i in order[:leftover]:
        shares[i] += 1
    return [_q(Decimal(sign * s) / 100) for s in shares]


def unit_cost_with_tax(amount, tax_share, quantity, rate) -> Decimal:
    """What one unit of a stocked line cost once its share of the tax is in.

    The ledger debits Inventory with the line amount plus its tax share, so
    the inventory movement has to carry the same cost or the stock valuation
    (quantity x average cost) stops agreeing with account 1300."""
    qty = Decimal(str(quantity or 0))
    share = Decimal(str(tax_share or 0))
    if share == 0 or qty <= 0:
        return Decimal(str(rate))
    return quantize_to((Decimal(str(amount)) + share) / qty, COST_Q)


ITC_ACCOUNT_NUMBER = "1350"
ITC_ACCOUNT_NAME = "HST Recoverable (ITCs)"


def purchase_tax_recoverable(db: Session) -> bool:
    """True when tax on purchases is claimed back (GST/HST input tax
    credits) rather than being part of what the purchase cost."""
    from app.models.settings import DEFAULT_SETTINGS
    from app.services.settings_service import get_setting_raw

    # an unsaved setting means the default, as the Settings screen shows it
    value = get_setting_raw(db, "purchase_tax_recoverable")
    if value is None:
        value = DEFAULT_SETTINGS.get("purchase_tax_recoverable", "false")
    return (value or "").lower() == "true"


def get_itc_account_id(db: Session) -> int:
    """1350 HST Recoverable (ITCs), created the first time it is needed."""
    from app.models.accounts import AccountType

    acct = (
        db.query(Account)
        .filter(Account.account_number == ITC_ACCOUNT_NUMBER)
        .first()
    )
    if acct is None:
        acct = Account(
            name=ITC_ACCOUNT_NAME,
            account_number=ITC_ACCOUNT_NUMBER,
            account_type=AccountType.ASSET,
            is_system=False,
            balance=Decimal("0"),
        )
        db.add(acct)
        db.flush()
    return acct.id


def purchase_tax_split(db: Session, tax_amount, amounts: Sequence):
    """(per-line tax shares, recoverable tax) for a purchase.

    Tax not recoverable: shares spread over the lines (they carry it as
    cost), recoverable tax 0. Recoverable: every share 0, and the whole tax
    is returned to post to the ITC account."""
    tax = _q(Decimal(str(tax_amount or 0)))
    if tax != 0 and purchase_tax_recoverable(db):
        return [Decimal("0.00") for _ in amounts], tax
    return spread(tax, amounts), Decimal("0.00")


def split_paid_amount(db: Session, amount, tax_amount):
    """(expense part, HST part) of a purchase paid directly (an expense
    paid by cheque or e-transfer, a credit-card charge) whose total
    `amount` includes `tax_amount` of recoverable HST.

    The HST part posts to 1350; the rest to the expense account. A tax
    amount is refused unless Tax on Purchases is set to recoverable, so
    nothing lands on 1350 that the HST return isn't meant to claim."""
    amount = _q(Decimal(str(amount)))
    tax = _q(Decimal(str(tax_amount or 0)))
    if tax == 0:
        return amount, Decimal("0.00")
    if tax < 0:
        raise HTTPException(status_code=400, detail="The HST amount can't be negative.")
    if tax >= amount:
        raise HTTPException(
            status_code=400,
            detail="The HST amount must be less than the total paid (the total includes the HST).",
        )
    if not purchase_tax_recoverable(db):
        raise HTTPException(
            status_code=400,
            detail=(
                "HST on purchases is recorded only when Settings > Tax on "
                "Purchases is set to 'Recoverable: HST input tax credits'."
            ),
        )
    return amount - tax, tax


def itc_amount_of(txn) -> Decimal:
    """The HST input tax credit on one posted transaction (debits less
    credits on 1350)."""
    total = Decimal("0")
    for ln in txn.lines:
        if ln.account is not None and ln.account.account_number == ITC_ACCOUNT_NUMBER:
            total += Decimal(str(ln.debit or 0)) - Decimal(str(ln.credit or 0))
    return _q(total)


def is_itc_line(ln) -> bool:
    return ln.account is not None and ln.account.account_number == ITC_ACCOUNT_NUMBER


def job_for_customer(db: Session, customer_id: int) -> int:
    """bsq: a cost charged to a customer (not one of its jobs) goes to the
    customer's own job, named after the customer, made the first time it is
    needed. Job costing and billable costs follow jobs, so this keeps them
    working when a purchase names only the customer."""
    from sqlalchemy import func

    from app.models.contacts import Customer
    from app.models.jobs import Job

    customer = db.get(Customer, customer_id)
    if customer is None:
        raise HTTPException(status_code=404, detail="Customer not found")
    job = (
        db.query(Job)
        .filter(Job.customer_id == customer.id, func.lower(Job.name) == customer.name.lower())
        .order_by(Job.id)
        .first()
    )
    if job is None:
        job = Job(
            customer_id=customer.id,
            name=customer.name,
            status="in_progress",
            is_active=True,
            notes="Made when a cost was first charged to this customer.",
        )
        db.add(job)
        db.flush()
    return job.id


def is_customers_own_job(db: Session, job_id, customer_id) -> bool:
    """True when the job is the one named after its customer."""
    from app.models.contacts import Customer
    from app.models.jobs import Job

    if not job_id or not customer_id:
        return False
    job = db.get(Job, job_id)
    customer = db.get(Customer, customer_id)
    return bool(
        job and customer and job.customer_id == customer.id
        and (job.name or "").lower() == (customer.name or "").lower()
    )


def invoice_customer_job_on(db: Session) -> bool:
    """bsq: the invoice_customer_job setting (see app/models/settings.py)."""
    from app.models.settings import DEFAULT_SETTINGS
    from app.services.settings_service import get_setting_raw

    value = get_setting_raw(db, "invoice_customer_job")
    if value is None:
        value = DEFAULT_SETTINGS.get("invoice_customer_job", "false")
    return (value or "").lower() == "true"


def own_job_if_no_others(db: Session, customer_id: int):
    """bsq: the customer's own job for an invoice that names none, when the
    customer is a single project (no jobs of its own besides the one named
    after it). A customer with real jobs is left alone: the invoice stays
    off any job, as before, rather than landing on a made-up one."""
    from app.models.contacts import Customer
    from app.models.jobs import Job

    customer = db.get(Customer, customer_id)
    if customer is None:
        return None
    others = (
        db.query(Job)
        .filter(Job.customer_id == customer.id)
        .all()
    )
    if any((j.name or "").lower() != (customer.name or "").lower() for j in others):
        return None
    return job_for_customer(db, customer.id)


def resolve_job(db: Session, job_id: Optional[int], customer_id: Optional[int]) -> Optional[int]:
    """The job a purchase line is charged to: the job named, else the
    customer's own job when only a customer is named, else none."""
    if job_id:
        return job_id
    if customer_id:
        return job_for_customer(db, customer_id)
    return None


def split_purchase_lines(db: Session, total, tax_amount, lines, default_desc: str = "", paid_from_id: Optional[int] = None):
    """bsq: a purchase paid directly (cheque, debit, card, cash) split over
    several lines, each with its own expense account, customer or job,
    description and pre-HST amount, plus one HST amount for the receipt.

    Returns (debit journal lines, recoverable HST). The lines plus the HST
    must add up to the total paid, to the cent."""
    total = _q(Decimal(str(total)))
    tax = _q(Decimal(str(tax_amount or 0)))
    if tax < 0:
        raise HTTPException(status_code=400, detail="The HST amount can't be negative.")
    if tax != 0 and not purchase_tax_recoverable(db):
        raise HTTPException(
            status_code=400,
            detail=(
                "HST on purchases is recorded only when Settings > Tax on "
                "Purchases is set to 'Recoverable: HST input tax credits'."
            ),
        )
    out = []
    lines_total = Decimal("0.00")
    for n, ln in enumerate(lines, 1):
        amt = _q(Decimal(str(ln.amount or 0)))
        if amt == 0:
            continue
        acct = db.get(Account, ln.account_id) if ln.account_id else None
        if acct is None:
            raise HTTPException(status_code=400, detail=f"Line {n}: choose the type of expense (the account).")
        if acct.bank_kind or (paid_from_id and acct.id == paid_from_id):
            raise HTTPException(
                status_code=400,
                detail=f"Line {n}: {acct.name} is a bank or card account. A transfer is entered under Banking.",
            )
        out.append(
            {
                "account_id": acct.id,
                "debit": amt if amt > 0 else Decimal("0"),
                "credit": -amt if amt < 0 else Decimal("0"),
                "description": (ln.memo or "").strip() or default_desc or None,
                "job_id": resolve_job(db, ln.job_id, ln.customer_id),
                "is_billable": bool(ln.is_billable),
                "class_id": ln.class_id,
                "cost_code_id": ln.cost_code_id,
            }
        )
        lines_total += amt
    if not out:
        raise HTTPException(status_code=400, detail="Add at least one line: what it was for and how much.")
    if lines_total + tax != total:
        raise HTTPException(
            status_code=400,
            detail=(
                f"The lines (${lines_total:,.2f}) plus HST (${tax:,.2f}) come to "
                f"${lines_total + tax:,.2f}, but the amount paid is ${total:,.2f}. They need to match."
            ),
        )
    return out, tax


def split_lines_out(db: Session, txn) -> list[dict]:
    """The split lines of a posted purchase, for a response: every debit or
    credit except the bank/card side and the HST."""
    from app.models.jobs import Job

    rows = []
    for ln in txn.lines:
        acct = ln.account
        if acct is None or acct.bank_kind or acct.account_number == ITC_ACCOUNT_NUMBER:
            continue
        amount = Decimal(str(ln.debit or 0)) - Decimal(str(ln.credit or 0))
        job = db.get(Job, ln.job_id) if ln.job_id else None
        cust = job.customer.name if job is not None and job.customer is not None else ""
        rows.append(
            {
                "account_id": acct.id,
                "account_name": acct.name,
                "amount": float(amount),
                "job_id": ln.job_id,
                "customer_job": (cust if job is None or job.name == cust else f"{cust} : {job.name}"),
                "memo": ln.description or "",
                "is_billable": bool(getattr(ln, "is_billable", False)),
                # bsq: already on an invoice
                "billed": getattr(ln, "billed_invoice_line_id", None) is not None,
            }
        )
    return rows


def _line_label(line_no: int, description: Optional[str]) -> str:
    desc = (description or "").strip()
    if len(desc) > 40:
        desc = desc[:39].rstrip() + "…"
    return f"Line {line_no} ({desc})" if desc else f"Line {line_no}"


# the controls a purchase line may not post to: number -> where such a
# posting belongs, said after the account's name
PURCHASE_LINE_CONTROLS = {
    "1100": "which only invoices and customer payments post to",
    "2000": "which only bills and bill payments post to",
    "1200": "which holds customer payments until they are deposited",
    "1300": "which only an inventory item's purchases and sales post to",
}


def refuse_control_account(account: Account, label: str) -> None:
    """Refuse (422) a purchase line posting to Accounts Receivable, Accounts
    Payable, Undeposited Funds or Inventory, in one sentence that names the
    account, where such a posting belongs, and what to do. `label` starts
    the sentence ("Line 2 (Deposit)", "The card charge")."""
    from app.services.control_accounts import is_control

    number = account.account_number
    where = PURCHASE_LINE_CONTROLS.get(str(number)) if number else None
    if where is None or not is_control(number, account.account_type):
        return
    fix = (
        "put the item on the line, or choose another account"
        if str(number) == "1300"
        else "choose another account"
    )
    raise HTTPException(
        status_code=422,
        detail=f"{label} can't post to {number} {account.name}, {where}; {fix}.",
    )


def expense_account_for(
    db: Session,
    *,
    line_no: int,
    description: Optional[str],
    account_id: Optional[int],
    item,
    vendor,
    fix_hint: str = "Choose an account on the line",
    cost_code_id: Optional[int] = None,
    cost_type: Optional[str] = None,
    refuse_controls: bool = False,
    kept_account_id: Optional[int] = None,
) -> int:
    """The account a non-stock purchase line posts to.

    The account chosen on the line, else the item's expense account, else —
    for a construction company, on a line with a cost code or cost type — the
    code's account or the cost type's default account, else the vendor's
    default expense account. When none of them names one the line is refused
    (400) — never booked to a guessed account. A Business or Nonprofit
    company's lines resolve as they always have.

    `refuse_controls` (a bill's lines): an account chosen on the line that is
    one of the controls (PURCHASE_LINE_CONTROLS) is refused, unless it is
    `kept_account_id`, the account an edited line was already saved on."""
    if account_id:
        acct = db.get(Account, account_id)
        if acct is None:
            raise HTTPException(
                status_code=400,
                detail=(
                    f"{_line_label(line_no, description)} names an account that "
                    "isn't in the chart of accounts. Choose another account. "
                    "Nothing was saved."
                ),
            )
        if refuse_controls and account_id != kept_account_id:
            refuse_control_account(acct, _line_label(line_no, description))
        return account_id
    if item is not None and item.expense_account_id:
        return item.expense_account_id
    if cost_code_id or cost_type:
        from app.services.job_costing import job_cost_account_for
        from app.services.terminology import terms_from_db

        if terms_from_db(db).is_construction:
            job_acct = job_cost_account_for(db, cost_code_id, cost_type)
            if job_acct:
                return job_acct
    if vendor is not None and vendor.default_expense_account_id:
        return vendor.default_expense_account_id
    who = f"{vendor.name} " if vendor is not None and vendor.name else "the vendor "
    raise HTTPException(
        status_code=400,
        detail=(
            f"{_line_label(line_no, description)} has no account to post to. "
            f"{fix_hint}, or give {who}a default expense account in the "
            "Vendor Center. Nothing was saved."
        ),
    )


def use_tax_rate(db: Session) -> Decimal:
    """The company's use-tax rate as a fraction: the Use tax rate setting, else
    the default tax rate (both percents, 6.5 = 6.5%)."""
    from app.services.settings_service import get_all_settings

    settings = get_all_settings(db)
    pct = (settings.get("use_tax_rate") or "").strip() or (
        settings.get("default_tax_rate") or "0"
    )
    try:
        return Decimal(pct) / Decimal("100")
    except ArithmeticError:
        return Decimal("0")


def use_tax_applies(
    db: Session,
    *,
    amount,
    job_id: Optional[int],
    cost_type: Optional[str],
    bill_taxed: bool,
    use_tax: Optional[bool] = None,
) -> bool:
    """Whether one purchase line owes use tax at all, whatever the rate is.
    Construction only. A line's own `use_tax` wins (True accrues, False
    never); left unset, a material line on a "contractor pays" job accrues
    when the vendor charged no sales tax on the bill (`bill_taxed` false)."""
    from app.models.jobs import Job
    from app.services.contracts import contractor_pays_tax
    from app.services.terminology import terms_from_db

    amount = _q(Decimal(str(amount or 0)))
    if amount <= 0 or use_tax is False or not terms_from_db(db).is_construction:
        return False
    if use_tax is not True:
        if bill_taxed or cost_type != "material" or not job_id:
            return False
        if not contractor_pays_tax(db.get(Job, job_id)):
            return False
    return True


def use_tax_for(
    db: Session,
    *,
    amount,
    job_id: Optional[int],
    cost_type: Optional[str],
    bill_taxed: bool,
    use_tax: Optional[bool] = None,
    rate: Optional[Decimal] = None,
) -> Decimal:
    """The use tax one purchase line accrues, 0 for none (see use_tax_applies
    for who owes it), at `rate` (the rate the line was booked at) or else
    the company's use-tax rate."""
    if not use_tax_applies(
        db,
        amount=amount,
        job_id=job_id,
        cost_type=cost_type,
        bill_taxed=bill_taxed,
        use_tax=use_tax,
    ):
        return Decimal("0")
    if rate is None:
        rate = use_tax_rate(db)
    return _q(_q(Decimal(str(amount or 0))) * Decimal(str(rate)))


NO_USE_TAX_RATE = (
    "Use tax is not accrued on this bill: no Use tax rate or Default tax rate is "
    "set, so the use tax on its materials is $0.00. Set the Use tax rate in "
    "Settings, then save the bill again."
)


def use_tax_rate_warnings(db: Session, bill) -> list[str]:
    """A sentence when a saved bill has a line that owes use tax and the
    company's use-tax rate is 0, so nothing was accrued and the books would
    never show it. Empty for any bill that accrued, or owes none."""
    if use_tax_rate(db) > 0:
        return []
    from app.models.items import Item

    for ln in bill.lines:
        if ln.use_tax_rate:
            continue  # accrued at the rate it was booked at
        item = db.get(Item, ln.item_id) if ln.item_id else None
        if item is not None and item.track_inventory:
            continue
        if use_tax_applies(
            db,
            amount=ln.amount,
            job_id=ln.job_id or bill.job_id,
            cost_type=ln.cost_type,
            bill_taxed=Decimal(str(bill.tax_amount or 0)) > 0,
            use_tax=ln.use_tax,
        ):
            return [NO_USE_TAX_RATE]
    return []


def use_tax_lines(
    db: Session,
    debit_line: dict,
    accrual: Decimal,
    job_id: Optional[int],
    rate: Optional[Decimal] = None,
) -> list[dict]:
    """The two journal lines that accrue `accrual` of use tax on a purchase
    line: DR the line's own account and dimensions (`debit_line`, the line's
    cost debit), CR 2220 Use Tax Payable, both with the job. The memo ends
    with the rate it was booked at (`rate`, else today's setting). Nothing
    when there is no accrual."""
    if not accrual:
        return []
    from app.services.accounting import ensure_construction_accounts

    payable = ensure_construction_accounts(db)["2220"]
    # The rate rides on the memo, so the Sales Tax report can show the rate
    # each accrual was booked at, not today's setting.
    from app.services.estimating import fmt_pct

    if rate is None:
        rate = use_tax_rate(db)
    tag = f" ({fmt_pct(Decimal(str(rate)) * 100)}%)"
    memo = (
        f"Use tax - {debit_line.get('description') or 'materials'}"[: 200 - len(tag)]
        + tag
    )
    return [
        {
            **debit_line,
            "debit": accrual,
            "credit": Decimal("0"),
            "description": memo,
            "job_id": job_id,
            "is_billable": False,
        },
        {
            "account_id": payable.id,
            "debit": Decimal("0"),
            "credit": accrual,
            "description": memo,
            "job_id": job_id,
        },
    ]


# Purchase lines already sitting on a control (#821). #785 refuses a new one;
# a line saved before 2.31.14 keeps its account until the bookkeeper moves it.
# Make Deposits no longer offers one on 1200 (services/undeposited_funds.py),
# and the start-up pass counts them so the bookkeeper knows to look.
_MISPLACED_LEDGER_SOURCES = ("expense", "cc_charge")


def purchase_lines_on_controls(db: Session) -> int:
    """How many purchase lines sit on 1200 Undeposited Funds or 1300
    Inventory: a line of a posted bill (not a draft, not void) whose account
    is one of them — on 1300 only when the line moves no inventory item,
    since a stocked item's purchase belongs there — and a line of a live
    expense or card charge posted to one of them."""
    from app.models.bills import Bill, BillLine, BillStatus
    from app.models.items import Item
    from app.models.transactions import Transaction, TransactionLine
    from app.services.control_accounts import is_control
    from app.services.undeposited_funds import dead_transaction_ids

    by_number = {
        a.account_number: a.id
        for a in db.query(Account).filter(Account.account_number.in_(("1200", "1300")))
        if is_control(a.account_number, a.account_type)
    }
    if not by_number:
        return 0
    uf_id, inv_id = by_number.get("1200"), by_number.get("1300")

    count = 0
    rows = (
        db.query(BillLine, Item)
        .join(Bill, BillLine.bill_id == Bill.id)
        .outerjoin(Item, BillLine.item_id == Item.id)
        .filter(
            BillLine.account_id.in_(list(by_number.values())),
            Bill.status.notin_((BillStatus.DRAFT, BillStatus.VOID)),
        )
        .all()
    )
    for line, item in rows:
        if line.account_id == uf_id:
            count += 1
        elif line.account_id == inv_id and not (item and item.track_inventory):
            count += 1

    ledger = (
        db.query(TransactionLine, Transaction)
        .join(Transaction, TransactionLine.transaction_id == Transaction.id)
        .filter(
            TransactionLine.account_id.in_(list(by_number.values())),
            TransactionLine.debit > 0,
            Transaction.source_type.in_(_MISPLACED_LEDGER_SOURCES),
        )
        .all()
    )
    dead = dead_transaction_ids(db, (t for _, t in ledger))
    count += sum(1 for _, t in ledger if t.id not in dead)
    return count


def purchase_lines_sentence(count: int) -> Optional[str]:
    """The start-up log line for `purchase_lines_on_controls`, or None when
    there are none (#821)."""
    if not count:
        return None
    lines = "purchase line sits" if count == 1 else "purchase lines sit"
    return (
        f"{count} {lines} on Undeposited Funds or Inventory; open each bill "
        "and move the line."
    )
