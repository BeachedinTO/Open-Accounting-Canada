/**
 * Make Deposits — Move funds from Undeposited Funds to a bank account
 * Classic QB deposit slip workflow. A deposit remembers the payments it
 * took; voiding it (Recent deposits) puts them back on the list, which is
 * how one payment comes out of a deposit.
 */
const DepositsPage = {
    // bsq: laid out as QuickBooks' Make Deposits window.
    async render() {
        const [pending, accounts, classes, recent, customers, vendors] = await Promise.all([
            API.get('/deposits/pending'),
            API.get('/accounts'),
            API.get('/classes').catch(() => []),
            API.get('/deposits?limit=200').catch(() => []),
            API.get('/customers?active_only=true').catch(() => []),
            API.get('/vendors?active_only=true').catch(() => []),
        ]);
        const blank = classes.length && ClassWarn.enabled();
        const classOpts = (blank ? `<option value="" selected>— choose —</option>` : '') + classes.map(c =>
            `<option value="${c.id}" ${c.is_system_default && !blank ? 'selected' : ''}>${escapeHtml(c.name)}</option>`
        ).join('');

        const banks = accounts.filter(a => a.bank_kind === 'bank' && a.is_active !== false);
        // the account used last time, else Canada Trust, else the first
        const last = Number(localStorage.getItem('bsq-deposit-account'));
        const chosen = banks.find(a => a.id === last) || banks.find(a => /canada trust/i.test(a.name)) || banks[0];
        const bankOpts = banks.map(a => `<option value="${a.id}" ${chosen && a.id === chosen.id ? 'selected' : ''}>${escapeHtml(a.name)}</option>`).join('');

        DepositsPage._pending = pending;
        DepositsPage._recent = recent;
        DepositsPage._accountOpts = '<option value=""></option>' + accounts
            .filter(a => a.is_active !== false && !['1100', '1200', '2000'].includes(a.account_number))
            .map(a => `<option value="${a.id}">${escapeHtml(a.name)}</option>`).join('');
        const names = [...new Set([...customers, ...vendors].map(n => n.name))];
        const button = (label, call, write) => `<button type="button" class="btn btn-sm btn-secondary" ${write ? 'data-write' : ''} onclick="${call}">${label}</button>`;
        setTimeout(() => DepositsPage.clear(), 0);

        return `
            <div class="page-header"><h2>Make Deposits</h2></div>
            <div class="toolbar">
                ${button('&#9664; Previous', 'DepositsPage.step(null, 1)')}
                ${button('Next &#9654;', 'DepositsPage.step(null, -1)')}
                ${button('Save', "DepositsPage.save('stay')", true)}
                ${button('Print', "DepositsPage.save('print')", true)}
                ${button(`Payments (${pending.length})`, 'DepositsPage.choosePayments()', true)}
                ${button('History', 'DepositsPage.history()')}
                ${button('Attach', "DepositsPage.save('attach')", true)}
            </div>
            <div class="toolbar" data-write>
                <label for="deposit-bank-acct">Deposit To</label>
                <select id="deposit-bank-acct">${bankOpts || '<option value="">No bank accounts</option>'}</select>
                <label for="deposit-date">Date</label>
                <input type="date" id="deposit-date" value="${todayISO()}">
                <label for="deposit-ref">Memo</label>
                <input type="text" id="deposit-ref" value="Deposit" maxlength="100">
                ${classOpts ? `<label for="deposit-class">${T('Class')}</label><select id="deposit-class">${classOpts}</select>` : ''}
            </div>
            <p style="font-size:12px;">Click Payments to select customer payments that you have received. List any other amounts to deposit below.</p>
            <datalist id="dep-names">${names.map(n => `<option value="${escapeHtml(n)}"></option>`).join('')}</datalist>
            <div class="table-container" style="max-height:45vh; overflow:auto;"><table>
                <thead><tr><th scope="col">Received From</th><th scope="col">From Account</th><th scope="col">Memo</th>
                <th scope="col">Chq No.</th><th scope="col">Pmt Meth.</th><th scope="col" class="amount">Amount</th><th scope="col"></th></tr></thead>
                <tbody id="dep-rows" oninput="DepositsPage.changed(event)"></tbody>
            </table></div>
            <div style="text-align:right; margin:6px 0;">Deposit Subtotal <strong id="dep-subtotal"></strong></div>
            <div data-write>
                <p style="font-size:12px;">To get cash back from this deposit, enter the amount below. Indicate the account where you want this money to go, such as your Petty Cash account.</p>
                <div class="toolbar">
                    <label for="dep-back-account">Cash back goes to</label><select id="dep-back-account">${DepositsPage._accountOpts}</select>
                    <label for="dep-back-memo">Cash back memo</label><input type="text" id="dep-back-memo" maxlength="500">
                    <label for="dep-back-amount">Cash back amount</label><input type="number" step="0.01" min="0" id="dep-back-amount" oninput="DepositsPage.recalc()">
                </div>
                <div style="text-align:right; font-size:16px;">Deposit Total <strong id="deposit-total"></strong></div>
                <div class="form-actions">
                    ${button('Save &amp; Close', "DepositsPage.save('close')")}
                    <button type="button" class="btn btn-primary" onclick="DepositsPage.save('new')">Save &amp; New</button>
                    ${button('Clear', 'DepositsPage.clear()')}
                </div>
            </div>`;
    },

    _row() {
        return `<tr class="dep-row">
            <td><input class="d-from" list="dep-names" aria-label="Received from" maxlength="200"></td>
            <td><select class="d-account" aria-label="From account">${DepositsPage._accountOpts}</select></td>
            <td><input class="d-memo" aria-label="Memo" maxlength="500"></td>
            <td><input class="d-chq" aria-label="Cheque number" maxlength="50" style="width:80px"></td>
            <td><select class="d-method" aria-label="Payment method"><option value=""></option><option value="Check">Cheque</option><option>Cash</option>
                <option>Credit Card</option><option value="ACH/EFT">E-transfer / EFT</option><option>Other</option></select></td>
            <td class="amount"><input class="d-amount" type="number" step="0.01" aria-label="Amount" style="width:110px"></td>
            <td></td></tr>`;
    },

    // keep an empty line at the bottom to type into
    changed(event) {
        const row = event.target.closest('tr');
        if (row && row === $('#dep-rows').lastElementChild) $('#dep-rows').insertAdjacentHTML('beforeend', DepositsPage._row());
        DepositsPage.recalc();
    },

    clear() {
        const body = $('#dep-rows');
        if (!body) return;
        body.innerHTML = Array.from({ length: 10 }, DepositsPage._row).join('');
        ['#dep-back-account', '#dep-back-memo', '#dep-back-amount'].forEach(id => { $(id).value = ''; });
        DepositsPage.recalc();
    },

    choosePayments() {
        const used = new Set($$('.dep-payment').map(r => Number(r.dataset.lineid)));
        const rows = DepositsPage._pending.map(p => `<tr>
            <td><input type="checkbox" class="dep-check" value="${p.transaction_line_id}" ${used.has(p.transaction_line_id) ? 'checked' : ''} aria-label="Deposit ${escapeHtml(p.description)}"></td>
            <td>${formatDate(p.date)}</td><td>${escapeHtml(p.received_from || '')}</td>
            <td>${escapeHtml(p.description)}${DepositsPage._paid(p)}</td><td>${escapeHtml(DepositsPage._ref(p))}</td>
            <td>${escapeHtml(p.method || '')}</td><td class="amount">${formatCurrency(p.amount)}</td></tr>`).join('');
        openModal('Payments to Deposit', rows ? `
            <label><input type="checkbox" onchange="$$('.dep-check').forEach(c => { c.checked = this.checked; })"> Select all</label>
            <div class="table-container"><table><thead><tr><th scope="col"></th><th scope="col">Date</th><th scope="col">Received From</th>
            <th scope="col">Description</th><th scope="col">Cheque # / Ref</th><th scope="col">Method</th><th scope="col" class="amount">Amount</th></tr></thead>
            <tbody>${rows}</tbody></table></div>
            <div class="form-actions"><button type="button" class="btn btn-secondary" onclick="closeModal()">Cancel</button>
            <button type="button" class="btn btn-primary" onclick="DepositsPage.addPayments()">OK</button></div>`
            : '<p>No payments waiting to be deposited.</p>', { wide: true });
    },

    addPayments() {
        const ids = new Set($$('.dep-check').filter(c => c.checked).map(c => Number(c.value)));
        $$('.dep-payment').forEach(r => r.remove());
        const rows = DepositsPage._pending.filter(p => ids.has(p.transaction_line_id)).map(p => `
            <tr class="dep-payment" data-lineid="${p.transaction_line_id}" data-amount="${p.amount}">
            <td>${escapeHtml(p.received_from || '')}</td><td>Undeposited Funds</td><td>${escapeHtml(p.description)}</td>
            <td>${escapeHtml(p.check_number || '')}</td><td>${escapeHtml(p.method || '')}</td><td class="amount">${formatCurrency(p.amount)}</td>
            <td><button type="button" class="btn btn-sm btn-secondary" aria-label="Remove payment" onclick="this.closest('tr').remove(); DepositsPage.recalc()">&times;</button></td></tr>`).join('');
        $('#dep-rows').insertAdjacentHTML('afterbegin', rows);
        closeModal();
        DepositsPage.recalc();
    },

    // what is on the form, with its totals in cents
    _entry() {
        const cents = v => Math.round((parseFloat(v) || 0) * 100);
        const lineIds = [], others = [];
        let sum = 0, incomplete = false;
        $$('.dep-payment').forEach(r => { lineIds.push(Number(r.dataset.lineid)); sum += cents(r.dataset.amount); });
        $$('.dep-row').forEach(r => {
            const v = c => r.querySelector(c).value.trim();
            const amount = cents(v('.d-amount'));
            const account = v('.d-account');
            sum += amount;
            if (amount && account) {
                others.push({ account_id: Number(account), amount: amount / 100, received_from: v('.d-from'),
                    memo: v('.d-memo'), check_number: v('.d-chq'), method: v('.d-method') });
            } else if (amount || account || v('.d-from') || v('.d-memo') || v('.d-chq')) incomplete = true;
        });
        const back = cents($('#dep-back-amount').value);
        return { lineIds, others, sum, back, incomplete };
    },

    recalc() {
        const e = DepositsPage._entry();
        $('#dep-subtotal').textContent = formatCurrency(e.sum / 100);
        $('#deposit-total').textContent = formatCurrency((e.sum - e.back) / 100);
    },

    // after: 'close', 'new', 'stay', 'print' or 'attach'
    async save(after) {
        if (DepositsPage._saving) return;
        const e = DepositsPage._entry();
        const bankId = $('#deposit-bank-acct').value;
        const backAccount = $('#dep-back-account').value;
        const problem = !bankId ? 'Select a bank account'
            : e.incomplete ? 'Each typed line needs a From Account and an Amount'
            : !e.lineIds.length && !e.others.length ? 'Add payments or type a line to deposit'
            : e.back && !backAccount ? 'Choose where the cash back goes' : '';
        if (problem) { toast(problem, 'error'); return; }
        if ($('#deposit-class') && !ClassWarn.okValue($('#deposit-class').value)) return;
        // opened now, while the click still allows a new window
        const slip = after === 'print' ? window.open('', '_blank') : null;
        DepositsPage._saving = true;
        try {
            const out = await API.post('/deposits', {
                deposit_to_account_id: Number(bankId),
                date: $('#deposit-date').value,
                total: (e.sum - e.back) / 100,
                reference: $('#deposit-ref').value || null,
                class_id: $('#deposit-class')?.value ? Number($('#deposit-class').value) : null,
                line_ids: e.lineIds,
                other_lines: e.others,
                cash_back: e.back ? { account_id: Number(backAccount), amount: e.back / 100, memo: $('#dep-back-memo').value } : null,
            });
            localStorage.setItem('bsq-deposit-account', bankId);
            toast(`Deposited ${formatCurrency(out.amount)}`);
            if (slip) slip.location = `/api/deposits/${out.transaction_id}/print-preview`;
            if (after === 'close') App.navigate('#/');
            else {
                await App.navigate('#/deposits');
                if (after === 'stay' || after === 'attach') await DepositsPage.view(out.transaction_id);
            }
        } catch (err) { if (slip) slip.close(); toast(err.message, 'error'); }
        finally { DepositsPage._saving = false; }
    },

    // Previous (older: +1) and Next (newer: -1) through saved deposits
    step(id, by) {
        const list = DepositsPage._recent || [];
        const at = id == null ? -1 : list.findIndex(d => d.id === id);
        const to = id == null ? (by > 0 ? list[0] : null) : list[at + by];
        if (!to) { toast(by > 0 ? 'No earlier deposit' : 'No later deposit'); return; }
        DepositsPage.view(to.id).catch(err => toast(err.message, 'error'));
    },

    // added to the open deposit, as the cheque arrows are
    _addArrows(id) {
        if (typeof $ !== 'function') return;
        const body = $('#modal-body');
        if (!body || !body.prepend) return;
        const bar = document.createElement('div');
        bar.className = 'btn-group';
        for (const [label, by] of [['\u25C0 Previous', 1], ['Next \u25B6', -1]]) {
            const b = document.createElement('button');
            b.type = 'button';
            b.className = 'btn btn-sm btn-secondary';
            b.textContent = label;
            b.onclick = () => DepositsPage.step(id, by);
            bar.appendChild(b);
        }
        body.prepend(bar);
    },

    history() {
        openModal('Deposit History', DepositsPage._recentHtml(DepositsPage._recent || []) || '<p>No deposits yet.</p>', { wide: true });
    },

    async attach(id, input) {
        if (!input.files[0]) return;
        const form = new FormData();
        form.append('file', input.files[0]);
        try {
            const r = await fetch(`/api/attachments/deposit/${id}`, { method: 'POST', body: form });
            if (!r.ok) throw new Error(await API.responseError(r, 'Upload failed'));
            await DepositsPage.view(id);
        } catch (err) { toast(err.message, 'error'); }
    },

    // "Check 4420 · REF-9": the check number and the payment's own
    // reference, else whatever the posting carried.
    _ref(p) {
        const parts = [];
        if (p.check_number) parts.push(`Check ${p.check_number}`);
        if (p.payment_reference && p.payment_reference !== p.check_number) parts.push(p.payment_reference);
        return parts.length ? parts.join(' · ') : (p.reference || '');
    },

    // What a plain payment paid ("for Invoice #1001"); a sales receipt's
    // number is already its description.
    _paid(p) {
        if (!p.document || (p.description || '').includes(p.document)) return '';
        return ` <span style="color:var(--text-muted);">for ${escapeHtml(p.document)}</span>`;
    },

    _recentHtml(recent) {
        if (!recent.length) return '';
        const rows = recent.map(d => {
            const status = d.voided ? 'Void' : (d.reconciled ? 'Reconciled' : '');
            const canVoid = !d.voided && !d.reconciled;
            return `<tr style="${d.voided ? 'color:var(--gray-400); text-decoration:line-through;' : ''}">
                <td>${formatDate(d.date)}</td>
                <td>${escapeHtml(d.account_name || '')}</td>
                <td>${escapeHtml(d.reference || '')}</td>
                <td class="amount">${d.items == null ? '' : d.items}</td>
                <td class="amount">${formatCurrency(d.amount)}</td>
                <td>${escapeHtml(status)}</td>
                <td class="actions"><button class="btn btn-sm btn-secondary" onclick="DepositsPage.view(${d.id})">View</button>
                    ${d.voided ? '' : `<button class="btn btn-sm btn-secondary" onclick="window.open('/api/deposits/${d.id}/print-preview','_blank')" title="The deposit slip">Print</button>`}
                    ${canVoid ? `<button data-destructive class="btn btn-sm btn-secondary" onclick="DepositsPage.voidDeposit(${d.id})">Void</button>` : ''}</td>
            </tr>`;
        }).join('');
        return `
            <h3 style="margin:20px 0 8px; font-size:14px;">Recent deposits</h3>
            <div style="font-size:10px; color:var(--text-muted); margin-bottom:6px;">
                To take a payment out of a deposit, void the deposit: its payments go back on the list above to deposit again.
            </div>
            <div class="table-container"><table>
                <thead><tr><th scope="col">Date</th><th scope="col">Deposited To</th><th scope="col">Slip #</th>
                <th scope="col" class="amount">Payments</th><th scope="col" class="amount">Amount</th><th scope="col">Status</th><th scope="col"></th></tr></thead>
                <tbody>${rows}</tbody>
            </table></div>`;
    },

    // One deposit and the payments it took, with Void while it can still be
    // voided. The bank register links a deposit to #/deposits/{id}, which
    // said "Page not found" (explore 2.17.3).
    async view(id) {
        const d = await API.get(`/deposits/${id}`);
        const files = await API.get(`/attachments/deposit/${id}`).catch(() => []);
        const status = d.voided ? 'Void' : (d.reconciled ? 'Reconciled' : 'Deposited');
        const rows = (d.payments || []).map(p => `<tr>
                <td>${formatDate(p.date)}</td>
                <td>${escapeHtml(p.received_from || '')}</td>
                <td>${escapeHtml(p.description)}${DepositsPage._paid(p)}</td>
                <td>${escapeHtml(DepositsPage._ref(p))}</td>
                <td>${escapeHtml(p.method || '')}</td>
                <td class="amount">${formatCurrency(p.amount)}</td>
            </tr>`).join('');
        const payments = rows
            ? `<div class="table-container"><table>
                <thead><tr><th scope="col">Date</th><th scope="col">Received From</th><th scope="col">Description</th>
                <th scope="col">Cheque # / Ref</th><th scope="col">Method</th><th scope="col" class="amount">Amount</th></tr></thead>
                <tbody>${rows}</tbody></table></div>`
            : `<p style="font-size:11px; color:var(--text-muted);">${d.voided
                ? 'This deposit is void: its payments went back on the Make Deposits list.'
                : 'This deposit does not list its payments: it was recorded as an amount (imported, or made before deposits kept their list).'}</p>`;
        const canVoid = !d.voided && !d.reconciled;
        openModal(`Deposit — ${formatDate(d.date)}`, `
            <div style="margin-bottom:12px;">
                <strong>Deposited to:</strong> ${escapeHtml(d.account_name || '')}<br>
                <strong>Date:</strong> ${formatDate(d.date)}<br>
                ${d.reference ? `<strong>Slip #:</strong> ${escapeHtml(d.reference)}<br>` : ''}
                <strong>Amount:</strong> ${formatCurrency(d.amount)}<br>
                <strong>Status:</strong> ${status}${d.reconciled && !d.voided ? ' — on a reconciled bank statement, so it can\'t be voided' : ''}
            </div>
            ${payments}
            <p>${files.map(f => `<a href="/api/attachments/download/${f.id}" target="_blank" rel="noopener">${escapeHtml(f.filename)}</a>`).join(' · ')}</p>
            <label data-write>Attach a file <input type="file" onchange="DepositsPage.attach(${d.id}, this)"></label>
            <div class="form-actions">
                ${canVoid ? `<button data-destructive type="button" class="btn btn-danger" onclick="DepositsPage.voidDeposit(${d.id})">Void</button>` : ''}
                ${d.voided ? '' : `<button type="button" class="btn btn-secondary" onclick="window.open('/api/deposits/${d.id}/pdf','_blank')">Save PDF</button>
                <button type="button" class="btn btn-secondary" onclick="window.open('/api/deposits/${d.id}/print-preview','_blank')">Print</button>`}
                <button type="button" class="btn btn-secondary" onclick="closeModal()">Close</button>
            </div>`);
        DepositsPage._addArrows(d.id);
    },

    async voidDeposit(id) {
        if (!confirm('Void this deposit? A reversing entry is posted, and its payments go back on the list to deposit again.')) return;
        try {
            await API.post(`/deposits/${id}/void`);
            toast('Deposit voided; its payments are back on the list');
            closeModal();
            // off a deposit's own address (#/deposits/12), back to the list
            if (location.hash === '#/deposits') App.navigate('#/deposits');
            else location.hash = '#/deposits';
        } catch (err) { toast(err.message, 'error'); }
    },
};
