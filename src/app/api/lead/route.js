import { NextResponse } from 'next/server';
import { getPremiumRecord } from '@/lib/premium';
import { addStat } from '@/lib/stats';
import { esc, flagOn, sendEmail, isStopped, unsubscribeHeaders, LEADS_FROM } from '@/lib/mail';
import { leadTable, customerAnswerHtml, shopForwardHtml } from '@/lib/leadMail';
import { botReasons, takeAutoreplySlot, AUTOREPLY_MAX_PER_DAY } from '@/lib/leadGuard';
import { findStoreById, findStoreByName, nearbyStores, storesInCity, stateCodeOf } from '@/lib/storeLookup';
import { stateNames } from '@/data/stores';

/**
 * Lead route (growth plan G3, G7, G9, G10).
 *
 * Kinds:
 *   - store lead: QuoteForm / PremiumLeadForm on a store page
 *   - request:   general "tell us what you need" form on city/state pages (kind: "request")
 *
 * Flags (Vercel env, default OFF):
 *   LEAD_AUTOREPLY=on  -> instant answer email to the customer (G7)
 *   LEAD_FORWARD=on    -> free copy of the lead to the shop if we have its email (G9)
 *
 * Test mode: body.test === ADMIN_SECRET treats both flags as ON but sends every
 * email only to LEAD_NOTIFICATION_EMAIL_SAD, with [TEST] in the subject.
 */

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAX_REQUEST_FORWARDS = 3;
const SITE = 'sad';

async function getContactEmail(storeId) {
  try {
    const { getKvClient } = await import('@/lib/kv');
    const rec = await getKvClient().get(`contact:sad:${storeId}`);
    const email = typeof rec === 'string' ? rec : rec?.email;
    return email && EMAIL_RE.test(email) ? email.toLowerCase() : null;
  } catch {
    return null;
  }
}

/** Stores to suggest for a general request: the city first, else the state. */
function requestStores(stateCode, city) {
  if (!stateCode) return [];
  const inCity = storesInCity(stateCode, city).sort((a, b) => b.v - a.v).slice(0, 3);
  if (inCity.length) return inCity;
  return nearbyStores({ i: -1, s: stateCode, c: city }, 3);
}

