'use client';

import { useState } from 'react';
import Link from 'next/link';
import { trackEvent, PageEvent } from '@/components/TrackingLinks';

const field = { display: 'block', width: '100%', boxSizing: 'border-box', padding: '10px 12px', margin: '4px 0 14px', border: '1px solid #CBD5E1', borderRadius: 8, fontSize: 15 };

export default function ClaimForm({ storeId, storeName, city, state, upgradeHref }) {
  const [f, setF] = useState({ name: '', role: '', email: '', phone: '', owner: false, hp_x7: '' });
  const [status, setStatus] = useState('idle');
  const [error, setError] = useState('');
  const [badge, setBadge] = useState('');
  const [copied, setCopied] = useState(false);
  const set = e => setF(p => ({ ...p, [e.target.name]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));

  async function submit(e) {
    e.preventDefault();
    setStatus('sending');
    setError('');
    try {
      const res = await fetch('/api/claim', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...f, shopId: storeId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || 'Something went wrong.');
        setStatus('idle');
        return;
      }
      trackEvent('claim_submit', { store_id: String(storeId), city, state });
      setBadge(data.badge || '');
      setStatus('done');
    } catch {
      setError('Network error. Please try again.');
      setStatus('idle');
    }
  }

  if (status === 'done') {
    return (
      <div>
        <h2 style={{ fontSize: 22, fontWeight: 800, color: '#065F46', margin: '0 0 8px' }}>Thank you. Please check your email.</h2>
        <p style={{ fontSize: 15, color: '#334155', lineHeight: 1.6 }}>
          We sent a confirm link to <strong>{f.email}</strong>. Open that email and press the link to finish.
          When your email address uses your store&rsquo;s website domain, your listing shows <strong>&ldquo;Owner verified&rdquo;</strong> at once.
          Other claims we check by hand (usually within 2 working days). Then customer requests for {storeName} go to {f.email}.
        </p>

        <div style={{ background: '#F8FAFC', border: '1px solid #E2E8F0', borderRadius: 12, padding: 18, margin: '20px 0' }}>
          <h3 style={{ fontSize: 16, fontWeight: 800, color: '#0F172A', margin: '0 0 6px' }}>Free badge for your website</h3>
          <p style={{ fontSize: 14, color: '#475569', margin: '0 0 12px' }}>Paste this code on your website. It shows customers where to find your listing and reviews.</p>
          <div style={{ marginBottom: 12 }} dangerouslySetInnerHTML={{ __html: badge }} />
          <textarea readOnly value={badge} rows={4} style={{ ...field, fontFamily: 'monospace', fontSize: 12, margin: '0 0 8px' }} onFocus={e => e.target.select()} />
          <button type="button" onClick={() => { navigator.clipboard?.writeText(badge); setCopied(true); trackEvent('badge_copy', { store_id: String(storeId) }); }}
            style={{ background: '#0F172A', color: '#fff', border: 'none', borderRadius: 8, padding: '9px 16px', fontWeight: 700, cursor: 'pointer' }}>
            {copied ? 'Copied' : 'Copy the code'}
          </button>
        </div>

        <div style={{ background: '#F0FDF4', border: '1px solid #BBF7D0', borderRadius: 12, padding: 18 }}>
          <h3 style={{ fontSize: 16, fontWeight: 800, color: '#064E3B', margin: '0 0 6px' }}>Want the top place in {city}?</h3>
          <p style={{ fontSize: 14, color: '#166534', margin: '0 0 12px', lineHeight: 1.5 }}>
            Premium puts {storeName} first in {city} and on the {state} page, with a featured badge. $29 a month, cancel any time.
            You do not need it for the free claim.
          </p>
          <Link href={upgradeHref} style={{ color: '#047857', fontWeight: 700 }}>See Premium &rarr;</Link>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={submit} style={{ background: '#fff', border: '1px solid #E2E8F0', borderRadius: 12, padding: 20, position: 'relative' }}>
      <PageEvent name="claim_start" storeId={storeId} city={city} state={state} />
      <label style={{ fontSize: 14, fontWeight: 600 }}>Your name<input name="name" required maxLength={120} autoComplete="name" value={f.name} onChange={set} style={field} /></label>
      <label style={{ fontSize: 14, fontWeight: 600 }}>Work email<input name="email" type="email" required maxLength={200} autoComplete="email" value={f.email} onChange={set} style={field} /></label>
      {/* Bot trap. Not named "website": browser autofill can fill that name, and a filled trap silently drops a real claim. */}
      <div style={{ position: 'absolute', left: -9999, top: 0 }} aria-hidden="true"><input name="hp_x7" tabIndex={-1} autoComplete="off" value={f.hp_x7} onChange={set} /></div>
      <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start', fontSize: 14, margin: '0 0 16px' }}>
        <input type="checkbox" name="owner" checked={f.owner} onChange={set} required /> I am the owner or a manager of {storeName}.
      </label>
      <label style={{ fontSize: 14, fontWeight: 600 }}>Your role <span style={{ fontWeight: 400, color: '#64748B' }}>(optional)</span><input name="role" maxLength={80} placeholder="Owner, manager..." value={f.role} onChange={set} style={field} /></label>
      <label style={{ fontSize: 14, fontWeight: 600 }}>Phone <span style={{ fontWeight: 400, color: '#64748B' }}>(optional)</span><input name="phone" type="tel" maxLength={40} autoComplete="tel" value={f.phone} onChange={set} style={field} /></label>
      {error && <p style={{ color: '#DC2626', fontSize: 14, margin: '0 0 12px' }}>{error}</p>}
      <button type="submit" disabled={status === 'sending'}
        style={{ width: '100%', background: status === 'sending' ? '#6b7280' : '#10B981', color: '#fff', border: 'none', borderRadius: 8, padding: 13, fontSize: 16, fontWeight: 700, cursor: 'pointer' }}>
        {status === 'sending' ? 'Sending...' : 'Claim my free listing'}
      </button>
    </form>
  );
}
