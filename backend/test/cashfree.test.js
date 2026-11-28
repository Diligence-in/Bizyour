'use strict';
// Cashfree one-time checkout — runs against a throwaway SQLite database
// seeded with the demo shops, plus a local stub that mimics Cashfree's
// PG Orders API (the real sandbox is unreachable from here).
// Run: `npm test` (from backend/).
//
// Covers: create-order validation + 501 without keys, stubbed order
// creation, webhook signature verification (bad / stale / good),
// idempotent activation, amount-tamper rejection, failure events,
// return-page status check (incl. extension from the current end), and
// return-URL validation. The stub mimics the REAL Cashfree API —
// v2023-08-01+ returns NO payment_link/payments.url, only
// payment_session_id (the JS SDK opens checkout). Also covers the plan
// guard: a paid tier needs a live trial or an active paid period.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { spawn, execFileSync } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const SECRET = 'test-secret-123';
const APP_ID = 'test-app-id';

// ---- Cashfree stub (in-process, so tests can inspect what was sent) ----
let stubOrderStatus = 'ACTIVE';
let stubFailOrders = false;
let lastOrderBody = null;
const stub = http.createServer((req, res) => {
  let body = '';
  req.on('data', (c) => { body += c; });
  req.on('end', () => {
    const send = (code, j) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(j)); };
    if (req.method === 'POST' && req.url === '/pg/orders') {
      let j = {};
      try { j = JSON.parse(body); } catch { return send(400, { message: 'bad json' }); }
      lastOrderBody = j;
      if (req.headers['x-client-id'] !== APP_ID || req.headers['x-client-secret'] !== SECRET) return send(401, { message: 'unauthorized' });
      if (stubFailOrders) return send(400, { message: 'bad request (stub)' });
      if (!j.order_id || !j.order_amount) return send(400, { message: 'missing fields' });
      return send(201, {
        cf_order_id: 987654321, order_id: j.order_id, order_status: 'ACTIVE',
        order_amount: j.order_amount, order_currency: 'INR',
        // Real API v2023-08-01+ returns NO payments.url / payment_link —
        // only payment_session_id; the JS SDK opens checkout from it.
        payment_session_id: 'session_test_' + j.order_id
      });
    }
    const m = req.url.match(/^\/pg\/orders\/([^/]+)$/);
    if (req.method === 'GET' && m) {
      return send(200, { order_id: decodeURIComponent(m[1]), order_status: stubOrderStatus, order_amount: 152.22, order_currency: 'INR' });
    }
    return send(404, { message: 'not found' });
  });
});

const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'bizyour-cf-test-'));
const DATA_NOK = fs.mkdtempSync(path.join(os.tmpdir(), 'bizyour-cf-test-nok-'));
const PORT = 4300 + Math.floor(Math.random() * 500);
const PORT_NOK = 4300 + Math.floor(Math.random() * 500);
const BASE = `http://127.0.0.1:${PORT}`;
const BASE_NOK = `http://127.0.0.1:${PORT_NOK}`;
let srv, srvNok, stubPort;