export async function POST(request) {
  try {
    const data = await request.json();

    // Bot trap: real people never fill the hidden "website" field.
    if (data.website) return NextResponse.json({ success: true });

    const kind = data.kind === 'request' ? 'request' : 'store';
    const name = String(data.name || '').trim().slice(0, 120);
    const email = String(data.email || '').trim().slice(0, 200);
    if (!name || !email) {
      return NextResponse.json({ error: 'Name and email are required' }, { status: 400 });
    }
    if (!EMAIL_RE.test(email)) {
      return NextResponse.json({ error: 'Please enter a valid email' }, { status: 400 });
    }

    const notifyEmail = process.env.LEAD_NOTIFICATION_EMAIL_SAD;
    const testMode = !!(data.test && process.env.ADMIN_SECRET && data.test === process.env.ADMIN_SECRET);
    const autoreplyOn = testMode || flagOn('LEAD_AUTOREPLY');
    const forwardOn = testMode || flagOn('LEAD_FORWARD');
    const route = (to) => (testMode ? notifyEmail : to);
    const tag = testMode ? '[TEST] ' : '';

    // Resolve the store (store leads only).
    let store = null;
    if (kind === 'store') {
      store = findStoreById(data.storeId ?? data.shop_slug)
        || findStoreByName(data.storeName || data.shop_name, data.storeCity || data.shop_city, data.storeState || data.shop_state);
    }
    const stateCode = store?.s || stateCodeOf(data.state || data.storeState || data.shop_state);
    const stateName = stateCode ? stateNames[stateCode] : (data.state || '');
    const city = store?.c || String(data.city || data.storeCity || data.shop_city || '').slice(0, 80);

    const lead = {
      name,
      email,
      phone: String(data.phone || '').slice(0, 40),
      applianceType: String(data.applianceType || '').slice(0, 60),
      message: String(data.message || '').slice(0, 2000),
      zip: String(data.zip || '').replace(/[^\d-]/g, '').slice(0, 10),
      city,
      submittedAt: data.submitted_at || new Date().toISOString(),
    };
    const storeLabel = kind === 'request'
      ? 'General request'
      : (store?.n || data.storeName || data.shop_name || '');

    // Bot check (server side). Flagged: no autoreply, no forward, no counters; Ido still gets it with [SPAM?].
    const reasons = await botReasons(lead, request, SITE, { test: testMode });
    const flagged = reasons.length > 0;

    // 1. Google Sheet (same columns as before).
    const webhookUrl = process.env.GOOGLE_SHEET_WEBHOOK_SAD;
    if (webhookUrl && !testMode) {
      try {
        await fetch(webhookUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            Timestamp: lead.submittedAt,
            Site: data.site || 'scratchanddentguide',
            'Shop Name': storeLabel,
            City: city,
            State: stateName,
            Name: name,
            Email: email,
            Phone: lead.phone,
            'Appliance Type': lead.applianceType,
            Message: (flagged ? '[SPAM?] ' : '') + (kind === 'request' && lead.zip ? `Zip: ${lead.zip}. ` : '') + lead.message,
          }),
        });
      } catch (err) {
        console.error('[lead] webhook error:', err?.message || err);
      }
    }

    // 2. Own counters.
    if (!testMode && !flagged) {
      if (store) await addStat(store.i, 'lead', store.s);
      else if (kind === 'request') await addStat(null, 'request', stateCode);
    }

    const actions = [];

    // 3. Premium owner forward (paid listing, unchanged behaviour).
    let premiumRecord = null;
    if (store && !flagged) {
      premiumRecord = await getPremiumRecord(store.i);
      if (premiumRecord?.active && premiumRecord?.ownerEmail) {
        const r = await sendEmail({
          from: LEADS_FROM,
          to: route(premiumRecord.ownerEmail),
          replyTo: email,
          subject: `${tag}New inquiry from ${name} — ${lead.applianceType || 'appliance'}`,
          html: `<h2>New Customer Inquiry for ${esc(store.n)}</h2>
            <p>A customer found your listing on <strong>ScratchAndDentGuide.com</strong> and sent an inquiry:</p>
            ${leadTable(lead)}
            <p style="margin-top:16px;color:#666;font-size:13px">You get this because your listing is a Premium Partner on ScratchAndDentGuide.com.</p>`,
        });
        actions.push(`premium owner: ${r.ok ? 'sent' : 'FAILED ' + r.error}`);
      }
    }

    // 4. G9: free copy to the shop(s).
    if (forwardOn && !flagged) {
      const targets = [];
      if (store && !(premiumRecord?.active && premiumRecord?.ownerEmail)) targets.push(store);
      if (kind === 'request' && stateCode && city) {
        targets.push(...storesInCity(stateCode, city).sort((a, b) => b.v - a.v));
      }
      let sent = 0;
      for (const target of targets) {
        if (sent >= (kind === 'request' ? MAX_REQUEST_FORWARDS : 1)) break;
        const to = await getContactEmail(target.i);
        if (!to) { actions.push(`forward ${target.i}: no email`); continue; }
        if (await isStopped(to)) { actions.push(`forward ${target.i}: on stop list`); continue; }
        const html = shopForwardHtml(lead, target, to, { test: testMode });
        if (!html) { actions.push('forward: OFF (no MAIL_POSTAL_ADDRESS)'); break; }
        const r = await sendEmail({
          from: LEADS_FROM,
          to: route(to),
          replyTo: email,
          subject: `${tag}A customer asked for you on Scratch & Dent Guide`,
          html,
          headers: unsubscribeHeaders(to),
        });
        actions.push(`forward ${target.i}: ${r.ok ? 'sent' : 'FAILED ' + r.error}`);
        if (r.ok) {
          sent += 1;
          if (!testMode) await addStat(target.i, 'fwd', target.s);
        }
      }
    }

    // 5. G7: instant answer to the customer.
    if (flagged) {
      actions.push(`FLAGGED AS BOT (${reasons.join('; ')}): no autoreply, no forward, no counters`);
    } else if (autoreplyOn) {
      if (await isStopped(email)) {
        actions.push('autoreply: customer on stop list');
      } else if (!testMode && !(await takeAutoreplySlot(SITE))) {
        actions.push(`autoreply: skipped (daily cap of ${AUTOREPLY_MAX_PER_DAY} reached)`);
      } else {
        const alternatives = store ? nearbyStores(store, 2) : requestStores(stateCode, city);
        const r = await sendEmail({
          from: LEADS_FROM,
          to: route(email),
          replyTo: notifyEmail || undefined,
          subject: store
            ? `${tag}Your request for ${store.n}: call them now`
            : `${tag}Your request: stores near you`,
          html: customerAnswerHtml(lead, store, alternatives),
        });
        actions.push(`autoreply: ${r.ok ? 'sent' : 'FAILED ' + r.error}`);
      }
    }

    // 6. Email Ido (always).
    if (notifyEmail) {
      const where = store ? `${store.n}, ${store.c}, ${stateName}` : `${storeLabel} — ${city || '?'}, ${stateName || '?'}`;
      await sendEmail({
        from: 'leads@scratchanddentguide.com',
        to: notifyEmail,
        subject: `${tag}${flagged ? '[SPAM?] ' : ''}New Lead: ${name} — ${lead.applianceType || 'appliance'} at ${storeLabel}`,
        html: `<h2>New Lead — ScratchAndDentGuide.com</h2>
          <p><strong>${kind === 'request' ? 'Request' : 'Store'}:</strong> ${esc(where)}${store ? ` (id ${store.i})` : ''}</p>
          ${leadTable(lead)}
          <p style="font-size:13px;color:#475569"><strong>Automatic actions:</strong> ${esc(actions.join('; ') || 'none (LEAD_AUTOREPLY and LEAD_FORWARD are off)')}</p>`,
      });
    }

    console.log(`[lead] kind=${kind} store=${store?.i ?? '-'} state=${stateCode ?? '-'} test=${testMode} flagged=${flagged} actions=${actions.length}`);
    return NextResponse.json({ success: true, ...(testMode ? { actions } : {}) });
  } catch (error) {
    console.error('[lead] error:', error?.message || error);
    return NextResponse.json({ error: 'Failed to process request' }, { status: 500 });
  }
}
