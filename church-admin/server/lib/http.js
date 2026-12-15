/*
 * Small HTTP helpers: cookie parsing/setting/clearing, one-shot flash
 * messages carried in a short-lived cookie, and redirect-target validation
 * (safeNext for local paths, safeSameOriginPath for absolute Referer URLs)
 * so user-supplied targets can never redirect off-site.
 */
function parseCookies(header = '') {
  const out = {};
  header.split(';').forEach((part) => {
    const i = part.indexOf('=');
    if (i < 0) return;
    const k = part.slice(0, i).trim();
    if (!k) return;
    const raw = part.slice(i + 1).trim();
    try {
      out[k] = decodeURIComponent(raw);
    } catch {
      out[k] = raw;
    }
  });
  return out;
}

function setCookie(res, name, value, opts = {}) {
  const bits = [`${name}=${encodeURIComponent(value)}`, 'Path=/', 'HttpOnly', 'SameSite=Lax'];
  if (opts.maxAge) bits.push(`Max-Age=${Math.floor(opts.maxAge)}`);
  if (opts.expires) bits.push(`Expires=${new Date(opts.expires).toUTCString()}`);
  if (opts.secure && process.env.NODE_ENV === 'production') bits.push('Secure');
  res.append('Set-Cookie', bits.join('; '));
}

function clearCookie(res, name) {
  res.append('Set-Cookie', `${name}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);
}

// Flash messages live in a short-lived cookie so redirects can carry them.
function setFlash(res, kind, message) {
  setCookie(res, 'flash', JSON.stringify({ kind, message }), { maxAge: 30 });
}

function readFlash(req, res) {
  const raw = parseCookies(req.headers.cookie || '').flash;
  if (!raw) return null;
  clearCookie(res, 'flash');
  try {
    const data = JSON.parse(raw);
    if (data && typeof data.message === 'string') return data;
  } catch {
    return null;
  }
  return null;
}

function safeNext(value, fallback = '/app') {
  if (typeof value !== 'string') return fallback;
  if (!value.startsWith('/') || value.startsWith('//')) return fallback;
  if (value.includes('\\') || /[\u0000-\u001f]/.test(value)) return fallback;
  try {
    const url = new URL(value, 'http://local.invalid');
    if (url.origin !== 'http://local.invalid') return fallback;
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return fallback;
  }
}

// Absolute same-origin URLs (e.g. a Referer header) shrink to a local path;
// anything off-origin or unparseable falls back. Never redirect off-site.
function safeSameOriginPath(value, host, fallback = '/') {
  if (typeof value !== 'string' || !value || !host) return fallback;
  try {
    const url = new URL(value);
    if ((url.protocol !== 'http:' && url.protocol !== 'https:') || url.host !== host) return fallback;
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return fallback;
  }
}

module.exports = { parseCookies, setCookie, clearCookie, setFlash, readFlash, safeNext, safeSameOriginPath };
