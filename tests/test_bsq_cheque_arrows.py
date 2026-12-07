"""The previous / next list behind the cheque arrows. Made-up data."""


def test_sequence_is_one_bank_account_oldest_first(client, db_session, seed_accounts):
    from datetime import date
    from decimal import Decimal as D

    from app.models.accounts import Account
    from app.services.accounting import create_journal_entry

    bank, other, cost = db_session.query(Account).order_by(Account.id).limit(3).all()

    def entry(day, source, paid_from):
        lines = [
            {"account_id": cost.id, "debit": D(10), "credit": D(0)},
            {"account_id": paid_from.id, "debit": D(0), "credit": D(10)},
        ]
        return create_journal_entry(
            db_session, date(2027, 1, day), "Made Up", lines, source_type=source
        ).id

    later = entry(9, "expense", bank)
    pay = entry(2, "payroll", bank)
    entry(3, "expense", other)
    entry(4, "manual", bank)

    got = client.get(f"/api/expenses/sequence?account_id={bank.id}").json()
    assert [(c["id"], c["kind"]) for c in got] == [(pay, "payroll"), (later, "expense")]


def test_imported_quickbooks_cheques_are_included(client, db_session, seed_accounts):
    from datetime import date
    from decimal import Decimal as D

    from app.models.accounts import Account
    from app.services.accounting import create_journal_entry

    bank, cost = db_session.query(Account).order_by(Account.id).limit(2).all()

    def imported(day, description):
        lines = [
            {"account_id": cost.id, "debit": D(10), "credit": D(0)},
            {"account_id": bank.id, "debit": D(0), "credit": D(10)},
        ]
        return create_journal_entry(
            db_session, date(2026, 1, day), description, lines,
            source_type="qb_ledger_import",
        ).id

    wanted = [
        imported(1, "Cheque 12 — Made Up Supply"),
        imported(2, "Paycheque — James Lee"),
        imported(3, "Bill Pmt -Cheque 13 — Made Up Supply: April"),
    ]
    imported(4, "Transfer — Savings")
    imported(5, "General Journal 7: cheque correction")

    got = client.get(f"/api/expenses/sequence?account_id={bank.id}").json()
    assert [c["id"] for c in got] == wanted
    one = client.get(f"/api/expenses/sequence/entry/{wanted[0]}?account_id={bank.id}").json()
    assert (one["amount"], one["imported"], one["void"]) == (10.0, True, False)
