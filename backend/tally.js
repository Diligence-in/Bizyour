'use strict';
// "Send to CA" pack (30 Nov 2026): turns a date range of BizYour data into
//   1. tally-1-masters.xml   — ledgers (customers, suppliers, sales/purchase
//                              ledgers per GST rate, GST duty ledgers, cash/
//                              bank, expense heads) for Tally → Import → Masters
//   2. tally-2-vouchers.xml  — Sales, Credit Note, Purchase, Receipt, Payment
//                              and Journal vouchers for Tally → Import → Transactions
//   3. ca-pack.xlsx          — Summary, Day Book, Sales, Credit Notes,
//                              Purchases, Expenses registers for the CA
//   4. READ-ME.txt           — the import steps in plain words
// bundled as one .zip (a tiny built-in ZIP writer — no new dependency).
//
// Accounting rules (kept simple and balanced; every voucher's Dr == Cr):
//  • Prices in BizYour are GST-inclusive. A sale is split per line into
//    taxable value + tax using the same "net" line math as the GSTR-1
//    portal file (bill discount spread over the lines), so the Tally books
//    and the GST return agree.
//  • Same-state bill → Output CGST + Output SGST; inter-state → Output IGST.
//  • Purchases saved with the supplier's bill GST → Input CGST/SGST/IGST.
//    Purchases with no GST bill, and ones recorded before the GST update
//    (no GST data), go to "Purchase (No GST)" in full — the CA decides.
//  • Walk-in bills post to the "Cash Customers" debtor ledger, and their
//    payments are receipts from it, so it nets to zero when fully paid.
//  • Opening udhaar / old supplier dues (rows without a real bill) post as
//    Journal vouchers against "Opening Balances (BizYour)" so every party
//    balance matches the app.

const zlib = require('zlib');

const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
const esc = (v) => String(v === null || v === undefined ? '' : v)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;')
  // strip characters XML 1.0 forbids
  .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
const tDate = (iso) => String(iso || '').slice(0, 10).replace(/-/g, '');
const amt = (n) => round2(n).toFixed(2);
const rateLabel = (r) => `${Number(r) % 1 === 0 ? Number(r) : Number(r).toFixed(2).replace(/0+$/, '')}%`;

// ---------- ledger names ----------
const L = {
  cash: 'Cash',
  upi: 'UPI Collections',
  bank: 'Bank Account',
  walkin: 'Cash Customers',
  opening: 'Opening Balances (BizYour)',
  outC: 'Output CGST', outS: 'Output SGST', outI: 'Output IGST',
  inC: 'Input CGST', inS: 'Input SGST', inI: 'Input IGST',
  purNoGst: 'Purchase (No GST)'
};
const salesLedger = (rate, igst) => (Number(rate) > 0 ? `${igst ? 'Interstate Sales' : 'Sales'} @ ${rateLabel(rate)}` : 'Sales (Nil / Exempt)');
const purchaseLedger = (rate, igst) => (Number(rate) > 0 ? `${igst ? 'Interstate Purchase' : 'Purchase'} @ ${rateLabel(rate)}` : 'Purchase (Nil / Exempt)');
const moneyLedger = (mode) => {
  const m = String(mode || '').toLowerCase();
  if (m === 'upi') return L.upi;
  if (m === 'bank' || m === 'card' || m === 'cheque') return L.bank;
  return L.cash;
};

// Split tax (same rule as gst.js): IGST all, else CGST rounds, SGST remainder.
function split(tax, igst) {
  const t = round2(tax);
  if (igst) return { cgst: 0, sgst: 0, igst: t };
  const c = round2(t / 2);
  return { cgst: c, sgst: round2(t - c), igst: 0 };
}

/**
 * Build ledgers + vouchers from raw rows.
 * @param d { biz, stateName(code), customers, suppliers, invoices, itemsByInvoice,
 *            lineMath(inv, items), returns, returnItemsByReturn, payments,
 *            purchases, purchaseItemsByPurchase, supplierPayments, expenses, from, to }
 */
