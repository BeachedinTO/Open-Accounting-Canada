/**
<<<<<<< HEAD
 * bsq (Canada): HST — the GST/HST return worksheet (regular method) and
 * recording the return's payment or refund. Replaces the US Schedule C and
 * Pay Sales Tax page. Figures come from the ledger: 2200 HST Payable
 * (collected) and 1350 HST Recoverable (input tax credits).
 */
const TaxPage = {
    _quarters(year) {
        return [1, 2, 3, 4].map(q => {
            const m0 = (q - 1) * 3;
            const start = `${year}-${String(m0 + 1).padStart(2, '0')}-01`;
            const endDate = new Date(year, m0 + 3, 0);
            const end = `${year}-${String(m0 + 3).padStart(2, '0')}-${String(endDate.getDate()).padStart(2, '0')}`;
            return { label: `Q${q} ${year} (${['Jan–Mar', 'Apr–Jun', 'Jul–Sep', 'Oct–Dec'][q - 1]})`, start, end };
        });
    },

    async render() {
        const now = new Date();
        const year = now.getFullYear();
        const periods = [...TaxPage._quarters(year - 1), ...TaxPage._quarters(year)];
        // default: the last quarter that has ended
        const cur = Math.floor(now.getMonth() / 3);
        const def = periods[4 + cur - 1] || periods[3];
        const opts = periods.map(p => `<option value="${p.start}|${p.end}" ${p === def ? 'selected' : ''}>${p.label}</option>`).join('');
        setTimeout(() => TaxPage.generate(), 0);
        return `
            <div class="page-header">
                <h2>HST Return</h2>
                <div style="font-size:10px; color:var(--text-muted);">GST/HST return worksheet, regular method, from your books</div>
=======
 * Tax Reports — Schedule C generation (and the entity returns: Form 1065,
 * 1120, 1120-S, #488) + Sales Tax Payment
 * Feature 19: Generate and export Schedule C from P&L data
 * Feature 5: Pay Sales Tax
 */
const TaxPage = {
    // Legal entity type (#488) — the server computes the one entity table
    // (app/services/settings_service.py entity_info) and returns it as
    // App.settings.entity on the settings GET/PUT, so this page reads it
    // rather than keeping its own copy. `return_form` is the federal return
    // ("Schedule C", "Form 1065", "Form 990", …); `schedule_c` is whether
    // Schedule C is that return; `label` carries its own article. An empty
    // `return_form` means unset (or an LLC with no election), which leaves
    // Schedule C exactly as it was.
    _entityInfo() {
        const s = (typeof App !== 'undefined' && App.settings) || {};
        // If the settings fetch failed there is no entity record: fall back to
        // the unset record so the full Schedule C page shows; the server's 409
        // still guards the report for an entity that does not file it.
        return s.entity || { entity_type: '', label: '', return_form: '', schedule_c: false, nonprofit: false };
    },

    // The entity returns this page draws besides Schedule C (#488 step 2):
    // page 1 of each, from the same P&L lines, at /api/tax/return.
    _ENTITY_RETURNS: ['Form 1065', 'Form 1120', 'Form 1120-S'],

    // One sentence for an S corporation (#557): owner pay is W-2 wages first,
    // and a distribution is equity, never an expense.
    S_CORP_NOTE: 'S corporation: an active shareholder-employee takes reasonable compensation as W-2 wages through Payroll before any distribution. Distributions post to Shareholder Distributions (equity), never to the profit and loss.',

    // The report the page draws: '/tax/schedule-c' (Schedule C, and an unset
    // entity type exactly as before), '/tax/return' for an entity return, or
    // '' when the company's return is not one this report draws (Form 990).
    _reportPath(info) {
        if (!info.return_form || info.schedule_c) return '/tax/schedule-c';
        if (TaxPage._ENTITY_RETURNS.includes(info.return_form)) return '/tax/return';
        return '';
    },

    async render() {
        const year = new Date().getFullYear();
        const info = TaxPage._entityInfo();
        const path = TaxPage._reportPath(info);
        // A company that files something this page does not draw (a nonprofit
        // on Form 990) sees one sentence in place of the report controls — but
        // the header and the Pay Sales Tax button stay, since that button is
        // the only way to record a sales-tax payment and every entity can owe
        // sales tax.
        if (!path) {
            return `
            <div class="page-header">
                <h2>Tax Reports</h2>
            </div>
            <div class="toolbar">
                <button class="btn btn-secondary" onclick="TaxPage.showPaySalesTax()">Pay Sales Tax</button>
            </div>
            <p style="margin-top:12px;">This company is ${escapeHtml(info.label)}; it files ${escapeHtml(info.return_form)}, not Schedule C. Change the ${info.nonprofit ? 'company' : 'entity'} type under Settings → Company if that is wrong.</p>`;
        }
        const form = path === '/tax/return' ? info.return_form : 'Schedule C';
        const sub = info.return_form
            ? `${escapeHtml(info.label)} &middot; files ${escapeHtml(info.return_form)}`
            : 'Profit or Loss from Business (Sole Proprietorship)';
        const sCorpNote = info.return_form === 'Form 1120-S'
            ? `<div style="font-size:10px;color:var(--text-muted);margin-bottom:12px;">${escapeHtml(TaxPage.S_CORP_NOTE)}</div>`
            : '';
        return `
            <div class="page-header">
                <h2>Tax Reports — ${escapeHtml(form)}</h2>
                <div style="font-size:10px; color:var(--text-muted);">
                    ${sub}
                </div>
>>>>>>> v2.32.3
            </div>
            <div class="toolbar">
                <label for="hst-period" style="font-size:10px;font-weight:700;">Reporting period:</label>
                <select id="hst-period" onchange="TaxPage.pickPeriod(this.value)">${opts}<option value="custom">Custom dates…</option></select>
                <label style="font-size:10px;font-weight:700;">From:</label>
                <input type="date" id="tax-start" value="${def.start}" onchange="$('#hst-period').value='custom'">
                <label style="font-size:10px;font-weight:700;">To:</label>
                <input type="date" id="tax-end" value="${def.end}" onchange="$('#hst-period').value='custom'">
                <button class="btn btn-primary" onclick="TaxPage.generate()">Show</button>
            </div>
            <div style="background:#fef3c7;border:1px solid #fbbf24;padding:6px 10px;margin-bottom:12px;font-size:10px;color:#92400e;">
                These figures are worked out from your books to help you file. Check them before you file with CRA; adjustments (lines 104 and 107) are entered on the return by hand.
            </div>
            ${sCorpNote}
            <div id="tax-results"></div>`;
    },

<<<<<<< HEAD
    pickPeriod(value) {
        if (value === 'custom') return;
        const [start, end] = value.split('|');
        $('#tax-start').value = start;
        $('#tax-end').value = end;
        TaxPage.generate();
=======
    // The rows under the table, from the report's own `summary` (the form's
    // words and line numbers). Returns and cost of goods sold print as
    // subtractions, the optional rows only when there is an amount.
    _summaryRows(data) {
        const row = (label, value, cls) => `<div class="total-row${cls || ''}"><span class="label">${escapeHtml(label)}</span><span class="value">${formatCurrency(value)}</span></div>`;
        const optional = new Set(['returns_and_allowances', 'cost_of_goods_sold', 'other_income']);
        const negative = new Set(['returns_and_allowances', 'cost_of_goods_sold']);
        const summary = data.summary || [];
        return summary.map((s, i) => {
            const value = data[s.key] || 0;
            if (optional.has(s.key) && !value) return '';
            const last = i === summary.length - 1;
            return row(`${s.label} (line ${s.line})`, negative.has(s.key) ? -value : value, last ? ' grand-total' : '');
        }).join('');
>>>>>>> v2.32.3
    },

    async generate() {
        const start = $('#tax-start').value;
        const end = $('#tax-end').value;
<<<<<<< HEAD
        const box = $('#tax-results');
        if (!box) return;
        let d;
        try {
            d = await API.get(`/reports/hst-return?start_date=${start}&end_date=${end}`);
        } catch (err) { box.innerHTML = `<p style="color:var(--text-danger)">${escapeHtml(err.message)}</p>`; return; }
        TaxPage._last = d;
        const row = (line, label, value, strong = false) => `<tr${strong ? ' style="font-weight:700;"' : ''}>
            <td style="width:60px;">${line}</td><td>${label}</td><td class="amount">${value}</td></tr>`;
        const net = d.line_109;
        const result = net > 0 ? `Amount owing to CRA (line 115): <strong>${formatCurrency(net)}</strong>`
            : net < 0 ? `Refund claimed (line 114): <strong>${formatCurrency(-net)}</strong>`
            : 'Nothing owing and no refund.';
        const filed = d.filed_transaction_id
            ? `<div style="margin-top:10px; padding:8px; background:var(--primary-light); border-radius:4px; font-size:12px;">
                 Recorded as filed on ${formatDate(d.filed_date)}.
                 <button data-destructive class="btn btn-sm btn-danger" onclick="TaxPage.voidReturn(${d.filed_transaction_id})">Void</button></div>`
            : `<div class="form-actions" style="justify-content:flex-start;">
                 <button class="btn btn-primary" onclick="TaxPage.showRecord()">${net >= 0 ? 'Record payment to CRA' : 'Record refund from CRA'}</button></div>`;
        box.innerHTML = `
            <div class="table-container" style="max-width:720px;"><table>
                <thead><tr><th scope="col">Line</th><th scope="col">Description</th><th scope="col" class="amount">Amount</th></tr></thead>
                <tbody>
                    ${row('101', 'Sales and other revenue (before HST)', `${formatCurrency(d.line_101)} <span style="color:var(--text-muted);font-size:10px;">(enter $${d.line_101_rounded.toLocaleString()})</span>`)}
                    ${row('103', 'GST/HST collected or collectible', formatCurrency(d.line_103))}
                    ${row('104', 'Adjustments', formatCurrency(d.line_104))}
                    ${row('105', 'Total GST/HST and adjustments', formatCurrency(d.line_105), true)}
                    ${row('106', 'Input tax credits (ITCs)', formatCurrency(d.line_106))}
                    ${row('107', 'Adjustments', formatCurrency(d.line_107))}
                    ${row('108', 'Total ITCs and adjustments', formatCurrency(d.line_108), true)}
                    ${row('109', 'Net tax', formatCurrency(d.line_109), true)}
                </tbody></table></div>
            <p style="font-size:13px; margin-top:8px;">${result}</p>
            ${filed}`;
    },

    async showRecord() {
        const d = TaxPage._last;
        if (!d) return;
        const banks = (await API.get('/accounts?bank=1&active_only=true')).filter(a => a.bank_kind === 'bank');
        const opts = banks.map(a => `<option value="${a.id}">${escapeHtml(a.name)}</option>`).join('');
        const owing = d.line_109 >= 0;
        openModal(owing ? 'Record HST Payment to CRA' : 'Record HST Refund from CRA', `
            <form onsubmit="TaxPage.submitRecord(event)">
                <p style="font-size:12px;">Period ${formatDate(d.start_date)} to ${formatDate(d.end_date)}: clears ${formatCurrency(d.line_103)} from HST Payable and ${formatCurrency(d.line_106)} from HST Recoverable, and ${owing ? 'pays' : 'receives'} <strong>${formatCurrency(Math.abs(d.line_109))}</strong>.</p>
=======
        const path = TaxPage._reportPath(TaxPage._entityInfo()) || '/tax/schedule-c';
        const data = await API.get(`${path}?start_date=${start}&end_date=${end}`);
        const container = $('#tax-results');

        let html = `<div class="table-container"><table>
            <thead><tr><th scope="col">Tax Line</th><th scope="col">Account</th><th scope="col" class="amount">Amount</th></tr></thead><tbody>`;

        for (const line of data.lines) {
            html += `<tr style="background:var(--toolbar-bg);"><td colspan="2" style="font-weight:700;font-size:11px;">${escapeHtml(line.line)}</td><td class="amount" style="font-weight:700;">${formatCurrency(line.total)}</td></tr>`;
            for (const acct of line.accounts) {
                html += `<tr><td style="padding-left:24px;">${accountLabel(acct, '', '')}</td><td>${escapeHtml(acct.account_name)}</td><td class="amount">${formatCurrency(acct.amount)}</td></tr>`;
            }
        }

        html += `</tbody></table></div>
            <div class="invoice-totals" style="margin-top:12px;">
                ${TaxPage._summaryRows(data)}
            </div>`;
        container.innerHTML = html;
    },

    exportCSV() {
        const start = $('#tax-start').value;
        const end = $('#tax-end').value;
        // literal paths, so the wiring audit (tests/test_wiring.py) sees both
        const url = TaxPage._reportPath(TaxPage._entityInfo()) === '/tax/return'
            ? `/api/tax/return/csv?start_date=${start}&end_date=${end}`
            : `/api/tax/schedule-c/csv?start_date=${start}&end_date=${end}`;
        window.open(url, '_blank');
    },

    async showPaySalesTax() {
        // Tax is paid out of a bank or card account — never Accounts
        // Receivable, Inventory or Undeposited Funds, which the old
        // every-asset list offered (the server refuses those too).
        const [accounts, balSheet] = await Promise.all([
            API.get('/accounts?bank=1&active_only=true'),
            API.get('/reports/balance-sheet'),
        ]);

        // Find Sales Tax Payable balance
        const taxLiability = balSheet.liabilities.find(l => l.account_number === '2200');
        const taxBalance = taxLiability ? Math.abs(taxLiability.amount) : 0;

        const bankOpts = accounts.map(a => `<option value="${a.id}">${escapeHtml(a.name)} (${formatCurrency(a.balance)})</option>`).join('');
        const noBank = accounts.length ? '' : '<small style="color:var(--danger);">No bank or credit card account yet. Add one under Banking first.</small>';

        openModal('Pay Sales Tax', `
            <form onsubmit="TaxPage.submitPaySalesTax(event)">
                <div style="margin-bottom:12px; padding:8px; background:var(--primary-light); border-radius:4px;">
                    <strong>Sales Tax Payable Balance:</strong> ${formatCurrency(taxBalance)}
                </div>
>>>>>>> v2.32.3
                <div class="form-grid">
                    <div class="form-group"><label>Date *</label>
                        <input name="date" type="date" required value="${todayISO()}"></div>
                    <div class="form-group"><label>${owing ? 'Paid from' : 'Deposited to'} *</label>
                        <select name="bank_account_id" required><option value="">Select...</option>${opts}</select></div>
                    <div class="form-group full-width"><label>Memo</label>
                        <input name="memo" placeholder="e.g. CRA confirmation number"></div>
                </div>
                <div class="form-actions">
                    <button type="button" class="btn btn-secondary" onclick="closeModal()">Cancel</button>
                    <button type="submit" class="btn btn-primary">Record</button>
                </div>
            </form>`);
    },

    async submitRecord(e) {
        e.preventDefault();
        const form = e.target;
        const d = TaxPage._last;
        try {
            await API.post('/reports/hst-return/record', {
                start_date: d.start_date,
                end_date: d.end_date,
                date: form.date.value,
                bank_account_id: parseInt(form.bank_account_id.value),
                memo: form.memo.value || null,
            });
<<<<<<< HEAD
            toast('HST return recorded');
            closeModal();
            TaxPage.generate();
        } catch (err) { toast(err.message, 'error'); }
    },

    async voidReturn(id) {
        if (!confirm('Void this HST return entry? A reversing entry is posted and the period can be recorded again.')) return;
        try {
            await API.post(`/reports/hst-return/${id}/void`);
            toast('HST return entry voided');
            TaxPage.generate();
=======
            toastPosted('Sales tax payment recorded');
            App.refresh();
>>>>>>> v2.32.3
        } catch (err) { toast(err.message, 'error'); }
    },
};
