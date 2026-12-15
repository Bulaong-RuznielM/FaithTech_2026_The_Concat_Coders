/*
 * Password hashing with scrypt (N=16384, 64-byte key, random 16-byte salt),
 * stored as `scrypt$N$salt$hash`. Verification is constant-time and returns
 * false (never throws) for malformed stored values.
 */
const crypto = require('node:crypto');

const N = 16384;
const KEYLEN = 64;

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, KEYLEN, { N }).toString('hex');
  return `scrypt$${N}$${salt}$${hash}`;
}

function verifyPassword(password, stored) {
  try {
    const [algo, n, salt, hash] = String(stored).split('$');
    if (algo !== 'scrypt') return false;
    const candidate = crypto.scryptSync(password, salt, KEYLEN, { N: Number(n) }).toString('hex');
    return crypto.timingSafeEqual(Buffer.from(candidate, 'hex'), Buffer.from(hash, 'hex'));
  } catch {
    return false;
  }
}

module.exports = { hashPassword, verifyPassword };
