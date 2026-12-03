# Open Accounting Canada

**Canadian bookkeeping and payroll for bsq (Toronto), based on SlowBooks Pro.**

**Download (Windows 64-bit):**
[Installer](https://github.com/BeachedinTO/Open-Accounting-Canada/releases/latest/download/OpenAccountingCanada-Setup-x64.exe) ·
[All releases](https://github.com/BeachedinTO/Open-Accounting-Canada/releases) ·
[Install guide](INSTALL.md)

**Report a problem:** [open an issue](https://github.com/BeachedinTO/Open-Accounting-Canada/issues/new/choose).
Don't include real names, SINs, addresses, bank details or company files.

---

## Canadian features

- HST on sales and purchases (13% Ontario, input tax credits) and a quarterly
  HST return worksheet
- Ontario payroll (CRA T4127, July 2026 tables): CPP/CPP2, EI, federal and
  Ontario tax, vacation pay, WSIB, PD7A and T4 figures, pay stubs.
  **Pays dated 2027 wait for CRA's January 2027 tables.**
- Weekly timesheet, billable time on invoices and a paycheque per employee
- Cheques, expenses and bills shaped like the QuickBooks Desktop forms, with
  splits by Customer:Job
- QuickBooks Desktop import: lists, opening balances, transaction history and
  open invoices

The program calculates taxes and payroll from published CRA rules, but its
figures carry no warranty. Check them before filing or remitting.

## Install

Close the program, then run `OpenAccountingCanada-Setup-x64.exe`. The installer
is not code-signed, so Windows shows "unknown publisher": choose **More info →
Run anyway**. Details are in [INSTALL.md](INSTALL.md).

Company files are kept under `%LOCALAPPDATA%\SlowBooksPro`, the same folder
SlowBooks Pro uses. Don't install SlowBooks Pro updates on the bookkeeping PC.

## AI and your data

What stays on your machine is the company file and the API. A cloud-backed
CLI's model does not: what the agent reads from your books goes to its
provider under that provider's terms, and only a model you run locally, and
have checked makes no outbound calls, keeps all of it home. AI Insights has
the same shape — it sends the figures it is given to the provider you chose,
over public HTTPS only.

## Documentation

- [Install guide](INSTALL.md)
- [Migrating from QuickBooks](docs/migrate-from-quickbooks.md)
- [Backups and operations](docs/operations.md)
- [Security](SECURITY.md)

The files in `docs/` come largely from SlowBooks Pro, so parts describe the US
features and its own downloads.

---

## Based on SlowBooks Pro

**SlowBooks Pro 2026 — originally created by Trent Von Holten**

Open Accounting Canada is a modified fork of
[SlowBooks Pro 2026](https://github.com/VonHoltenCodes/SlowBooks-Pro-2026)
(base version 2.23.5). It is not SlowBooks Pro and is not endorsed by its
author. Thanks to [VonHoltenCodes](https://github.com/VonHoltenCodes), creator
and maintainer of SlowBooks Pro, and to its contributors, who are credited in
[CHANGELOG.md](CHANGELOG.md).

## License

Source-available under the SlowBooks Pro 2026 Source Available License,
version 2.0. It does not allow selling the software or offering it as a paid
service. The full terms are in [LICENSE](LICENSE).
