'use strict';
// BizYour customer Hisab (account) link — runs against a throwaway SQLite
// database seeded with the demo shops. Run: `npm test` (from backend/).
//
// Covers: the public /hisab/:token page accepts BOTH token formats —
// 12-char base62 (current, minted by newShareToken) and 48-char hex
// (older links) — and still 404s anything else; the public hisab JSON
// returns the full account (pending, bills, payments) for a 12-char
// token; the payment-reminder WhatsApp message appends the customer's
// hisab link only when a hisab link already exists (share_token set),
// and leaves the reminder unchanged when there is none.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { spawn, execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'bizyour-hisab-test-'));
const PORT = 4900 + Math.floor(Math.random() * 300);
const BASE = `http://127.0.0.1:${PORT}`;
const PG_URL = process.env.TEST_DATABASE_URL || '';
const ENV = { ...process.env, BOS_DATA_DIR: DATA, PORT: String(PORT), DATABASE_URL: PG_URL, NODE_NO_WARNINGS: '1' };
let srv;

async function api(method, p, { token, body, headers } = {}) {
  const r = await fetch(BASE + p, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(headers || {}) },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const text = await r.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* html etc */ }
  return { status: r.status, json, text, headers: r.headers };
}
let ipSeq = 50;
async function login(identifier, password = 'demo1234') {
  const r = await api('POST', '/api/auth/login', { body: { identifier, password }, headers: { 'X-Forwarded-For': `10.0.1.${ipSeq++}` } });
  assert.equal(r.status, 200, `login ${identifier}: ${r.text}`);
  return r.json.token;
}

before(async () => {
  execFileSync(process.execPath, ['seed-demo.js'], { cwd: ROOT, env: ENV, stdio: 'ignore' });
  srv = spawn(process.execPath, ['server.js'], { cwd: ROOT, env: ENV, stdio: 'ignore' });
  for (let i = 0; i < 50; i++) {
    try { const r = await fetch(BASE + '/api/health'); if (r.ok) return; } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error('server did not start');
});
after(() => { if (srv) srv.kill(); fs.rmSync(DATA, { recursive: true, force: true }); });

test('hisab page accepts a 12-char base62 token (current format)', async () => {
  const r = await api('GET', '/hisab/eKs8Piv1uUOU');
  assert.equal(r.status, 200, r.text.slice(0, 200));
  assert.match(r.headers.get('content-type') || '', /text\/html/);
  assert.ok(r.text.includes('<!DOCTYPE html>'), 'serves the hisab HTML page');
});

test('hisab page accepts a 48-char hex token (older format)', async () => {
  const r = await api('GET', '/hisab/' + 'a'.repeat(48));
  assert.equal(r.status, 200, r.text.slice(0, 200));
  assert.match(r.headers.get('content-type') || '', /text\/html/);
  assert.ok(r.text.includes('<!DOCTYPE html>'), 'serves the hisab HTML page');
});

test('hisab page 404s garbage, short and wrong-length tokens', async () => {
  for (const bad of ['abc', 'short1', 'eKs8Piv1uUO', 'eKs8Piv1uUOU1', '!!!!!!!!!!!!', 'a'.repeat(47), 'a'.repeat(49), 'eKs8Piv1uUO!']) {
    const r = await api('GET', '/hisab/' + bad);
    assert.equal(r.status, 404, `token ${bad}: got ${r.status}`);
  }
});

test('public hisab JSON returns the full account for a 12-char token', async () => {
  const t = await login('demo@businessos.app');
  // Demo customer 1 (Ramesh Gupta) has pending udhaar and no hisab link yet.
  const minted = await api('POST', '/api/customers/1/hisab-link', { token: t, body: {} });
  assert.equal(minted.status, 200, minted.text);
  assert.match(minted.json.token, /^[A-Za-z0-9]{12}$/, 'minted token is 12-char base62');
  assert.equal(minted.json.url_path, '/hisab/' + minted.json.token);
  const pub = await api('GET', '/api/public/hisab/' + minted.json.token);
  assert.equal(pub.status, 200, pub.text.slice(0, 200));
  assert.equal(pub.json.customer.name, 'Ramesh Gupta');
  assert.ok(pub.json.pending > 0, 'pending balance present');
  assert.ok(Array.isArray(pub.json.bills) && pub.json.bills.length > 0, 'bills listed');
  assert.ok(Array.isArray(pub.json.payments), 'payments listed');
  assert.ok('total_billed' in pub.json && 'total_received' in pub.json, 'totals present');
  const page = await api('GET', '/hisab/' + minted.json.token);
  assert.equal(page.status, 200, 'minted token also loads the page');
});

test('reminder omits the hisab link without share_token, includes it once set', async () => {
  const t = await login('demo@businessos.app');
  // Fresh customer with pending udhaar + phone, no hisab link.
  const created = await api('POST', '/api/customers', { token: t, body: { name: 'Hisab Test', phone: '9811000001', city: 'Delhi' } });
  assert.equal(created.status, 201, created.text);
  const cid = created.json.customer.id;
  // Give them a pending bill via a manual khata entry (opening balance).
  const khata = await api('POST', `/api/customers/${cid}/khata`, { token: t, body: { amount: 500, date: new Date().toISOString().slice(0, 10) } });
  assert.equal(khata.status, 201, khata.text);

  const noLink = await api('GET', `/api/customers/${cid}/reminder-link`, { token: t });
  assert.equal(noLink.status, 200, noLink.text);
  assert.ok(noLink.json.message.includes('₹500'), 'reminder carries the pending amount');
  assert.ok(!noLink.json.message.includes('/hisab/'), 'no hisab link when none exists');

  const minted = await api('POST', `/api/customers/${cid}/hisab-link`, { token: t, body: {} });
  assert.equal(minted.status, 200, minted.text);
  const withLink = await api('GET', `/api/customers/${cid}/reminder-link`, { token: t });
  assert.equal(withLink.status, 200, withLink.text);
  assert.ok(
    withLink.json.message.includes(`https://www.bizyour.in/hisab/${minted.json.token}`),
    'reminder now carries the hisab link: ' + withLink.json.message.slice(-200)
  );
});
