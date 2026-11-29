import { NextResponse } from 'next/server';
import { esc, sendEmail, ALERTS_FROM } from '@/lib/mail';

/**
 * Gumroad Ping handler for BOTH sites (the Gumroad Ping URL points here).
 * Both sites share one KV database, so this route writes both prefixes:
 *   - site=shieldfinder   -> premium:sf:{shopId}
 *   - site=scratchanddent -> premium:sad:{shopId}
 *
 * Growth plan G5 (safety net): every signal emails Ido with the product,
 * buyer email, site, shop_id and the result. The Vercel log gets the field
 * NAMES received (never the values). If shop_id or site is missing the
 * route does not fail: the email holds the exact command to switch the
 * listing on by hand.
 */

const PREMIUM_DAYS = 32;

const SITE_PREFIX = {
  shieldfinder: 'premium:sf',
  scratchanddent: 'premium:sad',
};

const ADMIN_URL = {
  shieldfinder: 'https://www.shieldfinder.com/api/admin/activate-premium/',
  scratchanddent: 'https://www.scratchanddentguide.com/api/admin/activate-premium',
};

async function getKv() {
  const { getKvClient } = await import('@/lib/kv');
  return getKvClient();
}

async function activatePremium(kvPrefix, shopId, { paymentId, email }) {
  const store = await getKv();
  const since = new Date().toISOString();
  const expiresAt = new Date(Date.now() + PREMIUM_DAYS * 24 * 60 * 60 * 1000).toISOString();
  await store.set(`${kvPrefix}:${shopId}`, {
    paymentId,
    email,
    ownerEmail: email || null,
    since,
    expiresAt,
    active: true,
  });
}

async function deactivatePremium(kvPrefix, shopId) {
  const store = await getKv();
  const existing = await store.get(`${kvPrefix}:${shopId}`);
  if (existing) {
    await store.set(`${kvPrefix}:${shopId}`, { ...existing, active: false });
    return true;
  }
  return false;
}

/** First non-empty value among several possible field names. */
function pick(form, names) {
  for (const n of names) {
    const v = form.get(n);
    if (v != null && String(v).trim() !== '') return String(v).trim();
  }
  return '';
}

function normalizeSite(value) {
  const v = String(value || '').toLowerCase();
  if (v.includes('shield') || v === 'sf') return 'shieldfinder';
  if (v.includes('scratch') || v === 'sad') return 'scratchanddent';
  return v;
}

function manualCommand(site, shopId, email, action) {
  const sites = site && ADMIN_URL[site] ? [site] : Object.keys(ADMIN_URL);
  return sites.map(s => {
    const body = JSON.stringify({
      secret: '<ADMIN_SECRET from C:/Users/idolu/dev/.admin-secret.txt>',
      shopId: shopId || '<shop id from the listing URL or the buyer>',
      email: email || '',
      action,
    });
    return `# ${s}\ncurl -X POST "${ADMIN_URL[s]}" -H "Content-Type: application/json" -d '${body}'`;
  }).join('\n\n');
}

async function alertIdo({ subject, lines, command }) {
  const to = process.env.LEAD_NOTIFICATION_EMAIL_SAD || process.env.LEAD_NOTIFICATION_EMAIL_SF;
  if (!to) return;
  const html = `<div style="font-family:system-ui,sans-serif;font-size:14px;line-height:1.6;color:#0F172A">
    <h2 style="font-size:18px">${esc(subject)}</h2>
    <table cellpadding="0" cellspacing="0">${lines.map(([k, v]) => `<tr><td style="padding:2px 14px 2px 0"><strong>${esc(k)}</strong></td><td>${esc(v || '—')}</td></tr>`).join('')}</table>
    ${command ? `<p style="margin-top:16px"><strong>Switch it by hand:</strong></p><pre style="background:#F1F5F9;padding:12px;border-radius:6px;white-space:pre-wrap;font-size:12px">${esc(command)}</pre>` : ''}
  </div>`;
  const r = await sendEmail({ from: ALERTS_FROM, to, subject: `Gumroad: ${subject}`, html });
  if (!r.ok) console.error('[gumroad-webhook] alert email failed:', r.error);
}

