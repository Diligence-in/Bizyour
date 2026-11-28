'use strict';
// PWA + Play Store (TWA) readiness (founder, 29 Nov 2026): the React app is
// a real PWA — manifest + service worker + Digital Asset Links template.
// Runs against a throwaway SQLite database seeded with the demo shops and
// the real web/dist build. Run: `npm test` (from backend/).
//
// Guards:
// - /sw.js serves the NEW worker (versioned cache, fetch handler), not the
//   old self-destructing worker that used to kill the classic SW.
// - /.well-known/assetlinks.json serves real JSON (never the SPA fallback
//   HTML) with the TWA shape; the fingerprint is a placeholder until the
//   founder builds the AAB via Bubblewrap and its keystore exists.
// - /manifest.webmanifest is valid JSON with every field Chrome needs to
//   offer Install (name, short_name, display standalone, start_url, scope,
//   192 + 512 any + 512 maskable icons, theme/background colors).

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { spawn, execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'bizyour-pwa-test-'));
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

async function get(p) {
  const r = await fetch(BASE + p, { redirect: 'manual' });
  return { status: r.status, type: r.headers.get('content-type') || '', text: await r.text() };
}

test('/sw.js serves the new PWA worker, not the self-destruct worker', async () => {
  const r = await get('/sw.js');
  assert.equal(r.status, 200, r.text.slice(0, 200));
  assert.match(r.type, /javascript/, 'sw.js must be served as JavaScript: ' + r.type);
  assert.ok(r.text.includes("const CACHE = 'bizyour-v1'"), 'sw.js must carry the versioned cache name');
  assert.ok(r.text.includes("addEventListener('fetch'"), 'sw.js must have a fetch handler (Lighthouse PWA requirement)');
  assert.ok(r.text.includes("startsWith('/api/')"), 'sw.js must special-case /api/ (never cached)');
  assert.ok(!r.text.includes('registration.unregister'), 'sw.js must NOT be the old self-destruct worker');
  assert.ok(!r.text.includes('bizyour-classic'), 'sw.js must not be the classic worker');
});

test('/.well-known/assetlinks.json serves real JSON with the TWA shape', async () => {
  const r = await get('/.well-known/assetlinks.json');
  assert.equal(r.status, 200, r.text.slice(0, 200));
  assert.match(r.type, /application\/json/, 'assetlinks.json must be served as JSON, not the SPA fallback HTML: ' + r.type);
  assert.ok(!r.text.trimStart().startsWith('<!doctype'), 'assetlinks.json must not be the SPA fallback HTML');
  const links = JSON.parse(r.text);
  assert.ok(Array.isArray(links) && links.length === 1, 'assetlinks.json must be a one-entry array');
  assert.deepEqual(links[0].relation, ['delegate_permission/common.handle_all_urls']);
  assert.equal(links[0].target.namespace, 'android_app');
  assert.equal(links[0].target.package_name, 'in.bizyour.app');
  assert.ok(Array.isArray(links[0].target.sha256_cert_fingerprints), 'sha256_cert_fingerprints must be an array');
  assert.equal(links[0].target.sha256_cert_fingerprints.length, 1, 'exactly one (placeholder) fingerprint until the keystore exists');
});

test('/manifest.webmanifest is valid JSON with every Install field', async () => {
  const r = await get('/manifest.webmanifest');
  assert.equal(r.status, 200, r.text.slice(0, 200));
  assert.ok(!r.text.trimStart().startsWith('<!doctype'), 'manifest must not be the SPA fallback HTML');
  const m = JSON.parse(r.text);
  assert.equal(m.name, 'BizYour');
  assert.equal(m.short_name, 'BizYour');
  assert.equal(m.display, 'standalone');
  assert.equal(m.start_url, '/');
  assert.equal(m.scope, '/');
  assert.ok(typeof m.theme_color === 'string' && m.theme_color.length > 0, 'theme_color required');
  assert.ok(typeof m.background_color === 'string' && m.background_color.length > 0, 'background_color required');
  const sizes = (m.icons || []).map((i) => `${i.sizes}:${i.purpose || 'any'}`);
  assert.ok(sizes.includes('192x192:any'), 'manifest needs a 192px any icon: ' + sizes.join(', '));
  assert.ok(sizes.includes('512x512:any'), 'manifest needs a 512px any icon: ' + sizes.join(', '));
  assert.ok(sizes.includes('512x512:maskable'), 'manifest needs a 512px maskable icon: ' + sizes.join(', '));
});

test('the new worker file is in the built dist (not only in web/public)', () => {
  const dist = path.join(ROOT, '..', 'web', 'dist');
  for (const f of ['sw.js', 'manifest.webmanifest', 'icon-maskable-512.png']) {
    assert.ok(fs.existsSync(path.join(dist, f)), `web/dist must contain ${f} — run npm run build in web/ first`);
  }
  assert.ok(fs.existsSync(path.join(dist, '.well-known', 'assetlinks.json')), 'web/dist must contain .well-known/assetlinks.json');
});
