import crypto from 'crypto';
import { getKvClient } from '@/lib/kv';

function nyDate(d = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(d); // YYYY-MM-DD
}

/**
 * Inbound mail for scratchanddentguide.com (Resend Inbound -> webhook -> lead mailbox).
 *
 * KV keys (per New York day, kept 3 days):
 *   inbound:count:{YYYY-MM-DD}  every received mail (each one counts against the Resend quota)
 *   inbound:fwd:{YYYY-MM-DD}    mails forwarded to the lead mailbox (cap FORWARD_MAX)
 *   inbound:alert:{YYYY-MM-DD}  set when the one "volume high" alert went out
 *   inbound:seen:{svix-id}      webhook retries are handled once
 */

export const ROOT_DOMAIN = 'scratchanddentguide.com';
export const ALLOWED_LOCAL = new Set(['info', 'hello', 'contact', 'support', 'leads']);
export const FORWARD_MAX = 20;
export const ALERT_AFTER = 25;
export const INBOX_FROM = 'Scratch & Dent Guide Inbox <inbox@scratchanddentguide.com>';
const OWN_DOMAINS = /(^|\.)(scratchanddentguide\.com|shieldfinder\.com)$/i;
const DAY_TTL = 3 * 24 * 3600;
const TOLERANCE_S = 5 * 60;

/** Svix-style signature check (Resend webhooks). Returns true only for a valid, fresh signature. */
export function verifySignature(rawBody, headers, secret) {
  const id = headers.get('svix-id');
  const ts = headers.get('svix-timestamp');
  const sigHeader = headers.get('svix-signature');
  if (!id || !ts || !sigHeader || !secret) return false;
  const now = Math.floor(Date.now() / 1000);
  const t = Number(ts);
  if (!Number.isFinite(t) || Math.abs(now - t) > TOLERANCE_S) return false;
  const key = Buffer.from(String(secret).replace(/^whsec_/, ''), 'base64');
  const expected = crypto.createHmac('sha256', key).update(`${id}.${ts}.${rawBody}`).digest();
  for (const part of sigHeader.split(' ')) {
    const [version, sig] = part.split(',');
    if (version !== 'v1' || !sig) continue;
    const got = Buffer.from(sig, 'base64');
    if (got.length === expected.length && crypto.timingSafeEqual(got, expected)) return true;
  }
  return false;
}

export function bareAddress(value) {
  const s = String(value || '').trim();
  const m = s.match(/<([^>]+)>/);
  return (m ? m[1] : s).trim().toLowerCase();
}

/** The allowed local part this mail was sent to, or null. */
export function allowedTarget(addresses) {
  for (const a of addresses || []) {
    const addr = bareAddress(a);
    const [local, domain] = addr.split('@');
    if (domain === ROOT_DOMAIN && ALLOWED_LOCAL.has(local)) return addr;
  }
  return null;
}

/** Why this sender must not be forwarded (loop guard), or null. */
export function senderBlock(from) {
  const addr = bareAddress(from);
  const domain = addr.split('@')[1] || '';
  if (!addr || !domain) return 'no sender';
  if (OWN_DOMAINS.test(domain)) return 'own domain';
  const own = [process.env.LEAD_NOTIFICATION_EMAIL_SAD, process.env.LEAD_NOTIFICATION_EMAIL_SF]
    .filter(Boolean).map(e => String(e).trim().toLowerCase());
  if (own.includes(addr)) return 'lead mailbox';
  if (/^(mailer-daemon|postmaster)@/i.test(addr)) return 'bounce';
  return null;
}

export async function countReceived() {
  const kv = getKvClient();
  const key = `inbound:count:${nyDate()}`;
  const n = await kv.incr(key);
  if (n === 1) await kv.expire(key, DAY_TTL);
  return n;
}

