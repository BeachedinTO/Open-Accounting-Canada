"""What never leaves the computer for Claude (bsq): each employee's SIN and
home address.

Everything the program sends to an AI provider (AI Insights, the analyses,
Ask Claude) passes through a Scrubber first. It removes, from any text or
structure:

  * each employee's SIN, as stored, in any grouping (046 454 286, 046-454-286)
    and any other nine digits that pass the SIN check (a stray SIN in a memo);
  * each employee's street address lines and postal code, wherever they turn
    up (a bill memo, a cheque memo, a note);
  * the SIN, address and postal-code fields of an employee record.

Employee names, pay and hours are not removed; Claude needs them for payroll
questions. A city is not removed: it is also where the company and its
customers are. A customer's or vendor's address is not an employee's and is
left alone. No employee bank account numbers are stored by the program.
"""

from __future__ import annotations

import re
from typing import Any

from sqlalchemy.orm import Session

from app.services.crypto import decrypt_value

SIN_REMOVED = "[SIN removed]"
ADDRESS_REMOVED = "[address removed]"

# Keys that name a SIN, wherever they are.
_SIN_KEYS = {"sin", "sin_enc", "ssn", "ssn_enc", "ssn_last_four", "social_insurance_number",
             # no employee bank account is stored, but if one is it never leaves either
             "bank_account_enc", "bank_account", "bank_transit", "bank_institution"}
# Keys of an employee's home address, removed from a record that is an employee.
_ADDRESS_KEYS = {"address", "address1", "address2", "city", "state", "zip", "postal_code", "postal"}
# A dict with one of these is an employee record.
_EMPLOYEE_MARKERS = {"sin", "sin_enc", "ssn_last_four", "pay_frequency", "hire_date", "birth_date"}

_NINE = re.compile(r"(?<!\d)(\d{3})([ \-.]?)(\d{3})\2(\d{3})(?!\d)")


def _luhn(digits: str) -> bool:
    total = 0
    for i, ch in enumerate(reversed(digits)):
        d = int(ch)
        if i % 2:
            d *= 2
            if d > 9:
                d -= 9
        total += d
    return total % 10 == 0


def _loose(pattern_chars: str) -> str:
    """The characters of a postal code, with room for a space between."""
    return r"\s*".join(re.escape(c) for c in pattern_chars)


class Scrubber:
    def __init__(self, db: Session):
        from app.models.payroll import Employee

        self._sins: set[str] = set()
        self._address_res: list[re.Pattern] = []
        for e in db.query(Employee).all():
            self._learn(e, decrypt_value)

    def _learn(self, e: Any, decrypt) -> None:
        raw = getattr(e, "sin_enc", None)
        if raw:
            try:
                digits = re.sub(r"\D", "", decrypt(raw) or "")
            except Exception:
                digits = ""
            if len(digits) == 9:
                self._sins.add(digits)
        for field in ("address1", "address2"):
            line = (getattr(e, field, None) or "").strip()
            if len(line) >= 4:
                words = r"\s+".join(re.escape(w) for w in line.split())
                self._address_res.append(re.compile(rf"(?<!\w){words}(?!\w)", re.I))
        postal = re.sub(r"\s", "", getattr(e, "zip", None) or "")
        if len(postal) >= 5:
            self._address_res.append(re.compile(rf"(?<!\w){_loose(postal)}(?!\w)", re.I))

    # ---- text ----
    def text(self, s: str) -> str:
        if not s:
            return s

        def sin(m: re.Match) -> str:
            digits = m.group(1) + m.group(3) + m.group(4)
            if digits in self._sins or _luhn(digits):
                return SIN_REMOVED
            return m.group(0)

        s = _NINE.sub(sin, s)
        for rx in self._address_res:
            s = rx.sub(ADDRESS_REMOVED, s)
        return s

    # ---- anything ----
    def value(self, v: Any) -> Any:
        if isinstance(v, str):
            return self.text(v)
        if isinstance(v, list):
            return [self.value(x) for x in v]
        if isinstance(v, tuple):
            return tuple(self.value(x) for x in v)
        if isinstance(v, dict):
            employee = bool(_EMPLOYEE_MARKERS & {str(k).lower() for k in v})
            out = {}
            for k, x in v.items():
                key = str(k).lower()
                if key in _SIN_KEYS:
                    out[k] = SIN_REMOVED if x else x
                elif employee and key in _ADDRESS_KEYS:
                    out[k] = ADDRESS_REMOVED if x else x
                else:
                    out[k] = self.value(x)
            return out
        return v