function buildBooks(d) {
  const ledgers = new Map(); // name -> { name, parent, extra }
  const addLedger = (name, parent, extra = {}) => { if (!ledgers.has(name)) ledgers.set(name, { name, parent, ...extra }); return name; };
  const used = new Set([...Object.values(L)]);
  const uniqueName = (base, tag) => {
    let n = String(base || '').trim() || tag;
    if (used.has(n.toLowerCase()) || used.has(n)) n = `${n} (${tag})`;
    used.add(n); used.add(n.toLowerCase());
    return n;
  };
  // Party ledgers
  const custName = new Map();
  (d.customers || []).forEach((c) => {
    const name = uniqueName(c.name, `C${c.id}`);
    custName.set(c.id, name);
  });
  const supName = new Map();
  (d.suppliers || []).forEach((s) => {
    const name = uniqueName(s.name, `S${s.id}`);
    supName.set(s.id, name);
  });
  const custById = new Map((d.customers || []).map((c) => [c.id, c]));
  const supById = new Map((d.suppliers || []).map((s) => [s.id, s]));
  const partyLedger = (kind, row) => {
    if (kind === 'c') {
      if (!row) return addLedger(L.walkin, 'Sundry Debtors', { billwise: true });
      return addLedger(custName.get(row.id), 'Sundry Debtors', {
        billwise: true, gstin: row.gstin || '', state: row.state || '', phone: row.phone || ''
      });
    }
    return addLedger(supName.get(row.id) || uniqueName(row.name, `S${row.id}`), 'Sundry Creditors', {
      billwise: true, gstin: row.gstin || '', state: row.state || '', phone: row.phone || ''
    });
  };
  const duty = (name, head) => addLedger(name, 'Duties & Taxes', { duty: head });

  const vouchers = [];
  const push = (v) => {
    // drop zero lines, check balance (Dr positive here; Cr negative)
    v.lines = v.lines.filter((l) => round2(l.amount) !== 0).map((l) => ({ ...l, amount: round2(l.amount) }));
    const bal = round2(v.lines.reduce((a, l) => a + l.amount, 0));
    if (bal !== 0 && v.lines.length) {
      // fold any paisa into the biggest Cr/Dr line on the heavy side
      let bi = 0; v.lines.forEach((l, i) => { if (Math.abs(l.amount) > Math.abs(v.lines[bi].amount)) bi = i; });
      v.lines[bi].amount = round2(v.lines[bi].amount - bal);
    }
    if (v.lines.length >= 2) vouchers.push(v);
  };

  // ---- Sales (real bills only; cancelled bills are left out) ----
  const invById = new Map();
  for (const inv of d.invoices || []) {
    invById.set(inv.id, inv);
    const cust = inv.customer_id ? custById.get(inv.customer_id) : null;
    const party = partyLedger('c', cust);
    if (inv.kind === 'opening') {
      push({
        type: 'Journal', no: `OB-${inv.id}`, date: inv.date, party,
        narration: `Opening udhaar for ${inv.customer_name} (entered in BizYour without a bill)`,
        lines: [{ ledger: party, amount: Number(inv.total), billRef: `OB-${inv.id}` }, { ledger: addLedger(L.opening, 'Suspense A/c'), amount: -Number(inv.total) }]
      });
      continue;
    }
    const igst = !!Number(inv.igst || 0) && !!Number(inv.gst_enabled);
    const lines = [{ ledger: party, amount: Number(inv.total), billRef: String(inv.bill_no) }];
    if (Number(inv.gst_enabled)) {
      const math = d.lineMath(inv, d.itemsByInvoice.get(inv.id) || []).net;
      const byRate = new Map();
      let tax = 0;
      math.forEach((l) => { byRate.set(l.rate, round2((byRate.get(l.rate) || 0) + l.taxable)); tax = round2(tax + l.tax); });
      byRate.forEach((v, rate) => lines.push({ ledger: addLedger(salesLedger(rate, igst), 'Sales Accounts'), amount: -v }));
      const s = split(tax, igst);
      if (s.cgst) lines.push({ ledger: duty(L.outC, 'Central Tax'), amount: -s.cgst });
      if (s.sgst) lines.push({ ledger: duty(L.outS, 'State Tax'), amount: -s.sgst });
      if (s.igst) lines.push({ ledger: duty(L.outI, 'Integrated Tax'), amount: -s.igst });
    } else {
      lines.push({ ledger: addLedger('Sales', 'Sales Accounts'), amount: -Number(inv.total) });
    }
    push({
      type: 'Sales', no: String(inv.bill_no), date: inv.date, party, gstin: cust ? cust.gstin || '' : '',
      pos: d.stateName(inv.place_of_supply) || '', igst,
      narration: `BizYour bill #${inv.bill_no}${inv.discount > 0 ? ` (discount ₹${amt(inv.discount)})` : ''}`,
      lines
    });
  }

  // ---- Credit notes (sales returns) ----
  for (const r of d.returns || []) {
    const inv = invById.get(r.invoice_id) || r.invoice || null;
    const cust = r.customer_id ? custById.get(r.customer_id) : (inv && inv.customer_id ? custById.get(inv.customer_id) : null);
    const party = partyLedger('c', cust);
    const igst = !!(inv && Number(inv.igst || 0));
    const items = d.returnItemsByReturn.get(r.id) || [];
    const lines = [];
    let tax = 0, total = 0;
    const byRate = new Map();
    items.forEach((ri) => {
      const rate = Number(ri.gst_rate) || 0;
      const a = round2(Number(ri.qty) * Number(ri.price));
      const t = rate > 0 ? round2(a * rate / (100 + rate)) : 0;
      total = round2(total + a); tax = round2(tax + t);
      byRate.set(rate, round2((byRate.get(rate) || 0) + a - t));
    });
    if (!items.length) { total = round2(r.total_amount); byRate.set(0, total); }
    byRate.forEach((v, rate) => lines.push({ ledger: addLedger(salesLedger(rate, igst), 'Sales Accounts'), amount: v }));
    const s = split(tax, igst);
    if (s.cgst) lines.push({ ledger: duty(L.outC, 'Central Tax'), amount: s.cgst });
    if (s.sgst) lines.push({ ledger: duty(L.outS, 'State Tax'), amount: s.sgst });
    if (s.igst) lines.push({ ledger: duty(L.outI, 'Integrated Tax'), amount: s.igst });
    lines.push({ ledger: party, amount: -total, billRef: inv ? String(inv.bill_no) : '' });
    push({ type: 'Credit Note', no: `CN${r.return_no}`, date: r.date, party, gstin: cust ? cust.gstin || '' : '', igst,
      narration: `Sales return against bill #${inv ? inv.bill_no : r.invoice_id}${r.reason ? ' — ' + r.reason : ''}`, lines });
  }

  // ---- Receipts (money received from customers) ----
  for (const p of d.payments || []) {
    const inv = invById.get(p.invoice_id) || null;
    const cust = p.customer_id ? custById.get(p.customer_id) : (inv && inv.customer_id ? custById.get(inv.customer_id) : null);
    const party = partyLedger('c', cust);
    const bank = addLedger(moneyLedger(p.mode), moneyLedger(p.mode) === L.cash ? 'Cash-in-Hand' : 'Bank Accounts');
    push({ type: 'Receipt', no: `R-${p.id}`, date: p.date, party,
      narration: `${p.mode || 'Cash'} received${p.bill_no ? ` against bill #${p.bill_no}` : ''}`,
      lines: [{ ledger: bank, amount: Number(p.amount) }, { ledger: party, amount: -Number(p.amount), billRef: p.kind === 'opening' ? `OB-${p.invoice_id}` : (p.bill_no ? String(p.bill_no) : '') }] });
  }

  // ---- Purchases ----
  const purById = new Map();
  for (const p of d.purchases || []) {
    purById.set(p.id, p);
    const sup = supById.get(p.supplier_id) || { id: p.supplier_id, name: p.supplier_name || `Supplier ${p.supplier_id}` };
    const party = partyLedger('s', sup);
    const ref = p.bill_no || `P-${p.id}`;
    if (p.kind === 'opening') {
      push({ type: 'Journal', no: `OBP-${p.id}`, date: p.date, party,
        narration: `Old dues to ${sup.name} (entered in BizYour without a bill)`,
        lines: [{ ledger: addLedger(L.opening, 'Suspense A/c'), amount: Number(p.total) }, { ledger: party, amount: -Number(p.total), billRef: `OBP-${p.id}` }] });
      continue;
    }
    const lines = [];
    const items = d.purchaseItemsByPurchase.get(p.id) || [];
    const igst = !!Number(p.igst || 0);
    let narr = `Purchase from ${sup.name}${p.bill_no ? `, their bill ${p.bill_no}` : ''}`;
    if (p.gst_mode === 'bill') {
      const byRate = new Map(); let tax = 0;
      items.forEach((it) => {
        const g = round2(it.gst_amount);
        tax = round2(tax + g);
        byRate.set(Number(it.gst_rate) || 0, round2((byRate.get(Number(it.gst_rate) || 0) || 0) + Number(it.amount) - g));
      });
      byRate.forEach((v, rate) => lines.push({ ledger: addLedger(purchaseLedger(rate, igst), 'Purchase Accounts'), amount: v }));
      const s = split(tax, igst);
      if (s.cgst) lines.push({ ledger: duty(L.inC, 'Central Tax'), amount: s.cgst });
      if (s.sgst) lines.push({ ledger: duty(L.inS, 'State Tax'), amount: s.sgst });
      if (s.igst) lines.push({ ledger: duty(L.inI, 'Integrated Tax'), amount: s.igst });
    } else {
      lines.push({ ledger: addLedger(L.purNoGst, 'Purchase Accounts'), amount: Number(p.total) });
      narr += p.gst_mode === 'none' ? ' (no GST bill)' : ' (GST not recorded in BizYour — check the supplier bill)';
    }
    lines.push({ ledger: party, amount: -Number(p.total), billRef: ref });
    push({ type: 'Purchase', no: ref, date: p.date, party, gstin: sup.gstin || '', igst, supplierInvoiceNo: p.bill_no || '', narration: narr, lines });
  }

  // ---- Payments to suppliers ----
  for (const sp of d.supplierPayments || []) {
    const p = purById.get(sp.purchase_id) || sp.purchase || null;
    const sup = p ? (supById.get(p.supplier_id) || { id: p.supplier_id, name: p.supplier_name || 'Supplier' }) : { id: 0, name: sp.supplier_name || 'Supplier' };
    const party = partyLedger('s', sup);
    const bank = addLedger(moneyLedger(sp.mode), moneyLedger(sp.mode) === L.cash ? 'Cash-in-Hand' : 'Bank Accounts');
    const ref = p ? (p.kind === 'opening' ? `OBP-${p.id}` : (p.bill_no || `P-${p.id}`)) : '';
    push({ type: 'Payment', no: `SP-${sp.id}`, date: sp.date, party, narration: `${sp.mode || 'Cash'} paid to ${sup.name}`,
      lines: [{ ledger: party, amount: Number(sp.amount), billRef: ref }, { ledger: bank, amount: -Number(sp.amount) }] });
  }

  // ---- Expenses ----
  for (const e of d.expenses || []) {
    const cat = String(e.category || 'Other').trim() || 'Other';
    const head = addLedger(/expenses?$/i.test(cat) ? cat : `${cat} Expenses`, 'Indirect Expenses');
    const bank = addLedger(moneyLedger(e.payment_mode), moneyLedger(e.payment_mode) === L.cash ? 'Cash-in-Hand' : 'Bank Accounts');
    push({ type: 'Payment', no: `EX-${e.id}`, date: e.date, narration: `${e.title}${e.notes ? ' — ' + e.notes : ''}`,
      lines: [{ ledger: head, amount: Number(e.amount) }, { ledger: bank, amount: -Number(e.amount) }] });
  }

  vouchers.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  return { ledgers: [...ledgers.values()], vouchers };
}

