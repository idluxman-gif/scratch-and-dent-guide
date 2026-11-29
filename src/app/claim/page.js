import Link from 'next/link';
import PageNav from '@/components/PageNav';
import { stores, stateNames, getStorePath } from '@/data/stores';
import ClaimForm from './ClaimForm';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Claim Your Free Listing | Scratch & Dent Guide',
  description: 'Store owners: claim your free listing on Scratch & Dent Guide. Get customer requests by email, correct your details, and add a badge to your website.',
  alternates: { canonical: '/claim' },
};

export default function ClaimPage({ searchParams }) {
  const id = Number(searchParams?.shopId);
  const store = Number.isInteger(id) ? stores.find(s => s.i === id) : null;

  return (
    <div style={{ fontFamily: "'DM Sans', system-ui, sans-serif", background: '#F9FAFB', minHeight: '100vh' }}>
      <PageNav />
      <div style={{ maxWidth: 560, margin: '0 auto', padding: '32px 20px 56px' }}>
        <h1 style={{ fontSize: 28, fontWeight: 900, color: '#0F172A', margin: '0 0 8px' }}>Claim your free listing</h1>
        {store ? (
          <>
            <p style={{ fontSize: 17, margin: '0 0 4px', color: '#0F172A' }}><strong>{store.n}</strong></p>
            <p style={{ fontSize: 14, color: '#64748B', margin: '0 0 18px' }}>
              {store.a} &middot; <Link href={getStorePath(store)} style={{ color: '#047857' }}>see your listing</Link>
            </p>
            <ul style={{ fontSize: 15, color: '#334155', lineHeight: 1.8, margin: '0 0 22px', paddingLeft: 20 }}>
              <li>Customer requests for your store, sent to your email. Free.</li>
              <li>&ldquo;Owner verified&rdquo; on your listing.</li>
              <li>A badge for your website.</li>
              <li>Ask us to correct your phone, website or address.</li>
            </ul>
            <ClaimForm
              storeId={store.i}
              storeName={store.n}
              city={store.c}
              state={stateNames[store.s] || store.s}
              upgradeHref={`/upgrade?shopId=${store.i}&shopName=${encodeURIComponent(store.n)}`}
            />
            <p style={{ fontSize: 12, color: '#94A3B8', marginTop: 14 }}>No card needed. We check each claim by hand before we send requests to a new email.</p>
          </>
        ) : (
          <p style={{ fontSize: 16, color: '#334155', lineHeight: 1.6 }}>
            Find your store in the <Link href="/" style={{ color: '#047857', fontWeight: 700 }}>directory</Link>, open its page,
            and press &ldquo;Claim it free&rdquo;.
          </p>
        )}
      </div>
    </div>
  );
}