function api(base) {
  return async (method, p, { token, body, rawBody, headers } = {}) => {
    const r = await fetch(base + p, {
      method,
      headers: {
        ...(rawBody !== undefined ? { 'Content-Type': 'application/json' } : { 'Content-Type': 'application/json' }),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(headers || {})
      },
      body: rawBody !== undefined ? rawBody : body === undefined ? undefined : JSON.stringify(body)
    });
    const text = await r.text();
    let json = null;
    try { json = JSON.parse(text); } catch { /* non-json */ }
    return { status: r.status, json, text };
  };
}
let apiMain, apiNoKeys;
let ipSeq = 200;
async function login(base, identifier, password = 'demo1234') {
  const a = api(base);
  const r = await a('POST', '/api/auth/login', { body: { identifier, password }, headers: { 'X-Forwarded-For': `10.0.0.${ipSeq++}` } });
  assert.equal(r.status, 200, `login ${identifier}: ${r.text}`);
  return r.json.token;
}
function signWebhook(rawBody, ts = String(Date.now())) {
  return {
    signature: crypto.createHmac('sha256', SECRET).update(ts + rawBody).digest('base64'),
    timestamp: ts
  };
}
function webhookPayload(orderId, amount, type = 'PAYMENT_SUCCESS_WEBHOOK') {
  return {
    type,
    event_time: new Date().toISOString(),
    data: {
      order: { order_id: orderId, order_amount: amount, order_status: type === 'PAYMENT_SUCCESS_WEBHOOK' ? 'PAID' : 'ACTIVE' },
      payment: { cf_payment_id: 555111222, payment_status: type === 'PAYMENT_SUCCESS_WEBHOOK' ? 'SUCCESS' : 'FAILED', payment_amount: amount, payment_time: new Date().toISOString(), payment_method: { upi: {} } }
    }
  };
}
async function postWebhook(orderId, amount, type, { badSig = false, stale = false } = {}) {
  const rawBody = JSON.stringify(webhookPayload(orderId, amount, type));
  const ts = stale ? String(Date.now() - 10 * 60 * 1000) : String(Date.now());
  const sig = badSig ? 'bogus-signature==' : signWebhook(rawBody, ts).signature;
  return apiMain('POST', '/api/public/payments/webhook', {
    rawBody,
    headers: { 'x-webhook-signature': sig, 'x-webhook-timestamp': ts }
  });
}

