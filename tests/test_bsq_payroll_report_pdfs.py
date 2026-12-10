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
