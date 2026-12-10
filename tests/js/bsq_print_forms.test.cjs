// File menu → Print Forms (bsq): the lists open the same print previews and
// PDFs each document's own screen does, and print nothing unticked.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');

function load({ ticked = [] } = {}) {
    const src = fs.readFileSync(path.join(__dirname, '../../app/static/js/print_forms.js'), 'utf8');
    const opened = [];
    const toasts = [];
    const doc = {
        readyState: 'complete',
        getElementById: () => null,
        querySelectorAll: (sel) => (sel === '.pf-row:checked' ? ticked.map(v => ({ value: String(v) })) : []),
        addEventListener() {},
    };
    const win = { open: (url) => opened.push(url) };
    const f = new Function('document', 'window', 'toast', 'API', 'openModal', 'closeModal', 'escapeHtml',
        'formatDate', 'formatCurrency', 'BillsPage', src + '\nreturn PrintForms;');
    const PF = f(doc, win, (m, t) => toasts.push([m, t]), {}, () => {}, () => {}, (s) => String(s),
        (d) => d, (n) => String(n), undefined);
    return { PF, opened, toasts };
}

test('ticked invoices open as one print preview or one PDF, in order', () => {
    const { PF, opened } = load({ ticked: [3, 1, 2] });
    PF.openInvoices('print-preview');
    PF.openInvoices('pdf');
    assert.deepEqual(opened, ['/api/invoices/print-preview?ids=3,1,2', '/api/invoices/pdf?ids=3,1,2']);
});

test('nothing ticked opens nothing and says so', () => {
    const { PF, opened, toasts } = load({ ticked: [] });
    PF.openInvoices('pdf');
    assert.deepEqual(opened, []);
    assert.equal(toasts[0][1], 'error');
});

test('more than the most at a time is refused', () => {
    const many = Array.from({ length: 201 }, (_, i) => i + 1);
    const { PF, opened, toasts } = load({ ticked: many });
    PF.openInvoices('pdf');
    assert.deepEqual(opened, []);
    assert.match(toasts[0][0], /200 at a time/);
});

test('an unknown form kind does nothing', () => {
    const { PF } = load();
    assert.equal(PF.open('nope'), undefined);
});
