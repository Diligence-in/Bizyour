'use strict';
// Trial-once-per-user + renewal reminder — runs against a throwaway SQLite
// database seeded with the demo shops. Run: `npm test` (from backend/).
//
// Covers (30 Nov 2026, founder):
//   (a) a user whose trial_used_at is already set gets NO new trial when
//       their subscription is gone and ensureSubscription runs again — the
//       new row has trial_ends_at NULL and the shop lands on the free plan;
//   (b) a fresh user gets the 30-day Gold trial on workspace activation
//       and their trial_used_at is stamped;
//   (c) effectivePlan during the trial is 'everything' (Gold);
//   (d) the renewal window: a paid plan ending in 5 days is flagged for
//       renewal (renewal_due set), one ending in 30 days is not, and a
//       plan already in grace is flagged as ended.

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { spawn, execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const bcrypt = require('bcryptjs');

const ROOT = path.join(__dirname, '..');
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'bizyour-trial-test-'));
const PORT = 4900 + Math.floor(Math.random() * 200);
const BASE = `http://127.0.0.1:${PORT}`;
const ENV = {
  ...process.env, BOS_DATA_DIR: DATA, PORT: String(PORT), DATABASE_URL: '',
  NODE_NO_WARNINGS: '1', RATE_LIMIT_DISABLED: '1'
};
let srv;

