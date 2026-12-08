/* bsq: a cheque's amount in words, as QuickBooks prints it:
 * 5051.86 -> "Five thousand fifty-one and 86/100" */
function chequeWords(amount) {
    const ones = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten',
        'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
    const tens = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
    const under1000 = n => {
        const out = [];
        if (n >= 100) { out.push(ones[Math.floor(n / 100)] + ' hundred'); n %= 100; }
        if (n >= 20) out.push(tens[Math.floor(n / 10)] + (n % 10 ? '-' + ones[n % 10] : ''));
        else if (n > 0) out.push(ones[n]);
        return out.join(' ');
    };
    const cents = Math.round(amount * 100);
    let dollars = Math.floor(cents / 100);
    const parts = [];
    for (const [size, name] of [[1e9, 'billion'], [1e6, 'million'], [1e3, 'thousand']]) {
        if (dollars >= size) { parts.push(under1000(Math.floor(dollars / size)) + ' ' + name); dollars %= size; }
    }
    if (dollars) parts.push(under1000(dollars));
    let words = parts.join(' ') || 'zero';
    words = words.charAt(0).toUpperCase() + words.slice(1);
    return `${words} and ${String(cents % 100).padStart(2, '0')}/100`;
}

/**
 * Expenses — record a receipt that's already been paid.
 * DR Expense Account, CR the bank / credit-card account it was paid from.
 *
 * This is where most scanned receipts belong: a bill is money you still
 * owe, a sales receipt is money you took in — a paid receipt is neither.
 * One form, one save, scan attached as evidence.
 */
/**
 * bsq (Canada): the "HST included" box on Expenses and Credit Card Charges.
 * Shown only when Settings > Tax on Purchases is recoverable. The 13%
 * button works out the HST inside a tax-included total: total x 13 / 113.
 */
/** bsq: the HST rate (percent) a new purchase document starts at — the
 * company's default tax rate when HST on purchases is claimed back. */
async function bsqPurchaseHstPercent() {
    try {
        const s = await API.get('/settings');
        return s.purchase_tax_recoverable === 'true' ? (parseFloat(s.default_tax_rate || '0') || 0) : 0;
    } catch (e) { return 0; }
}

const HstField = {
    RATE: 13,
    async enabled() {
        try {
            const s = await API.get('/settings');
            return (s && s.purchase_tax_recoverable) === 'true';
        } catch (e) { return false; }
    },
    html(on) {
        if (!on) return '';
        return `<div class="form-group"><label>HST included</label>
            <div style="display:flex; gap:6px; align-items:center;">
                <input name="tax_amount" type="number" step="0.01" min="0" placeholder="0.00"
                    title="The HST shown on the receipt. It is part of the amount, and is claimed back as an input tax credit.">
                <button type="button" class="btn btn-sm btn-secondary" onclick="HstField.fill(this.form)"
                    title="Work out ${HstField.RATE}% HST included in the amount">${HstField.RATE}%</button>
            </div></div>`;
    },
    fill(form) {
        if (form.querySelector && form.querySelector('.split-lines')) {
            delete form.tax_amount.dataset.manual;
            SplitPurchase.recalc(form);
            return;
        }
        const total = parseFloat(form.amount.value);
        if (!(total > 0) || !form.tax_amount) return;
        form.tax_amount.value = (Math.round(total * HstField.RATE / (100 + HstField.RATE) * 100) / 100).toFixed(2);
        if (typeof SplitPurchase !== 'undefined') SplitPurchase.recalc(form);
    },
    value(form) {
        return form.tax_amount && form.tax_amount.value ? parseFloat(form.tax_amount.value) : 0;
    },
};

/**
 * bsq: the split lines on the purchase forms (Expenses: cheque, debit,
 * cash, e-transfer; Credit Card Charges): each line has a type of expense
 * (account), the customer or job it is for, a description and its amount
 * before HST. One HST amount covers the receipt. The lines plus HST must
 * add up to the amount paid; the summary under the table says by how much
 * they don't yet.
 */
