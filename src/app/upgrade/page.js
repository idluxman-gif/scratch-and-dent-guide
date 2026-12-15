import Link from 'next/link';
import { stores, stateNames, getStorePath } from '@/data/stores';
import { getStats, getStateViews, monthKey, previousMonthKey } from '@/lib/stats';
import CheckoutButton from './CheckoutButton';
import StoreCard from '@/components/StoreCard';

/**
 * Upgrade page (growth plan G14): numbers first, then the offer, then what
 * happens after payment, then 4 short questions.
 */
export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Premium Listing for Store Owners | Scratch & Dent Guide',
  description: 'Put your store first in your city on Scratch & Dent Guide. $29 a month, cancel any time.',
  alternates: { canonical: '/upgrade' },
};

const MIN_STATE_VIEWS = 50;

// Invented store for the preview only. Never show a real shop as premium here.
const EXAMPLE = { i: 0, n: 'Example Appliance Outlet', c: 'Anytown', s: '', a: '123 Main St, Anytown', p: '(555) 010-0123', r: 4.7, v: 120 };

const label = { fontSize: 12, fontWeight: 800, color: '#64748B', textTransform: 'uppercase', letterSpacing: 0.5, margin: '0 0 6px' };

function PremiumPreview() {
  const row = (name, prem) => (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, background: '#fff', border: prem ? '2px solid #10B981' : '1px solid #E2E8F0', borderRadius: 8, padding: '8px 12px', marginBottom: 6, fontSize: 14, color: prem ? '#0F172A' : '#94A3B8', fontWeight: prem ? 700 : 500 }}>
      {name}
      {prem && <span style={{ marginLeft: 'auto', background: '#10B981', color: '#fff', padding: '2px 8px', borderRadius: 10, fontSize: 10, fontWeight: 700 }}>★ FEATURED LISTING</span>}
    </div>
  );
  return (
    <div style={{ background: '#fff', border: '1px solid #E2E8F0', borderRadius: 12, padding: '18px 20px', marginBottom: 22 }}>
      <h2 style={{ fontSize: 18, fontWeight: 800, color: '#0F172A', margin: '0 0 4px' }}>See the difference</h2>
      <p style={{ fontSize: 13, color: '#64748B', margin: '0 0 14px' }}>This is an invented example store, not a real shop. The cards are the same ones the city pages use.</p>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))', gap: 16, marginBottom: 18 }}>
        <div><p style={label}>Free listing</p><StoreCard store={EXAMPLE} href={null} ratingSource="example rating" /></div>
        <div><p style={label}>Premium listing</p><StoreCard store={EXAMPLE} href={null} premium ratingSource="example rating" /></div>
      </div>
      <p style={label}>Order in the city list</p>
      {row('1. Example Appliance Outlet', true)}
      {row('2. Another store in Anytown', false)}
      {row('3. Another store in Anytown', false)}
      <p style={{ fontSize: 13, color: '#64748B', margin: '6px 0 16px' }}>Premium stores are shown before the free listings, in the city list and on the state page. The free listings follow, sorted by number of Google reviews.</p>
      <p style={label}>On your store page</p>
      <ul style={{ fontSize: 14, color: '#334155', lineHeight: 1.7, margin: 0, paddingLeft: 20 }}>
        <li>A dark green header with &ldquo;★ FEATURED LISTING &mdash; Premium Partner&rdquo;.</li>
        <li>A green border around your listing.</li>
        <li>A highlighted request form, &ldquo;Get Availability &amp; Pricing&rdquo;. Requests go to your email.</li>
      </ul>
    </div>
  );
}

function monthName(key) {
  const d = new Date(Date.UTC(Number(key.slice(0, 4)), Number(key.slice(4)) - 1, 1));
  return d.toLocaleString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
}

const FAQ = [
  ['Do I have to pay to be listed?', 'No. Your listing stays free. You can also claim it for free and get customer requests by email.'],
  ['What does $29 get me that the free listing does not?', 'Your store is shown first in your city and on your state page, with a featured badge and a highlighted request form.'],
  ['How do I cancel?', 'Use the "manage membership" link in your Gumroad receipt email, or reply to any of our emails. Your listing goes back to free at the end of the paid month.'],
  ['Do you promise more customers?', 'No. We show you the real numbers each month (people who opened your listing, phone taps, website clicks, requests) so you can decide for yourself.'],
];

