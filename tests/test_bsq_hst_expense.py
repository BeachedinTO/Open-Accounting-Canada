"""bsq: a cheque with HST on SlowBooks' split-line expenses. Made-up data."""


def test_split_cheque_with_hst(client, db_session, seed_accounts):
    from app.models.accounts import Account, AccountType

    if not db_session.query(Account).filter_by(account_number="1350").first():
        db_session.add(Account(name="HST Recoverable (ITCs)", account_number="1350",
                               account_type=AccountType.ASSET))
        db_session.commit()
    client.put("/api/settings", json={"purchase_tax_recoverable": "true"})
    body = {"date": "2026-09-12", "paid_from_account_id": seed_accounts["1000"].id,
            "payee": "Made Up Supply", "tax_amount": "13.00", "amount": "113.00",
            "lines": [{"account_id": seed_accounts["6000"].id, "amount": "120.00"},
                      {"account_id": seed_accounts["6000"].id, "amount": "-20.00"}]}
    r = client.post("/api/expenses", json=body)
    assert r.status_code == 201, r.text
    out = r.json()
    assert (out["amount"], out["tax_amount"]) == (113.0, 13.0)
    assert [ln["amount"] for ln in out["lines"]] == [120.0, -20.0]
    body.update(amount="56.50", tax_amount="6.50", lines=[body["lines"][0] | {"amount": "50.00"}])
    r = client.put(f"/api/expenses/{out['id']}", json=body)
    assert r.status_code == 200, r.text
    assert (r.json()["id"], r.json()["amount"]) == (out["id"], 56.5)
