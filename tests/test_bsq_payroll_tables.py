"""Made-up pays checked against figures worked by hand from CRA's T4127
formulas (124th edition). Still to be confirmed against PDOC."""

from datetime import date
from decimal import Decimal as D

import pytest

from app.services import payroll_ca as ca


def _pay(gross, day=date(2027, 1, 8), ytd=None):
    return ca.calculate(D(gross), day, 52, ca.Employee(), ytd or ca.YTD())


def test_2027_weekly_pay_of_1000():
    p = _pay("1000.00")
    assert (p.cpp, p.cpp2, p.ei) == (D("53.63"), D("0.00"), D("16.40"))
    assert (p.federal_tax, p.ontario_tax) == (D("80.61"), D("45.62"))
    assert p.employer_ei == D("22.96")


def test_2027_maximums_stop_the_deductions():
    p = _pay(
        "2000.00",
        ytd=ca.YTD(
            cpp=D("4209.00"), cpp2=D("428.00"), ei=D("1161.12"), pensionable=D(90000)
        ),
    )
    assert (p.cpp, p.cpp2, p.ei) == (D("0.00"), D("0.00"), D("0.00"))


def test_2027_cpp2_starts_above_the_first_ceiling():
    p = _pay("2000.00", ytd=ca.YTD(pensionable=D(76700)))
    assert p.cpp2 == D("80.00")


def test_pay_date_picks_the_table():
    assert "123rd" in ca.table_for(date(2026, 12, 31))["source"]
    assert "124th" in ca.table_for(date(2027, 1, 1))["source"]
    with pytest.raises(ca.TableMissing):
        ca.table_for(date(2028, 1, 1))
