'use strict';
// Access control helpers: random key, loopback checks, Host-header allow-list.
const fs = require('fs');
const crypto = require('crypto');

const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);
const isLoopbackAddress = addr => LOOPBACK.has(addr);

// Key lives in a gitignored file, created with mode 600 on first start.
function loadOrCreateKey(file) {
  try {
    const existing = fs.readFileSync(file, 'utf8').trim();
    if (/^[a-f0-9]{48}$/.test(existing)) { return existing; }
  } catch (e) { /* not created yet */ }
  const key = crypto.randomBytes(24).toString('hex');
  fs.writeFileSync(file, key + '\n', { mode: 0o600 });
  return key;
}

// Never log a whole key: first 4 and last 4 characters only.
const maskKey = key => (key && key.length >= 12 ? `${key.slice(0, 4)}…${key.slice(-4)}` : '****');

function safeEqual(a, b) {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

function readCookie(header, name) {
  const m = new RegExp(`(?:^|;\\s*)${name}=([a-f0-9]+)`).exec(header || '');
  return m ? m[1] : '';
}

// Local requests never need the key. Remote ones need it as ?key= or in the cookie.
function isAuthorized({ remoteAddress, queryKey, cookieHeader }, key) {
  if (isLoopbackAddress(remoteAddress)) { return true; }
  if (!key) { return false; }
  return (!!queryKey && safeEqual(queryKey, key)) || safeEqual(readCookie(cookieHeader, 'board_key'), key);
}

// In local-only mode a page can only be reached through a loopback host name.
// This blocks DNS-rebinding attacks from other websites.
function isHostAllowed(hostHeader, lan) {
  if (lan) { return true; }
  const host = String(hostHeader || '').replace(/:\d+$/, '').toLowerCase();
  return host === 'localhost' || host === '127.0.0.1' || host === '[::1]';
}

// Cross-site POST protection: if the browser sent an Origin it must match the Host.
function isSameOrigin(originHeader, hostHeader) {
  if (!originHeader) { return true; }
  try { return new URL(originHeader).host === hostHeader; } catch (e) { return false; }
}

module.exports = { isLoopbackAddress, loadOrCreateKey, maskKey, safeEqual, readCookie, isAuthorized, isHostAllowed, isSameOrigin };