before(async () => {
  await new Promise((resolve) => stub.listen(0, '127.0.0.1', resolve));
  stubPort = stub.address().port;
  const env = (data, port, cashfree) => ({
    ...process.env, BOS_DATA_DIR: data, PORT: String(port), DATABASE_URL: '',
    NODE_NO_WARNINGS: '1', RATE_LIMIT_DISABLED: '1',
    CASHFREE_BASE_URL: `http://127.0.0.1:${stubPort}`,
    ...(cashfree ? { CASHFREE_APP_ID: APP_ID, CASHFREE_SECRET_KEY: SECRET, CASHFREE_ENV: 'TEST' } : {})
  });
  execFileSync(process.execPath, ['seed-demo.js'], { cwd: ROOT, env: env(DATA, PORT, true), stdio: 'ignore' });
  execFileSync(process.execPath, ['seed-demo.js'], { cwd: ROOT, env: env(DATA_NOK, PORT_NOK, false), stdio: 'ignore' });
  srv = spawn(process.execPath, ['server.js'], { cwd: ROOT, env: env(DATA, PORT, true), stdio: 'ignore' });
  srvNok = spawn(process.execPath, ['server.js'], { cwd: ROOT, env: env(DATA_NOK, PORT_NOK, false), stdio: 'ignore' });
  apiMain = api(BASE);
  apiNoKeys = api(BASE_NOK);
  for (let i = 0; i < 60; i++) {
    try {
      const a = await fetch(BASE + '/api/health');
      const b = await fetch(BASE_NOK + '/api/health');
      if (a.ok && b.ok) return;
    } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error('servers did not start');
});
after(() => {
  if (srv) srv.kill();
  if (srvNok) srvNok.kill();
  stub.close();
  fs.rmSync(DATA, { recursive: true, force: true });
  fs.rmSync(DATA_NOK, { recursive: true, force: true });
});

let ownerToken, staffToken;
let paidUntilAfterMonthly = '';

test('create-order without keys answers 501 gateway_not_configured', async () => {
  const t = await login(BASE_NOK, 'demo@businessos.app');
  const r = await apiNoKeys('POST', '/api/payments/create-order', { token: t, body: { tier: 'billing', cycle: 'monthly' } });
  assert.equal(r.status, 501);
  assert.equal(r.json.error, 'gateway_not_configured');
});

test('create-order validates tier/cycle, owner-only, authed', async () => {
  ownerToken = await login(BASE, 'demo@businessos.app');
  staffToken = await login(BASE, 'counter@businessos.app', 'staff1234');
  const bad1 = await apiMain('POST', '/api/payments/create-order', { token: ownerToken, body: { tier: 'pro', cycle: 'monthly' } });
  assert.equal(bad1.status, 400);
  const bad2 = await apiMain('POST', '/api/payments/create-order', { token: ownerToken, body: { tier: 'billing', cycle: 'weekly' } });
  assert.equal(bad2.status, 400);
  const noAuth = await apiMain('POST', '/api/payments/create-order', { body: { tier: 'billing', cycle: 'monthly' } });
  assert.equal(noAuth.status, 401);
  const staff = await apiMain('POST', '/api/payments/create-order', { token: staffToken, body: { tier: 'billing', cycle: 'monthly' } });
  assert.equal(staff.status, 403);
});

test('create-order happy path: server-priced, stubbed Cashfree order', async () => {
  const r = await apiMain('POST', '/api/payments/create-order', {
    token: ownerToken,
    body: { tier: 'billing', cycle: 'monthly', return_url: `${BASE}/settings?tab=plan` },
    headers: { Origin: BASE }
  });
  assert.equal(r.status, 201, r.text);
  assert.equal(r.json.amount, 152.22);
  assert.equal(r.json.tier, 'billing');
  assert.ok(String(r.json.payment_session_id).startsWith('session_test_'));
  assert.equal(r.json.payment_url, undefined); // no hosted link exists in V4 — the JS SDK opens checkout from the session id
  assert.equal(lastOrderBody.order_amount, 152.22);
  assert.equal(lastOrderBody.order_currency, 'INR');
  assert.equal(lastOrderBody.order_meta.return_url, `${BASE}/settings?tab=plan&payment={order_id}`);
  assert.equal(lastOrderBody.customer_details.customer_phone, '9811024680');
});

test('create-order rejects an evil return URL (falls back to default)', async () => {
  const r = await apiMain('POST', '/api/payments/create-order', {
    token: ownerToken,
    body: { tier: 'billing', cycle: 'monthly', return_url: 'https://evil.example.com/steal' },
    headers: { Origin: BASE }
  });
  assert.equal(r.status, 201, r.text);
  assert.equal(lastOrderBody.order_meta.return_url, 'https://www.bizyour.in/settings?tab=plan&payment={order_id}');
});

// Plan checkout (29 Nov 2026): billing details from the checkout step
// are stored on the payment row and returned with the payment (status
// check + subscription list). Only the known fields survive — anything
// extra the client sends is dropped, never stored.
test('create-order stores billing details on the payment row', async () => {
  const billing = { name: 'Ramesh Gupta', business: 'Sharma General Store', address: '12 Main Bazaar', city: 'Delhi', state: 'Delhi', gstin: '07ABCDE1234F1Z5', email: 'owner@example.com', phone: '9811024680', evil: 'drop table' };
  const r = await apiMain('POST', '/api/payments/create-order', {
    token: ownerToken,
    body: { tier: 'billing', cycle: 'monthly', billing, return_url: `${BASE}/settings?tab=plan` },
    headers: { Origin: BASE }
  });
  assert.equal(r.status, 201, r.text);
  const st = await apiMain('GET', `/api/payments/status/${r.json.order_id}`, { token: ownerToken });
  assert.equal(st.status, 200, st.text);
  assert.deepEqual(st.json.payment.billing, { name: 'Ramesh Gupta', business: 'Sharma General Store', address: '12 Main Bazaar', city: 'Delhi', state: 'Delhi', gstin: '07ABCDE1234F1Z5', email: 'owner@example.com', phone: '9811024680' });
  const sub = await apiMain('GET', '/api/subscription', { token: ownerToken });
  const row = sub.json.payments.find((p) => p.id === st.json.payment.id);
  assert.ok(row, 'payment row present in subscription list');
  assert.equal(row.billing.name, 'Ramesh Gupta');
  assert.equal(row.billing.business, 'Sharma General Store');
});

test('create-order without billing stores null billing', async () => {
  const r = await apiMain('POST', '/api/payments/create-order', { token: ownerToken, body: { tier: 'everything', cycle: 'yearly' } });
  assert.equal(r.status, 201, r.text);
  const st = await apiMain('GET', `/api/payments/status/${r.json.order_id}`, { token: ownerToken });
  assert.equal(st.status, 200, st.text);
  assert.equal(st.json.payment.billing, null);
});

test('create-order maps a Cashfree failure to 502 + gateway_failed', async () => {
  stubFailOrders = true;
  const r = await apiMain('POST', '/api/payments/create-order', { token: ownerToken, body: { tier: 'everything', cycle: 'yearly' } });
  stubFailOrders = false;
  assert.equal(r.status, 502);
  assert.equal(r.json.error, 'cashfree_order_failed');
});

test('webhook: bad signature and stale timestamp are 401, plan untouched', async () => {
  const order = await apiMain('POST', '/api/payments/create-order', { token: ownerToken, body: { tier: 'billing', cycle: 'monthly' } });
  assert.equal(order.status, 201);
  const bad = await postWebhook(order.json.order_id, 152.22, 'PAYMENT_SUCCESS_WEBHOOK', { badSig: true });
  assert.equal(bad.status, 401);
  const stale = await postWebhook(order.json.order_id, 152.22, 'PAYMENT_SUCCESS_WEBHOOK', { stale: true });
  assert.equal(stale.status, 401);
  const sub = await apiMain('GET', '/api/subscription', { token: ownerToken });
  assert.equal(sub.json.plan_tier, null); // no tier chosen yet
});

test('webhook: success activates billing for 30 days, duplicate is a no-op', async () => {
  const order = await apiMain('POST', '/api/payments/create-order', { token: ownerToken, body: { tier: 'billing', cycle: 'monthly' } });
  assert.equal(order.status, 201);
  const ok = await postWebhook(order.json.order_id, 152.22, 'PAYMENT_SUCCESS_WEBHOOK');
  assert.equal(ok.status, 200, ok.text);
  assert.equal(ok.json.payment.status, 'approved');
  assert.ok(String(ok.json.payment.invoice_no).startsWith('SUB-'));
  const sub = await apiMain('GET', '/api/subscription', { token: ownerToken });
  assert.equal(sub.json.plan_tier, 'billing');
  assert.equal(sub.json.subscription.status, 'active');
  assert.ok(sub.json.subscription.paid_until);
  paidUntilAfterMonthly = sub.json.subscription.paid_until;
  // Extension base is the CURRENT end: the shop bought during its trial,
  // so paid_until = trial end + 30 days (no trial days lost).
  const trialEnd = new Date(sub.json.subscription.trial_ends_at.replace(' ', 'T') + 'Z').getTime();
  const paidUntil = new Date(paidUntilAfterMonthly.replace(' ', 'T') + 'Z').getTime();
  assert.ok(Math.abs(paidUntil - (trialEnd + 30 * 86400000)) < 2 * 86400000, 'paid_until = trial end + 30 days');
  // Duplicate delivery: same invoice, same end date — never double-extend.
  const dup = await postWebhook(order.json.order_id, 152.22, 'PAYMENT_SUCCESS_WEBHOOK');
  assert.equal(dup.status, 200);
  assert.equal(dup.json.already_approved, true);
  const sub2 = await apiMain('GET', '/api/subscription', { token: ownerToken });
  assert.equal(sub2.json.subscription.paid_until, paidUntilAfterMonthly);
  assert.equal(sub2.json.payments.find((p) => p.invoice_no === ok.json.payment.invoice_no).status, 'approved');
});

test('webhook: amount mismatch is ignored, never activated', async () => {
  const order = await apiMain('POST', '/api/payments/create-order', { token: ownerToken, body: { tier: 'everything', cycle: 'monthly' } });
  assert.equal(order.status, 201);
  const r = await postWebhook(order.json.order_id, 1.0, 'PAYMENT_SUCCESS_WEBHOOK');
  assert.equal(r.status, 200);
  assert.equal(r.json.ignored, true);
  assert.equal(r.json.reason, 'amount_mismatch');
  const sub = await apiMain('GET', '/api/subscription', { token: ownerToken });
  assert.equal(sub.json.plan_tier, 'billing'); // still the monthly billing plan, not everything
});

test('webhook: failed payment closes the pending order', async () => {
  const order = await apiMain('POST', '/api/payments/create-order', { token: ownerToken, body: { tier: 'everything', cycle: 'monthly' } });
  assert.equal(order.status, 201);
  const r = await postWebhook(order.json.order_id, 199.42, 'PAYMENT_FAILED_WEBHOOK');
  assert.equal(r.status, 200);
  assert.equal(r.json.failed, true);
  const st = await apiMain('GET', `/api/payments/status/${order.json.order_id}`, { token: ownerToken });
  assert.equal(st.json.payment.status, 'gateway_failed');
});

test('status check: a missed webhook is recovered from Cashfree order status', async () => {
  const order = await apiMain('POST', '/api/payments/create-order', { token: ownerToken, body: { tier: 'everything', cycle: 'yearly' } });
  assert.equal(order.status, 201);
  stubOrderStatus = 'PAID';
  const st = await apiMain('GET', `/api/payments/status/${order.json.order_id}`, { token: ownerToken });
  stubOrderStatus = 'ACTIVE';
  assert.equal(st.status, 200, st.text);
  assert.equal(st.json.payment.status, 'approved');
  // Extension: yearly bought while monthly was still active extends from
  // the CURRENT end (paid_until after monthly), not from today.
  const sub = await apiMain('GET', '/api/subscription', { token: ownerToken });
  assert.equal(sub.json.plan_tier, 'everything');
  const base = new Date(paidUntilAfterMonthly.replace(' ', 'T') + 'Z').getTime();
  const end = new Date(sub.json.subscription.paid_until.replace(' ', 'T') + 'Z').getTime();
  assert.ok(Math.abs(end - (base + 365 * 86400000)) < 2 * 86400000, 'yearly extends from current end');
});

test('status check: unknown order is 404', async () => {
  const r = await apiMain('GET', '/api/payments/status/BZ-999-nope', { token: ownerToken });
  assert.equal(r.status, 404);
});

// ---- Plan guard (Bug 2 defence in depth): a paid tier can only be
// chosen with a live trial or an active paid period; free is always OK.
async function makePlanTestOwner(email, workspaceActive, sub) {
  const bcrypt = require('bcryptjs');
  const hash = bcrypt.hashSync('password123', 10);
  const { DatabaseSync } = require('node:sqlite');
  const db = new DatabaseSync(path.join(DATA, 'business-os.db'));
  const b = db.prepare("INSERT INTO businesses (name, owner_name, workspace_activated_at) VALUES (?, ?, ?)").run('Plan Test Shop', email, workspaceActive ? '2026-01-01 00:00:00' : null);
  const bid = b.lastInsertRowid;
  db.prepare("INSERT INTO users (business_id, name, email, password_hash, role, access) VALUES (?, ?, ?, ?, 'owner', 'all')").run(bid, email, email, hash);
  if (sub) {
    db.prepare("INSERT INTO subscriptions (business_id, plan_code, trial_ends_at, paid_until, grace_days, blocked) VALUES (?, ?, ?, ?, 7, 0)").run(bid, sub.plan_code || null, sub.trial_ends_at || null, sub.paid_until || null);
  }
  db.close();
  return login(BASE, email, 'password123');
}

test('plan guard: expired shop cannot pick a paid tier, free still works', async () => {
  const t = await makePlanTestOwner('expired@bizyour.demo', true, { trial_ends_at: '2020-01-01 00:00:00' });
  const sub = await apiMain('GET', '/api/subscription', { token: t });
  assert.equal(sub.json.subscription.status, 'expired');
  const paid = await apiMain('POST', '/api/subscription/plan', { token: t, body: { plan: 'billing' } });
  assert.equal(paid.status, 403);
  assert.equal(paid.json.error, 'plan_requires_payment');
  const free = await apiMain('POST', '/api/subscription/plan', { token: t, body: { plan: 'free' } });
  assert.equal(free.status, 200, free.text);
  assert.equal(free.json.plan, 'free');
});

test('plan guard: account-only shop (no trial yet) cannot pick a paid tier', async () => {
  const t = await makePlanTestOwner('accountonly@bizyour.demo', false, null);
  const sub = await apiMain('GET', '/api/subscription', { token: t });
  assert.equal(sub.json.subscription.status, 'none');
  const paid = await apiMain('POST', '/api/subscription/plan', { token: t, body: { plan: 'everything' } });
  assert.equal(paid.status, 403);
  assert.equal(paid.json.error, 'plan_requires_payment');
});

test('plan guard: live trial allows picking a paid tier', async () => {
  const t = await makePlanTestOwner('trial@bizyour.demo', true, { trial_ends_at: '2099-01-01 00:00:00' });
  const sub = await apiMain('GET', '/api/subscription', { token: t });
  assert.equal(sub.json.subscription.status, 'trial');
  const r = await apiMain('POST', '/api/subscription/plan', { token: t, body: { plan: 'billing' } });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.json.plan, 'billing');
});