// ---------- Tally XML ----------
function envelope(company, reportName, body) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<ENVELOPE>
 <HEADER><TALLYREQUEST>Import Data</TALLYREQUEST></HEADER>
 <BODY>
  <IMPORTDATA>
   <REQUESTDESC>
    <REPORTNAME>${reportName}</REPORTNAME>
    <STATICVARIABLES>${company ? `<SVCURRENTCOMPANY>${esc(company)}</SVCURRENTCOMPANY>` : ''}</STATICVARIABLES>
   </REQUESTDESC>
   <REQUESTDATA>
${body}
   </REQUESTDATA>
  </IMPORTDATA>
 </BODY>
</ENVELOPE>
`;
}
function mastersXml(company, ledgers) {
  // Tally's own default ledgers (Cash) are skipped — "Create" on an
  // existing name would fail the import line.
  const body = ledgers.filter((l) => l.name !== L.cash).map((l) => {
    const gst = [];
    if (l.duty) gst.push(`<TAXTYPE>GST</TAXTYPE><GSTDUTYHEAD>${esc(l.duty)}</GSTDUTYHEAD>`);
    if (l.parent === 'Sundry Debtors' || l.parent === 'Sundry Creditors') {
      gst.push(`<GSTREGISTRATIONTYPE>${l.gstin ? 'Regular' : 'Unregistered/Consumer'}</GSTREGISTRATIONTYPE>`);
      if (l.gstin) gst.push(`<PARTYGSTIN>${esc(l.gstin)}</PARTYGSTIN>`);
      if (l.state) gst.push(`<LEDSTATENAME>${esc(l.state)}</LEDSTATENAME><STATENAME>${esc(l.state)}</STATENAME>`);
      gst.push('<COUNTRYNAME>India</COUNTRYNAME>');
      if (l.phone) gst.push(`<LEDGERMOBILE>${esc(l.phone)}</LEDGERMOBILE>`);
    }
    return `    <TALLYMESSAGE xmlns:UDF="TallyUDF">
     <LEDGER NAME="${esc(l.name)}" ACTION="Create">
      <NAME.LIST><NAME>${esc(l.name)}</NAME></NAME.LIST>
      <PARENT>${esc(l.parent)}</PARENT>
      <ISBILLWISEON>${l.billwise ? 'Yes' : 'No'}</ISBILLWISEON>
      ${gst.join('\n      ')}
     </LEDGER>
    </TALLYMESSAGE>`;
  }).join('\n');
  return envelope(company, 'All Masters', body);
}
function vouchersXml(company, vouchers) {
  const body = vouchers.map((v) => {
    const lines = v.lines.map((l) => {
      const dr = l.amount > 0;
      // Tally convention: debit = negative amount with ISDEEMEDPOSITIVE Yes.
      const bill = l.billRef ? `
       <BILLALLOCATIONS.LIST><NAME>${esc(l.billRef)}</NAME><BILLTYPE>${v.type === 'Sales' || v.type === 'Purchase' || v.type === 'Journal' ? 'New Ref' : 'Agst Ref'}</BILLTYPE><AMOUNT>${amt(-l.amount)}</AMOUNT></BILLALLOCATIONS.LIST>` : '';
      return `      <ALLLEDGERENTRIES.LIST>
       <LEDGERNAME>${esc(l.ledger)}</LEDGERNAME>
       <ISDEEMEDPOSITIVE>${dr ? 'Yes' : 'No'}</ISDEEMEDPOSITIVE>
       <ISPARTYLEDGER>${l.ledger === v.party ? 'Yes' : 'No'}</ISPARTYLEDGER>
       <AMOUNT>${amt(-l.amount)}</AMOUNT>${bill}
      </ALLLEDGERENTRIES.LIST>`;
    }).join('\n');
    const extra = [];
    if (v.party) extra.push(`<PARTYLEDGERNAME>${esc(v.party)}</PARTYLEDGERNAME>`);
    if (v.gstin) extra.push(`<PARTYGSTIN>${esc(v.gstin)}</PARTYGSTIN>`);
    if (v.pos) extra.push(`<PLACEOFSUPPLY>${esc(v.pos)}</PLACEOFSUPPLY>`);
    if (v.supplierInvoiceNo) extra.push(`<REFERENCE>${esc(v.supplierInvoiceNo)}</REFERENCE>`);
    return `    <TALLYMESSAGE xmlns:UDF="TallyUDF">
     <VOUCHER VCHTYPE="${esc(v.type)}" ACTION="Create" OBJVIEW="Accounting Voucher View">
      <DATE>${tDate(v.date)}</DATE>
      <EFFECTIVEDATE>${tDate(v.date)}</EFFECTIVEDATE>
      <VOUCHERTYPENAME>${esc(v.type)}</VOUCHERTYPENAME>
      <VOUCHERNUMBER>${esc(v.no)}</VOUCHERNUMBER>
      <PERSISTEDVIEW>Accounting Voucher View</PERSISTEDVIEW>
      ${extra.join('\n      ')}
      <NARRATION>${esc(v.narration || '')}</NARRATION>
