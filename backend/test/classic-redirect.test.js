'use strict';
// Classic retired (founder, 29 Nov 2026): the old (classic) version must
// not show anywhere any more — /classic/*, /home-classic and
// /landing/index.html all redirect 301 to "/". Runs against a throwaway
// SQLite database seeded with the demo shops. Run: `npm test` (from
// backend/).
//
// Guards: /landing/* images stay live (the React homepage uses them), and
// /api/* is untouched.

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { spawn, execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'bizyour-classic-test-'));
const PORT = 4300 + Math.floor(Math.random() * 500);
const BASE = `http://127.0.0.1:${PORT}`;
let srv;

before(async () => {
  const env = {
    ...process.env, BOS_DATA_DIR: DATA, PORT: String(PORT), DATABASE_URL: '',
    NODE_NO_WARNINGS: '1', RATE_LIMIT_DISABLED: '1'
  };
  execFileSync(process.execPath, ['seed-demo.js'], { cwd: ROOT, env, stdio: 'ignore' });
  srv = spawn(process.execPath, ['server.js'], { cwd: ROOT, env, stdio: 'ignore' });
  for (let i = 0; i < 60; i++) {
    try { const a = await fetch(BASE + '/api/health'); if (a.ok) return; } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error('server did not start');
});

after(() => {
  if (srv) srv.kill();
  fs.rmSync(DATA, { recursive: true, force: true });
});

// fetch follows redirects by default — observe the 301 itself.
async function raw(p) {
  const r = await fetch(BASE + p, { redirect: 'manual' });
  return { status: r.status, location: r.headers.get('location'), text: await r.text() };
}

function assertRedirect(r) {
  assert.equal(r.status, 301);
  assert.equal(r.location, '/');
}

test('/classic/ redirects 301 to /', async () => {
  assertRedirect(await raw('/classic/'));
});

test('/classic (no slash) redirects 301 to /', async () => {
  assertRedirect(await raw('/classic'));
});

test('/classic/config.js redirects 301 to /', async () => {
  assertRedirect(await raw('/classic/config.js'));
});

test('/classic/<subpath> redirects 301 to /', async () => {
  assertRedirect(await raw('/classic/app.js'));
  assertRedirect(await raw('/classic/sw.js'));
});

test('/home-classic redirects 301 to /', async () => {
  assertRedirect(await raw('/home-classic'));
});

test('/landing/index.html redirects 301 to /', async () => {
  assertRedirect(await raw('/landing/index.html'));
});

test('/landing/* images still serve (React homepage uses them)', async () => {
  const r = await raw('/landing/home.webp');
  assert.equal(r.status, 200);
});

test('/ still serves the React app, /api/health untouched', async () => {
  const home = await raw('/');
  assert.equal(home.status, 200);
  assert.match(home.text, /<div id="root"/);
  assert.doesNotMatch(home.text, /Poora Business, Ek Hi App/);
  const health = await raw('/api/health');
  assert.equal(health.status, 200);
});
