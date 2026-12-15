import { NextResponse } from 'next/server';
import { esc, sendEmail, addStop, ALERTS_FROM } from '@/lib/mail';
import {
  verifySignature, firstDelivery, forgetDelivery, countReceived, alertDue, takeForwardSlot,
  allowedTarget, senderBlock, bareAddress, fetchReceived, sendRaw, isStopReply, INBOX_FROM, ALERT_AFTER,
} from '@/lib/inboundMail';

export const dynamic = 'force-dynamic';

/**
 * Resend Inbound webhook (event email.received) for scratchanddentguide.com.
 * - Checks the Svix signature (RESEND_INBOUND_SECRET, whsec_...). Bad signature = 401, nothing else.
 * - Counts every received mail per New York day; past ALERT_AFTER it emails ONE alert a day.
 * - Forwards only info@ hello@ contact@ support@ leads@ to LEAD_NOTIFICATION_EMAIL_SAD,
 *   reply-to = the original sender. Everything else is dropped without a send.
 * - Never forwards mail from our own domains or the lead mailbox (no loops), and at most
 *   FORWARD_MAX forwards a day, so spam cannot use up the Resend quota the claim emails need.
 * - "Reply STOP": a short reply whose subject or first line is stop / unsubscribe / remove puts the sender
 *   on the stop list (stop:{email}) at once, even past the forward cap. No auto-reply. The forward says [STOP applied].
 * The Vercel log gets only the result (never addresses or text).
 */
export async function POST(request) {
  const secret = process.env.RESEND_INBOUND_SECRET;
  if (!secret) return NextResponse.json({ error: 'not configured' }, { status: 503 });

  const raw = await request.text();
  if (!verifySignature(raw, request.headers, secret)) {
    return NextResponse.json({ error: 'bad signature' }, { status: 401 });
  }
  let event;
  try { event = JSON.parse(raw); } catch { return NextResponse.json({ error: 'bad json' }, { status: 400 }); }
  if (event?.type !== 'email.received') return NextResponse.json({ ignored: event?.type || 'none' });

  if (!(await firstDelivery(request.headers.get('svix-id')))) return NextResponse.json({ duplicate: true });

  const lead = process.env.LEAD_NOTIFICATION_EMAIL_SAD;
  const count = await countReceived();
  if (lead && await alertDue(count)) {
    await sendEmail({
      from: ALERTS_FROM,
      to: lead,
      subject: `Inbound volume high: ${count} mails today, claim emails may hit the Resend limit`,
      html: `<p>scratchanddentguide.com received more than ${ALERT_AFTER} mails today (New York time).</p>
        <p>Each received mail counts against the Resend daily limit (free plan: 100 a day, sent + received). The claim emails need up to 60 of those.</p>
        <p>If this continues, check the senders in the Resend dashboard (Emails, Receiving). This alert is sent once a day.</p>`,
    });
  }

  const data = event.data || {};
  const target = allowedTarget([...(data.to || []), ...(data.received_for || [])]);
  if (!target) { console.log('inbound: dropped (address not on the list)'); return NextResponse.json({ dropped: 'address' }); }
  const block = senderBlock(data.from);
  if (block) { console.log(`inbound: dropped (${block})`); return NextResponse.json({ dropped: block }); }
  if (!lead) { console.log('inbound: dropped (no lead mailbox set)'); return NextResponse.json({ dropped: 'no lead mailbox' }); }

  let mail, attachments;
  try {
    ({ mail, attachments } = await fetchReceived(data.email_id));
  } catch (err) {
    console.log(`inbound: fetch failed (${err?.message})`);
    await forgetDelivery(request.headers.get('svix-id'));
    return NextResponse.json({ error: 'fetch failed' }, { status: 502 }); // Resend retries
  }

  const sender = bareAddress(mail.from || data.from);
  // "Reply STOP": apply before the forward cap, so a STOP always counts.
  const stop = isStopReply(mail);
  if (stop) { await addStop(sender, 'reply STOP'); console.log('inbound: STOP applied'); }

  if (!(await takeForwardSlot())) { console.log('inbound: dropped (daily forward cap)'); return NextResponse.json({ dropped: 'cap', stop }); }

  const senderLabel = mail.headers?.from || sender;
  const subject = String(mail.subject || data.subject || '(no subject)').slice(0, 200);
  const auth = mail.authentication || {};
  const head = `<div style="font-family:system-ui,sans-serif;font-size:13px;color:#334155;border:1px solid #E2E8F0;border-radius:8px;padding:10px 14px;margin-bottom:16px">
    <strong>Forwarded from ${esc(target)}</strong>${stop ? ' &middot; <strong style="color:#B91C1C">STOP applied: this sender gets no more claim emails.</strong>' : ''}<br>
    From: ${esc(senderLabel)}<br>
    Date: ${esc(mail.created_at || data.created_at || '')}<br>
    SPF ${esc(auth.spf || '?')}, DKIM ${esc(auth.dkim || '?')}, DMARC ${esc(auth.dmarc || '?')}<br>
    Press Reply to answer the sender.${attachments.length ? `<br>Attachments: ${attachments.map(a => esc(a.filename || 'file')).join(', ')}` : ''}
  </div>`;
  const bodyHtml = mail.html || `<pre style="white-space:pre-wrap;font-family:inherit">${esc(mail.text || '')}</pre>`;
  const base = {
    from: INBOX_FROM,
    to: [lead],
    reply_to: sender,
    subject: `${stop ? '[STOP applied] ' : ''}[${target.split('@')[0]}@] ${subject}`,
    html: head + bodyHtml,
    text: `Forwarded from ${target}\nFrom: ${senderLabel}\n\n${mail.text || ''}`,
  };
  const files = attachments.filter(a => a.download_url).slice(0, 5).map(a => ({ filename: a.filename || 'attachment', path: a.download_url }));
  let r = await sendRaw(files.length ? { ...base, attachments: files } : base);
  if (!r.ok && files.length) r = await sendRaw(base); // attachments failed: send the text anyway
  console.log(`inbound: forward ${r.ok ? 'ok' : 'failed'}`);
  if (!r.ok) await forgetDelivery(request.headers.get('svix-id'));
  return NextResponse.json(r.ok ? { forwarded: true, stop } : { error: 'send failed', stop }, { status: r.ok ? 200 : 502 });
}
