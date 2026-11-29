import crypto from 'crypto';

/**
 * Small Resend helper + stop list (growth plan G5, G7, G9).
 * Stop list key: stop:{email lowercased}
 */

export const SITE_DOMAIN = 'https://www.scratchanddentguide.com';
export const LEADS_FROM = 'Scratch & Dent Guide <leads@scratchanddentguide.com>';
export const ALERTS_FROM = 'Scratch & Dent Guide Alerts <alerts@scratchanddentguide.com>';

export function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function flagOn(name) {
  return String(process.env[name] || '').toLowerCase() === 'on';
}

export async function sendEmail({ from, to, subject, html, text, replyTo, headers }) {
  const key = process.env.RESEND_API_KEY;
  if (!key) return { ok: false, error: 'no RESEND_API_KEY' };
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from,
        to: Array.isArray(to) ? to : [to],
        subject,
        html,
        ...(text ? { text } : {}),
        ...(replyTo ? { reply_to: replyTo } : {}),
        ...(headers ? { headers } : {}),
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return { ok: false, error: data?.message || `status ${res.status}` };
    return { ok: true, id: data.id };
  } catch (err) {
    return { ok: false, error: err?.message || 'send failed' };
  }
}

export function stopToken(email) {
  const secret = process.env.ADMIN_SECRET || '';
  return crypto.createHmac('sha256', secret).update(String(email).toLowerCase()).digest('hex').slice(0, 32);
}

export function unsubscribeUrl(email) {
  const e = String(email).toLowerCase();
  return `${SITE_DOMAIN}/api/unsubscribe?e=${encodeURIComponent(e)}&t=${stopToken(e)}`;
}

async function getKv() {
  const { getKvClient } = await import('@/lib/kv');
  return getKvClient();
}

export async function isStopped(email) {
  if (!email) return true;
  try {
    const store = await getKv();
    return !!(await store.get(`stop:${String(email).toLowerCase()}`));
  } catch {
    return true; // fail safe: do not send
  }
}

export async function addStop(email, reason = 'unsubscribe') {
  const store = await getKv();
  await store.set(`stop:${String(email).toLowerCase()}`, { at: new Date().toISOString(), reason });
}

/** Footer for emails to shops. Returns null when no postal address is set (then do not send). */
export function shopFooter(email, { test = false, replyStop = true } = {}) {
  const address = process.env.MAIL_POSTAL_ADDRESS || (test ? '[POSTAL ADDRESS: set MAIL_POSTAL_ADDRESS before going live]' : '');
  if (!address) return null;
  return `
    <hr style="border:none;border-top:1px solid #e5e7eb;margin:24px 0 12px">
    <p style="font-size:12px;color:#6b7280;line-height:1.5;margin:0">
      Scratch &amp; Dent Guide<br>
      ${esc(address)}<br>
      ${replyStop ? 'Reply STOP to get no more email, or ' : 'To get no more email from us, '}<a href="${unsubscribeUrl(email)}" style="color:#6b7280">${replyStop ? 'unsubscribe here' : 'click here to unsubscribe'}</a>.
    </p>`;
}

/** Plain-text version of the footer (same rules as shopFooter). */
export function shopFooterText(email, { test = false } = {}) {
  const address = process.env.MAIL_POSTAL_ADDRESS || (test ? '[POSTAL ADDRESS: set MAIL_POSTAL_ADDRESS before going live]' : '');
  if (!address) return null;
  return `--\nScratch & Dent Guide\n${address}\nReply STOP to get no more email, or unsubscribe here: ${unsubscribeUrl(email)}`;
}

/** One-click unsubscribe headers (Gmail / Yahoo bulk sender rules). */
export function unsubscribeHeaders(email) {
  return {
    'List-Unsubscribe': `<${unsubscribeUrl(email)}>`,
    'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
  };
}
