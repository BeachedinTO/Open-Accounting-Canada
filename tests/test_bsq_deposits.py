"""bsq: Make Deposits takes typed lines and cash back. Made-up data only."""


def _deposit(client, accounts, **body):
    return client.post("/api/deposits", json={
        "deposit_to_account_id": accounts["1000"].id, "date": "2026-09-12", **body})


def test_typed_line_and_cash_back_post_and_void(client, seed_accounts):
    r = _deposit(client, seed_accounts, total="80.00",
                 other_lines=[{"account_id": seed_accounts["4000"].id, "amount": "100.00",
                               "received_from": "Made Up Co", "method": "Check", "check_number": "12"}],
                 cash_back={"account_id": seed_accounts["6000"].id, "amount": "20.00"})
    assert r.status_code == 200, r.text
    dep = r.json()["transaction_id"]
    detail = client.get(f"/api/deposits/{dep}").json()
    assert float(detail["amount"]) == 80
    assert [p["amount"] for p in detail["payments"]] == [100, -20]
    assert detail["payments"][0]["received_from"] == "Made Up Co"
    assert client.get(f"/api/deposits/{dep}/pdf").status_code == 200
    up = client.post(f"/api/attachments/deposit/{dep}",
                     files={"file": ("slip.pdf", b"%PDF-1.4 made up", "application/pdf")})
    assert up.status_code == 201, up.text
    assert client.post(f"/api/deposits/{dep}/void").status_code == 200


def test_payment_and_typed_line_together(client, seed_accounts):
    cid = client.post("/api/customers", json={"name": "Made Up Co"}).json()["id"]
    client.post("/api/payments", json={"customer_id": cid, "date": "2026-09-10",
                                       "amount": "50.00", "allocations": []})
    ids = [p["transaction_line_id"] for p in client.get("/api/deposits/pending").json()]
    r = _deposit(client, seed_accounts, line_ids=ids,
                 other_lines=[{"account_id": seed_accounts["4000"].id, "amount": "-5.00"}])
    assert r.status_code == 200, r.text
    assert r.json()["amount"] == 45
    assert client.get("/api/deposits/pending").json() == []


def test_receivables_cannot_be_typed(client, seed_accounts):
    r = _deposit(client, seed_accounts,
                 other_lines=[{"account_id": seed_accounts["1100"].id, "amount": "10.00"}])
    assert r.status_code == 400
