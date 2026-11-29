import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { sendEmail, isStopped, unsubscribeHeaders, LEADS_FROM } from '@/lib/mail';
import { shopForwardHtml } from '@/lib/leadMail';
import { findStoreById } from '@/lib/storeLookup';
import { getPremiumRecord } from '@/lib/premium';
import { getKvClient } from '@/lib/kv';
import { addStat } from '@/lib/stats';

/**
 * Backfill (growth plan G9): send the free copy of ONE old customer request to its store.
 * POST { secret, storeId, lead: {name,email,phone,applianceType,message,zip,submittedAt},
 *        originalDate: "November 12, 2026", mode: "dry" | "test" | "send" }
 * - dry:  checks only, sends nothing
 * - test: sends the email to LEAD_NOTIFICATION_EMAIL_SAD only
 * - send: sends to the store (once per request: key backfill:sad:{hash})
 * Never emails the customer.
 */

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function POST(request) {
  let body;
  try { body = await request.json(); } catch { return NextResponse.json({ error: 'bad json' }, { status: 400 }); }
  if (!process.env.ADMIN_SECRET || body.secret !== process.env.ADMIN_SECRET) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }
  const mode = ['dry', 'test', 'send'].includes(body.mode) ? body.mode : 'dry';
  const store = findStoreById(body.storeId);
  if (!store) return NextResponse.json({ status: 'skip', reason: 'store not found' });

  const l = body.lead || {};
  const lead = {
    name: String(l.name || '').slice(0, 120),
    email: String(l.email || '').slice(0, 200),
    phone: String(l.phone || '').slice(0, 40),
    applianceType: String(l.applianceType || '').slice(0, 60),
    message: String(l.message || '').slice(0, 2000),
    zip: String(l.zip || '').replace(/[^\d-]/g, '').slice(0, 10),
    submittedAt: String(l.submittedAt || ''),
  };
  if (!lead.name || !EMAIL_RE.test(lead.email)) return NextResponse.json({ status: 'skip', reason: 'lead has no name or valid email' });

  const kv = getKvClient();
  const hash = crypto.createHash('sha256').update(`${store.i}|${lead.email.toLowerCase()}|${lead.submittedAt}`).digest('hex').slice(0, 24);
  const doneKey = `backfill:sad:${hash}`;
  if (await kv.get(doneKey)) return NextResponse.json({ status: 'skip', reason: 'already sent' });

  const premium = await getPremiumRecord(store.i);
  if (premium?.active && premium?.ownerEmail) return NextResponse.json({ status: 'skip', reason: 'premium owner already got it' });

  const rec = await kv.get(`contact:sad:${store.i}`);
  const to = String((typeof rec === 'string' ? rec : rec?.email) || '').toLowerCase();
  if (!EMAIL_RE.test(to)) return NextResponse.json({ status: 'skip', reason: 'no store email' });
  if (await isStopped(to)) return NextResponse.json({ status: 'skip', reason: 'store on stop list' });

  const html = shopForwardHtml(lead, store, to, { test: mode === 'test', originalDate: String(body.originalDate || lead.submittedAt).slice(0, 40) });
  if (!html) return NextResponse.json({ status: 'skip', reason: 'no MAIL_POSTAL_ADDRESS' });
  if (mode === 'dry') return NextResponse.json({ status: 'would-send', store: store.i });

  const testMode = mode === 'test';
  const r = await sendEmail({
    from: LEADS_FROM,
    to: testMode ? process.env.LEAD_NOTIFICATION_EMAIL_SAD : to,
    replyTo: lead.email,
    subject: `${testMode ? '[TEST] ' : ''}A customer asked for you on Scratch & Dent Guide`,
    html,
    headers: unsubscribeHeaders(to),
  });
  if (!r.ok) return NextResponse.json({ status: 'failed', error: r.error }, { status: 502 });
  if (!testMode) {
    await kv.set(doneKey, { at: new Date().toISOString(), store: store.i });
    await addStat(store.i, 'fwd', store.s);
  }
  return NextResponse.json({ status: testMode ? 'test-sent' : 'sent', store: store.i });
}
