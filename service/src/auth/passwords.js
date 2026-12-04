/**
 * Password hashing — scrypt (Node built-in, memory-hard, no native deps).
 *
 * Stored format:  scrypt$N$r$p$<saltBase64>$<hashBase64>
 *
 * Legacy hashes (plain SHA-256 hex from the first prototype) are still
 * accepted once and flagged `needsRehash` so the caller upgrades them.
 */

const crypto = require('crypto');

const PARAMS = { N: 16384, r: 8, p: 1, keylen: 64 };
const MAXMEM = 64 * 1024 * 1024;

function scrypt(password, salt, keylen, opts) {
  return new Promise((resolve, reject) => {
    crypto.scrypt(password, salt, keylen, { ...opts, maxmem: MAXMEM }, (err, key) =>
      err ? reject(err) : resolve(key)
    );
  });
}

async function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const { N, r, p, keylen } = PARAMS;
  const key = await scrypt(password, salt, keylen, { N, r, p });
  return `scrypt$${N}$${r}$${p}$${salt.toString('base64')}$${key.toString('base64')}`;
}

function safeEqual(a, b) {
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/**
 * @returns {Promise<{ ok: boolean, needsRehash: boolean }>}
 */
async function verifyPassword(password, stored) {
  if (typeof password !== 'string' || typeof stored !== 'string') {
    return { ok: false, needsRehash: false };
  }

  // Legacy SHA-256 hex (prototype accounts) — accept once, then upgrade.
  if (/^[a-f0-9]{64}$/.test(stored)) {
    const digest = crypto.createHash('sha256').update(password).digest();
    return { ok: safeEqual(digest, Buffer.from(stored, 'hex')), needsRehash: true };
  }

  const parts = stored.split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') {
    return { ok: false, needsRehash: false };
  }

  const [, n, r, p, saltB64, hashB64] = parts;
  const expected = Buffer.from(hashB64, 'base64');
  const key = await scrypt(password, Buffer.from(saltB64, 'base64'), expected.length, {
    N: Number(n),
    r: Number(r),
    p: Number(p)
  });

  const ok = safeEqual(key, expected);
  const needsRehash =
    ok && (Number(n) !== PARAMS.N || Number(r) !== PARAMS.r || Number(p) !== PARAMS.p);
  return { ok, needsRehash };
}

// Used when the email is unknown so response time doesn't reveal whether
// an account exists.
let dummyHashPromise = null;
async function verifyAgainstDummy(password) {
  if (!dummyHashPromise) dummyHashPromise = hashPassword('dummy-password-for-timing');
  await verifyPassword(String(password || ''), await dummyHashPromise);
  return { ok: false, needsRehash: false };
}

module.exports = { hashPassword, verifyPassword, verifyAgainstDummy };