// CSP: the Cashfree SDK fetches from its own host at runtime (its .map
// file, and possibly other fetches during checkout). The live console
// proved it on 29 Nov 2026: "Connecting to
// 'https://sdk.cashfree.com/js/v3/cashfree.js.map' violates ... connect-src
// 'self' ... https://api.cashfree.com https://sandbox.cashfree.com".
// connect-src must therefore list sdk.cashfree.com as well as the API
// hosts, or the browser blocks the SDK's own requests mid-checkout.
test('CSP connect-src includes https://sdk.cashfree.com', () => {
  const { webAppCsp } = require('../security.js');
  const csp = webAppCsp();
  const connect = csp.split(';').map((d) => d.trim()).find((d) => d.startsWith('connect-src '));
  assert.ok(connect, 'connect-src directive missing from CSP: ' + csp);
  assert.ok(connect.includes('https://sdk.cashfree.com'), 'connect-src must include sdk.cashfree.com: ' + connect);
  assert.ok(connect.includes('https://api.cashfree.com'), 'connect-src must keep api.cashfree.com: ' + connect);
  assert.ok(connect.includes('https://sandbox.cashfree.com'), 'connect-src must keep sandbox.cashfree.com: ' + connect);
  assert.ok(csp.includes('script-src') && csp.includes('https://sdk.cashfree.com'), 'script-src must keep sdk.cashfree.com');
});

// CSP: the Cashfree JS SDK v3 checkout is a form POST to
// https://api.cashfree.com/pg/view/sessions/checkout (sandbox.cashfree.com
// in TEST mode). The live console proved it on 29 Nov 2026: "Sending form
// data to 'https://api.cashfree.com/pg/view/sessions/checkout' violates
// ... form-action 'self'". form-action must therefore list both API hosts,
// or the browser blocks the checkout POST and Pay does nothing.
test('CSP form-action includes Cashfree API hosts', () => {
  const { webAppCsp } = require('../security.js');
  const csp = webAppCsp();
  const formAction = csp.split(';').map((d) => d.trim()).find((d) => d.startsWith('form-action '));
  assert.ok(formAction, 'form-action directive missing from CSP: ' + csp);
  assert.ok(formAction.includes('https://api.cashfree.com'), 'form-action must include api.cashfree.com: ' + formAction);
  assert.ok(formAction.includes('https://sandbox.cashfree.com'), 'form-action must include sandbox.cashfree.com: ' + formAction);
  assert.ok(formAction.includes("'self'"), 'form-action must keep self: ' + formAction);
});