const SplitPurchase = {
    _acctOpts: '',
    tableHtml(expenseAccts, firstAccountId) {
        SplitPurchase._acctOpts = PurchaseAccounts.options(expenseAccts);
        return `<h3 style="margin:12px 0 8px;font-size:14px;">Expenses</h3>
            <div class="table-container table-container--scroll"><table class="line-items-table split-lines-table">
                <thead><tr><th scope="col" title="The type of expense">Account</th><th scope="col" title="HST charged on this line (tax code H, 13%)">Tax</th><th scope="col" class="col-amount" title="Before HST">Amount</th><th scope="col">Memo</th><th scope="col">${T('Customer')}:${T('Job')}</th>
                    <th scope="col" title="Billable to the customer">Billable</th><th scope="col"></th></tr></thead>
                <tbody class="split-lines">${SplitPurchase.rowHtml(firstAccountId)}</tbody>
            </table></div>
            <button type="button" class="btn btn-sm btn-secondary" style="margin-top:8px;" onclick="SplitPurchase.addRow(this.form)">+ Add line</button>
            <div class="split-summary" style="margin-top:8px; font-size:13px;"></div>`;
    },
    rowHtml(accountId) {
        const opts = SplitPurchase._acctOpts.replace(`value="${accountId}"`, `value="${accountId}" selected`);
        return `<tr>
            <td><select class="sp-acct" aria-label="Type of expense"><option value="">Choose...</option>${opts}</select></td>
            <td style="text-align:center;"><input type="checkbox" class="sp-tax" title="HST charged on this line" aria-label="HST on this line" checked onchange="SplitPurchase.recalc(this.form)"></td>
            <td><input class="sp-amt" type="number" step="0.01" aria-label="Amount before HST" oninput="SplitPurchase.recalc(this.form)"></td>
            <td><input class="sp-memo" aria-label="Description"></td>
            <td><select class="sp-cj" aria-label="${T('Customer')}:${T('Job')}">${CustomerJob.options(null)}</select></td>
            <td style="text-align:center;"><input type="checkbox" class="sp-bill" title="Billable to the customer"></td>
            <td style="white-space:nowrap;">
                <button type="button" class="btn btn-sm btn-secondary" title="Put what is left to assign on this line" onclick="SplitPurchase.rest(this)">Rest</button>
                <button type="button" class="btn btn-sm btn-secondary" title="Remove this line" aria-label="Remove line" onclick="SplitPurchase.removeRow(this)">&times;</button>
            </td></tr>`;
    },
    addRow(form) {
        form.querySelector('.split-lines').insertAdjacentHTML('beforeend', SplitPurchase.rowHtml(''));
        SplitPurchase.recalc(form);
    },
    // bsq: an edit draws the saved lines. Only the HST total is stored, so
    // every line is ticked when there was HST. A line already billed on an
    // invoice keeps its account, customer and amount.
    fillRows(form, lines, taxed) {
        const body = form.querySelector('.split-lines');
        body.innerHTML = '';
        (lines || []).forEach(l => {
            body.insertAdjacentHTML('beforeend', SplitPurchase.rowHtml(String(l.account_id || '')));
            const row = body.lastElementChild;
            row.querySelector('.sp-tax').checked = !!taxed;
            row.querySelector('.sp-amt').value = Number(l.amount).toFixed(2);
            row.querySelector('.sp-memo').value = l.memo || '';
            const cj = row.querySelector('.sp-cj');
            if (l.job_id) {
                if (![...cj.options].some(o => o.value === `j:${l.job_id}`)) {
                    cj.insertAdjacentHTML('beforeend', `<option value="j:${l.job_id}">${escapeHtml(l.customer_job || `${T('Job')} #${l.job_id}`)}</option>`);
                }
                cj.value = `j:${l.job_id}`;
            }
            row.querySelector('.sp-bill').checked = !!l.is_billable;
            if (l.billed) {
                ['.sp-acct', '.sp-amt', '.sp-cj', '.sp-bill'].forEach(sel => { row.querySelector(sel).disabled = true; });
                row.title = 'Already billed on an invoice';
                row.querySelector('.sp-memo').insertAdjacentHTML('afterend', '<span class="badge" style="font-size:9px">billed</span>');
                row.querySelectorAll('button').forEach(b => { b.disabled = true; });
            }
        });
        if (!body.rows.length) body.insertAdjacentHTML('beforeend', SplitPurchase.rowHtml(''));
    },
    removeRow(btn) {
        const form = btn.form, body = btn.closest('tbody');
        if (body.rows.length > 1) btn.closest('tr').remove();
        SplitPurchase.recalc(form);
    },
    cents(n) { return Math.round((Number(n) || 0) * 100) / 100; },
    totals(form) {
        let lines = 0, taxed = 0;
        form.querySelectorAll('.split-lines tr').forEach(row => {
            const v = parseFloat(row.querySelector('.sp-amt').value) || 0;
            lines += v;
            if (row.querySelector('.sp-tax') && row.querySelector('.sp-tax').checked) taxed += v;
        });
        lines = SplitPurchase.cents(lines);
        const hst = SplitPurchase.cents(HstField.value(form));
        const paid = SplitPurchase.cents(parseFloat(form.amount.value) || 0);
        return { lines, taxed: SplitPurchase.cents(taxed), hst, paid, left: SplitPurchase.cents(paid - hst - lines) };
    },
    // As in QuickBooks: the HST is 13% of the ticked lines and the amount
    // paid is the lines plus HST, until either is typed in by hand.
    autofill(form) {
        let t = SplitPurchase.totals(form);
        const hstBox = form.tax_amount;
        if (hstBox && !hstBox.dataset.manual) {
            hstBox.value = t.taxed ? (Math.round(t.taxed * HstField.RATE) / 100).toFixed(2) : '';
        }
        t = SplitPurchase.totals(form);
        if (!form.amount.dataset.manual && t.lines) {
            form.amount.value = SplitPurchase.cents(t.lines + t.hst).toFixed(2);
        }
    },
    // a box typed in by hand keeps its value (cleared: back to automatic)
    wire(form) {
        if (!form) return;
        const mark = el => { if (!el) return; el.addEventListener('input', () => {
            if (el.value === '') delete el.dataset.manual; else el.dataset.manual = '1';
            SplitPurchase.recalc(form);
        }); };
        mark(form.amount);
        mark(form.tax_amount);
        SplitPurchase.recalc(form);
    },
    rest(btn) {
        const form = btn.form, amt = btn.closest('tr').querySelector('.sp-amt');
        const t = SplitPurchase.totals(form);
        amt.value = SplitPurchase.cents((parseFloat(amt.value) || 0) + t.left).toFixed(2);
        SplitPurchase.recalc(form);
    },
    recalc(form) {
        const box = form && form.querySelector('.split-summary');
        if (!box) return;
        SplitPurchase.autofill(form);
        const t = SplitPurchase.totals(form);
        const words = form.querySelector('#cheque-words');
        if (words) words.textContent = t.paid > 0 ? chequeWords(t.paid) : '';
        const ok = t.left === 0 && t.paid > 0;
        box.innerHTML = `Expenses ${formatCurrency(t.lines)} + Total Taxes ${formatCurrency(t.hst)} = <strong>${formatCurrency(SplitPurchase.cents(t.lines + t.hst))}</strong>
            &nbsp;·&nbsp; Amount paid ${formatCurrency(t.paid)} &nbsp;·&nbsp;
            <span style="font-weight:700; color:${ok ? 'var(--text-success, #2e7d32)' : 'var(--text-danger, #c62828)'};">${ok ? 'Balanced' : `Left to assign ${formatCurrency(t.left)}`}</span>`;
    },
    // [{account_id, amount, memo, is_billable, job_id|customer_id}], or an
    // error to show
    collect(form) {
        const lines = [];
        let error = null;
        form.querySelectorAll('.split-lines tr').forEach((row, i) => {
            const amount = parseFloat(row.querySelector('.sp-amt').value) || 0;
            if (!amount) return;
            const acct = row.querySelector('.sp-acct').value;
            if (!acct && !error) error = `Line ${i + 1}: choose the type of expense.`;
            lines.push({
                account_id: acct ? parseInt(acct) : null,
                amount: amount.toFixed(2),
                memo: row.querySelector('.sp-memo').value || null,
                is_billable: !!row.querySelector('.sp-bill').checked,
                ...CustomerJob.parse(row.querySelector('.sp-cj').value),
            });
        });
        if (!error && !lines.length) error = 'Add a line: the type of expense, the customer and the amount.';
        const t = SplitPurchase.totals(form);
        if (!error && t.left !== 0) error = `The lines plus HST come to ${formatCurrency(SplitPurchase.cents(t.lines + t.hst))}, but the amount paid is ${formatCurrency(t.paid)}. Left to assign: ${formatCurrency(t.left)}.`;
        return { lines, error };
    },
    // the detail view's lines
    detailHtml(lines) {
        if (!lines || !lines.length) return '';
        return `<div class="table-container" style="margin-top:8px;"><table><thead><tr><th scope="col">Type of expense</th><th scope="col">${T('Customer')}:${T('Job')}</th><th scope="col">Description</th><th scope="col" class="amount">Amount</th></tr></thead><tbody>
            ${lines.map(l => `<tr><td>${escapeHtml(l.account_name || '')}</td><td>${escapeHtml(l.customer_job || '')}</td><td>${escapeHtml(l.memo || '')}${l.is_billable ? ' <em>(billable)</em>' : ''}</td><td class="amount">${formatCurrency(l.amount)}</td></tr>`).join('')}
            </tbody></table></div>`;
    },
};

/**
 * bsq: Pay Payroll Liabilities. As in QuickBooks, a cheque made up of the
 * payroll items (CPP - Employee, CPP - Company, EI ..., Federal Income Tax)
 * that pays down Payroll Liabilities: the cheque's total is the sum of its
 * items, and no expense account or job is involved. The items and what is
 * owing for the period come from the processed pay runs.
 */
const PayLiabilities = {
    _vendors: [],
    _items: [],

    _monthBounds(iso) {
        // the month before the cheque's date: the usual remittance period
        const d = new Date(iso + 'T00:00:00');
        const first = new Date(d.getFullYear(), d.getMonth() - 1, 1);
        const last = new Date(d.getFullYear(), d.getMonth(), 0);
        const f = x => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
        return [f(first), f(last)];
    },

    async showForm() {
        const [vendors, accounts] = await Promise.all([API.get('/vendors?active_only=true'), API.get('/accounts')]);
        PayLiabilities._vendors = vendors;
        const paidFrom = ExpensesPage.paidFromAccounts(accounts);
        const checking = paidFrom.find(a => /checking/i.test(a.name || '')) || paidFrom[0];
        const [ps, pe] = PayLiabilities._monthBounds(todayISO());
        openModal('Pay Payroll Liabilities', `
            <form id="liability-form" onsubmit="PayLiabilities.save(event)">
                <div class="cheque-box">
                    <div class="form-grid">
                        <div class="form-group"><label>Bank account (paid from) *</label>
                            <select name="paid_from_account_id" required>${paidFrom.map(a => `<option value="${a.id}">${accountLabel(a)}</option>`).join('')}</select></div>
                        <div class="form-group"><label>No.</label>
                            <input name="reference" placeholder="Cheque number, or e-transfer"></div>
                        <div class="form-group"><label>Date *</label>
                            <input name="date" type="date" required value="${todayISO()}"></div>
                        <div class="form-group"><label>Pay to the order of *</label>
                            ${VendorQuickAdd.html(vendors, { id: 'liability-vendor' })}</div>
                        <div class="form-group"><label>Period from</label>
                            <input name="period_start" type="date" value="${ps}" onchange="PayLiabilities.load()"></div>
                        <div class="form-group"><label>Period to</label>
                            <input name="period_end" type="date" value="${pe}" onchange="PayLiabilities.load()"></div>
                        <div class="form-group full-width cheque-words-row"><span id="liability-words" aria-live="polite"></span> <span class="cheque-dollars">Dollars</span></div>
                        <div class="form-group full-width"><label>Memo</label>
                            <input name="memo" placeholder="e.g. PD7A October 2026"></div>
                    </div>
                </div>
                <h3 style="margin:12px 0 8px;font-size:14px;">Payroll Liabilities</h3>
                <div class="table-container"><table class="line-items-table">
                    <thead><tr><th scope="col">Payroll item</th><th scope="col" class="col-amount" title="What the period's pay runs accrued">For the period</th>
                        <th scope="col" class="col-amount" title="Still unpaid up to the end of the period">Owing</th><th scope="col" class="col-amount">Amount paid</th></tr></thead>
                    <tbody id="liability-lines"><tr><td colspan="4">Loading...</td></tr></tbody>
                </table></div>
                <div id="liability-total" style="margin-top:8px; font-size:13px;"></div>
                <p style="font-size:12px; color:var(--text-muted);">CPP, EI and Federal Income Tax (federal and Ontario together) go to the Receiver General, the monthly PD7A. WSIB is a separate cheque to WSIB. Leave an item at 0 to skip it.</p>
                <div class="form-actions">
                    <button type="button" class="btn btn-secondary" onclick="closeModal()">Cancel</button>
                    <button type="submit" class="btn btn-primary">Save Cheque</button>
                </div>
            </form>`, { wide: true });
        const f = document.getElementById('liability-form');
        if (checking) f.paid_from_account_id.value = checking.id;
        const rg = vendors.find(v => /receiver general/i.test(v.name || ''));
        const vs = document.getElementById('liability-vendor');
        if (rg && vs) { vs.value = rg.id; VendorQuickAdd.selected('liability-vendor'); }
        await PayLiabilities.load();
    },

    async load() {
        const f = document.getElementById('liability-form');
        if (!f || !f.period_start.value || !f.period_end.value) return;
        const body = document.getElementById('liability-lines');
        try {
            const r = await API.get(`/payroll/ca/liabilities?period_start=${f.period_start.value}&period_end=${f.period_end.value}`);
            PayLiabilities._items = r.items;
            // the Receiver General's items, then WSIB's; each starts at what is owing
            body.innerHTML = r.items.map(it => `<tr data-item="${it.item}">
                <td>${escapeHtml(it.name)}</td>
                <td class="amount">${formatCurrency(it.accrued)}</td>
                <td class="amount">${formatCurrency(it.owing)}</td>
                <td><input class="pl-amt" type="number" step="0.01" min="0" aria-label="${escapeHtml(it.name)} amount"
                    value="${it.pay_to === 'rg' && it.owing > 0 ? it.owing.toFixed(2) : ''}" oninput="PayLiabilities.recalc()"></td></tr>`).join('');
        } catch (err) { body.innerHTML = `<tr><td colspan="4">${escapeHtml(err.message)}</td></tr>`; }
        PayLiabilities.recalc();
    },

    total() {
        let t = 0;
        document.querySelectorAll('#liability-lines .pl-amt').forEach(i => { t += parseFloat(i.value) || 0; });
        return Math.round(t * 100) / 100;
    },

    recalc() {
        const t = PayLiabilities.total();
        const box = document.getElementById('liability-total');
        if (box) box.innerHTML = `Cheque total (the sum of the payroll items): <strong>${formatCurrency(t)}</strong>`;
        const words = document.getElementById('liability-words');
        if (words) words.textContent = t > 0 ? chequeWords(t) : '';
        // an item paid for more than is owing is flagged, not blocked
        document.querySelectorAll('#liability-lines tr').forEach(row => {
            const it = PayLiabilities._items.find(x => x.item === row.dataset.item);
            const v = parseFloat(row.querySelector('.pl-amt').value) || 0;
            row.querySelector('.pl-amt').style.borderColor = it && v > it.owing + 0.004 ? 'var(--text-danger, #c62828)' : '';
            row.querySelector('.pl-amt').title = it && v > it.owing + 0.004 ? 'More than is owing for this item' : '';
        });
    },

    async save(e) {
        e.preventDefault();
        const f = e.target;
        const lines = [...document.querySelectorAll('#liability-lines tr')].map(r => ({
            item: r.dataset.item, amount: (parseFloat(r.querySelector('.pl-amt').value) || 0).toFixed(2),
        })).filter(l => parseFloat(l.amount) > 0);
        if (!lines.length) { toast('Enter an amount for at least one payroll item.', 'error'); return; }
        const paidFrom = parseInt(f.paid_from_account_id.value);
        if (!(await Overdraft.confirm(paidFrom, PayLiabilities.total()))) return;
        try {
            const vendorId = await VendorQuickAdd.ensure('liability-vendor');
            await API.post('/payroll/ca/liability-cheques', {
                date: f.date.value, paid_from_account_id: paidFrom, vendor_id: vendorId,
                reference: f.reference.value || null, memo: f.memo.value || null,
                period_start: f.period_start.value || null, period_end: f.period_end.value || null, lines,
            });
            toast('Payroll liabilities paid');
            closeModal();
            App.navigate('#/expenses');
        } catch (err) { toast(err.message, 'error'); }
    },
};

const ExpensesPage = {
    _vendors: [],
    // the vendor-list choice standing for a payee with no vendor (W-101)
    PAYEE: '__payee__',
    _accounts: [],

    async render() {
        const expenses = await API.get('/expenses');
        let html = `
            <div class="page-header">
                <h2>Write Cheques &amp; Expenses</h2>
                <span>
                    <button class="btn btn-secondary" onclick="ChequeArrows.browse()">&#9664; Browse Cheques</button>
                    <button class="btn btn-secondary" title="Pay CPP, EI and income tax to the Receiver General (or WSIB) from the payroll liabilities" onclick="PayLiabilities.showForm()">Pay Payroll Liabilities</button>
                    <button class="btn btn-primary" ${App.shortcutAttrs('E', 'Write Cheque')} onclick="ExpensesPage.showForm()">+ Write Cheque</button>
                </span>
            </div>`;

        if (expenses.length === 0) {
<<<<<<< HEAD
            html += `<div class="empty-state"><p>No expenses recorded yet</p>
                <p style="font-size:12px; color:var(--gray-600);">Enter a receipt you've already paid — by card, cheque, e-transfer or cash. Scan it to fill the form.</p></div>`;
=======
            html += `<div class="empty-state"><p>No expenses recorded yet ${hint("Enter a receipt you've already paid — by card, cash, or check. Scan it to fill the form.", 'Expenses')}</p></div>`;
>>>>>>> v2.32.3
        } else {
            html += `<div class="table-container"><table>
                <thead><tr><th scope="col">Date</th><th scope="col">Cheque # / Ref</th><th scope="col">Payee</th><th scope="col">Expense Account</th><th scope="col">Paid From</th>
                <th scope="col">Status</th><th scope="col" class="amount">HST</th><th scope="col" class="amount">Amount</th><th scope="col"></th></tr></thead><tbody>`;
            for (const x of expenses) {
                const isVoid = x.status === 'void';
                html += `<tr data-status="${x.status}"${isVoid ? ' class="row--dim" style="text-decoration:line-through;"' : ''}>
                    <td>${formatDate(x.date)}</td>
                    <td>${escapeHtml(x.reference || '')}</td>
                    <td>${escapeHtml(x.payee || '')}</td>
                    <td>${ExpensesPage.accountsText(x)}</td>
                    <td>${escapeHtml(x.paid_from_account_name || '')}</td>
                    <td style="text-decoration:none;">${statusBadge(x.status)}</td>
                    <td class="amount">${x.tax_amount ? formatCurrency(x.tax_amount) : ''}</td>
                    <td class="amount">${formatCurrency(x.amount)}</td>
                    <td class="actions" style="text-decoration:none;">
                        <button class="btn btn-sm btn-secondary" onclick="ExpensesPage.showDetail(${x.id})">View</button>
<<<<<<< HEAD
                        ${isVoid || x.kind === 'payroll_liabilities' ? '' : `<button class="btn btn-sm btn-secondary" onclick="ExpensesPage.showForm(${x.id})">Edit</button>`}
=======
                        ${isVoid ? '' : `<button class="btn btn-sm btn-secondary" data-write title="Edit this expense: saving voids it and posts the new one in its place" onclick="ExpensesPage.replace(${x.id})">Edit</button>`}
>>>>>>> v2.32.3
                        ${isVoid ? '' : `<button data-destructive class="btn btn-sm btn-danger" onclick="ExpensesPage.void(${x.id})">Void</button>`}
                    </td>
                </tr>`;
            }
            html += '</tbody></table></div>';
        }
        return html;
    },

    // The account column: the one account, or how many a split spreads over.
    accountsText(x) {
        const n = (x.lines || []).length;
        return n > 1 ? `Split (${n} accounts)` : escapeHtml(x.expense_account_name || '');
    },

<<<<<<< HEAD
    async showForm(id = null) {
        const [vendors, accounts, x] = await Promise.all([
=======
    // Accounts money can leave from: the chart's active bank and credit-card
    // accounts (bank_kind), nothing else; an inactive one stays off the
    // list (#1005) unless it is the account an expense being edited was paid
    // from (`keepId`), shown and marked so the record still reads.
    paidFromAccounts(accounts, keepId) {
        return accounts.filter(a => a.bank_kind && (a.is_active !== false || String(a.id) === String(keepId)));
    },

    // Where a new expense opens (#1005): the default deposit account from
    // Settings when it is set and active, else the first active checking
    // account, else the first account on the list.
    startPaidFrom(paidFrom, settings) {
        const d = (typeof DepositAccounts !== 'undefined') ? DepositAccounts.startId(paidFrom, settings) : '';
        return paidFrom.find(a => String(a.id) === d)
            || paidFrom.find(a => /checking/i.test(a.name || ''))
            || paidFrom[0];
    },

    async showForm(keepPaidFromId) {
        const [vendors, accounts] = await Promise.all([
>>>>>>> v2.32.3
            API.get('/vendors?active_only=true'),
            API.get('/accounts'),
            id ? API.get(`/expenses/${id}`) : Promise.resolve(null),
        ]);
        if (x && x.status === 'void') { toast('A void cheque can\'t be changed. Enter it again instead.', 'error'); return; }
        if (x && x.vendor_id && !vendors.some(v => v.id === x.vendor_id)) vendors.push({ id: x.vendor_id, name: x.payee });
        ExpensesPage._vendors = vendors;
        ExpensesPage._accounts = accounts;
<<<<<<< HEAD
        const classGroup = await classFormGroupHtml(x ? x.class_id : undefined);
        // bsq: the type of expense and the customer go on each line
        await CustomerJob.load();
        // Expense and cost-of-goods accounts: materials are bought against
        // 5100 Materials Cost as often as against an expense (W-L18).
        const expenseAccts = PurchaseAccounts.filter(accounts);
        const paidFrom = ExpensesPage.paidFromAccounts(accounts);
        const hstOn = await HstField.enabled();
        ExpensesPage._hstOn = hstOn;
        const acctOpt = a => `<option value="${a.id}">${accountLabel(a)}</option>`;
        const checking = paidFrom.find(a => /checking/i.test(a.name || '')) || paidFrom[0];

        openModal(x ? `Edit Cheque ${escapeHtml(x.reference || '')}`.trim() : 'Write Cheque (or debit, cash, e-transfer)', `
            <form id="expense-form" onsubmit="ExpensesPage.save(event, ${x ? x.id : 'null'})">
                ${x ? '' : ScanHelper.scanRowHtml()}
                <div class="cheque-box">
                    <div class="form-grid">
                        <div class="form-group"><label>Bank account (paid from) *</label>
                            <select name="paid_from_account_id" required>${paidFrom.map(acctOpt).join('')}</select></div>
                        <div class="form-group"><label>No.</label>
                            <input name="reference" placeholder="Cheque number, or debit, cash, e-transfer"></div>
                        <div class="form-group"><label>Date *</label>
                            <input name="date" type="date" required value="${todayISO()}"></div>
                        <div class="form-group"><label>Pay to the order of *</label>
                            ${VendorQuickAdd.html(vendors, { id: 'expense-vendor', onchange: 'ExpensesPage.vendorSelected(this.value)' })}</div>
                        <div class="form-group"><label>$ Amount (with HST) *</label>
                            <input name="amount" type="number" step="0.01" min="0.01" required title="Filled in from the lines and HST; type over it to enter the total from the cheque or receipt"></div>
                        <div class="form-group full-width cheque-words-row"><span id="cheque-words" aria-live="polite"></span> <span class="cheque-dollars">Dollars</span></div>
                        <div class="form-group"><label>Address</label>
                            <div id="expense-vendor-address" aria-label="Payee address" class="cheque-address"></div></div>
                        <div class="form-group"><label>Memo</label>
                            <textarea name="memo" rows="1"></textarea></div>
                        ${classGroup}${Nonprofit.functionFormGroupHtml()}
                    </div>
                </div>
                ${SplitPurchase.tableHtml(expenseAccts, '')}
                <div class="form-grid" style="margin-top:8px;">${HstField.html(hstOn).replace('<label>HST included</label>', '<label>Total Taxes (HST)</label>')}</div>
=======
        const classGroup = await classFormGroupHtml();
        const jobGroup = await jobFormGroupHtml(null);
        try { ExpensesPage._jobs = await API.get('/jobs'); } catch (e) { ExpensesPage._jobs = []; }
        await CostCodes.load();
        await CostTypes.load();
        await Nonprofit.loadFunds();
        // Expense and cost-of-goods accounts: materials are bought against
        // 5100 Materials Cost as often as against an expense (W-L18).
        const expenseAccts = PurchaseAccounts.withBalanceSheet(accounts);  // and the balance-sheet accounts (#766)
        ExpensesPage._expenseAccounts = expenseAccts;
        const paidFrom = ExpensesPage.paidFromAccounts(accounts, keepPaidFromId);
        const acctOpt = a => `<option value="${a.id}">${accountLabel(a)}${a.is_active === false ? ' (inactive)' : ''}</option>`;
        const checking = ExpensesPage.startPaidFrom(paidFrom, App.settings);
        PendingFiles.reset();  // files attached before the first save (#796)

        openModal('Enter Expense', `
            <form id="expense-form" data-skip-to="#expense-lines" data-skip-text="Skip to the lines" onsubmit="ExpensesPage.save(event)">
                ${ScanHelper.scanRowHtml()}
                <div class="form-grid">
                    <div class="form-group"><label>Vendor *</label>
                        ${VendorQuickAdd.html(vendors, { id: 'expense-vendor', onchange: 'ExpensesPage.vendorSelected(this.value)' })}</div>
                    <div class="form-group"><label>Date *</label>
                        <input name="date" type="date" required value="${todayISO()}"></div>
                    <div class="form-group"><label>Paid From *</label>
                        <select name="paid_from_account_id" required>${paidFrom.map(acctOpt).join('')}</select></div>
                    <div class="form-group"><label title="What left the account; the lines below add up to it">Amount Paid *</label>
                        <input name="amount" class="money" type="number" step="0.01" min="0.01" required oninput="ExpensesPage.amountChanged()"></div>
                    <div class="form-group"><label>Reference</label>
                        <input name="reference" placeholder="Receipt / check #"></div>
                    ${classGroup}${jobGroup}
                    <div class="form-group full-width"><label>Memo</label>
                        <textarea name="memo"></textarea></div>
                </div>
                <h3 style="margin:12px 0 8px;font-size:14px;">Lines</h3>
                <div class="table-container table-container--scroll"><table class="line-items-table expense-lines-table">
                    <thead><tr><th scope="col" title="Where the line is recorded">Account *</th><th scope="col">Memo</th>${ExpensesPage.jobHeadHtml()}${CostCodes.headHtml()}${CostTypes.headHtml()}${Nonprofit.headHtml()}<th scope="col" title="${Terms.text("Billable to the job's customer")}">Bill?</th><th scope="col" class="col-amount">Amount</th><th scope="col"></th></tr></thead>
                    <tbody id="expense-lines">${ExpensesPage.lineHtml()}</tbody>
                </table></div>
                <button type="button" class="btn btn-sm btn-secondary" style="margin-top:8px;" onclick="ExpensesPage.addLine()">+ Add Line</button>
                <div class="invoice-totals">
                    <div class="total-row"><span class="label">Lines</span><span class="value" id="expense-lines-total">$0.00</span></div>
                    <div class="total-row grand-total"><span class="label">Amount Paid</span><span class="value" id="expense-paid-total">$0.00</span></div>
                    <div class="total-row"><span class="label">Left to assign</span><span class="value" id="expense-left">$0.00</span></div>
                </div>
                ${PendingFiles.stripHtml()}
>>>>>>> v2.32.3
                <div class="form-actions">
                    <button type="button" class="btn btn-secondary" onclick="ScanHelper.discard(); closeModal()">Cancel</button>
                    <button type="submit" class="btn btn-primary">${x ? 'Save Changes' : 'Save Expense'}</button>
                </div>
<<<<<<< HEAD
            </form>`, { wide: true });
=======
            </form>`, { wide: true, onClose: () => PendingFiles.discard() });
>>>>>>> v2.32.3
        const pf = document.querySelector('#expense-form [name="paid_from_account_id"]');
        if (pf && checking) pf.value = checking.id;
        const ef = document.getElementById('expense-form');
        ExpensesPage._editing = null;
        if (x) {
            // the saved cheque: its own total and HST stay unless retyped
            if (pf && x.paid_from_account_id) pf.value = x.paid_from_account_id;
            ef.date.value = x.date;
            ef.reference.value = x.reference || '';
            ef.memo.value = x.memo || '';
            const vs = document.getElementById('expense-vendor');
            if (vs && x.vendor_id) { vs.value = x.vendor_id; VendorQuickAdd.selected('expense-vendor'); ExpensesPage.vendorSelected(x.vendor_id); }
            else if (x.payee) {
                // a cheque saved with a payee name only (an import): its
                // vendor by that name, or a new one made when it is saved
                const m = VendorQuickAdd.prefill('expense-vendor', x.payee, vendors);
                if (m) ExpensesPage.vendorSelected(m.id);
            }
            ExpensesPage._editing = { amount: Number(x.amount) || 0, paidFrom: x.paid_from_account_id };
            ef.amount.value = Number(x.amount).toFixed(2);
            ef.amount.dataset.manual = '1';
            if (ef.tax_amount) { ef.tax_amount.value = x.tax_amount ? Number(x.tax_amount).toFixed(2) : ''; ef.tax_amount.dataset.manual = '1'; }
            SplitPurchase.fillRows(ef, x.lines, x.tax_amount > 0);
        }
        SplitPurchase.wire(ef);
        if (!x) ScanHelper.wire(ExpensesPage._applyScan, ExpensesPage._applyScanField, ExpensesPage._scanFieldTarget);
    },

    // Edit from a report line (#689): the form filled in with the expense;
    // Save voids it and posts the new one in its place.
    async replace(id) {
        const x = await API.get(`/expenses/${id}`);
        if (x.status === 'void') { toast('This expense is void; there is nothing to change.', 'error'); return; }
        await ExpensesPage.showForm(x.paid_from_account_id);  // its own account stays on the list even if inactive (#1005)
        const form = $('#expense-form');
        if (!form) return;
        Replace.set(form, 'date', x.date);
        Replace.set(form, 'paid_from_account_id', x.paid_from_account_id);
        Replace.set(form, 'amount', Number(x.amount).toFixed(2));
        Replace.set(form, 'reference', x.reference || '');
        Replace.set(form, 'memo', x.memo || '');
        Replace.set(form, 'class_id', x.class_id || '');
        Replace.set(form, 'job_id', x.job_id || '');
        // the payee carries over (W-101): an expense with a payee and no
        // vendor (one that came in over the API) replaces as one, its
        // payee standing in the vendor list as its own choice
        form.dataset.replacePayee = x.payee || '';
        form.dataset.replaceVendor = x.vendor_id ? String(x.vendor_id) : '';
        const vendor = document.getElementById('expense-vendor');
        if (vendor && x.vendor_id) vendor.value = String(x.vendor_id);
        else if (vendor && x.payee) {
            const after = vendor.querySelector(`option[value="${VendorQuickAdd.NEW}"]`) || vendor.options[0];
            after.insertAdjacentHTML('afterend', `<option value="${ExpensesPage.PAYEE}">${escapeHtml(x.payee)} (payee, no vendor)</option>`);
            vendor.value = ExpensesPage.PAYEE;
        }
        $('#expense-lines').innerHTML = '';
        // Keep every saved line's account in the picker, even one outside the
        // active Expense/COGS list (a bank, liability or equity split such as
        // mortgage principal or escrow, or an account since made inactive),
        // so Void and Replace preselects it (#745).
        ExpensesPage._expenseAccounts = PurchaseAccounts.withBalanceSheet(
            ExpensesPage._accounts, ...(x.lines || []).map(l => l.account_id));
        (x.lines || []).forEach(l => ExpensesPage.addLine(l));
        if (!(x.lines || []).length) ExpensesPage.addLine();
        ExpensesPage.recalc();
        Replace.mark(form, 'expense', id);
    },

    vendorSelected(vendorId) {
        if (!vendorId || vendorId === VendorQuickAdd.NEW) return;
        const vendor = ExpensesPage._vendors.find(v => v.id == vendorId);
<<<<<<< HEAD
        const sel = document.querySelector('#expense-form .split-lines .sp-acct');
        if (vendor && vendor.default_expense_account_id && sel && !sel.value) {
=======
        // the vendor's usual account goes on a line still waiting for one
        const sel = Array.from(document.querySelectorAll('#expense-lines .line-account')).find(a => !a.value);
        if (vendor && vendor.default_expense_account_id && sel) {
>>>>>>> v2.32.3
            sel.value = vendor.default_expense_account_id;
        }
        const box = document.getElementById('expense-vendor-address');
        if (box) {
            const v = vendor || {};
            const cityLine = ([v.city, v.state].filter(Boolean).join(', ') + (v.zip ? '  ' + v.zip : '')).trim();
            box.textContent = [v.address1, v.address2, cityLine].filter(Boolean).join('\n');
        }
    },

    jobHeadHtml() { return (ExpensesPage._jobs || []).length ? `<th scope="col">${T('Job')}</th>` : ''; },

    // One line of the expense: where it is recorded, its words, its job,
    // cost code, cost type, function and class, and its share.
    lineHtml(line = null) {
        const l = line || {};
        const acctOpts = PurchaseAccounts.options(ExpensesPage._expenseAccounts, l.account_id);
        const jobs = ExpensesPage._jobs || [];
        const jobCell = jobs.length
            ? `<td><select class="line-job"><option value="">Same as header</option>${jobs.map(j => `<option value="${j.id}"${l.job_id === j.id ? ' selected' : ''}>${escapeHtml(j.full_name || j.name)}</option>`).join('')}</select></td>`
            : '';
        return `<tr>
                <td>${AccountQuickAdd.picker(`<select class="line-account" required><option value="">Choose...</option>${acctOpts}</select>`, 'expense')}</td>
                <td><input class="line-desc" value="${escapeHtml(l.description || '')}"></td>
                ${jobCell}${CostCodes.cellHtml('line-cost-code', l.cost_code_id)}${CostTypes.cellHtml('line-cost-type', l.cost_type)}${ExpensesPage.fundCellsHtml(l)}
                <td style="text-align:center;"><input type="checkbox" class="line-billable" title="Billable"${l.is_billable ? ' checked' : ''}></td>
                <td class="col-amount"><input class="line-amt money" type="number" step="0.01" min="0.01" value="${l.amount ? Number(l.amount).toFixed(2) : ''}" oninput="ExpensesPage.recalc()"></td>
                <td><button type="button" class="btn btn-sm btn-secondary line-remove" aria-label="Remove line" title="Remove this line" onclick="ExpensesPage.removeLine(this)">&times;</button></td>
            </tr>`;
    },

    // The class and function cells of a line (cellHtml's, without its
    // allocation-rule Split button: an expense line has no split-by-rule).
    fundCellsHtml(l) {
        return Nonprofit.classCellHtml('line-function', l.class_id) + (Nonprofit.enabled()
            ? `<td><select class="line-function">${Nonprofit.optionsHtml(l.function, '—')}</select></td>` : '');
    },

    rows() { return Array.from(document.querySelectorAll('#expense-lines tr')); },

    addLine(line = null) {
        $('#expense-lines').insertAdjacentHTML('beforeend', ExpensesPage.lineHtml(line));
        ExpensesPage.recalc();
    },

    removeLine(btn) {
        // the shared Remove line: names follow, and the keyboard stays on the
        // form. The last line goes like any other; a save with none is asked
        // about.
        if (LineOrder.removeLine(btn, () => ExpensesPage.recalc())) return;
        ExpensesPage.recalc();
    },

    // With one line the form is today's: the line takes the amount paid.
    // From the second line on, the shares are typed and must add up to it.
    amountChanged() {
        const rows = ExpensesPage.rows();
        const form = $('#expense-form');
        if (rows.length === 1 && form) {
            rows[0].querySelector('.line-amt').value = form.amount.value;
        }
        ExpensesPage.recalc();
    },

    // Running total of the lines against the amount paid; returns the cents
    // still to assign.
    recalc() {
        const form = $('#expense-form');
        const rows = ExpensesPage.rows();
        const paid = PurchaseLines.cents(parseFloat(form && form.amount.value) || 0);
        const lines = PurchaseLines.cents(rows.reduce((sum, r) => sum + (parseFloat(r.querySelector('.line-amt').value) || 0), 0));
        const left = PurchaseLines.cents(paid - lines);
        $('#expense-lines-total').textContent = formatCurrency(lines);
        $('#expense-paid-total').textContent = formatCurrency(paid);
        const leftEl = $('#expense-left');
        leftEl.textContent = formatCurrency(left);
        leftEl.style.color = left === 0 ? '' : 'var(--text-danger)';
        return left;
    },

    // Where each canvas field lands — the canvas outlines these inputs in
    // the field's color so the form doubles as the legend.
    _scanFieldTarget(fieldKey) {
        const form = $('#expense-form');
        if (!form) return null;
        if (fieldKey === 'date') return form.querySelector('[name="date"]');
        if (fieldKey === 'merchant') return VendorQuickAdd.nameInput('expense-vendor') || form.querySelector('#expense-vendor');
        if (fieldKey === 'total') return form.querySelector('[name="amount"]');
        if (fieldKey === 'tax' && form.querySelector('[name="tax_amount"]')) return form.querySelector('[name="tax_amount"]');
        if (fieldKey === 'subtotal' || fieldKey === 'tax') return form.querySelector('[name="memo"]');
        if (fieldKey === 'reference') return form.querySelector('[name="reference"]');
        return null;
    },

    _noteLine(form, label, value) {
        const memo = form.querySelector('[name="memo"]');
        if (!memo) return;
        const re = new RegExp(`^${label}:`);
        const kept = memo.value.split('\n').filter(l => !re.test(l)).join('\n').replace(/\s*$/, '');
        memo.value = (kept ? kept + '\n' : '') + `${label}: $${value}`;
    },

    // Box-to-fix canvas: apply one re-read field. Returns {error} when the
    // value can't land, otherwise nothing.
    _applyScanField(fieldKey, value) {
        const form = $('#expense-form');
        if (!form) return;
        if (fieldKey === 'date') {
            form.querySelector('[name="date"]').value = value;
        } else if (fieldKey === 'merchant') {
            VendorQuickAdd.prefill('expense-vendor', value, ExpensesPage._vendors);
        } else if (fieldKey === 'total') {
            // The receipt total is what left the account — tax included.
            form.querySelector('[name="amount"]').value = parseFloat(value).toFixed(2);
            ExpensesPage.amountChanged();
        } else if (fieldKey === 'reference') {
            const ref = form.querySelector('[name="reference"]');
            if (ref) ref.value = value;
        } else if (fieldKey === 'subtotal') {
            ExpensesPage._noteLine(form, 'Subtotal', value);
        } else if (fieldKey === 'tax') {
            if (form.tax_amount) { form.tax_amount.value = parseFloat(value).toFixed(2); form.tax_amount.dataset.manual = '1'; SplitPurchase.recalc(form); }
            else ExpensesPage._noteLine(form, 'Tax', value);
        }
    },

    _applyScan(result) {
        const form = $('#expense-form');
        if (!form) return;
        if (result.date) form.querySelector('[name="date"]').value = result.date;
        const ref = form.querySelector('[name="reference"]');
        if (result.reference && ref && !ref.value) ref.value = result.reference;

        const merchant = result.merchant && result.merchant.value;
        if (merchant) {
            const match = VendorQuickAdd.prefill('expense-vendor', merchant, ExpensesPage._vendors);
            if (match) {
                ExpensesPage.vendorSelected(match.id);
            } else {
                const statusEl = $('#scan-status');
                if (statusEl) {
                    statusEl.textContent = `Detected: ${merchant} — new vendor; it's added when you save (or pick one from the list).`;
                }
            }
        }

        const total = parseFloat(result.total || '0');
<<<<<<< HEAD
        if (total > 0) { form.amount.value = total.toFixed(2); form.amount.dataset.manual = '1'; }
        if (result.tax_detected && result.tax) {
            if (form.tax_amount) { form.tax_amount.value = parseFloat(result.tax).toFixed(2); form.tax_amount.dataset.manual = "1"; }
            else ExpensesPage._noteLine(form, 'Tax', result.tax);
        }
        SplitPurchase.recalc(form);
=======
        if (total > 0) {
            form.querySelector('[name="amount"]').value = total.toFixed(2);
            ExpensesPage.amountChanged();  // the scan fills the first line
        }
        if (result.tax_detected && result.tax) ExpensesPage._noteLine(form, 'Tax', result.tax);
>>>>>>> v2.32.3
    },

    async save(e, id = null) {
        e.preventDefault();
        const form = e.target;
        const paidFrom = parseInt(form.paid_from_account_id.value);
<<<<<<< HEAD
        // an edit only takes out the difference from what the cheque was
        const was = id && ExpensesPage._editing && ExpensesPage._editing.paidFrom === paidFrom ? ExpensesPage._editing.amount : 0;
        if (!(await Overdraft.confirm(paidFrom, (parseFloat(form.amount.value) || 0) - was))) return;
        if (!(await ClassWarn.ok(form))) return;
        const split = SplitPurchase.collect(form);
        if (split.error) { toast(split.error, 'error'); return; }
        try {
            const vendorId = await VendorQuickAdd.ensure('expense-vendor');
            const result = await API[id ? 'put' : 'post'](id ? `/expenses/${id}` : '/expenses', {
                date: form.date.value,
                vendor_id: vendorId,
                paid_from_account_id: paidFrom,
                amount: parseFloat(form.amount.value),
                tax_amount: HstField.value(form),
                reference: form.reference.value || null,
                memo: form.memo.value || null,
                class_id: classIdFromForm(form),
                ...Nonprofit.formPayload(form),
                lines: split.lines,
            });
            if (!id) await ScanHelper.attachAfterSave('expense', result.id);
            toast(id ? 'Cheque updated' : 'Expense recorded');
=======
        // a lone line takes the amount paid, as an amount typed a moment ago
        // has had no change event yet
        if (ExpensesPage.rows().length === 1) ExpensesPage.amountChanged();
        const lines = [];
        let missing = null;
        ExpensesPage.rows().forEach((row, i) => {
            const acct = row.querySelector('.line-account');
            if (!missing && !acct.value) missing = { n: i + 1, sel: acct };
            const job = row.querySelector('.line-job');
            lines.push({
                account_id: acct.value ? parseInt(acct.value) : null,
                amount: parseFloat(row.querySelector('.line-amt').value) || 0,
                description: row.querySelector('.line-desc').value || null,
                job_id: job && job.value ? parseInt(job.value) : null,
                cost_code_id: CostCodes.fromRow(row, 'line-cost-code'),
                cost_type: CostTypes.fromRow(row, 'line-cost-type'),
                class_id: Nonprofit.fundFromRow(row, 'line-function'),
                ...Nonprofit.linePayload(row, 'line-function'),
                is_billable: !!row.querySelector('.line-billable')?.checked,
            });
        });
        if (!ZeroTotal.ask('Expense', lines.reduce((sum, l) => sum + l.amount, 0))) return;
        if (missing) {
            toast(`Choose an account for line ${missing.n}: where should it be recorded?`, 'error');
            missing.sel.focus();
            return;
        }
        if (lines.some(l => !(l.amount > 0))) {
            toast('Every line needs an amount above 0.00; remove a line that is not used.', 'error');
            return;
        }
        const left = ExpensesPage.recalc();
        if (left !== 0) {
            toast(`The lines must add up to the amount paid: ${formatCurrency(Math.abs(left))} ${left > 0 ? 'left to assign' : 'over'}.`, 'error');
            return;
        }
        if (!(await Overdraft.confirm(paidFrom, parseFloat(form.amount.value) || 0))) return;
        if (!(await TxnWarn.ok(form))) return;
        if (!(await ClassWarn.ok(form, { rows: '#expense-lines tr', cls: 'line-function' }))) return;
        try {
            const vendorSel = document.getElementById('expense-vendor');
            const payeeOnly = !!vendorSel && vendorSel.value === ExpensesPage.PAYEE;
            const vendorId = payeeOnly ? null : await VendorQuickAdd.ensure('expense-vendor');
            // a replacement keeps the payee while its vendor is the one it had
            const payee = form.dataset.replacePayee
                && (payeeOnly || String(vendorId) === form.dataset.replaceVendor)
                ? form.dataset.replacePayee : null;
            const body = {
                date: form.date.value,
                vendor_id: vendorId,
                payee,
                paid_from_account_id: paidFrom,
                amount: parseFloat(form.amount.value),
                lines,
                reference: form.reference.value || null,
                memo: form.memo.value || null,
                class_id: classIdFromForm(form),
                job_id: jobIdFromForm(form),
                pending_attachments: PendingFiles.ids(),
            };
            // a check number the bank account already has (#481)
            const result = await CheckNumberWarn.send(
                q => API.post('/expenses' + (typeof Replace === 'undefined' ? '' : Replace.suffix(form)), body, q ? { query: q } : undefined), form.reference);
            if (!result) return;
            PendingFiles.saved();
            await ScanHelper.attachAfterSave('expense', result.id);
            if ((typeof Replace !== 'undefined' && Replace.replacing(form))) toastPosted(`Expense voided and replaced by expense #${result.id}`);
            else toastPosted('Expense recorded');
>>>>>>> v2.32.3
            closeModal();
            App.navigate('#/expenses');
        } catch (err) { toast(err.message, 'error'); }
    },

    /** Wrong account, wrong amount? Void posts the mirror-image entry
     *  (the original stays in the ledger) — then enter it again. */
    async void(id) {
        if (!confirm('Void this expense? A reversing entry will be posted; enter it again to correct it.')) return;
        try {
            await API.post(`/expenses/${id}/void`);
            toast('Expense voided');
            closeModal();
            App.navigate('#/expenses');
        } catch (err) { toast(err.message, 'error'); }
    },

    async showDetail(id) {
        const x = await API.get(`/expenses/${id}`);
        const isVoid = x.status === 'void';
        openModal(`Expense — ${escapeHtml(x.payee || '')}${isVoid ? ' (VOID)' : ''}`, `
            <div style="font-size:13px; line-height:1.7;">
                <strong>Date:</strong> ${formatDate(x.date)}<br>
                ${x.reference ? `<strong>Cheque # / Ref:</strong> ${escapeHtml(x.reference)}<br>` : ''}
                <strong>Payee:</strong> ${escapeHtml(x.payee || '')}<br>
                ${(x.lines || []).length > 1
                    ? `<table class="line-items-table" style="margin:4px 0;"><thead><tr><th scope="col">Account</th><th scope="col">Memo</th><th scope="col" class="amount">Amount</th></tr></thead><tbody>${x.lines.map(l => `<tr><td>${escapeHtml(l.account_name || '')}</td><td>${escapeHtml(l.description || '')}</td><td class="amount">${formatCurrency(l.amount)}</td></tr>`).join('')}</tbody></table>`
                    : `<strong>Expense Account:</strong> ${escapeHtml(x.expense_account_name || '')}<br>`}
                <strong>Paid From:</strong> ${escapeHtml(x.paid_from_account_name || '')}<br>
                ${x.tax_amount ? `<strong>Before HST:</strong> ${formatCurrency(x.amount - x.tax_amount)}<br>
                <strong>HST (input tax credit):</strong> ${formatCurrency(x.tax_amount)}<br>` : ''}
                <strong>Amount paid:</strong> ${formatCurrency(x.amount)}<br>
                ${x.memo ? `<strong>Memo:</strong> ${escapeHtml(x.memo).replace(/\n/g, '<br>')}<br>` : ''}
<<<<<<< HEAD
                ${SplitPurchase.detailHtml(x.lines)}
=======
                ${typeof Replace === 'undefined' ? '' : Replace.links(x, 'expense', n => `#/expenses/${n}`)}
>>>>>>> v2.32.3
            </div>
            <div style="margin-top:12px; border-top:1px solid var(--gray-300); padding-top:8px;">
                <div style="font-weight:700; font-size:12px; margin-bottom:4px;">Attachments</div>
                <div id="expense-attachments-list" style="margin-bottom:8px; font-size:11px;">Loading...</div>
                <div style="display:flex; gap:6px; align-items:center;">
                    <input type="file" id="expense-attach-file" aria-label="File to attach" style="font-size:11px;">
                    <button class="btn btn-sm btn-secondary" onclick="ExpensesPage.uploadAttachment(${x.id})">Attach</button>
                </div>
            </div>
            ${typeof activityPanelHtml === 'undefined' ? '' : activityPanelHtml('expense', x.id)}
            <div class="form-actions">
                ${x.printable ? `<button type="button" class="btn btn-secondary" onclick="window.open('/api/checks/print?transaction_id=${x.id}','_blank')">Print Check</button>` : ''}
                ${isVoid ? '' : `<button data-write type="button" class="btn btn-secondary" title="Edit this expense: saving voids it and posts the new one in its place" onclick="ExpensesPage.replace(${x.id})">Edit</button>`}
                ${isVoid ? '' : `<button data-destructive type="button" class="btn btn-danger" onclick="ExpensesPage.void(${x.id})">Void</button>`}
                ${isVoid || x.kind === 'payroll_liabilities' ? '' : `<button type="button" class="btn btn-primary" onclick="ExpensesPage.showForm(${x.id})">Edit</button>`}
                <button type="button" class="btn btn-secondary" onclick="closeModal()">Close</button>
            </div>`);
        if (App.documentAddress) App.documentAddress(`#/expenses/${Number(id)}`);  // the document's own address (NEW-164)
        ExpensesPage.loadAttachments(x.id);
        await ChequeArrows.add(x.id, x.paid_from_account_id);
    },

    async loadAttachments(id) {
        const el = $('#expense-attachments-list');
        if (!el) return;
        try {
            const attachments = await API.get(`/attachments/expense/${id}`);
            if (attachments.length === 0) {
                el.innerHTML = '<span style="color:var(--text-muted);">No attachments</span>';
            } else {
                el.innerHTML = attachments.map(a =>
                    `<div style="display:flex; flex-wrap:wrap; align-items:center; gap:0 8px; padding:2px 0;">
                        ${a.missing ? `<span>${escapeHtml(a.filename)}</span>` : `<a href="/api/attachments/download/${a.id}" target="_blank">${escapeHtml(a.filename)}</a>`}
                        ${a.file_size == null ? '' : `<span style="color:var(--gray-400);">(${formatFileSize(a.file_size)})</span>`}
                        <button data-destructive aria-label="Delete attachment" class="btn btn-sm btn-danger" onclick="ExpensesPage.deleteAttachment(${a.id},${id})" style="padding:0 4px; font-size:10px;">X</button>
                        ${storedFileNote(a)}
                    </div>`
                ).join('');
            }
        } catch (e) { el.innerHTML = ''; }
    },

    async uploadAttachment(id) {
        const fileInput = $('#expense-attach-file');
        if (!fileInput?.files[0]) { toast('Select a file first', 'error'); return; }
        const formData = new FormData();
        formData.append('file', fileInput.files[0]);
        try {
            const resp = await fetch(`/api/attachments/expense/${id}`, { method: 'POST', body: formData });
            if (!resp.ok) throw new Error(await API.responseError(resp, 'Upload failed'));
            toast('Attachment uploaded');
            fileInput.value = '';
            ExpensesPage.loadAttachments(id);
        } catch (err) { toast(err.message, 'error'); }
    },

    async deleteAttachment(attachmentId, id) {
        if (!confirm('Delete this attachment?')) return;
        try {
            await API.del(`/attachments/${attachmentId}`);
            toast('Attachment deleted');
            ExpensesPage.loadAttachments(id);
        } catch (err) { toast(err.message, 'error'); }
    },
};

// bsq: previous / next through the cheques and paycheques of one bank
// account, as QuickBooks' arrows do.
const ChequeArrows = {
    async add(txnId, accountId) {
        if (!accountId) return;
        const list = await API.get(`/expenses/sequence?account_id=${accountId}`);
        const at = list.findIndex(c => c.id === txnId);
        const body = $('#modal-body');
        if (at < 0 || !body) return;
        const bar = document.createElement('div');
        bar.className = 'btn-group';
        bar.style.marginBottom = '8px';
        for (const [label, item] of [['\u25C0 Previous', list[at - 1]], ['Next \u25B6', list[at + 1]]]) {
            const b = document.createElement('button');
            b.type = 'button';
            b.className = 'btn btn-sm btn-secondary';
            b.textContent = label;
            b.disabled = !item;
            if (item) b.onclick = () => ChequeArrows.open(item, accountId).catch(err => toast(err.message, 'error'));
            bar.appendChild(b);
        }
        body.prepend(bar);
    },

    async browse() {
        try {
            const last = await API.get('/expenses/sequence/latest');
            await ChequeArrows.open(last, last.account_id);
        } catch (err) { toast(err.message, 'error'); }
    },

    async openEntry(item, accountId) {
        const x = await API.get(`/expenses/sequence/entry/${item.id}?account_id=${accountId}`);
        openModal(`${x.description}${x.void ? ' (VOID)' : ''}`, `
            <div style="font-size:13px; line-height:1.7;">
                <strong>Date:</strong> ${formatDate(x.date)}<br>
                <strong>Amount paid:</strong> ${formatCurrency(x.amount)}<br>
                ${x.imported ? 'Imported from QuickBooks.' : `<strong>Reference:</strong> ${escapeHtml(x.reference)}`}
            </div>
            <div class="table-container"><table>
                <thead><tr><th scope="col">Account</th><th scope="col">Memo</th><th scope="col" class="amount">Amount</th></tr></thead>
                <tbody>${x.lines.map(l => `<tr><td>${escapeHtml(l.account)}</td><td>${escapeHtml(l.memo)}</td><td class="amount">${formatCurrency(l.amount)}</td></tr>`).join('')}</tbody>
            </table></div>
            <div class="form-actions"><button type="button" class="btn btn-secondary" onclick="closeModal()">Close</button></div>`);
        await ChequeArrows.add(item.id, accountId);
    },

    async open(item, accountId) {
        if (item.kind === 'expense') return ExpensesPage.showDetail(item.id);
        if (item.kind !== 'payroll') return ChequeArrows.openEntry(item, accountId);
        const run = await API.get(`/payroll/ca/runs/${item.run_id}`);
        const s = run.stubs.find(st => st.transaction_id === item.id);
        if (!s) throw new Error('That paycheque is no longer on its pay run.');
        const m = formatCurrency;
        openModal(`Paycheque \u2014 ${s.employee}${run.status === 'void' ? ' (VOID)' : ''}`, `
            <div style="font-size:13px; line-height:1.7;">
                <strong>Date:</strong> ${formatDate(run.pay_date)}<br>
                ${s.payment_ref ? `<strong>Cheque # / Ref:</strong> ${escapeHtml(s.payment_ref)}<br>` : ''}
                <strong>Pay period:</strong> ${formatDate(run.period_start)} \u2013 ${formatDate(run.period_end)}<br>
                <strong>Hours worked:</strong> ${s.hours.toFixed(2)}<br>
                <strong>Earnings:</strong> ${m(s.gross)}<br>
                <strong>Deductions (CPP, EI, tax):</strong> ${m(s.cpp + s.cpp2 + s.ei + s.income_tax)}<br>
                <strong>Amount paid:</strong> ${m(s.net)}
            </div>
            <div class="form-actions">
                <a class="btn btn-secondary" href="/api/payroll/ca/runs/${run.id}/stubs/${s.id}/pdf" target="_blank" rel="noopener">Stub</a>
                <button type="button" class="btn btn-primary" onclick="PayrollCAPage.view(${run.id})">Open pay run</button>
                <button type="button" class="btn btn-secondary" onclick="closeModal()">Close</button>
            </div>`);
        await ChequeArrows.add(item.id, accountId);
    },
};

/**
 * Money leaving a bank account: before an expense or a bill payment is
 * saved, say so when it takes the account below zero, and let the user go
 * ahead or stop (macbase1 S-a: an expense and a pay run overdrew Checking
 * to -$2,986.90 without a word). The balance is the ledger balance the
 * register shows. A card is left alone — its balance is money owed, not
 * money in the bank. A failed lookup never blocks the save.
 */
const Overdraft = {
    // accountId, or null for "the server's default" named by defaultNumber.
    async confirm(accountId, amount, defaultNumber, action = 'Save') {
        if (!(amount > 0)) return true;
        let accounts;
        try { accounts = await API.get('/banking/overview'); } catch (e) { return true; }
        const acct = accounts.find(a => accountId ? a.account_id === accountId : a.account_number === defaultNumber);
        if (!acct || acct.bank_kind !== 'bank') return true;
        const after = PurchaseLines.cents(Number(acct.balance) - amount);
        if (after >= 0) return true;
        return confirm(`${acct.name} will be overdrawn by ${formatCurrency(-after)}. ${action} anyway?`);
    },
};

// The expense's account adds an expense or cost of goods account (#485),
// picked when it is saved; the panel opens under the picker.
if (typeof AccountQuickAdd !== 'undefined') {
    AccountQuickAdd.register('expense', {
        types: AccountQuickAdd.PURCHASE_TYPES,
        compact: true,
        chart: () => (ExpensesPage._expenseAccounts = ExpensesPage._expenseAccounts || []),
        added: () => AccountQuickAdd.refillPurchase($$('#expense-lines select.line-account'), ExpensesPage._expenseAccounts),
    });
}
