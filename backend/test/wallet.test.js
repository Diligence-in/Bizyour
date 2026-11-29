'use strict';
// Wallet Ledger — runs against a throwaway SQLite database seeded with the
// demo shops. Run: `npm test` (from backend/).
//
// Covers: empty ledger (no seeded wallets), wallet CRUD + validation,
// manual in/out entries with running balances, bill-with-wallet (paid
// amount lands in the wallet), bill-without-wallet (no movement), bill
// with an unknown wallet id (bill still succeeds, no movement), vasuli
// payment into a wallet, bill cancel reverses its wallet entries,
// expense with a wallet (out) + expense delete reverses, wallet delete
// refused while entries exist, and cross-business isolation.

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { spawn, execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'bizyour-wallet-test-'));
const PORT = 4500 + Math.floor(Math.random() * 400);
const BASE = `http://127.0.0.1:${PORT}`;
const ENV = { ...process.env, BOS_DATA_DIR: DATA, PORT: String(PORT), DATABASE_URL: '', NODE_NO_WARNINGS: '1' };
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
let ipSeq = 30;
async function login(identifier, password = 'demo1234') {
  const r = await api('POST', '/api/auth/login', { body: { identifier, password }, headers: { 'X-Forwarded-For': `10.0.1.${ipSeq++}` } });
  assert.equal(r.status, 200, `login ${identifier}: ${r.text}`);
  return r.json.token;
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

async function makeWallet(t, name, opening = 0, type = 'cash') {
  const r = await api('POST', '/api/wallets', { token: t, body: { name, type, opening_balance: opening } });
  assert.equal(r.status, 201, `create wallet ${name}: ${r.text}`);
  return r.json.wallet;
}
async function walletBalance(t, id) {
  const r = await api('GET', `/api/wallets/${id}`, { token: t });
  assert.equal(r.status, 200, `wallet ${id}: ${r.text}`);
  return r.json.wallet.balance;
}
async function pickProduct(t) {
  const prods = (await api('GET', '/api/billing-products', { token: t })).json.products;
  const p = prods.find((x) => Number(x.stock_qty) >= 10);
  assert.ok(p, 'a product with stock is needed');
  return p;
}

test('ledger starts empty — no wallets are seeded', async () => {
  const t = await login('demo@businessos.app');
  const r = await api('GET', '/api/wallets', { token: t });
  assert.equal(r.status, 200);
  assert.deepEqual(r.json.wallets, []);
  assert.equal(r.json.total, 0);
});

test('wallet create + validation + rename', async () => {
  const t = await login('demo@businessos.app');
  const bad = await api('POST', '/api/wallets', { token: t, body: { name: '   ' } });
  assert.equal(bad.status, 400);
  const w = await makeWallet(t, 'Test Cash', 500, 'cash');
  assert.equal(w.name, 'Test Cash');
  assert.equal(w.type, 'cash');
  assert.equal(w.balance, 500);
  const renamed = await api('PUT', `/api/wallets/${w.id}`, { token: t, body: { name: 'Test Cash Renamed', opening_balance: 600 } });
  assert.equal(renamed.status, 200);
  assert.equal(renamed.json.wallet.name, 'Test Cash Renamed');
  assert.equal(renamed.json.wallet.balance, 600);
  // Cleanup: empty wallet deletes cleanly.
  assert.equal((await api('DELETE', `/api/wallets/${w.id}`, { token: t })).status, 200);
});

test('manual entries move the balance and keep a running balance', async () => {
  const t = await login('demo@businessos.app');
  const w = await makeWallet(t, 'Manual Wallet', 100, 'wallet');
  const e1 = await api('POST', `/api/wallets/${w.id}/entries`, { token: t, body: { direction: 'in', amount: 200, note: 'cash in' } });
  assert.equal(e1.status, 201, e1.text);
  const e2 = await api('POST', `/api/wallets/${w.id}/entries`, { token: t, body: { direction: 'out', amount: 50, note: 'cash out' } });
  assert.equal(e2.status, 201, e2.text);
  const bad = await api('POST', `/api/wallets/${w.id}/entries`, { token: t, body: { direction: 'sideways', amount: 10 } });
  assert.equal(bad.status, 400);
  const d = await api('GET', `/api/wallets/${w.id}`, { token: t });
  assert.equal(d.json.wallet.balance, 250);
  assert.equal(d.json.entries.length, 2);
  assert.equal(d.json.entries[0].balance_after, 300);
  assert.equal(d.json.entries[1].balance_after, 250);
  // A manual entry can be deleted; an empty wallet then deletes too.
  assert.equal((await api('DELETE', `/api/wallets/${w.id}/entries/${e2.json.entry.id}`, { token: t })).status, 200);
  assert.equal(await walletBalance(t, w.id), 300);
  assert.equal((await api('DELETE', `/api/wallets/${w.id}/entries/${e1.json.entry.id}`, { token: t })).status, 200);
  assert.equal((await api('DELETE', `/api/wallets/${w.id}`, { token: t })).status, 200);
});

test('bill with a wallet lands its paid amount in the wallet; bill without one does not move it', async () => {
  const t = await login('demo@businessos.app');
  const p = await pickProduct(t);
  const price = Number(p.sell_price);
  assert.ok(price > 0, 'product price must be positive');
  const w = await makeWallet(t, 'Bill Wallet', 1000, 'cash');
  const b1 = await api('POST', '/api/invoices', {
    token: t,
    body: { items: [{ product_id: p.id, qty: 1 }], paid_amount: price, payment_mode: 'Cash', wallet_id: w.id }
  });
  assert.equal(b1.status, 201, b1.text);
  assert.equal(await walletBalance(t, w.id), 1000 + price);
  const b2 = await api('POST', '/api/invoices', {
    token: t,
    body: { items: [{ product_id: p.id, qty: 1 }], paid_amount: price, payment_mode: 'Cash' }
  });
  assert.equal(b2.status, 201, b2.text);
  assert.equal(await walletBalance(t, w.id), 1000 + price);
  // An unknown wallet id never blocks the bill and moves nothing.
  const b3 = await api('POST', '/api/invoices', {
    token: t,
    body: { items: [{ product_id: p.id, qty: 1 }], paid_amount: price, payment_mode: 'Cash', wallet_id: 999999 }
  });
  assert.equal(b3.status, 201, b3.text);
  assert.equal(await walletBalance(t, w.id), 1000 + price);
  // Cancelling the wallet-linked bill reverses its entry exactly — and
  // while the entry exists the wallet cannot be deleted.
  const delBefore = await api('DELETE', `/api/wallets/${w.id}`, { token: t });
  assert.equal(delBefore.status, 400);
  assert.equal(delBefore.json.error, 'wallet_has_transactions');
  const cancel = await api('POST', `/api/invoices/${b1.json.invoice.id}/cancel`, { token: t, body: { reason: 'test cancel' } });
  assert.equal(cancel.status, 200, cancel.text);
  assert.equal(await walletBalance(t, w.id), 1000);
  // The cancel reversed the entry, so the wallet is empty again and deletes.
  assert.equal((await api('DELETE', `/api/wallets/${w.id}`, { token: t })).status, 200);
});

test('bill with wallet + direction out deducts; edit flips direction and blank keeps it', async () => {
  const t = await login('demo@businessos.app');
  const p = await pickProduct(t);
  const price = Number(p.sell_price);
  assert.ok(price > 0, 'product price must be positive');
  const w = await makeWallet(t, 'InOut Wallet', 1000, 'cash');
  // Direction 'out' deducts the paid amount from the wallet.
  const b1 = await api('POST', '/api/invoices', {
    token: t,
    body: { items: [{ product_id: p.id, qty: 1 }], paid_amount: price, payment_mode: 'Cash', wallet_id: w.id, wallet_direction: 'out' }
  });
  assert.equal(b1.status, 201, b1.text);
  assert.equal(await walletBalance(t, w.id), 1000 - price);
  // Direction 'in' (explicit) adds it on a second bill.
  const b2 = await api('POST', '/api/invoices', {
    token: t,
    body: { items: [{ product_id: p.id, qty: 1 }], paid_amount: price, payment_mode: 'Cash', wallet_id: w.id, wallet_direction: 'in' }
  });
  assert.equal(b2.status, 201, b2.text);
  assert.equal(await walletBalance(t, w.id), 1000);
  // A direction with no wallet moves nothing and never blocks the bill.
  const b3 = await api('POST', '/api/invoices', {
    token: t,
    body: { items: [{ product_id: p.id, qty: 1 }], paid_amount: price, payment_mode: 'Cash', wallet_direction: 'out' }
  });
  assert.equal(b3.status, 201, b3.text);
  assert.equal(await walletBalance(t, w.id), 1000);
  // Edit the first bill (out) to 'in' — the entry is re-derived as 'in',
  // so the wallet now holds opening + both bills as 'in'.
  const e1 = await api('PUT', `/api/invoices/${b1.json.invoice.id}`, {
    token: t,
    body: { items: [{ product_id: p.id, qty: 1 }], paid_amount: price, payment_mode: 'Cash', wallet_id: w.id, wallet_direction: 'in' }
  });
  assert.equal(e1.status, 200, e1.text);
  assert.equal(await walletBalance(t, w.id), 1000 + 2 * price);
  // Edit again with a blank wallet — the bill keeps its wallet + 'in'.
  const e2 = await api('PUT', `/api/invoices/${b1.json.invoice.id}`, {
    token: t,
    body: { items: [{ product_id: p.id, qty: 1 }], paid_amount: price, payment_mode: 'Cash' }
  });
  assert.equal(e2.status, 200, e2.text);
  assert.equal(await walletBalance(t, w.id), 1000 + 2 * price);
});

test('vasuli payment into a wallet, and an expense out of a wallet', async () => {
  const t = await login('demo@businessos.app');
  const p = await pickProduct(t);
  const price = Number(p.sell_price);
  assert.ok(price > 0, 'product price must be positive');
  const payAmt = Math.min(40, price);
  const w = await makeWallet(t, 'Vasuli Wallet', 0, 'bank');
  // An unpaid bill, then a collected payment into the wallet.
  const b = await api('POST', '/api/invoices', {
    token: t,
    body: { items: [{ product_id: p.id, qty: 1 }], paid_amount: 0 }
  });
  assert.equal(b.status, 201, b.text);
  const pay = await api('POST', `/api/invoices/${b.json.invoice.id}/payments`, {
    token: t, body: { amount: payAmt, mode: 'Cash', wallet_id: w.id }
  });
  assert.equal(pay.status, 201, pay.text);
  assert.equal(await walletBalance(t, w.id), payAmt);
  // An expense out of the same wallet, then deleting the expense reverses it.
  const ex = await api('POST', '/api/expenses', {
    token: t, body: { title: 'Test expense', category: 'Other', amount: 15, date: '2026-11-29', wallet_id: w.id }
  });
  assert.equal(ex.status, 201, ex.text);
  assert.equal(await walletBalance(t, w.id), payAmt - 15);
  assert.equal((await api('DELETE', `/api/expenses/${ex.json.expense.id}`, { token: t })).status, 200);
  assert.equal(await walletBalance(t, w.id), payAmt);
});

test('wallets are isolated per business', async () => {
  const a = await login('demo@businessos.app');
  const w = await makeWallet(a, 'Private Wallet', 10, 'cash');
  const b = await login('fresh@bizyour.demo');
  assert.equal((await api('GET', `/api/wallets/${w.id}`, { token: b })).status, 404);
  assert.equal((await api('POST', `/api/wallets/${w.id}/entries`, { token: b, body: { direction: 'in', amount: 5 } })).status, 404);
  assert.equal((await api('DELETE', `/api/wallets/${w.id}`, { token: b })).status, 404);
  // The owner's own list is untouched by the other business.
  const mine = await api('GET', '/api/wallets', { token: a });
  assert.ok(mine.json.wallets.some((x) => x.id === w.id));
});
