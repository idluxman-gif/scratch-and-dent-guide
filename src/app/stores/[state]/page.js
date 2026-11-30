import Link from 'next/link';
import { MapPin, Phone } from 'lucide-react';
import { stores, stateNames, findStateCode, getStoresByCity, getCitySlug, getStateSlug, getStorePath, getCityPath } from '@/data/stores';
import { notFound } from 'next/navigation';
import { siteConfig } from '@/config/site';
import PageNav from '@/components/PageNav';
import { stateEditorial } from '@/data/stateEditorial';
import { getPremiumIds } from '@/lib/premium';
import { getStateFacts, getStateQuestions } from '@/lib/stateFacts';
import RequestForm from '@/components/RequestForm';
import { flagOn } from '@/lib/mail';
import { stateGuides } from '@/lib/localGuides';

export const dynamic = 'force-dynamic';

const { listing, domain, displayName, icon } = siteConfig;

// G16 title test half: state names starting with A-M.
const TITLE_TEST_START = /^[A-M]/;

export function generateStaticParams() {
  const states = [...new Set(stores.map(s => s.s))];
  return states.map(s => ({ state: getStateSlug(s) }));
}

export function generateMetadata({ params }) {
  const stateCode = findStateCode(params.state);
  if (!stateCode) return {};
  const stateName = stateNames[stateCode];
  const stateStores = stores.filter(s => s.s === stateCode);
  const n = stateStores.length;
  // Growth plan G16: title test. States A-M get the new title (started 2026-11-29);
  // states N-Z keep the old one. Compare click rates in Search Console after 14 days.
  const inTest = TITLE_TEST_START.test(stateName);
  const cityList = getStoresByCity(stateCode);
  const topCities = [...cityList]
    .sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]))
    .slice(0, 3)
    .map(([c, list]) => `${c} (${list.length})`);
  return {
    title: inTest
      ? { absolute: `Scratch and Dent Appliances in ${stateName}: ${n} ${n === 1 ? 'Store' : 'Stores'}, Save 30-70% (2026 List)` }
      : `${listing.categoryLabel} ${listing.plural} in ${stateName} (${n} ${listing.plural}) | ${displayName}`,
    description: inTest
      ? `${topCities.join(', ')}${cityList.length > 3 ? ' and more' : ''}: ${n} scratch and dent appliance ${n === 1 ? 'store' : 'stores'} in ${stateName} with phone numbers and maps. ${listing.metaSavings}`
      : `Find ${n} verified ${listing.niche || listing.categoryLabel.toLowerCase()} ${listing.plural} in ${stateName}. ${listing.metaSavings}`,
    alternates: {
      canonical: `/${siteConfig.listingsRoute}/${params.state}`,
    },
    openGraph: {
      title: `${listing.categoryLabel} ${listing.plural} in ${stateName}`,
      description: `Browse ${stateStores.length} discount ${listing.singular} locations in ${stateName}. ${listing.metaSavings}`,
    },
  };
}

