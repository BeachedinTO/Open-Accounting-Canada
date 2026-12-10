/**
 * File menu → Print Forms (bsq): the way QuickBooks Desktop has it. One
 * place to print or save as PDF the forms a business sends: invoices,
 * cheques, pay stubs, bills. Each opens a list; tick what to print.
 *
 * Nothing here posts or marks anything: it opens the same PDFs and print
 * previews each document's own screen does (/api/invoices/print-preview,
 * /api/invoices/pdf, /api/bills/{id}/pdf, the cheque batch in Pay Bills, a
 * pay stub's PDF).
 */
const PrintForms = {
    PRINT_MAX: 200,

    // ---- the File menu in the top bar ----
    menuOpen() {
        const m = document.getElementById('file-menu');
        return !!m && !m.hidden;
    },
    toggleMenu(force) {
        const m = document.getElementById('file-menu');
        const b = document.getElementById('file-btn');
        if (!m || !b) return;
        const open = force === undefined ? m.hidden : !!force;
        m.hidden = !open;
        b.setAttribute('aria-expanded', open ? 'true' : 'false');
    },
    init() {
        const b = document.getElementById('file-btn');
        const m = document.getElementById('file-menu');
        if (!b || !m || b.dataset.wired) return;
        b.dataset.wired = '1';
        b.addEventListener('click', (e) => { e.stopPropagation(); PrintForms.toggleMenu(); });
        m.addEventListener('click', (e) => {
            const item = e.target.closest('[data-print-form]');
            if (!item) return;
            PrintForms.toggleMenu(false);
            PrintForms.open(item.dataset.printForm);
        });
        document.addEventListener('click', () => PrintForms.toggleMenu(false));
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && PrintForms.menuOpen()) { PrintForms.toggleMenu(false); b.focus(); }
        });
    },

    open(kind) {
        const fn = { invoices: 'invoices', cheques: 'cheques', stubs: 'stubs', bills: 'bills' }[kind];
        if (!fn) return;
        return PrintForms[fn]();
    },

    // ---- shared: a ticked list ----
    _rowsHtml(rows) {
        return `<div class="table-container" style="max-height:50vh;overflow:auto"><table>
            <thead><tr><th scope="col"><input type="checkbox" id="pf-all" aria-label="Select all" onchange="PrintForms.toggleAll()"></th>
            <th scope="col">#</th><th scope="col">Name</th><th scope="col">Date</th><th scope="col" class="amount">Amount</th></tr></thead>
            <tbody>${rows.map(r => `<tr>
                <td><input type="checkbox" class="pf-row" value="${escapeHtml(String(r.id))}" aria-label="Select ${escapeHtml(r.number)}"></td>
                <td>${escapeHtml(r.number)}</td><td>${escapeHtml(r.name)}</td>
                <td>${formatDate(r.date)}</td><td class="amount">${formatCurrency(r.amount)}</td></tr>`).join('')}
            </tbody></table></div>`;
    },
    toggleAll() {
        const all = document.getElementById('pf-all');
        document.querySelectorAll('.pf-row').forEach(cb => { cb.checked = !!all && all.checked; });
    },
    _ticked() {
        return Array.from(document.querySelectorAll('.pf-row:checked')).map(cb => cb.value);
    },

    // ---- invoices: one print preview or one PDF of the ticked ----
    async invoices() {
        try {
            const list = await API.get('/invoices?limit=200');
            const rows = list.map(i => ({
                id: i.id, number: i.invoice_number, name: i.customer_name || '',
                date: i.date, amount: i.total,
            }));
            const body = rows.length ? PrintForms._rowsHtml(rows)
                : '<p>There are no invoices to print.</p>';
            openModal('Print Forms: Invoices', `
                <p class="hint">Tick the invoices to print. Each starts on a page of its own. Up to ${PrintForms.PRINT_MAX} at a time; the newest 200 are listed.</p>
                ${body}
                <div class="form-actions">
                    <button type="button" class="btn btn-secondary" onclick="closeModal()">Close</button>
                    ${rows.length ? `<button type="button" class="btn btn-secondary" onclick="PrintForms.openInvoices('pdf')">Save PDF</button>
                    <button type="button" class="btn btn-primary" onclick="PrintForms.openInvoices('print-preview')">Print</button>` : ''}
                </div>`);
        } catch (err) { toast(err.message, 'error'); }
    },
    openInvoices(how) {
        const ids = PrintForms._ticked();
        if (!ids.length) { toast('Tick at least one invoice first', 'error'); return; }
        if (ids.length > PrintForms.PRINT_MAX) {
            toast(`Print up to ${PrintForms.PRINT_MAX} at a time. Tick fewer and print the rest after.`, 'error');
            return;
        }
        window.open(`/api/invoices/${how}?ids=${ids.join(',')}`, '_blank');
    },

    // ---- cheques: the Pay Bills cheques waiting to be printed ----
    cheques() {
        if (typeof BillsPage !== 'undefined' && BillsPage.showPrintChecks) return BillsPage.showPrintChecks();
        toast('Cheque printing is not available here', 'error');
    },

    // ---- pay stubs: choose a pay run, then each employee's stub ----
    async stubs() {
        try {
            const runs = (await API.get('/payroll/ca/runs'))
                .filter(r => r.status === 'processed' && !r.is_opening);
            const body = runs.length
                ? `<div class="table-container"><table><thead><tr><th scope="col">Pay date</th><th scope="col">Period</th><th scope="col">Employees</th><th scope="col"></th></tr></thead><tbody>
                    ${runs.map(r => `<tr><td>${formatDate(r.pay_date)}</td>
                        <td>${formatDate(r.period_start)} – ${formatDate(r.period_end)}</td><td>${r.employees}</td>
                        <td class="actions"><button class="btn btn-sm btn-primary" onclick="PrintForms.runStubs(${r.id})">Choose</button></td></tr>`).join('')}
                    </tbody></table></div>`
                : '<p>There are no processed pay runs to print stubs for.</p>';
            openModal('Print Forms: Pay Stubs', `${body}
                <div class="form-actions"><button type="button" class="btn btn-secondary" onclick="closeModal()">Close</button></div>`);
        } catch (err) { toast(err.message, 'error'); }
    },
    async runStubs(runId) {
        try {
            const run = await API.get(`/payroll/ca/runs/${runId}`);
            openModal(`Pay Stubs: ${formatDate(run.pay_date)}`, `
                <div class="table-container"><table><thead><tr><th scope="col">Employee</th><th scope="col" class="amount">Net</th><th scope="col"></th></tr></thead><tbody>
                ${run.stubs.map(s => `<tr><td>${escapeHtml(s.employee || '')}</td>
                    <td class="amount">${formatCurrency(s.net)}</td>
                    <td class="actions"><button class="btn btn-sm btn-primary" onclick="window.open('/api/payroll/ca/runs/${run.id}/stubs/${s.id}/pdf','_blank')">Print / Save PDF</button></td></tr>`).join('')}
                </tbody></table></div>
                <div class="form-actions">
                    <button type="button" class="btn btn-secondary" onclick="PrintForms.stubs()">Back</button>
                    <button type="button" class="btn btn-secondary" onclick="closeModal()">Close</button>
                </div>`);
        } catch (err) { toast(err.message, 'error'); }
    },

    // ---- bills: each one's own PDF ----
    async bills() {
        try {
            const list = await API.get('/bills?limit=200');
            const body = list.length
                ? `<div class="table-container" style="max-height:50vh;overflow:auto"><table><thead><tr><th scope="col">#</th><th scope="col">Vendor</th><th scope="col">Date</th><th scope="col" class="amount">Total</th><th scope="col"></th></tr></thead><tbody>
                    ${list.map(b => `<tr><td>${escapeHtml(b.bill_number)}</td><td>${escapeHtml(b.vendor_name || '')}</td>
                        <td>${formatDate(b.date)}</td><td class="amount">${formatCurrency(b.total)}</td>
                        <td class="actions"><button class="btn btn-sm btn-primary" onclick="window.open('/api/bills/${b.id}/pdf','_blank')">Print / Save PDF</button></td></tr>`).join('')}
                    </tbody></table></div>`
                : '<p>There are no bills to print.</p>';
            openModal('Print Forms: Bills', `<p class="hint">The newest 200 bills. Each opens as its own PDF.</p>${body}
                <div class="form-actions"><button type="button" class="btn btn-secondary" onclick="closeModal()">Close</button></div>`);
        } catch (err) { toast(err.message, 'error'); }
    },
};

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => PrintForms.init());
else PrintForms.init();
