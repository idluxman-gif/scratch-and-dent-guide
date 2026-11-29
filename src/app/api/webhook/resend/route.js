import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { getKvClient } from '@/lib/kv';
import { addStop } from '@/lib/mail';
import { shouldPause, pause } from '@/lib/claimMail';

/**
 * Resend webhook (growth plan G15 stop rule, real time).
 * Events: email.bounced, email.complained -> address goes on the stop list.
 * If the address got a claim email: count it, and pause the job when the stop rule hits.
 * Needs RESEND_WEBHOOK_SECRET (whsec_...). Without it the route does nothing.
 * The daily job also checks bounces itself, so this route is a second safety net.
 */
export const dynamic = 'force-dynamic';

function verify(secret, id, ts, body, sigHeader) {
  if (!secret || !id || !ts || !sigHeader) return false;
  if (Math.abs(Date.now() / 1000 - Number(ts)) > 600) return false;
  const key = Buffer.from(secret.replace(/^whsec_/, ''), 'base64');
  const expected = crypto.createHmac('sha256', key).update(`${id}.${ts}.${body}`).digest('base64');
  return sigHeader.split(' ').some(part => {
    const sig = part.split(',')[1] || '';
    return sig.length === expected.length && crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected));
  });
}

export async function POST(request) {
  const body = await request.text();
  const ok = verify(
    process.env.RESEND_WEBHOOK_SECRET,
    request.headers.get('svix-id'),
    request.headers.get('svix-timestamp'),
    body,
    request.headers.get('svix-signature') || '',
  );
  if (!ok) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });

  let event;
  try { event = JSON.parse(body); } catch { return NextResponse.json({ ok: true }); }
  const type = event?.type;
  if (type !== 'email.bounced' && type !== 'email.complained') return NextResponse.json({ ok: true });

  const kv = getKvClient();
  const recipients = (event?.data?.to || []).map(e => String(e).toLowerCase());
  for (const email of recipients) {
    await addStop(email, type === 'email.bounced' ? 'bounce' : 'complaint');
    const sent = await kv.get(`claimmail:sent:${email}`);
    if (!sent) continue;
    const doneKey = `claimmail:event:${event?.data?.email_id || email}:${type}`;
    if (await kv.get(doneKey)) continue; // count each event once (the daily check may also see it)
    await kv.set(doneKey, 1);
    const stats = (await kv.get('claimmail:stats')) || { sent: 0, bounced: 0, complained: 0 };
    if (type === 'email.bounced') stats.bounced += 1; else stats.complained += 1;
    await kv.set('claimmail:stats', stats);
    // Remove from the pending list so the daily check does not count it twice.
    const pending = (await kv.get('claimmail:pending')) || [];
    await kv.set('claimmail:pending', pending.filter(p => p.email !== email));
    const why = shouldPause(stats);
    if (why && !(await kv.get('claimmail:paused'))) await pause(why);
  }
  return NextResponse.json({ ok: true });
}
