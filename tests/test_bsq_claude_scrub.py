"""Nothing of an employee's SIN or home address goes to Claude (made-up data)."""

from app.models.payroll import Employee
from app.services.claude_scrub import ADDRESS_REMOVED, SIN_REMOVED, Scrubber
from app.services.crypto import encrypt_value


def _employee(db, **kw):
    e = Employee(
        first_name="Ann",
        last_name="Sample",
        sin_enc=encrypt_value("046454286"),  # the made-up sample number
        address1="12 Made Up Crescent",
        address2="Unit 4",
        city="Toronto",
        zip="M1M 1M1",
        **kw,
    )
    db.add(e)
    db.commit()
    return e


def test_the_stored_sin_goes_in_any_grouping(db_session):
    _employee(db_session)
    s = Scrubber(db_session)
    for shown in ("046454286", "046 454 286", "046-454-286"):
        assert s.text(f"SIN {shown} on file") == f"SIN {SIN_REMOVED} on file"


def test_another_valid_sin_in_a_memo_goes_but_a_business_number_stays(db_session):
    s = Scrubber(db_session)
    assert SIN_REMOVED in s.text("paid back 130 692 544")  # passes the SIN check
    assert s.text("BN 123456789RT0001") == "BN 123456789RT0001"
    assert s.text("invoice 123456780") == "invoice 123456780"  # fails the check


def test_the_street_and_postal_code_go_wherever_they_turn_up(db_session):
    _employee(db_session)
    s = Scrubber(db_session)
    out = s.text("Reimburse Ann, 12 made up   crescent, Unit 4, Toronto m1m1m1")
    assert "Made Up" not in out and "M1M" not in out.upper().replace(" ", "")
    assert out.count(ADDRESS_REMOVED) == 3
    assert "Toronto" in out  # a city is the company's and customers' too


def test_an_employee_record_loses_sin_and_address_but_keeps_name_and_pay(db_session):
    s = Scrubber(db_session)
    rec = {
        "first_name": "Ann",
        "pay_rate": 25,
        "hire_date": "2025-01-06",
        "sin": "046454286",
        "address1": "12 Made Up Crescent",
        "city": "Toronto",
        "zip": "M1M1M1",
    }
    out = s.value(rec)
    assert out["sin"] == SIN_REMOVED
    assert out["address1"] == out["city"] == out["zip"] == ADDRESS_REMOVED
    assert out["first_name"] == "Ann" and out["pay_rate"] == 25


def test_a_customer_address_is_left_alone(db_session):
    s = Scrubber(db_session)
    cust = {"name": "Harbour Events", "address1": "5 Waterfront Rd", "city": "Toronto"}
    assert s.value(cust) == cust


def test_nested_lists_are_scrubbed(db_session):
    _employee(db_session)
    s = Scrubber(db_session)
    out = s.value({"rows": [{"memo": "loan to 046-454-286"}, ["12 Made Up Crescent"]]})
    assert out == {"rows": [{"memo": f"loan to {SIN_REMOVED}"}, [ADDRESS_REMOVED]]}


def test_an_analysis_sends_no_sin_or_address(db_session, monkeypatch):
    from app.services import ai_actions

    _employee(db_session)
    sent = {}

    def fake_call(provider, api_key, model, system, user, **kw):
        sent["user"] = user
        return "ok"

    monkeypatch.setattr(ai_actions, "call_provider", fake_call)
    spec = ai_actions.ACTIONS[next(iter(ai_actions.ACTIONS))]
    leaky = {"memo": "loan 046454286 to Ann at 12 Made Up Crescent"}
    monkeypatch.setitem(
        ai_actions.ACTIONS,
        spec.key,
        ai_actions.ActionSpec(
            spec.key, spec.label, spec.category, spec.framing, False, lambda db, s, e: leaky
        ),
    )
    ai_actions.run_action(
        action_key=spec.key,
        db=db_session,
        period_start=None,
        period_end=None,
        provider="anthropic",
        model="m",
        api_key="k",
    )
    assert "046454286" not in sent["user"] and "Made Up" not in sent["user"]
    assert SIN_REMOVED in sent["user"] and ADDRESS_REMOVED in sent["user"]


def test_ask_claude_scrubs_the_question_and_every_tool_result(client, db_session, monkeypatch):
    from app.routes import analytics

    _employee(db_session)
    seen = {}

    def fake_loop(**kw):
        seen["question"] = kw["user_question"]
        seen["result"] = kw["tool_executor"]("list_accounts")
        return {"final_response": "ok", "tool_calls": [], "call_count": 0, "success": True}

    monkeypatch.setattr(analytics, "call_with_tools", fake_loop)
    monkeypatch.setattr(
        analytics,
        "call_tool",
        lambda name, db, **p: {"memo": "reimburse 046-454-286, 12 Made Up Crescent"},
    )
    monkeypatch.setattr(
        analytics,
        "_read_ai_config",
        lambda db: {"provider": "anthropic", "model": "m", "api_key": "k"},
    )
    r = client.post("/api/analytics/ai-query", params={"question": "what about 046454286?"})
    assert r.status_code == 200, r.text
    assert "046454286" not in seen["question"]
    assert seen["result"] == {"memo": f"reimburse {SIN_REMOVED}, {ADDRESS_REMOVED}"}


def test_an_employee_bank_field_never_leaves_either(db_session):
    s = Scrubber(db_session)
    out = s.value({"first_name": "Ann", "pay_frequency": "biweekly", "bank_account_enc": "gAAAA", "bank_transit": "12345"})
    assert out["bank_account_enc"] == out["bank_transit"] == SIN_REMOVED