${lines}
     </VOUCHER>
    </TALLYMESSAGE>`;
  }).join('\n');
  return envelope(company, 'Vouchers', body);
}

// ---------- Excel CA pack ----------
async function caWorkbook(d, books, totals) {
  const ExcelJS = require('exceljs');
  const wb = new ExcelJS.Workbook();
  wb.creator = 'BizYour by DILIGENCE';
  const INK = 'FF18201B', GREEN = 'FF0B6E4F', SOFT = 'FFF2F5F3';
  const money = '#,##0.00';
  const sheet = (name, header, rows, widths, moneyCols = []) => {
    const ws = wb.addWorksheet(name, { views: [{ state: 'frozen', ySplit: 1 }] });
    ws.addRow(header);
    rows.forEach((r) => ws.addRow(r));
    const h = ws.getRow(1);
    h.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    h.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: GREEN } };
    h.alignment = { vertical: 'middle' };
    h.height = 20;
    widths.forEach((w, i) => { ws.getColumn(i + 1).width = w; });
    moneyCols.forEach((c) => { ws.getColumn(c).numFmt = money; });
    if (rows.length) ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: header.length } };
    return ws;
  };

  // Summary
  const sum = wb.addWorksheet('Summary');
  sum.getColumn(1).width = 44; sum.getColumn(2).width = 18;
  const title = sum.addRow([`${d.biz.name || 'BizYour shop'} — books for the CA`]);
  title.font = { bold: true, size: 15, color: { argb: INK } };
  sum.addRow([`Period: ${d.from} to ${d.to}`]);
  sum.addRow([`GSTIN: ${d.biz.gstin || '—'}   ·   State: ${d.ownStateName || '—'}`]);
  sum.addRow([`Made with BizYour on ${new Date().toISOString().slice(0, 10)}`]).font = { color: { argb: 'FF6B7570' } };
  sum.addRow([]);
  const sec = (label) => { const r = sum.addRow([label]); r.font = { bold: true, color: { argb: GREEN } }; };
  const line = (label, v) => { const r = sum.addRow([label, round2(v)]); r.getCell(2).numFmt = money; };
  sec('Sales');
  line('Bills (count)', totals.bills); sum.lastRow.getCell(2).numFmt = '0';
  line('Total sales (incl. GST)', totals.sales);
  line('Taxable value', totals.salesTaxable);
  line('Output CGST', totals.outC); line('Output SGST', totals.outS); line('Output IGST', totals.outI);
  line('Sales returns / credit notes (incl. GST)', totals.returns);
  sum.addRow([]);
  sec('Purchases');
  line('Total purchases (incl. GST)', totals.purchases);
  line('Input CGST (from supplier bills)', totals.inC); line('Input SGST (from supplier bills)', totals.inS); line('Input IGST (from supplier bills)', totals.inI);
  line('Purchases without GST data (not claimed above)', totals.purNoGst);
  sum.addRow([]);
  sec('Money');
  line('Received from customers', totals.received);
  line('Paid to suppliers', totals.paidSuppliers);
  line('Expenses', totals.expenses);
  sum.addRow([]);
  sec('GST (after credit notes)');
  line('Output GST', totals.outputNet);
  line('Input GST (supplier bills)', totals.inputGst);
  const net = sum.addRow(['Net GST payable (output − input)', round2(totals.outputNet - totals.inputGst)]);
  net.font = { bold: true }; net.getCell(2).numFmt = money;
  sum.addRow([]);
  sum.addRow(['Notes']).font = { bold: true };
  [
    'Prices in BizYour include GST; taxable value and tax are worked out per line (bill discount spread over the lines), same as the GSTR-1 file.',
    'Same-state bills use CGST + SGST; bills to another state use IGST (from the customer\'s state / GSTIN).',
    'Purchases marked "Purchase (No GST)" either had no GST bill, or were recorded before GST was captured — check those supplier bills.',
    'Opening udhaar and old supplier dues are posted against "Opening Balances (BizYour)" so party balances match the app.',
    'Cancelled bills are left out.'
  ].forEach((t) => { const r = sum.addRow([t]); r.alignment = { wrapText: true }; sum.mergeCells(`A${r.number}:F${r.number}`); r.height = 30; });

  // Day Book
  sheet('Day Book', ['Date', 'Voucher type', 'Voucher no.', 'Party', 'Debit ledger(s)', 'Credit ledger(s)', 'Amount', 'Narration'],
    books.vouchers.map((v) => {
      const dr = v.lines.filter((l) => l.amount > 0), cr = v.lines.filter((l) => l.amount < 0);
      return [v.date, v.type, v.no, v.party || '', dr.map((l) => l.ledger).join(', '), cr.map((l) => l.ledger).join(', '),
        round2(dr.reduce((a, l) => a + l.amount, 0)), v.narration || ''];
    }), [12, 13, 13, 26, 34, 34, 14, 50], [7]);

  // Sales register
  sheet('Sales', ['Bill no.', 'Date', 'Customer', 'Customer GSTIN', 'Type', 'Place of supply', 'Taxable value', 'CGST', 'SGST', 'IGST', 'Bill total', 'Paid', 'Pending', 'Payment mode'],
    d.salesRows, [9, 12, 26, 18, 7, 18, 14, 11, 11, 11, 13, 12, 12, 13], [7, 8, 9, 10, 11, 12, 13]);
  sheet('Credit Notes', ['Credit note', 'Date', 'Against bill', 'Customer', 'Customer GSTIN', 'Taxable value', 'CGST', 'SGST', 'IGST', 'Total'],
    d.cnRows, [11, 12, 11, 26, 18, 14, 11, 11, 11, 13], [6, 7, 8, 9, 10]);
  sheet('Purchases', ['Date', 'Supplier', 'Supplier GSTIN', 'Their bill no.', 'GST data', 'Taxable value', 'CGST', 'SGST', 'IGST', 'Total', 'Paid', 'Pending'],
    d.purchaseRows, [12, 26, 18, 14, 18, 14, 11, 11, 11, 13, 12, 12], [6, 7, 8, 9, 10, 11, 12]);
  sheet('Expenses', ['Date', 'What', 'Type', 'Paid by', 'Amount', 'Notes'],
    d.expenseRows, [12, 30, 16, 11, 13, 40], [5]);
  sheet('Ledgers', ['Ledger', 'Group (Tally)', 'GSTIN', 'State'],
    books.ledgers.map((l) => [l.name, l.parent, l.gstin || '', l.state || '']), [34, 20, 18, 18]);
  return Buffer.from(await wb.xlsx.writeBuffer());
}

function readme(d, counts) {
  return [
    `BizYour — books for your CA`,
    `Shop: ${d.biz.name || ''}${d.biz.gstin ? '  ·  GSTIN ' + d.biz.gstin : ''}`,
    `Period: ${d.from} to ${d.to}`,
    '',
    'What is inside',
    `  ca-pack.xlsx          Summary, Day Book, Sales, Credit Notes, Purchases, Expenses, Ledgers`,
    `  tally-1-masters.xml   ${counts.ledgers} ledgers (customers, suppliers, sales/purchase, GST, cash/bank, expenses)`,
    `  tally-2-vouchers.xml  ${counts.vouchers} vouchers (Sales, Credit Note, Purchase, Receipt, Payment, Journal)`,
    '',
    'Import into TallyPrime',
    '  1. Open (or create) the company in Tally. Take a backup first.',
    '  2. Import > Masters > choose tally-1-masters.xml  (Behaviour: Combine / Ignore duplicates).',
    '  3. Import > Transactions > choose tally-2-vouchers.xml.',
    '  4. If Tally says a voucher type is missing, turn on Credit Note / Debit',
    '     Note in F11 (Features), then import the transactions file again.',
    '  5. Check the import log. Vouchers come in as accounting vouchers;',
    '     GST rates on the sales/purchase ledgers can be set once in Tally if you',
    '     want Tally\'s own GST reports.',
    '',
    'Good to know',
    '  - BizYour prices include GST. Taxable value + tax are split per line, the',
    '    same way as BizYour\'s GSTR-1 portal file.',
    '  - Same-state bills: CGST + SGST. Bills to another state: IGST.',
    '  - "Purchase (No GST)" = no GST bill, or recorded before GST was captured.',
    '  - Opening udhaar / old dues are posted against "Opening Balances (BizYour)".',
    '  - Cancelled bills are not included.',
    '',
    'Made with BizYour by DILIGENCE — bizyour.in'
  ].join('\r\n');
}

// ---------- minimal ZIP writer (deflate) ----------
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  return t;
})();
function crc32(buf) { let c = 0xFFFFFFFF; for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
function makeZip(files) {
  const now = new Date();
  const dosTime = ((now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1)) & 0xFFFF;
  const dosDate = (((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate()) & 0xFFFF;
  const locals = [], centrals = [];
  let offset = 0;
  for (const f of files) {
    const name = Buffer.from(f.name, 'utf8');
    const data = Buffer.isBuffer(f.data) ? f.data : Buffer.from(String(f.data), 'utf8');
    const comp = zlib.deflateRawSync(data, { level: 9 });
    const crc = crc32(data);
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(0x0800, 6); lh.writeUInt16LE(8, 8);
    lh.writeUInt16LE(dosTime, 10); lh.writeUInt16LE(dosDate, 12); lh.writeUInt32LE(crc, 14);
    lh.writeUInt32LE(comp.length, 18); lh.writeUInt32LE(data.length, 22); lh.writeUInt16LE(name.length, 26); lh.writeUInt16LE(0, 28);
    locals.push(lh, name, comp);
    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(0x0800, 8); ch.writeUInt16LE(8, 10);
    ch.writeUInt16LE(dosTime, 12); ch.writeUInt16LE(dosDate, 14); ch.writeUInt32LE(crc, 16);
    ch.writeUInt32LE(comp.length, 20); ch.writeUInt32LE(data.length, 24); ch.writeUInt16LE(name.length, 28);
    ch.writeUInt16LE(0, 30); ch.writeUInt16LE(0, 32); ch.writeUInt16LE(0, 34); ch.writeUInt16LE(0, 36); ch.writeUInt32LE(0, 38); ch.writeUInt32LE(offset, 42);
    centrals.push(ch, name);
    offset += lh.length + name.length + comp.length;
  }
  const cd = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, end]);
}

module.exports = { buildBooks, mastersXml, vouchersXml, caWorkbook, readme, makeZip, split, L };