/** true once per day, when the count first passes ALERT_AFTER. */
export async function alertDue(count) {
  if (count <= ALERT_AFTER) return false;
  const ok = await getKvClient().set(`inbound:alert:${nyDate()}`, 1, { nx: true, ex: DAY_TTL });
  return ok === 'OK';
}

/** Reserve one forward slot. false when the daily cap is used up. */
export async function takeForwardSlot() {
  const kv = getKvClient();
  const key = `inbound:fwd:${nyDate()}`;
  const n = await kv.incr(key);
  if (n === 1) await kv.expire(key, DAY_TTL);
  return n <= FORWARD_MAX;
}

/** true the first time this webhook message id is seen. */
export async function firstDelivery(svixId) {
  const ok = await getKvClient().set(`inbound:seen:${svixId}`, 1, { nx: true, ex: 2 * 24 * 3600 });
  return ok === 'OK';
}

export async function inboundToday() {
  const kv = getKvClient();
  const d = nyDate();
  const [received, forwarded] = await kv.mget(`inbound:count:${d}`, `inbound:fwd:${d}`);
  return { date: d, received: Number(received || 0), forwardSlotsUsed: Number(forwarded || 0), forwardMax: FORWARD_MAX, alertAfter: ALERT_AFTER };
}

async function resendGet(path) {
  const res = await fetch(`https://api.resend.com${path}`, {
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}` },
    cache: 'no-store',
  });
  if (!res.ok) throw new Error(`resend ${path.split('/')[2]} ${res.status}`);
  return res.json();
}

export async function fetchReceived(emailId) {
  const id = encodeURIComponent(emailId);
  const mail = await resendGet(`/emails/receiving/${id}`);
  let attachments = [];
  try {
    const list = await resendGet(`/emails/receiving/${id}/attachments?limit=10`);
    attachments = Array.isArray(list?.data) ? list.data : [];
  } catch { /* forward without attachments */ }
  return { mail, attachments };
}

export async function sendRaw(body) {
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  return res.ok ? { ok: true, id: data.id } : { ok: false, error: data?.message || `status ${res.status}` };
}

/** Let a webhook retry run again (used when the fetch or the forward failed). */
export async function forgetDelivery(svixId) {
  await getKvClient().del(`inbound:seen:${svixId}`);
}

/* ---------- "Reply STOP" (2026-12-15) ---------- */

const STOP_WORD = /^(stop|unsubscribe|remove)( me)?( please)?[\s.!]*$/i;
const STOP_MAX_CHARS = 300; // only short messages count as a STOP reply

/** The text the sender wrote, without the quoted mail below it. */
export function newText(mail) {
  let t = String(mail?.text || '');
  if (!t.trim() && mail?.html) {
    t = String(mail.html)
      .replace(/<blockquote[\s\S]*$/i, '')
      .replace(/<(br|\/p|\/div)[^>]*>/gi, '\n')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;/g, ' ');
  }
  const lines = [];
  for (const line of t.split(/\r?\n/)) {
    if (/^\s*>/.test(line)) break;                               // quoted text
    if (/^\s*On .{3,200}wrote:\s*$/i.test(line)) break;          // "On <date>, <name> wrote:"
    if (/^\s*-{2,}\s*(Original Message|Forwarded)/i.test(line)) break;
    if (/^\s*From:\s/i.test(line) && lines.some(l => l.trim())) break; // Outlook header block
    lines.push(line);
  }
  return lines.join('\n').trim();
}

/**
 * true when the mail is a STOP reply: the subject (without Re:/Fwd:) or the first line the sender wrote
 * is "stop", "unsubscribe" or "remove" (any case), and the message is short.
 */
export function isStopReply(mail) {
  const body = newText(mail);
  if (body.length > STOP_MAX_CHARS) return false;
  const subject = String(mail?.subject || '').replace(/^\s*((re|fw|fwd|aw)\s*:\s*)+/i, '').trim();
  const first = (body.split(/\n/).find(l => l.trim()) || '').trim();
  return STOP_WORD.test(subject) || STOP_WORD.test(first);
}
