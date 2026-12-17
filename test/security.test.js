'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const sec = require('../lib/security');

test('key is generated once, stored with mode 600, and never fully masked-printed', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'board-key-'));
  const file = path.join(dir, '.board-key');
  const k1 = sec.loadOrCreateKey(file), k2 = sec.loadOrCreateKey(file);
  assert.match(k1, /^[a-f0-9]{48}$/);
  assert.strictEqual(k1, k2);
  assert.strictEqual(fs.statSync(file).mode & 0o777, 0o600);
  const masked = sec.maskKey(k1);
  assert.ok(!masked.includes(k1) && masked.length < 12);
  fs.rmSync(dir, { recursive: true });
});

test('authorization: loopback is free, others need the key', () => {
  const key = 'a'.repeat(48);
  assert.ok(sec.isAuthorized({ remoteAddress: '127.0.0.1' }, key));
  assert.ok(sec.isAuthorized({ remoteAddress: '::ffff:127.0.0.1' }, key));
  assert.ok(!sec.isAuthorized({ remoteAddress: '203.0.113.9' }, key));
  assert.ok(!sec.isAuthorized({ remoteAddress: '203.0.113.9', queryKey: 'b'.repeat(48) }, key));
  assert.ok(sec.isAuthorized({ remoteAddress: '203.0.113.9', queryKey: key }, key));
  assert.ok(sec.isAuthorized({ remoteAddress: '203.0.113.9', cookieHeader: `x=1; board_key=${key}` }, key));
  assert.ok(!sec.isAuthorized({ remoteAddress: '203.0.113.9' }, ''));
});

test('host allow-list blocks DNS rebinding in local mode', () => {
  assert.ok(sec.isHostAllowed('127.0.0.1:4321', false));
  assert.ok(sec.isHostAllowed('localhost:4321', false));
  assert.ok(!sec.isHostAllowed('evil.example:4321', false));
  assert.ok(sec.isHostAllowed('evil.example', true));
});

test('same-origin check', () => {
  assert.ok(sec.isSameOrigin(undefined, 'a:1'));
  assert.ok(sec.isSameOrigin('http://a:1', 'a:1'));
  assert.ok(!sec.isSameOrigin('http://evil.com', 'a:1'));
  assert.ok(!sec.isSameOrigin('garbage', 'a:1'));
});
