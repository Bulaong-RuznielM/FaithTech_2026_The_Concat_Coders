/*
 * Outbound mail for verification / reset / invite messages.
 *
 * Transport selection (first match wins):
 *   1. SMTP — when SMTP_HOST is set, via nodemailer
 *      (SMTP_PORT default 587, SMTP_SECURE=1 for implicit TLS,
 *       SMTP_USER/SMTP_PASS for auth, MAIL_FROM for the From header).
 *   2. Outbox spool — appends one JSON line per message to
 *      $MAIL_OUTBOX_DIR/mail-outbox.jsonl (default church-admin/data/).
 *      This is the local-development fallback and an operator recovery
 *      path on a single host; it is NOT a delivery mechanism. In
 *      production without SMTP_* set, every send logs a loud warning.
 */
const fs = require('node:fs');
const path = require('node:path');

let transporter = null;

function outboxDir() {
  return process.env.MAIL_OUTBOX_DIR || path.join(__dirname, '..', '..', 'data');
}

function spool(to, subject, text) {
  let dir = outboxDir();
  let file;
  try {
    fs.mkdirSync(dir, { recursive: true });
    file = path.join(dir, 'mail-outbox.jsonl');
    fs.appendFileSync(file, JSON.stringify({ at: new Date().toISOString(), to, subject, text }) + '\n');
  } catch {
    // Read-only deployment filesystem (e.g. Vercel): spool under tmpdir.
    dir = require('node:os').tmpdir();
    file = path.join(dir, 'bayanihan-mail-outbox.jsonl');
    fs.appendFileSync(file, JSON.stringify({ at: new Date().toISOString(), to, subject, text }) + '\n');
  }
  // eslint-disable-next-line no-console
  console.warn(`[mail] SMTP not configured — message for ${to} spooled to ${file}`);
  return { via: 'outbox', file };
}

async function sendMail({ to, subject, text }) {
  if (process.env.SMTP_HOST) {
    if (!transporter) {
      const nodemailer = require('nodemailer');
      // eslint-disable-next-line global-require
      transporter = nodemailer.createTransport({
        host: process.env.SMTP_HOST,
        port: Number(process.env.SMTP_PORT || 587),
        secure: process.env.SMTP_SECURE === '1' || Number(process.env.SMTP_PORT) === 465,
        auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS || '' } : undefined
      });
    }
    await transporter.sendMail({
      from: process.env.MAIL_FROM || 'Bayanihan Church Admin <no-reply@localhost>',
      to,
      subject,
      text
    });
    return { via: 'smtp' };
  }
  return spool(to, subject, text);
}

module.exports = { sendMail, outboxDir };