async function api(method, p, { token, body } = {}) {
  const r = await fetch(BASE + p, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const text = await r.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* ignore */ }
  return { status: r.status, json, text };
}
async function login(identifier, password = 'password123') {
  const r = await api('POST', '/api/auth/login', { body: { identifier, password } });
  assert.equal(r.status, 200, `login ${identifier}: ${r.text}`);
  return r.json.token;
}
// Raw SQL against the throwaway SQLite file (the server is running, but
// SQLite allows a second connection — the same pattern api.test.js uses).
function rawSql(sql, params = []) {
  const { DatabaseSync } = require('node:sqlite');
  const db = new DatabaseSync(path.join(DATA, 'business-os.db'));
  db.prepare(sql).run(...params);
  db.close();
}
function rawGet(sql, params = []) {
  const { DatabaseSync } = require('node:sqlite');
  const db = new DatabaseSync(path.join(DATA, 'business-os.db'));
  const row = db.prepare(sql).get(...params);
  db.close();
  return row || null;
}
// 'YYYY-MM-DD HH:MM:SS' (UTC, the server's fmtTs convention), N days out.
function tsPlusDays(n) {
  return new Date(Date.now() + n * 86400000).toISOString().replace('T', ' ').slice(0, 19);
}
// A verified owner account with an empty (not yet activated) business —
// the state verify-otp leaves behind. Direct SQL, like api.test.js.
async function makeBusiness(email, ownerName) {
  const hash = bcrypt.hashSync('password123', 10);
  const { DatabaseSync } = require('node:sqlite');
  const db = new DatabaseSync(path.join(DATA, 'business-os.db'));
  const b = db.prepare("INSERT INTO businesses (name, owner_name) VALUES ('', ?)").run(ownerName);
  const bizId = b.lastInsertRowid;
  db.prepare("INSERT INTO users (business_id, name, email, password_hash, role, access) VALUES (?, ?, ?, ?, 'owner', 'all')").run(bizId, ownerName, email, hash);
  db.close();
  const token = await login(email);
  return { token, bizId };
}
async function activate(token) {
  const r = await api('POST', '/api/workspace/activate', { token, body: { name: 'Trial Kirana', category: 'kirana', phone: '9812345670', address: 'Shop 1, Test Road', pincode: '110001', city: 'Delhi', state: 'Delhi', gst_enabled: false } });
  assert.equal(r.status, 200, `activate: ${r.text}`);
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

test('fresh user gets the 30-day Gold trial and trial_used_at is stamped; effectivePlan is everything', async () => {
  const { token, bizId } = await makeBusiness('trial-fresh@bizyour.demo', 'Trial Fresh');
  const act = await activate(token);
  assert.equal(act.subscription.status, 'trial');
  const days = (Date.parse(act.subscription.trial_ends_at.replace(' ', 'T') + 'Z') - Date.now()) / 86400000;
  assert.ok(days > 29 && days <= 30.01, `trial days ${days}`);
  // (c) effectivePlan during the trial is Gold.
  const me = (await api('GET', '/api/me', { token })).json;
  assert.equal(me.effective_plan, 'everything');
  // (b) the owner's one trial is now stamped — a second one can never start.
  const owner = rawGet('SELECT trial_used_at FROM users WHERE business_id = ? AND role = ?', [bizId, 'owner']);
  assert.ok(owner && owner.trial_used_at, 'trial_used_at must be stamped on activation');
});

test('a user who already used their trial gets NO new trial when the subscription is recreated', async () => {
  const { token, bizId } = await makeBusiness('trial-used@bizyour.demo', 'Trial Used');
  const act = await activate(token);
  assert.equal(act.subscription.status, 'trial');
  const owner = rawGet('SELECT trial_used_at FROM users WHERE business_id = ? AND role = ?', [bizId, 'owner']);
  assert.ok(owner && owner.trial_used_at, 'trial_used_at must be stamped');
  // Simulate the subscription being gone (a fresh workspace for the same
  // account): delete the row, then let ensureSubscription run again.
  rawSql('DELETE FROM subscriptions WHERE business_id = ?', [bizId]);
  const sub = (await api('GET', '/api/subscription', { token })).json;
  assert.equal(sub.subscription.trial_ends_at, null, 'no second trial may start');
  assert.equal(sub.subscription.status, 'expired');
  // The shop lands on the free Udhaar plan, not locked out entirely.
  assert.equal(sub.plan_tier, 'free');
  const me = (await api('GET', '/api/me', { token })).json;
  assert.equal(me.effective_plan, 'free');
  // trial_used_at is untouched by the re-creation.
  const owner2 = rawGet('SELECT trial_used_at FROM users WHERE business_id = ? AND role = ?', [bizId, 'owner']);
  assert.equal(owner2.trial_used_at, owner.trial_used_at);
});

test('renewal window: paid plan ending in 5 days is flagged, 30 days is not, grace is flagged as ended', async () => {
  const { token, bizId } = await makeBusiness('trial-renew@bizyour.demo', 'Trial Renew');
  await activate(token);
  // Make it a paid Gold period (plan + paid_until), trial cleared.
  rawSql("UPDATE businesses SET plan = 'everything' WHERE id = ?", [bizId]);
  // 5 days left → renewal is due.
  rawSql("UPDATE subscriptions SET trial_ends_at = NULL, paid_until = ?, plan_code = 'everything' WHERE business_id = ?", [tsPlusDays(5), bizId]);
  let sub = (await api('GET', '/api/subscription', { token })).json.subscription;
  assert.equal(sub.status, 'active');
  assert.ok(sub.renewal_due, '5 days left must flag renewal');
  assert.equal(sub.renewal_due.ended, false);
  assert.ok(sub.renewal_due.daysLeft <= 5 && sub.renewal_due.daysLeft >= 4, `daysLeft ${sub.renewal_due.daysLeft}`);
  // 30 days left → no renewal yet.
  rawSql('UPDATE subscriptions SET paid_until = ? WHERE business_id = ?', [tsPlusDays(30), bizId]);
  sub = (await api('GET', '/api/subscription', { token })).json.subscription;
  assert.equal(sub.status, 'active');
  assert.equal(sub.renewal_due, null, '30 days left must not flag renewal');
  // Already in grace (paid_until yesterday) → flagged as ended.
  rawSql('UPDATE subscriptions SET paid_until = ? WHERE business_id = ?', [tsPlusDays(-1), bizId]);
  sub = (await api('GET', '/api/subscription', { token })).json.subscription;
  assert.equal(sub.status, 'grace');
  assert.ok(sub.renewal_due, 'grace must flag renewal');
  assert.equal(sub.renewal_due.ended, true);
});

test('trial users never get a renewal flag, even in their last days', async () => {
  const { token, bizId } = await makeBusiness('trial-norenew@bizyour.demo', 'Trial NoRenew');
  await activate(token);
  // Push the trial to its last day (still a trial, not a paid plan).
  rawSql('UPDATE subscriptions SET trial_ends_at = ? WHERE business_id = ?', [tsPlusDays(1), bizId]);
  const sub = (await api('GET', '/api/subscription', { token })).json.subscription;
  assert.equal(sub.status, 'trial');
  assert.equal(sub.renewal_due, null, 'a trial never renews');
});