export async function POST(request) {
  let form;
  try {
    form = await request.formData();
  } catch (err) {
    console.error('[gumroad-webhook] body is not form data');
    return NextResponse.json({ received: true });
  }

  // Field names only, never values.
  const fieldNames = [...new Set([...form.keys()])].sort();
  console.log(`[gumroad-webhook] fields: ${fieldNames.join(',')}`);

  const sellerId = form.get('seller_id');
  const expectedSellerId = process.env.GUMROAD_SELLER_ID;
  if (expectedSellerId && sellerId !== expectedSellerId) {
    console.warn('[gumroad-webhook] seller_id mismatch');
    return NextResponse.json({ error: 'Invalid seller' }, { status: 401 });
  }

  const resourceName = pick(form, ['resource_name']) || 'sale';
  const shopId = pick(form, ['custom_fields[shop_id]', 'url_params[shop_id]', 'shop_id', 'shopId', 'Shop ID', 'custom_fields[Shop ID]']);
  const shopName = pick(form, ['custom_fields[shop_name]', 'url_params[shop_name]', 'shop_name']);
  const site = normalizeSite(pick(form, ['custom_fields[site]', 'url_params[site]', 'site', 'Site']));
  const email = pick(form, ['email', 'purchaser_email']);
  const product = pick(form, ['product_name', 'product_permalink', 'permalink', 'product_id']);
  const price = pick(form, ['price', 'formatted_display_price']);
  const saleId = pick(form, ['sale_id']);
  const subscriptionId = pick(form, ['subscription_id']);
  const isTest = form.get('test') === 'true';
  const cancelled = form.get('cancelled') === 'true' || resourceName === 'cancellation';
  const refunded = form.get('refunded') === 'true' || resourceName === 'refund' || resourceName === 'dispute';
  const ending = cancelled || refunded || resourceName === 'subscription_ended';

  console.log(`[gumroad-webhook] resource=${resourceName} site=${site || '-'} shopId=${shopId || '-'} test=${isTest} ending=${ending}`);

  const lines = [
    ['Signal', resourceName + (isTest ? ' (Gumroad test)' : '')],
    ['Product', product],
    ['Price', price],
    ['Buyer email', email],
    ['site', site],
    ['shop_id', shopId],
    ['shop_name', shopName],
    ['Sale / subscription', [saleId, subscriptionId].filter(Boolean).join(' / ')],
    ['Fields received', fieldNames.join(', ')],
  ];

  const kvPrefix = SITE_PREFIX[site];
  if (!shopId || !kvPrefix) {
    const reason = !shopId ? 'shop_id missing' : `site unknown (${site || 'empty'})`;
    lines.push(['Listing', `NOT switched (${reason})`]);
    await alertIdo({
      subject: `listing NOT switched ${ending ? 'OFF' : 'ON'} (${reason})`,
      lines,
      command: manualCommand(kvPrefix ? site : '', shopId, email, ending ? 'revoke' : 'activate'),
    });
    return NextResponse.json({ received: true });
  }

  try {
    if (ending) {
      const found = await deactivatePremium(kvPrefix, shopId);
      lines.push(['Listing', found ? 'switched OFF' : 'NOT switched OFF (no record)']);
      console.log(`[gumroad-webhook] premium revoked: site=${site} shopId=${shopId} found=${found}`);
      await alertIdo({ subject: `listing ${found ? 'switched OFF' : 'NOT switched OFF'} — ${site} ${shopId}`, lines });
    } else {
      await activatePremium(kvPrefix, shopId, {
        paymentId: `gumroad-${subscriptionId || saleId}`,
        email,
      });
      lines.push(['Listing', 'switched ON (32 days)']);
      console.log(`[gumroad-webhook] premium activated: site=${site} shopId=${shopId}`);
      await alertIdo({ subject: `listing switched ON — ${site} ${shopId}`, lines });
    }
  } catch (err) {
    console.error('[gumroad-webhook] KV error:', err?.message || err);
    lines.push(['Listing', `NOT switched (database error: ${err?.message || 'unknown'})`]);
    await alertIdo({
      subject: `listing NOT switched (database error) — ${site} ${shopId}`,
      lines,
      command: manualCommand(site, shopId, email, ending ? 'revoke' : 'activate'),
    });
  }

  return NextResponse.json({ received: true });
}
