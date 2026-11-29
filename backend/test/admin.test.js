'use strict';
// DILIGENCE super-admin panel + Prices & offers — runs against a throwaway
// SQLite database seeded with the demo shops, plus a local stub that
// mimics Cashfree's PG Orders API. Run: `npm test` (from backend/).
//
// Covers: superadmin login (platform_admins) vs owner 403 / anonymous
// 401 on every admin route; admin summary/businesses/detail/users;
// public plan-prices defaults; admin price edits reflected in the public
// prices and in create-order amounts; offer CRUD + validation; a percent
// offer cutting the checkout amount (stub captures it) with the offer
// snapshotted on the payment row; a free_days offer extending the paid
// period on webhook activation; manual claim approve/reject; admin
// extend/block/unblock; user block/unblock + last-owner guards; legacy
// plans editor.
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
const ADMIN_EMAIL = 'admin@test.local';
const ADMIN_PASS = 'AdminPass123';

// ---- Cashfree stub (in-process, so tests can inspect what was sent) ----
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
      if (!j.order_id || !j.order_amount) return send(400, { message: 'missing fields' });
      return send(201, {
        cf_order_id: 987654321, order_id: j.order_id, order_status: 'ACTIVE',
        order_amount: j.order_amount, order_currency: 'INR',
        payment_session_id: 'session_test_' + j.order_id
      });
    }
    return send(404, { message: 'not found' });
  });
});

const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'bizyour-admin-test-'));
const PORT = 4600 + Math.floor(Math.random() * 300);
const BASE = `http://127.0.0.1:${PORT}`;
let srv, stubPort;

async function api(method, p, { token, body, rawBody, headers } = {}) {
  const r = await fetch(BASE + p, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(headers || {})
    },
    body: rawBody !== undefined ? rawBody : body === undefined ? undefined : JSON.stringify(body)
  });
  const text = await r.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* non-json */ }
  return { status: r.status, json, text };
}
let ipSeq = 80;
async function login(identifier, password = 'demo1234') {
  const r = await api('POST', '/api/auth/login', { body: { identifier, password }, headers: { 'X-Forwarded-For': `10.0.2.${ipSeq++}` } });
  assert.equal(r.status, 200, `login ${identifier}: ${r.text}`);
  return r.json.token;
}
function signWebhook(rawBody, ts = String(Date.now())) {
  return crypto.createHmac('sha256', SECRET).update(ts + rawBody).digest('base64');
}

