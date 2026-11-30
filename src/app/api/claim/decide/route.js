import { findStoreById, storeUrl } from '@/lib/storeLookup';
import { getKvClient } from '@/lib/kv';
import { esc } from '@/lib/mail';
import { checkSig, approveClaim, rejectClaim, page, button } from '@/lib/claimFlow';

/** Ido's one-click Approve / Reject (growth plan N1). GET = page with a button, POST = action. */
export const dynamic = 'force-dynamic';

function read(request) {
  const q = new URL(request.url).searchParams;
  const s = q.get('s');
  const a = q.get('a');
  const w = q.get('w') === 'second' ? 'second' : 'main';
  const x = q.get('x');
  const t = q.get('t');
  const store = findStoreById(s);
  const valid = !!store && (a === 'approve' || a === 'reject') && checkSig(['decide', s, a, w, x], t);
  return { store, a, w, valid, expired: Number(x) < Date.now() };
}

const BAD = () => page('This link does not work', '<p>The link is not valid.</p>', 400);
const OLD = () => page('This link has expired', '<p>Use the admin claim route instead.</p>', 410);
const GONE = () => page('No claim found', '<p>The claim was removed.</p>', 404);

export async function GET(request) {
  const { store, a, w, valid, expired } = read(request);
  if (!valid) return BAD();
  if (expired) return OLD();
  const claim = await getKvClient().get(`claim:sad:${store.i}${w === 'second' ? ':second' : ''}`);
  if (!claim) return GONE();
  return page(`${a === 'approve' ? 'Approve' : 'Reject'} claim: ${store.n}`,
    `<p><strong>${esc(store.n)}</strong>, ${esc(store.c)}, ${esc(store.s)}<br>Claimant: ${esc(claim.name)} &lt;${esc(claim.email)}&gt;<br>Status now: ${esc(claim.status)}</p>
     ${button(a === 'approve' ? 'Approve' : 'Reject', a === 'approve' ? '#065F46' : '#991B1B')}`);
}

export async function POST(request) {
  const { store, a, w, valid, expired } = read(request);
  if (!valid) return BAD();
  if (expired) return OLD();
  if (a === 'approve') {
    const res = await approveClaim(store, w, 'ido link');
    if (!res.ok) return GONE();
    console.log(`[claim] sad store=${store.i} approved by link welcome=${res.welcome}`);
    return page('Approved', `<p>${esc(store.n)} now shows &ldquo;Owner verified&rdquo;. The owner got the welcome email. <a href="${storeUrl(store)}">See the listing</a>.</p>`);
  }
  const res = await rejectClaim(store, w);
  if (!res.ok) return GONE();
  console.log(`[claim] sad store=${store.i} rejected by link`);
  return page('Rejected', `<p>The claim for ${esc(store.n)} is rejected. Nothing was sent to the claimant.</p>`);
}
