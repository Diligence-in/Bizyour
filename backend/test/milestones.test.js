'use strict';
// Bill milestones + admin user activity — runs against a throwaway SQLite
// database seeded with the demo shops. Run: `npm test` (from backend/).
//
// Covers: the 10th bill of the demo shop (9 seeded bills) returns
// milestone 10 and the 11th returns none; the first bill of a fresh shop
// returns milestone 1; a cancelled bill does not count, so the milestone
// fires again on the next bill; the admin user-activity endpoint lists
// shops with bill counts sorted most-active first (owner 403, anonymous
// 401); dashboard-summary carries last_bill_date for the Home nudges.

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { spawn, execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const ADMIN_EMAIL = 'admin@test.local';
const ADMIN_PASS = 'AdminPass123';
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'bizyour-milestones-test-'));
const PORT = 4700 + Math.floor(Math.random() * 200);
const BASE = `http://127.0.0.1:${PORT}`;
const ENV = {
  ...process.env, BOS_DATA_DIR: DATA, PORT: String(PORT), DATABASE_URL: '',
  NODE_NO_WARNINGS: '1', RATE_LIMIT_DISABLED: '1',
  SUPER_ADMIN_EMAIL: ADMIN_EMAIL, SUPER_ADMIN_PASSWORD: ADMIN_PASS
};
let srv;

async function api(method, p, { token, body, headers } = {}) {
  const r = await fetch(BASE + p, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(headers || {}) },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const text = await r.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* ignore */ }
  return { status: r.status, json, text, headers: r.headers };
}
async function login(identifier, password = 'demo1234') {
  const r = await api('POST', '/api/auth/login', { body: { identifier, password } });
  assert.equal(r.status, 200, `login ${identifier}: ${r.text}`);
  return r.json.token;
}
async function pickProduct(t) {
  const prods = (await api('GET', '/api/billing-products', { token: t })).json.products;
  const p = prods.find((x) => Number(x.stock_qty) >= 10);
  assert.ok(p, 'a product with stock is needed');
  return p;
}
async function makeBill(t, productId, paid = 50) {
  const r = await api('POST', '/api/invoices', {
    token: t,
    body: { items: [{ product_id: productId, qty: 1 }], paid_amount: paid, payment_mode: 'Cash' }
  });
  assert.equal(r.status, 201, `make bill: ${r.text}`);
  return r.json;
}

before(async () => {
  execFileSync(process.execPath, ['seed-demo.js'], { cwd: ROOT, env: ENV, stdio: 'ignore' });
  execFileSync(process.execPath, ['seed-mart-demo.js'], { cwd: ROOT, env: ENV, stdio: 'ignore' });
  srv = spawn(process.execPath, ['server.js'], { cwd: ROOT, env: ENV, stdio: 'ignore' });
  for (let i = 0; i < 50; i++) {
    try { const r = await fetch(BASE + '/api/health'); if (r.ok) return; } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error('server did not start');
});
after(() => { if (srv) srv.kill(); fs.rmSync(DATA, { recursive: true, force: true }); });

const today = new Date().toISOString().slice(0, 10);
let freshTok, freshProductId, freshBillId;

test('10th bill returns milestone 10; 11th bill returns none', async () => {
  // The demo seed has 9 sale bills for Sharma General Store.
  const t = await login('demo@businessos.app');
  const p = await pickProduct(t);
  const tenth = await makeBill(t, p.id);
  assert.deepEqual(tenth.milestone, { milestone: 10, totalBills: 10 });
  const eleventh = await makeBill(t, p.id);
  assert.equal(eleventh.milestone, undefined);
});

test('first bill of a fresh shop returns milestone 1', async () => {
  // Build a verified account directly (empty business, no pending OTP),
  // the state verify-otp leaves behind — same pattern as api.test.js.
  const bcrypt = require('bcryptjs');
  const hash = bcrypt.hashSync('password123', 10);
  const { DatabaseSync } = require('node:sqlite');
  const db = new DatabaseSync(path.join(DATA, 'business-os.db'));
  const b = db.prepare("INSERT INTO businesses (name, owner_name) VALUES ('', 'Milestone Owner')").run();
  db.prepare("INSERT INTO users (business_id, name, email, password_hash, role, access) VALUES (?, 'Milestone Owner', 'milestone@bizyour.demo', ?, 'owner', 'all')").run(b.lastInsertRowid, hash);
  db.close();
  freshTok = await login('milestone@bizyour.demo', 'password123');
  const act = await api('POST', '/api/workspace/activate', { token: freshTok, body: { name: 'Milestone Shop', city: 'Delhi' } });
  assert.equal(act.status, 200, `workspace activate: ${act.text}`);
  const prod = await api('POST', '/api/products', { token: freshTok, body: { name: 'Test Item', sell_price: 50, stock_qty: 100 } });
  assert.equal(prod.status, 201, `create product: ${prod.text}`);
  freshProductId = prod.json.product.id;
  const first = await makeBill(freshTok, freshProductId);
  freshBillId = first.invoice.id;
  assert.deepEqual(first.milestone, { milestone: 1, totalBills: 1 });
});

test('a cancelled bill does not count — the milestone fires again', async () => {
  const cancel = await api('POST', `/api/invoices/${freshBillId}/cancel`, { token: freshTok, body: { reason: 'test cancel' } });
  assert.equal(cancel.status, 200, cancel.text);
  const again = await makeBill(freshTok, freshProductId);
  assert.deepEqual(again.milestone, { milestone: 1, totalBills: 1 });
});

test('admin user-activity lists shops with bill counts, most active first', async () => {
  const adminTok = await login(ADMIN_EMAIL, ADMIN_PASS);
  const r = await api('GET', '/api/admin/user-activity', { token: adminTok });
  assert.equal(r.status, 200, r.text);
  assert.ok(Array.isArray(r.json.users));
  const sharma = r.json.users.find((u) => u.shop === 'Sharma General Store');
  assert.ok(sharma, 'Sharma General Store must be listed');
  assert.ok(sharma.total_bills >= 11, `Sharma total_bills: ${sharma.total_bills}`);
  assert.equal(sharma.last_bill_date, today);
  assert.equal(sharma.regular, true);
  // Sorted by total bills descending — the first row is the most active.
  const max = Math.max(...r.json.users.map((u) => u.total_bills));
  assert.equal(r.json.users[0].total_bills, max);
  const fresh = r.json.users.find((u) => u.shop === 'Milestone Shop');
  assert.ok(fresh, 'Milestone Shop must be listed');
  assert.equal(fresh.total_bills, 1);
  assert.equal(fresh.regular, true);
  // Owner is 403, anonymous is 401 on this admin route.
  const ownerTok = await login('demo@businessos.app');
  assert.equal((await api('GET', '/api/admin/user-activity', { token: ownerTok })).status, 403);
  assert.equal((await api('GET', '/api/admin/user-activity')).status, 401);
});

test('dashboard-summary carries last_bill_date for the Home nudges', async () => {
  const t = await login('demo@businessos.app');
  const r = await api('GET', '/api/dashboard-summary', { token: t });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.json.last_bill_date, today);
});