before(async () => {
  await new Promise((resolve) => stub.listen(0, '127.0.0.1', resolve));
  stubPort = stub.address().port;
  const ENV = {
    ...process.env, BOS_DATA_DIR: DATA, PORT: String(PORT), DATABASE_URL: '',
    NODE_NO_WARNINGS: '1', RATE_LIMIT_DISABLED: '1',
    CASHFREE_BASE_URL: `http://127.0.0.1:${stubPort}`,
    CASHFREE_APP_ID: APP_ID, CASHFREE_SECRET_KEY: SECRET, CASHFREE_ENV: 'TEST',
    SUPER_ADMIN_EMAIL: ADMIN_EMAIL, SUPER_ADMIN_PASSWORD: ADMIN_PASS
  };
  execFileSync(process.execPath, ['seed-demo.js'], { cwd: ROOT, env: ENV, stdio: 'ignore' });
  srv = spawn(process.execPath, ['server.js'], { cwd: ROOT, env: ENV, stdio: 'ignore' });
  for (let i = 0; i < 60; i++) {
    try { const r = await fetch(BASE + '/api/health'); if (r.ok) return; } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error('server did not start');
});
after(() => { if (srv) srv.kill(); stub.close(); fs.rmSync(DATA, { recursive: true, force: true }); });

let adminTok, ownerTok, bizId;
async function publicPrices() {
  const r = await api('GET', '/api/public/plan-prices');
  assert.equal(r.status, 200, `public prices: ${r.text}`);
  return r.json;
}

test('superadmin login works; owner is 403 and anonymous is 401 on admin routes', async () => {
  adminTok = await login(ADMIN_EMAIL, ADMIN_PASS);
  const me = await api('GET', '/api/me', { token: adminTok });
  assert.equal(me.status, 200);
  assert.equal(me.json.user.role, 'superadmin');
  assert.equal(me.json.business, null);
  ownerTok = await login('demo@businessos.app');
  const denied = await api('GET', '/api/admin/summary', { token: ownerTok });
  assert.equal(denied.status, 403);
  assert.equal(denied.json.error, 'admin_only');
  const anon = await api('GET', '/api/admin/summary');
  assert.equal(anon.status, 401);
  const deniedPrices = await api('PUT', '/api/admin/prices', { token: ownerTok, body: { billing: { monthly: 1, yearly: 1 }, everything: { monthly: 1, yearly: 1 } } });
  assert.equal(deniedPrices.status, 403);
});

test('public plan-prices carry the locked defaults', async () => {
  const p = await publicPrices();
  assert.equal(p.prices.billing.monthly.base, 129);
  assert.equal(p.prices.billing.monthly.effective, 129);
  assert.equal(p.prices.billing.monthly.total, 152.22);
  assert.equal(p.prices.billing.yearly.base, 1299);
  assert.equal(p.prices.billing.yearly.total, 1532.82);
  assert.equal(p.prices.everything.monthly.base, 169);
  assert.equal(p.prices.everything.monthly.total, 199.42);
  assert.equal(p.prices.everything.yearly.base, 1699);
  assert.equal(p.prices.everything.yearly.total, 2004.82);
  assert.deepEqual(p.offers, []);
});

test('admin price edit flows into the public prices; validation rejects bad values', async () => {
  const bad = await api('PUT', '/api/admin/prices', { token: adminTok, body: { billing: { monthly: -5, yearly: 1299 }, everything: { monthly: 169, yearly: 1699 } } });
  assert.equal(bad.status, 400);
  const ok = await api('PUT', '/api/admin/prices', { token: adminTok, body: { billing: { monthly: 149, yearly: 1499 }, everything: { monthly: 169, yearly: 1699 } } });
  assert.equal(ok.status, 200, `set prices: ${ok.text}`);
  assert.equal(ok.json.prices.billing.monthly, 149);
  const p = await publicPrices();
  assert.equal(p.prices.billing.monthly.base, 149);
  assert.equal(p.prices.billing.monthly.total, 175.82);
  // restore the locked defaults
  const back = await api('PUT', '/api/admin/prices', { token: adminTok, body: { billing: { monthly: 129, yearly: 1299 }, everything: { monthly: 169, yearly: 1699 } } });
  assert.equal(back.status, 200);
  assert.equal((await publicPrices()).prices.billing.monthly.base, 129);
});

test('percent offer cuts the checkout amount and is snapshotted on the payment row', async () => {
  const c = await api('POST', '/api/admin/offers', { token: adminTok, body: { name: 'Launch 20% off', tier: 'billing', cycle: 'monthly', kind: 'percent', value: 20, is_active: true } });
  assert.equal(c.status, 201, `create offer: ${c.text}`);
  const offerId = c.json.offer.id;
  const p = await publicPrices();
  assert.equal(p.prices.billing.monthly.effective, 103.2);
  assert.equal(p.prices.billing.monthly.total, 121.78);
  assert.equal(p.prices.billing.monthly.offer.id, offerId);
  assert.equal(p.prices.everything.monthly.effective, 169); // untouched tier
  lastOrderBody = null;
  const o = await api('POST', '/api/payments/create-order', { token: ownerTok, body: { tier: 'billing', cycle: 'monthly', return_url: 'https://www.bizyour.in/settings?tab=plan' } });
  assert.equal(o.status, 201, `create-order: ${o.text}`);
  assert.equal(o.json.amount, 121.78);
  assert.equal(lastOrderBody.order_amount, 121.78);
  assert.equal(o.json.offer.id, offerId);
  const pays = await api('GET', '/api/admin/payments', { token: adminTok });
  assert.equal(pays.status, 200);
  // publicSubPayment carries no gateway order id — match the fresh row
  // by its discounted amount + tier + pending-gateway status.
  const row = pays.json.payments.find((x) => x.amount === 121.78 && x.tier === 'billing' && x.status === 'gateway_pending');
  assert.ok(row, 'payment row listed for admin');
  assert.equal(row.offer && row.offer.id, offerId);
  assert.equal(row.offer.kind, 'percent');
  // deactivate -> price back to base
  const off = await api('PUT', `/api/admin/offers/${offerId}`, { token: adminTok, body: { is_active: false } });
  assert.equal(off.status, 200);
  assert.equal((await publicPrices()).prices.billing.monthly.effective, 129);
  const del = await api('DELETE', `/api/admin/offers/${offerId}`, { token: adminTok });
  assert.equal(del.status, 200);
  assert.equal((await publicPrices()).offers.length, 0);
});

test('offer validation rejects bad kind, percent > 100 and inverted dates', async () => {
  const bad1 = await api('POST', '/api/admin/offers', { token: adminTok, body: { name: 'x', kind: 'bogus', value: 10 } });
  assert.equal(bad1.status, 400);
  const bad2 = await api('POST', '/api/admin/offers', { token: adminTok, body: { name: 'x', kind: 'percent', value: 150 } });
  assert.equal(bad2.status, 400);
  const bad3 = await api('POST', '/api/admin/offers', { token: adminTok, body: { name: 'x', kind: 'flat', value: 10, starts_at: '2026-12-10', ends_at: '2026-12-01' } });
  assert.equal(bad3.status, 400);
  const bad4 = await api('POST', '/api/admin/offers', { token: adminTok, body: { name: 'x', kind: 'free_days', value: 0 } });
  assert.equal(bad4.status, 400);
  const missing = await api('PUT', '/api/admin/offers/999999', { token: adminTok, body: { is_active: false } });
  assert.equal(missing.status, 404);
});

test('admin summary, businesses, detail and users list metadata (no password hashes)', async () => {
  const s = await api('GET', '/api/admin/summary', { token: adminTok });
  assert.equal(s.status, 200, `summary: ${s.text}`);
  assert.ok(s.json.total_businesses >= 1);
  assert.ok(s.json.by_status && typeof s.json.by_status.trial === 'number');
  assert.ok(Array.isArray(s.json.signup_trend_14d) && s.json.signup_trend_14d.length === 14);
  assert.ok(Array.isArray(s.json.recent_signups));
  if (s.json.recent_signups.length > 0) {
    assert.ok(typeof s.json.recent_signups[0].shop === 'string');
    assert.ok(typeof s.json.recent_signups[0].onboarding.pct === 'number', 'recent signups carry onboarding.pct');
  }
  if (s.json.onboarding_stuck_list.length > 0) {
    assert.ok(typeof s.json.onboarding_stuck_list[0].pct === 'number', 'stuck list carries pct');
  }
  const b = await api('GET', '/api/admin/businesses', { token: adminTok });
  assert.equal(b.status, 200);
  assert.ok(b.json.businesses.length >= 1);
  bizId = b.json.businesses[0].id;
  assert.ok(b.json.businesses[0].subscription && b.json.businesses[0].subscription.status);
  assert.ok(typeof b.json.businesses[0].plan === 'string', 'businesses list carries the plan tier');
  const d = await api('GET', `/api/admin/businesses/${bizId}/detail`, { token: adminTok });
  assert.equal(d.status, 200, `detail: ${d.text}`);
  assert.equal(d.json.business.id, bizId);
  assert.ok(typeof d.json.business.plan === 'string', 'detail carries the plan tier');
  assert.ok(Array.isArray(d.json.subscription_rows));
  assert.ok(Array.isArray(d.json.payments));
  const u = await api('GET', '/api/admin/users', { token: adminTok });
  assert.equal(u.status, 200);
  assert.ok(u.json.users.length >= 2);
  assert.ok(u.json.users.every((x) => !('password_hash' in x)));
  assert.ok(u.json.users.some((x) => x.email === 'demo@businessos.app' && x.business_name));
  const missing = await api('GET', '/api/admin/businesses/999999/detail', { token: adminTok });
  assert.equal(missing.status, 404);
});

test('manual claim approve extends the shop; reject closes the claim', async () => {
  const claim = await api('POST', '/api/subscription/claim', { token: ownerTok, body: { plan_code: 'monthly', amount: 100, reference: 'UTR-ADMIN-1' } });
  assert.equal(claim.status, 201, `claim: ${claim.text}`);
  const ap = await api('POST', `/api/admin/payments/${claim.json.payment.id}/approve`, { token: adminTok });
  assert.equal(ap.status, 200, `approve: ${ap.text}`);
  assert.equal(ap.json.payment.status, 'approved');
  assert.ok(ap.json.payment.invoice_no.startsWith('SUB-'));
  assert.equal(ap.json.subscription.status, 'active');
  const again = await api('POST', `/api/admin/payments/${claim.json.payment.id}/approve`, { token: adminTok });
  assert.equal(again.status, 400); // no longer pending
  const claim2 = await api('POST', '/api/subscription/claim', { token: ownerTok, body: { plan_code: 'monthly', amount: 100, reference: 'UTR-ADMIN-2' } });
  assert.equal(claim2.status, 201);
  const rj = await api('POST', `/api/admin/payments/${claim2.json.payment.id}/reject`, { token: adminTok });
  assert.equal(rj.status, 200);
  assert.equal(rj.json.payment.status, 'rejected');
});

test('admin extend / block / unblock a shop', async () => {
  const before = (await api('GET', `/api/admin/businesses/${bizId}/detail`, { token: adminTok })).json;
  const ext = await api('POST', `/api/admin/businesses/${bizId}/extend`, { token: adminTok, body: { days: 7 } });
  assert.equal(ext.status, 200, `extend: ${ext.text}`);
  const after = (await api('GET', `/api/admin/businesses/${bizId}/detail`, { token: adminTok })).json;
  assert.ok(new Date(after.subscription.ends_at) > new Date(before.subscription.ends_at || '2000-01-01'));
  const blk = await api('POST', `/api/admin/businesses/${bizId}/block`, { token: adminTok, body: { blocked: true } });
  assert.equal(blk.status, 200);
  assert.equal(blk.json.subscription.status, 'blocked');
  const unblk = await api('POST', `/api/admin/businesses/${bizId}/block`, { token: adminTok, body: { blocked: false } });
  assert.equal(unblk.status, 200);
  assert.notEqual(unblk.json.subscription.status, 'blocked');
  const bad = await api('POST', '/api/admin/businesses/999999/extend', { token: adminTok, body: { days: 7 } });
  assert.equal(bad.status, 404);
});

test('admin user block/unblock and last-owner guards', async () => {
  const users = (await api('GET', `/api/admin/businesses/${bizId}/users`, { token: adminTok })).json.users;
  const staff = users.find((u) => u.role === 'staff');
  assert.ok(staff, 'demo staff user exists');
  const owner = users.find((u) => u.role === 'owner');
  const blk = await api('POST', `/api/admin/users/${staff.id}/block`, { token: adminTok, body: { blocked: true } });
  assert.equal(blk.status, 200);
  assert.equal(blk.json.user.blocked, true);
  const role = await api('PUT', `/api/admin/users/${staff.id}/role`, { token: adminTok, body: { role: 'staff', access: 'stock' } });
  assert.equal(role.status, 200);
  assert.equal(role.json.user.access, 'stock');
  const unblk = await api('POST', `/api/admin/users/${staff.id}/block`, { token: adminTok, body: { blocked: false } });
  assert.equal(unblk.status, 200);
  assert.equal(unblk.json.user.blocked, false);
  const lastOwnerRole = await api('PUT', `/api/admin/users/${owner.id}/role`, { token: adminTok, body: { role: 'staff', access: 'billing' } });
  assert.equal(lastOwnerRole.status, 400);
  assert.equal(lastOwnerRole.json.error, 'last_owner');
  const lastOwnerDel = await api('DELETE', `/api/admin/users/${owner.id}`, { token: adminTok });
  assert.equal(lastOwnerDel.status, 400);
  assert.equal(lastOwnerDel.json.error, 'last_owner');
  const missing = await api('POST', '/api/admin/users/999999/block', { token: adminTok, body: { blocked: true } });
  assert.equal(missing.status, 404);
});

test('legacy plans editor still works', async () => {
  const plans = await api('GET', '/api/admin/plans', { token: adminTok });
  assert.equal(plans.status, 200);
  assert.ok(plans.json.plans.some((p) => p.code === 'monthly'));
  const monthly = plans.json.plans.find((p) => p.code === 'monthly');
  const upd = await api('PUT', '/api/admin/plans/monthly', { token: adminTok, body: { price: monthly.price, duration_days: monthly.duration_days, grace_days: monthly.grace_days } });
  assert.equal(upd.status, 200);
  const bad = await api('PUT', '/api/admin/plans/monthly', { token: adminTok, body: { price: -1 } });
  assert.equal(bad.status, 400);
  const missing = await api('PUT', '/api/admin/plans/nope', { token: adminTok, body: { price: 1 } });
  assert.equal(missing.status, 404);
});

test('free_days offer extends the paid period on webhook activation', async () => {
  const c = await api('POST', '/api/admin/offers', { token: adminTok, body: { name: '30 free days', tier: 'billing', cycle: 'monthly', kind: 'free_days', value: 30, is_active: true } });
  assert.equal(c.status, 201, `create free_days offer: ${c.text}`);
  const offerId = c.json.offer.id;
  const p = await publicPrices();
  assert.equal(p.prices.billing.monthly.free_days, 30);
  assert.equal(p.prices.billing.monthly.total, 152.22); // price unchanged
  const o = await api('POST', '/api/payments/create-order', { token: ownerTok, body: { tier: 'billing', cycle: 'monthly', return_url: 'https://www.bizyour.in/settings?tab=plan' } });
  assert.equal(o.status, 201, `create-order: ${o.text}`);
  assert.equal(o.json.free_days, 30);
  const before = (await api('GET', `/api/admin/businesses/${bizId}/detail`, { token: adminTok })).json;
  const beforeEnd = new Date(before.subscription.ends_at || before.subscription.paid_until || Date.now());
  const rawBody = JSON.stringify({
    type: 'PAYMENT_SUCCESS_WEBHOOK', event_time: new Date().toISOString(),
    data: {
      order: { order_id: o.json.order_id, order_amount: o.json.amount, order_status: 'PAID' },
      payment: { cf_payment_id: 777888999, payment_status: 'SUCCESS', payment_amount: o.json.amount, payment_time: new Date().toISOString(), payment_method: { upi: {} } }
    }
  });
  const ts = String(Date.now());
  const wh = await api('POST', '/api/public/payments/webhook', {
    rawBody, headers: { 'x-webhook-signature': signWebhook(rawBody, ts), 'x-webhook-timestamp': ts }
  });
  assert.equal(wh.status, 200, `webhook: ${wh.text}`);
  assert.equal(wh.json.payment.status, 'approved');
  const after = (await api('GET', `/api/admin/businesses/${bizId}/detail`, { token: adminTok })).json;
  const afterEnd = new Date(after.subscription.ends_at);
  const gainedDays = Math.round((afterEnd - beforeEnd) / 86400000);
  assert.ok(gainedDays >= 55, `expected >= 55 days gained (30 plan + 30 free), got ${gainedDays}`);
  await api('DELETE', `/api/admin/offers/${offerId}`, { token: adminTok });
});

test('admin settings round-trip', async () => {
  const s = await api('GET', '/api/admin/settings', { token: adminTok });
  assert.equal(s.status, 200);
  const upd = await api('PUT', '/api/admin/settings', { token: adminTok, body: { support_whatsapp: '919999999999', help_video_url: 'https://example.com/help', top_plan_code: 'yearly' } });
  assert.equal(upd.status, 200);
  assert.equal(upd.json.settings.support_whatsapp, '919999999999');
  assert.equal(upd.json.settings.top_plan_code, 'yearly');
  await api('PUT', '/api/admin/settings', { token: adminTok, body: { support_whatsapp: '', help_video_url: '', top_plan_code: '' } });
});