export default async function StatePage({ params }) {
  const stateCode = findStateCode(params.state);
  if (!stateCode) notFound();
  const stateName = stateNames[stateCode];
  const cityEntries = getStoresByCity(stateCode);
  const totalStores = stores.filter(s => s.s === stateCode).length;

  // Premium-aware sort: premium first, then by review count
  let stateStores = stores.filter(s => s.s === stateCode);
  const premiumIdSet = new Set(await getPremiumIds());
  const premiumSet = new Set(stateStores.filter(s => premiumIdSet.has(String(s.i))).map(s => s.i));
  stateStores = [...stateStores].sort((a, b) => {
    const aPrem = premiumSet.has(a.i) ? 1 : 0;
    const bPrem = premiumSet.has(b.i) ? 1 : 0;
    if (bPrem !== aPrem) return bPrem - aPrem;
    return b.v - a.v;
  });

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "ItemList",
    "name": `${listing.categoryLabel} ${listing.plural} in ${stateName}`,
    "numberOfItems": totalStores,
    "itemListElement": stateStores.map((store, idx) => ({
      "@type": "ListItem",
      "position": idx + 1,
      "url": `${domain}${getStorePath(store)}`,
      "name": store.n,
    })),
  };

  // Growth plan G17: facts and questions built from this state's own data.
  const facts = getStateFacts(stateCode);
  const forwardOn = flagOn('LEAD_FORWARD');
  const autoreplyOn = flagOn('LEAD_AUTOREPLY');
  const questions = getStateQuestions(facts, { forwardOn });
  const faqJsonLd = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    "mainEntity": questions.map(item => ({
      "@type": "Question",
      "name": item.q,
      "acceptedAnswer": { "@type": "Answer", "text": item.a },
    })),
  };

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(faqJsonLd) }} />
      <div style={{ fontFamily: "'DM Sans', system-ui, sans-serif", background: '#F9FAFB', minHeight: '100vh' }}>
        <PageNav />

        {/* Breadcrumbs */}
        <div style={{ maxWidth: 1100, margin: '0 auto', padding: '16px 24px' }}>
          <div style={{ fontSize: 14, color: '#666', marginBottom: 8 }}>
            <Link href="/" style={{ color: '#2563eb', textDecoration: 'none' }}>Home</Link>
            <span style={{ margin: '0 8px' }}>/</span>
            <span style={{ color: '#333' }}>{stateName}</span>
          </div>

          <h1 style={{ fontSize: 32, fontWeight: 800, color: '#0F172A', margin: '16px 0 8px' }}>
            {listing.categoryLabel} {listing.plural} in {stateName}
          </h1>
          <p style={{ color: '#666', fontSize: 16, margin: '0 0 32px' }}>
            {totalStores} verified {listing.plural} across {cityEntries.length} cities. {listing.metaSavings}
          </p>

          {/* G17: answer block from our own data */}
          <div style={{ background: '#fff', border: '1px solid #E2E8F0', borderRadius: 12, padding: '20px 24px', marginBottom: 28 }}>
            <h2 style={{ fontSize: 18, fontWeight: 800, color: '#0F172A', margin: '0 0 12px' }}>Scratch and dent appliances in {stateName} at a glance</h2>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 20, marginBottom: 14 }}>
              {[
                [facts.total, facts.total === 1 ? 'store' : 'stores'],
                [facts.cities.length, facts.cities.length === 1 ? 'city' : 'cities'],
                [facts.budget, 'budget ($)'],
                [facts.mid, 'mid-range ($$)'],
                [facts.withPhone, 'with phone'],
              ].map(([n, label]) => (
                <div key={label}><div style={{ fontSize: 22, fontWeight: 800, color: '#0F172A' }}>{n}</div><div style={{ fontSize: 12, color: '#64748B' }}>{label}</div></div>
              ))}
            </div>
            <p style={{ fontSize: 15, color: '#374151', margin: '0 0 8px', lineHeight: 1.6 }}>
              <strong>Cities with the most stores:</strong>{' '}
              {facts.topCities.map((c, i) => (
                <span key={c.city}>{i > 0 ? ', ' : ''}<Link href={getCityPath(stateCode, c.city)} style={{ color: '#047857', textDecoration: 'none', fontWeight: 600 }}>{c.city}</Link> ({c.count})</span>
              ))}
            </p>
            {facts.best && (
              <p style={{ fontSize: 15, color: '#374151', margin: 0, lineHeight: 1.6 }}>
                <strong>Highest rated:</strong>{' '}
                <Link href={getStorePath(facts.best)} style={{ color: '#047857', textDecoration: 'none', fontWeight: 600 }}>{facts.best.n}</Link>
                {' '}in {facts.best.c}, {facts.best.r} stars from {facts.best.v.toLocaleString('en-US')} reviews.
              </p>
            )}
          </div>

          {stateGuides(stateCode).length > 0 && (
            <div style={{ background: '#fff', border: '1px solid #E2E8F0', borderRadius: 12, padding: '16px 24px', marginBottom: 28 }}>
              <strong style={{ fontSize: 15, color: '#0F172A' }}>Local guides:</strong>{' '}
              {stateGuides(stateCode).map((g, i) => (
                <span key={g.href}>{i > 0 ? ' · ' : ''}<Link href={g.href} style={{ color: '#047857', textDecoration: 'none', fontWeight: 600, fontSize: 15 }}>{g.title}</Link></span>
              ))}
            </div>
          )}

          {/* Editorial intro block */}
          {stateEditorial[stateCode] && (
            <div style={{ background: '#fff', border: '1px solid #E2E8F0', borderRadius: 12, padding: '24px 28px', marginBottom: 36 }}>
              {stateEditorial[stateCode].split('\n\n').map((paragraph, i) => (
                <p key={i} style={{ fontSize: 15, lineHeight: 1.75, color: '#374151', margin: i === 0 ? '0 0 16px' : '0 0 16px' }}>
                  {paragraph}
                </p>
              ))}
            </div>
          )}

          {/* Cities grid */}
          <h2 style={{ fontSize: 20, fontWeight: 700, color: '#0F172A', marginBottom: 16 }}>Cities in {stateName}</h2>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: 12, marginBottom: 40 }}>
            {cityEntries.map(([cityName, cityStores]) => (
              <Link key={cityName} href={getCityPath(stateCode, cityName)}
                style={{ background: '#fff', padding: '12px 16px', borderRadius: 8, textDecoration: 'none', color: '#0F172A', border: '1px solid #E2E8F0', fontWeight: 500, fontSize: 14, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span>{cityName}</span>
                <span style={{ background: '#f0fdf4', color: '#16a34a', padding: '2px 8px', borderRadius: 12, fontSize: 12, fontWeight: 600 }}>{cityStores.length}</span>
              </Link>
            ))}
          </div>

          {/* All listings */}
          <h2 style={{ fontSize: 20, fontWeight: 700, color: '#0F172A', marginBottom: 16 }}>All {listing.plural} in {stateName}</h2>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: 16, marginBottom: 40 }}>
            {stateStores.map(store => {
              const isPrem = premiumSet.has(store.i);
              return (
                <Link key={store.i} href={getStorePath(store)}
                  style={{
                    background: '#fff',
                    borderRadius: 12,
                    overflow: 'hidden',
                    textDecoration: 'none',
                    color: 'inherit',
                    border: isPrem ? '2px solid #10B981' : '1px solid #E2E8F0',
                    transition: 'box-shadow 0.2s',
                  }}>
                  <div style={{ background: isPrem ? 'linear-gradient(135deg, #064E3B 0%, #065F46 100%)' : '#F0FDF4', height: 80, display: 'flex', alignItems: 'center', justifyContent: 'center', position: 'relative' }}>
                    <svg width="28" height="42" viewBox="0 0 36 52" fill="none">
                      <rect x="2" y="2" width="32" height="48" rx="4" stroke="#10B981" strokeWidth="2.5" fill="none"/>
                      <line x1="2" y1="20" x2="34" y2="20" stroke="#10B981" strokeWidth="2"/>
                      <rect x="9" y="11" width="9" height="2.5" rx="1.25" fill="#10B981"/>
                      <rect x="9" y="33" width="9" height="2.5" rx="1.25" fill="#10B981"/>
                    </svg>
                    <span style={{ position: 'absolute', top: 8, right: 8, background: store.pr === '$' ? '#10B981' : '#3B82F6', color: '#fff', padding: '2px 8px', borderRadius: 12, fontSize: 11, fontWeight: 600 }}>
                      {store.pr === '$' ? '$ Budget' : '$$ Mid-Range'}
                    </span>
                    {isPrem && (
                      <span style={{ position: 'absolute', top: 8, left: 8, background: '#10B981', color: '#fff', padding: '2px 8px', borderRadius: 10, fontSize: 10, fontWeight: 700 }}>
                        ★ FEATURED LISTING
                      </span>
                    )}
                  </div>
                  <div style={{ padding: '14px 16px 18px' }}>
                    <h3 style={{ fontSize: 16, fontWeight: 700, margin: '0 0 4px', color: '#0F172A' }}>{store.n}</h3>
                    <p style={{ fontSize: 13, color: '#64748B', margin: '0 0 6px', display: 'flex', alignItems: 'center', gap: 4 }}><MapPin size={12} color="#64748B"/>{store.c}, {store.s}</p>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 13, marginBottom: 6 }}>
                      {store.v > 0 ? (<>
                      <span style={{ color: '#F59E0B' }}>{'★'.repeat(Math.round(store.r))}</span>
                      <span style={{ color: '#64748B' }}>{store.r} ({store.v.toLocaleString()})</span>
                      </>) : <span style={{ color: '#64748B' }}>No rating yet</span>}
                    </div>
                    {store.p && <p style={{ fontSize: 13, color: '#64748B', margin: 0, display: 'flex', alignItems: 'center', gap: 4 }}><Phone size={12} color="#64748B"/>{store.p}</p>}
                  </div>
                </Link>
              );
            })}
          </div>

          <RequestForm stateCode={stateCode} stateName={stateName} cities={cityEntries.map(([c]) => c)} forwardOn={forwardOn} autoreplyOn={autoreplyOn} />

          {/* G17: questions and answers (same text as the FAQ data above) */}
          <h2 style={{ fontSize: 20, fontWeight: 700, color: '#0F172A', marginBottom: 12 }}>{stateName} scratch and dent questions</h2>
          <div style={{ marginBottom: 36 }}>
            {questions.map(item => (
              <div key={item.q} style={{ background: '#fff', border: '1px solid #E2E8F0', borderRadius: 10, padding: '14px 18px', marginBottom: 10 }}>
                <h3 style={{ fontSize: 16, fontWeight: 700, color: '#0F172A', margin: '0 0 6px' }}>{item.q}</h3>
                <p style={{ fontSize: 15, color: '#374151', margin: 0, lineHeight: 1.6 }}>{item.a}</p>
              </div>
            ))}
          </div>

          {/* Back link */}
          <div style={{ textAlign: 'center', padding: '24px 0 48px' }}>
            <Link href="/" style={{ color: '#2563eb', textDecoration: 'none', fontWeight: 600 }}>
              &larr; Back to All {listing.plural}
            </Link>
          </div>
        </div>
      </div>
    </>
  );
}
