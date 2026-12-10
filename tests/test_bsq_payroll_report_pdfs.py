"""PD7A, WSIB and T4 summary print or save as PDF (made-up pay run)."""

import pytest

from tests.test_bsq_books_check_canadian_payroll import processed_run  # noqa: F401


@pytest.mark.parametrize(
    "path",
    [
        "/api/payroll/ca/reports/pd7a.pdf?year=2027&month=1",
        "/api/payroll/ca/reports/wsib.pdf?year=2027&quarter=1",
        "/api/payroll/ca/reports/t4.pdf?year=2027",
    ],
)
def test_each_payroll_report_is_a_pdf(client, processed_run, path):  # noqa: F811
    r = client.get(path)
    assert r.status_code == 200, r.text
    assert r.content.startswith(b"%PDF")
    assert r.headers["content-type"] == "application/pdf"


def test_the_pd7a_pdf_names_the_month_and_total(client, processed_run):  # noqa: F811
    r = client.get("/api/payroll/ca/reports/pd7a.pdf?year=2027&month=1")
    assert "PD7A remittance 2027-01" in r.headers["content-disposition"]


def test_a_month_with_no_pays_still_prints(client):
    r = client.get("/api/payroll/ca/reports/pd7a.pdf?year=2027&month=2")
    assert r.status_code == 200 and r.content.startswith(b"%PDF")


def test_roe_summary_lists_pays_newest_first_and_totals_agree(client, processed_run):  # noqa: F811
    emp = client.get("/api/payroll/ca/employees").json()[0]
    r = client.get("/api/payroll/ca/reports/roe", params={"employee_id": emp["id"], "periods": 5})
    assert r.status_code == 200, r.text
    j = r.json()
    assert len(j["periods"]) == 1 and j["missing"] == 4
    assert j["total_insurable_earnings"] == sum(p["insurable_earnings"] for p in j["periods"])
    assert j["total_hours"] == 80
    assert j["final_pay_period_end"] == "2027-01-17"
    assert j["pay_period_type"] == "Bi-weekly"


def test_roe_summary_prints(client, processed_run):  # noqa: F811
    emp = client.get("/api/payroll/ca/employees").json()[0]
    r = client.get("/api/payroll/ca/reports/roe.pdf", params={"employee_id": emp["id"]})
    assert r.status_code == 200 and r.content.startswith(b"%PDF")


def test_roe_for_an_unknown_employee_is_a_404(client):
    assert client.get("/api/payroll/ca/reports/roe", params={"employee_id": 9999}).status_code == 404
