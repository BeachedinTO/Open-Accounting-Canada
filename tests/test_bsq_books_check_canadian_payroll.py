"""Books Check, unpaid payroll liabilities: a Canadian pay run.

A Canadian run posts one journal entry per paycheque (the run points at the
first) and owes CPP, CPP2, EI, income tax and WSIB. The check once read the US
stub fields and only the first entry, so a correct two-employee run showed as
a difference. Made-up employees and numbers only.
"""

from datetime import date

import pytest

from app.models.accounts import Account
from app.models.payroll import PayRun, PayRunStatus
from app.services.books_check import books_check


def _ok(r):
    assert r.status_code in (200, 201), r.text
    return r.json()


def _employee(client, first):
    return _ok(
        client.post(
            "/api/payroll/ca/employees",
            json={
                "first_name": first,
                "last_name": "Sample",
                "sin": "046454286",  # the made-up sample number
                "birth_date": "1990-01-01",
                "hire_date": "2025-01-06",
                "address1": "1 Made Up St",
                "city": "Toronto",
                "postal_code": "M1M1M1",
                "pay_rate": 25,
            },
        )
    )


def _row(db_session, as_of):
    db_session.expire_all()
    rows = {r["key"]: r for r in books_check(db_session, as_of)["rows"]}
    return rows["payroll_liabilities"]


@pytest.fixture
def processed_run(client, db_session, seed_accounts):
    a = _employee(client, "Ann")
    b = _employee(client, "Ben")
    run = _ok(
        client.post(
            "/api/payroll/ca/runs",
            json={
                "period_start": "2027-01-04",
                "period_end": "2027-01-17",
                "pay_date": "2027-01-22",
                "lines": [
                    {"employee_id": a["id"], "hours": 80},
                    {"employee_id": b["id"], "hours": 80},
                ],
            },
        )
    )
    bank = seed_accounts["1000"]
    _ok(
        client.post(
            f"/api/payroll/ca/runs/{run['id']}/process",
            json={"bank_account_id": bank.id, "refs": {}},
        )
    )
    return run["id"]


def test_a_correct_two_paycheque_canadian_run_agrees(processed_run, db_session):
    pr = _row(db_session, date(2027, 1, 31))
    assert pr["status"] == "pass", pr
    assert pr["subledger"] == pr["control"] > 0


def test_a_run_whose_entry_was_dropped_is_still_named(processed_run, db_session):
    run = db_session.get(PayRun, processed_run)
    from app.models.transactions import Transaction, TransactionLine

    for s in run.stubs:
        t = db_session.get(Transaction, s.transaction_id)
        for ln in list(t.lines):
            db_session.delete(ln)
        db_session.delete(t)
        s.transaction_id = None
    run.transaction_id = None
    db_session.commit()
    pr = _row(db_session, date(2027, 1, 31))
    assert pr["status"] == "difference"
    docs = [d for d in pr["documents"] if d["type"] == "pay_run"]
    assert [d["id"] for d in docs] == [processed_run]
    assert docs[0]["amount"] > 0


def test_a_voided_run_leaves_nothing_owed(client, processed_run, db_session):
    _ok(client.post(f"/api/payroll/ca/runs/{processed_run}/void"))
    pr = _row(db_session, date(2027, 1, 31))
    assert pr["status"] == "pass", pr
    assert db_session.get(PayRun, processed_run).status == PayRunStatus.VOID


def test_year_to_date_brought_over_from_quickbooks_owes_nothing(
    processed_run, client, db_session
):
    """The opening run: stubs for year-to-date and the T4s, no entry, no pay."""
    from app.models.payroll import PayRun, PayStub

    template = db_session.get(PayRun, processed_run)
    opening = PayRun(
        period_start=date(2027, 1, 1),
        period_end=date(2027, 1, 3),
        pay_date=date(2027, 1, 5),
        status=PayRunStatus.PROCESSED,
        region="CA",
        is_opening=True,
    )
    db_session.add(opening)
    db_session.flush()
    db_session.add(
        PayStub(
            pay_run_id=opening.id,
            employee_id=template.stubs[0].employee_id,
            gross_pay=1000,
            cpp=50,
            ei=16,
            federal_tax=120,
            net_pay=814,
        )
    )
    db_session.commit()
    pr = _row(db_session, date(2027, 1, 31))
    assert pr["status"] == "pass", pr
