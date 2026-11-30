import { findStoreById, storeUrl } from '@/lib/storeLookup';
import { getKvClient } from '@/lib/kv';
import { esc } from '@/lib/mail';
import { checkSig, autoApproveReason, approveClaim, alertIdo, page, button } from '@/lib/claimFlow';

/** Claimant confirms the email address (growth plan N1). GET = page with a button, POST = action. */
export const dynamic = 'force-dynamic';

function read(request) {
  const q = new URL(request.url).searchParams;
  const s = q.get('s');
  const e = String(q.get('e') || '').toLowerCase();
  const x = q.get('x');
  const t = q.get('t');
  const store = findStoreById(s);
  const valid = !!store && checkSig(['confirm', s, e, x], t);
  return { store, e, valid, expired: Number(x) < Date.now() };
}

const BAD = () => page('This link does not work', '<p>Open your store page and press Claim again.</p>', 400);
const OLD = store => page('This link has expired', `<p>Please claim ${esc(store.n)} again from <a href="${storeUrl(store)}">your store page</a>.</p>`, 410);
const WAIT = () => page('Thank you. Your email is confirmed.', '<p>We check this claim by hand, usually within 2 working days. We email you when it is approved.</p>');

export async function GET(request) {
  const { store, valid, expired } = read(request);
  if (!valid) return BAD();
  if (expired) return OLD(store);
  return page(`Confirm your claim for ${store.n}`,
    `<p>Press the button to confirm your claim for <strong>${esc(store.n)}</strong> in ${esc(store.c)}.</p>${button('Confirm my claim')}`);
}

export async function POST(request) {
  const { store, e, valid, expired } = read(request);
  if (!valid) return BAD();
  if (expired) return OLD(store);
  const kv = getKvClient();
  const key = `claim:sad:${store.i}`;
  const [main, second, contact] = await Promise.all([kv.get(key), kv.get(`${key}:second`), kv.get(`contact:sad:${store.i}`)]);
  const which = second?.email === e && second.status === 'unconfirmed' ? 'second' : 'main';
  const claim = which === 'second' ? second : main;
  if (!claim || claim.email !== e) {
    return page('We cannot find this claim', `<p>Please claim ${esc(store.n)} again from <a href="${storeUrl(store)}">your store page</a>.</p>`, 404);
  }
  if (claim.status === 'approved') {
    return page('Your claim is already approved', `<p>Your listing shows &ldquo;Owner verified&rdquo;: <a href="${storeUrl(store)}">see it here</a>.</p>`);
  }
  if (claim.status === 'pending' || claim.status === 'rejected') return WAIT();

  const confirmed = { ...claim, status: 'pending', confirmedAt: new Date().toISOString() };
  await kv.set(which === 'second' ? `${key}:second` : key, confirmed);

  const reason = which === 'main' ? autoApproveReason(store, e, contact) : '';
  if (reason) {
    const res = await approveClaim(store, 'main', 'auto: ' + reason);
    await alertIdo(store, confirmed, { auto: reason });
    console.log(`[claim] sad store=${store.i} auto-approved welcome=${res.welcome}`);
    return page('Your claim is approved',
      `<p>${esc(store.n)} now shows &ldquo;Owner verified&rdquo;. <a href="${storeUrl(store)}">See your listing</a>.</p><p>We sent you a welcome email with your free website badge.</p>`);
  }
  await alertIdo(store, confirmed, { which });
  console.log(`[claim] sad store=${store.i} confirmed, waits for Ido (${which})`);
  return WAIT();
}