export default async function UpgradePage({ searchParams }) {
  const id = Number(searchParams?.shopId);
  const store = Number.isInteger(id) ? stores.find(s => s.i === id) : null;
  const cancelled = searchParams?.cancelled;
  const stateName = store ? stateNames[store.s] : '';

  const thisMonth = monthKey();
  const lastMonth = previousMonthKey();
  let storeStats = null;
  let stateViews = 0;
  if (store) {
    try {
      const [stats, sv] = await Promise.all([getStats([store.i], [lastMonth, thisMonth]), getStateViews(store.s, lastMonth)]);
      storeStats = stats[store.i];
      stateViews = sv;
    } catch {
      // numbers are optional
    }
  }
  const sum = m => (m ? m.view + m.call + m.web + m.lead : 0);
  const showMonth = storeStats && sum(storeStats[lastMonth]) > 0 ? lastMonth : (storeStats && sum(storeStats[thisMonth]) > 0 ? thisMonth : null);
  const shown = showMonth ? storeStats[showMonth] : null;

  return (
    <div style={{ fontFamily: "'DM Sans', system-ui, sans-serif", background: '#F9FAFB', minHeight: '100vh' }}>
      <div style={{ background: '#0F172A', padding: '12px 24px' }}>
        <Link href="/" style={{ color: '#fff', textDecoration: 'none', fontWeight: 700, fontSize: 18 }}>🏷️ Scratch & Dent Guide</Link>
      </div>

      <div style={{ maxWidth: 600, margin: '0 auto', padding: '36px 20px 56px' }}>
        <h1 style={{ fontSize: 28, fontWeight: 900, color: '#0F172A', margin: '0 0 8px' }}>
          {store ? `Put ${store.n} first in ${store.c}` : 'Premium listing for store owners'}
        </h1>
        {store && (
          <p style={{ fontSize: 14, color: '#64748B', margin: '0 0 22px' }}>
            {store.a} &middot; <Link href={getStorePath(store)} style={{ color: '#047857' }}>see your listing</Link>
          </p>
        )}

        {cancelled && (
          <div style={{ background: '#FEF2F2', border: '1px solid #FECACA', borderRadius: 8, padding: 14, marginBottom: 20, color: '#DC2626', fontSize: 14 }}>
            Checkout was cancelled. No charge was made.
          </div>
        )}

        {(shown || stateViews > MIN_STATE_VIEWS) && (
          <div style={{ background: '#fff', border: '1px solid #E2E8F0', borderRadius: 12, padding: '18px 20px', marginBottom: 22 }}>
            <h2 style={{ fontSize: 16, fontWeight: 800, color: '#0F172A', margin: '0 0 10px' }}>The numbers</h2>
            {stateViews > MIN_STATE_VIEWS && (
              <p style={{ fontSize: 15, color: '#334155', margin: '0 0 10px' }}>
                <strong>{stateViews.toLocaleString('en-US')} people</strong> looked at {stateName} stores on this site in {monthName(lastMonth)}.
              </p>
            )}
            {shown && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 20 }}>
                {[[shown.view, 'opened your listing'], [shown.call, 'tapped to call'], [shown.web, 'clicked to your website'], [shown.lead, 'sent a request']].map(([n, l]) => (
                  <div key={l}><div style={{ fontSize: 22, fontWeight: 800, color: '#0F172A' }}>{n}</div><div style={{ fontSize: 12, color: '#64748B' }}>{l}</div></div>
                ))}
                <div style={{ width: '100%', fontSize: 12, color: '#94A3B8' }}>{monthName(showMonth)}{showMonth === thisMonth ? ' (so far)' : ''}. Real people only; we do not count search robots.</div>
              </div>
            )}
          </div>
        )}

        <PremiumPreview />

        <div style={{ background: '#fff', border: '2px solid #10B981', borderRadius: 14, padding: 24, marginBottom: 26 }}>
          <div style={{ fontSize: 32, fontWeight: 800, color: '#0F172A' }}>$29<span style={{ fontSize: 15, fontWeight: 500, color: '#64748B' }}> a month</span></div>
          <ul style={{ listStyle: 'none', padding: 0, margin: '14px 0 20px' }}>
            {[
              `First place in ${store ? store.c : 'your city'} and on the ${stateName || 'state'} page`,
              'Featured badge and a green highlighted listing',
              'Highlighted request form; requests go straight to your email',
              'Cancel any time',
            ].map((item, i) => (
              <li key={i} style={{ padding: '7px 0', fontSize: 15, color: '#334155', borderBottom: i < 3 ? '1px solid #F1F5F9' : 'none' }}>✓ {item}</li>
            ))}
          </ul>
          <CheckoutButton shopId={store ? store.i : null} shopName={store ? store.n : ''} state={store ? store.s : ''} />
          {!store && (
            <p style={{ fontSize: 14, color: '#64748B', marginTop: 14 }}>
              To upgrade, open your store page in the <Link href="/" style={{ color: '#047857' }}>directory</Link> and use the link there.
            </p>
          )}
        </div>

        <h2 style={{ fontSize: 18, fontWeight: 800, color: '#0F172A', margin: '0 0 10px' }}>What happens after you pay</h2>
        <ol style={{ fontSize: 15, color: '#334155', lineHeight: 1.7, paddingLeft: 20, margin: '0 0 26px' }}>
          <li>Gumroad takes the payment and emails you a receipt.</li>
          <li>Your listing switches to Premium within minutes. If it does not, we switch it by hand the same day.</li>
          <li>Customer requests for your store go to the email you paid with.</li>
          <li>Gumroad charges $29 each month until you cancel.</li>
        </ol>

        <h2 style={{ fontSize: 18, fontWeight: 800, color: '#0F172A', margin: '0 0 10px' }}>Questions</h2>
        {FAQ.map(([q, a]) => (
          <div key={q} style={{ background: '#fff', border: '1px solid #E2E8F0', borderRadius: 10, padding: '12px 16px', marginBottom: 10 }}>
            <h3 style={{ fontSize: 15, fontWeight: 700, color: '#0F172A', margin: '0 0 4px' }}>{q}</h3>
            <p style={{ fontSize: 14, color: '#475569', margin: 0, lineHeight: 1.6 }}>{a}</p>
          </div>
        ))}

        {store && (
          <p style={{ fontSize: 14, color: '#64748B', marginTop: 22 }}>
            Not ready? <Link href={`/claim?shopId=${store.i}`} style={{ color: '#047857', fontWeight: 600 }}>Claim your listing free</Link> first.
          </p>
        )}
      </div>
    </div>
  );
}
