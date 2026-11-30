'use strict';
// GST pack (30 Nov 2026) — IGST, real purchase GST and the "Send to CA"
// Tally/Excel pack. Runs against a throwaway SQLite database seeded with
// the demo shop (Sharma General Store, Delhi, GSTIN 07…). Run: `npm test`.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { spawn, execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');

const ROOT = path.join(__dirname, '..');
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'bizyour-gst-test-'));
const PORT = 5300 + Math.floor(Math.random() * 300);
const BASE = `http://127.0.0.1:${PORT}`;
const ENV = { ...process.env, BOS_DATA_DIR: DATA, PORT: String(PORT), DATABASE_URL: process.env.TEST_DATABASE_URL || '', NODE_NO_WARNINGS: '1' };
let srv, T;

async function api(method, p, { body, raw } = {}) {
  const r = await fetch(BASE + p, {
    method,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${T}`, 'X-Forwarded-For': '10.9.0.1' },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  if (raw) return { status: r.status, buf: Buffer.from(await r.arrayBuffer()), headers: r.headers };
  const text = await r.text();
  let json = null; try { json = JSON.parse(text); } catch { /* not json */ }
  return { status: r.status, json, text };
}
// Read every file out of a ZIP (local headers, deflate or store).
function unzip(buf) {
  const out = {};
  let i = 0;
  while (buf.readUInt32LE(i) === 0x04034b50) {
    const method = buf.readUInt16LE(i + 8), csize = buf.readUInt32LE(i + 18), nlen = buf.readUInt16LE(i + 26), xlen = buf.readUInt16LE(i + 28);
    const name = buf.slice(i + 30, i + 30 + nlen).toString('utf8');
    const data = buf.slice(i + 30 + nlen + xlen, i + 30 + nlen + xlen + csize);
    out[name] = method === 8 ? zlib.inflateRawSync(data) : data;
    i += 30 + nlen + xlen + csize;
  }
  return out;
}
const today = new Date().toISOString().slice(0, 10);
const month = today.slice(0, 7);

before(async () => {
  execFileSync(process.execPath, ['seed-demo.js'], { cwd: ROOT, env: ENV, stdio: 'ignore' });
  srv = spawn(process.execPath, ['server.js'], { cwd: ROOT, env: ENV, stdio: 'ignore' });
  for (let i = 0; i < 50; i++) {
    try { const r = await fetch(BASE + '/api/health'); if (r.ok) break; } catch { /* not up */ }
    await new Promise((r) => setTimeout(r, 200));
  }
  const r = await fetch(BASE + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '10.9.0.2' }, body: JSON.stringify({ identifier: 'demo@businessos.app', password: 'demo1234' }) });
  T = (await r.json()).token;
  assert.ok(T, 'logged in');
});
after(() => { if (srv) srv.kill(); fs.rmSync(DATA, { recursive: true, force: true }); });

let haryanaCust, mhGstinCust, delhiCust, product;
test('customers take a state; an unknown state is refused', async () => {
  const bad = await api('POST', '/api/customers', { body: { name: 'Bad State', state: 'Atlantis' } });
  assert.equal(bad.status, 400);
  const a = await api('POST', '/api/customers', { body: { name: 'Gurgaon Traders', state: 'Haryana' } });
  assert.equal(a.status, 201, a.text); assert.equal(a.json.customer.state, 'Haryana');
  haryanaCust = a.json.customer;
  const b = await api('POST', '/api/customers', { body: { name: 'Mumbai Mart', gstin: '27AAPFU0939F1ZV' } });
  mhGstinCust = b.json.customer;
  const c = await api('POST', '/api/customers', { body: { name: 'Chandni Chowk Store', state: 'Delhi' } });
  delhiCust = c.json.customer;
  const prods = await api('GET', '/api/products');
  product = prods.json.products.find((p) => Number(p.gst_rate) > 0 && Number(p.stock_qty) >= 10);
  assert.ok(product, 'a GST product with stock');
});

test('bill to another state is IGST; same state is CGST+SGST; GSTIN decides when no state', async () => {
  const mk = async (customer_id) => (await api('POST', '/api/invoices', { body: { customer_id, items: [{ product_id: product.id, qty: 2 }], paid_amount: 0 } })).json.invoice;
  const hr = await mk(haryanaCust.id);
  assert.equal(hr.igst, true); assert.equal(hr.place_of_supply, '06'); assert.equal(hr.place_of_supply_name, 'Haryana');
  assert.equal(hr.gst_split.igst, hr.gst_amount); assert.equal(hr.gst_split.cgst, 0);
  const mh = await mk(mhGstinCust.id);
  assert.equal(mh.igst, true); assert.equal(mh.place_of_supply, '27');
  const dl = await mk(delhiCust.id);
  assert.equal(dl.igst, false); assert.equal(round(dl.gst_split.cgst + dl.gst_split.sgst), dl.gst_amount);
  const walkin = (await api('POST', '/api/invoices', { body: { items: [{ product_id: product.id, qty: 1 }], paid_amount: 1000000 } }));
  // paid more than total is refused (unchanged rule) — walk-in default:
  const w = (await api('POST', '/api/invoices', { body: { items: [{ product_id: product.id, qty: 1 }] } })).json.invoice;
  assert.equal(walkin.status, 400); assert.equal(w.igst, false); assert.equal(w.place_of_supply, '07');
});
const round = (n) => Math.round(n * 100) / 100;

test('editing a bill to a Delhi customer switches it back to CGST+SGST', async () => {
  const inv = (await api('POST', '/api/invoices', { body: { customer_id: haryanaCust.id, items: [{ product_id: product.id, qty: 1 }] } })).json.invoice;
  assert.equal(inv.igst, true);
  const ed = await api('PUT', `/api/invoices/${inv.id}`, { body: { customer_id: delhiCust.id, items: [{ product_id: product.id, qty: 1 }] } });
  assert.equal(ed.status, 200, ed.text);
  const again = await api('GET', `/api/invoices/${inv.id}`);
  assert.equal(again.json.invoice.igst, false);
});

test('GST report splits output tax into CGST, SGST and IGST that add up', async () => {
  const r = await api('GET', `/api/reports/gst?month=${month}`);
  assert.equal(r.status, 200, r.text);
  assert.ok(r.json.igst > 0, 'has IGST');
  assert.equal(round(r.json.cgst + r.json.sgst + r.json.igst), r.json.output_gst);
  const sumRates = round(r.json.by_rate.reduce((a, x) => a + x.cgst + x.sgst + x.igst, 0));
  assert.equal(sumRates, r.json.output_gst);
});

test('GSTR-1 portal file: B2B IGST, B2C INTER summary per state', async () => {
  const r = await api('GET', `/api/reports/gstr1?month=${month}`);
  assert.equal(r.status, 200, r.text);
  const f = (await api('GET', `/api/reports/gstr1/download?month=${month}&format=json`)).json;
  const mh = f.b2b.find((x) => x.ctin === '27AAPFU0939F1ZV');
  assert.ok(mh, 'Mumbai GSTIN bill in B2B');
  assert.equal(mh.inv[0].pos, '27');
  assert.ok(mh.inv[0].itms.every((i) => i.itm_det.iamt > 0 && i.itm_det.camt === 0));
  const inter = f.b2cs.filter((x) => x.sply_ty === 'INTER');
  assert.ok(inter.some((x) => x.pos === '06' && x.iamt > 0 && x.camt === 0), 'Haryana B2C as INTER IGST');
  assert.ok(f.b2cs.some((x) => x.sply_ty === 'INTRA' && x.pos === '07'));
  assert.equal(round(r.json.cgst + r.json.sgst + r.json.igst), r.json.output_gst);
});

let sup;
test('suppliers take a GSTIN + state; a malformed GSTIN is refused', async () => {
  const bad = await api('POST', '/api/suppliers', { body: { name: 'Bad GST Co', gstin: '12345' } });
  assert.equal(bad.status, 400); assert.equal(bad.json.error, 'invalid_gstin');
  const s = await api('POST', '/api/suppliers', { body: { name: 'Karnal Agro', gstin: '06AABCK1234M1Z2', state: 'Haryana' } });
  assert.equal(s.status, 201, s.text); assert.equal(s.json.supplier.gstin, '06AABCK1234M1Z2');
  sup = s.json.supplier;
});

test('purchase with the supplier bill GST: needs GSTIN, keeps the exact bill GST, IGST from another state', async () => {
  const noGstin = (await api('POST', '/api/suppliers', { body: { name: 'Local Wala' } })).json.supplier;
  const refused = await api('POST', '/api/purchases', { body: { supplier_id: noGstin.id, gst_mode: 'bill', items: [{ product_id: product.id, qty: 10, buy_price: 118, gst_rate: 18 }] } });
  assert.equal(refused.status, 400); assert.equal(refused.json.error, 'supplier_gstin_required');
  // 10 × ₹118 incl. 18% → GST ₹180 computed; the bill says ₹179.50.
  const p = await api('POST', '/api/purchases', { body: { supplier_id: sup.id, bill_no: 'KA-77', gst_mode: 'bill', gst_amount: 179.5, items: [{ product_id: product.id, qty: 10, buy_price: 118, gst_rate: 18 }] } });
  assert.equal(p.status, 201, p.text);
  assert.equal(p.json.purchase.gst_mode, 'bill'); assert.equal(p.json.purchase.gst_amount, 179.5); assert.equal(p.json.purchase.igst, true);
  const det = await api('GET', `/api/purchases/${p.json.purchase.id}`);
  assert.equal(round(det.json.items.reduce((a, i) => a + i.gst_amount, 0)), 179.5);
  const none = await api('POST', '/api/purchases', { body: { supplier_id: noGstin.id, gst_mode: 'none', items: [{ product_id: product.id, qty: 1, buy_price: 50 }] } });
  assert.equal(none.status, 201); assert.equal(none.json.purchase.gst_amount, 0);
});

test('GST report input credit uses the bill GST; old purchases stay estimated and labelled', async () => {
  const r = await api('GET', `/api/reports/gst?month=${month}`);
  assert.ok(r.json.input_gst_actual >= 179.5);
  assert.ok(r.json.input_igst >= 179.5);
  assert.ok(['mixed', 'supplier_bill', 'product_gst_rate'].includes(r.json.input_gst_source));
  assert.equal(round(r.json.input_gst_actual + r.json.input_gst_estimated), r.json.input_gst);
  assert.equal(r.json.net_gst_payable, round(r.json.output_gst - r.json.input_gst));
});

test('Send to CA: zip with Tally masters + balanced vouchers + Excel pack', async () => {
  const from = month + '-01';
  const r = await api('GET', `/api/export/ca-pack?from=${from}&to=${today}`, { raw: true });
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-type'), /zip/);
  const files = unzip(r.buf);
  assert.deepEqual(Object.keys(files).sort(), ['READ-ME.txt', 'ca-pack.xlsx', 'tally-1-masters.xml', 'tally-2-vouchers.xml']);
  const masters = files['tally-1-masters.xml'].toString('utf8');
  assert.match(masters, /<REPORTNAME>All Masters<\/REPORTNAME>/);
  assert.match(masters, /Output IGST/); assert.match(masters, /<GSTDUTYHEAD>Integrated Tax<\/GSTDUTYHEAD>/);
  assert.match(masters, /<PARTYGSTIN>27AAPFU0939F1ZV<\/PARTYGSTIN>/);
  const vx = files['tally-2-vouchers.xml'].toString('utf8');
  const vouchers = vx.split('<VOUCHER ').slice(1);
  assert.ok(vouchers.length > 5);
  for (const v of vouchers) {
    const entries = v.split('<ALLLEDGERENTRIES.LIST>').slice(1).map((e) => Number(/<AMOUNT>(-?[\d.]+)<\/AMOUNT>/.exec(e)[1]));
    assert.ok(Math.abs(entries.reduce((a, x) => a + x, 0)) < 0.005, 'voucher balances: ' + v.slice(0, 200));
  }
  assert.match(vx, /VCHTYPE="Sales"/); assert.match(vx, /VCHTYPE="Purchase"/); assert.match(vx, /VCHTYPE="Receipt"/);
  assert.match(vx, /<LEDGERNAME>Input IGST<\/LEDGERNAME>/);
  assert.equal(files['ca-pack.xlsx'].slice(0, 2).toString(), 'PK');
  // Excel-only download
  const x = await api('GET', `/api/export/ca-pack?from=${from}&to=${today}&format=xlsx`, { raw: true });
  assert.equal(x.status, 200); assert.equal(x.buf.slice(0, 2).toString(), 'PK');
  // bad ranges
  assert.equal((await api('GET', '/api/export/ca-pack?from=2026-12-01&to=2026-01-01')).status, 400);
  assert.equal((await api('GET', '/api/export/ca-pack?from=2020-01-01&to=2026-01-01')).status, 400);
});

test('GSTR-1: inter-state bill to an unregistered buyer above ₹1 lakh goes to B2C Large', async () => {
  const s = (await api('POST', '/api/suppliers', { body: { name: 'Bulk Co' } })).json.supplier;
  await api('POST', '/api/purchases', { body: { supplier_id: s.id, gst_mode: 'none', items: [{ product_id: product.id, qty: 10, buy_price: 100 }] } });
  const big = await api('POST', '/api/invoices', { body: { customer_id: haryanaCust.id, items: [{ product_id: product.id, qty: 5, sell_price: 30000 }] } });
  assert.equal(big.status, 201, big.text);
  const sum = await api('GET', `/api/reports/gstr1?month=${month}`);
  assert.ok(sum.json.b2cl_invoices >= 1);
  const f = (await api('GET', `/api/reports/gstr1/download?month=${month}&format=json`)).json;
  assert.ok(Array.isArray(f.b2cl), 'b2cl section present');
  const hr = f.b2cl.find((x) => x.pos === '06');
  assert.ok(hr.inv.some((i) => i.inum === String(big.json.invoice.bill_no) && i.itms[0].itm_det.iamt > 0));
  // …and it is NOT double-counted in B2CS
  const b2csTax = f.b2cs.filter((x) => x.pos === '06').reduce((a, x) => a + x.iamt, 0);
  assert.ok(b2csTax < big.json.invoice.gst_amount);
});
