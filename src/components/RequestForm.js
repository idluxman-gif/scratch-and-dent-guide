'use client';

import { useState } from 'react';
import { trackEvent } from '@/components/TrackingLinks';

/**
 * General request form for city and state pages (growth plan G10).
 * Posts kind "request" to /api/lead. The text tells the truth about what
 * happens next, based on the LEAD_FORWARD / LEAD_AUTOREPLY flags.
 */
const APPLIANCES = ['Refrigerator', 'Washer', 'Dryer', 'Washer + Dryer', 'Dishwasher', 'Range / Oven', 'Freezer', 'Microwave', 'Other'];

const box = { background: '#fff', border: '1px solid #BBF7D0', borderRadius: 12, padding: '22px 24px', margin: '0 0 36px' };
const field = { padding: '10px 12px', borderRadius: 8, border: '1px solid #d1d5db', fontSize: 14, outline: 'none', width: '100%', boxSizing: 'border-box', background: '#fff' };

export default function RequestForm({ stateCode, stateName, city, cities, forwardOn, autoreplyOn }) {
  const [f, setF] = useState({ applianceType: '', zip: '', city: city || '', name: '', email: '', phone: '', message: '', website: '' });
  const [status, setStatus] = useState('idle');
  const [error, setError] = useState('');
  const set = e => setF(prev => ({ ...prev, [e.target.name]: e.target.value }));
  const place = city ? `${city}, ${stateName}` : stateName;

  async function submit(e) {
    e.preventDefault();
    setStatus('sending');
    setError('');
    try {
      const res = await fetch('/api/lead', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...f, kind: 'request', state: stateCode, site: 'scratchanddentguide' }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || 'Something went wrong. Please call a store from the list.');
        setStatus('idle');
        return;
      }
      trackEvent('request_submit', { state: stateCode, city: f.city || 'none', appliance: f.applianceType || 'none' });
      setStatus('done');
    } catch {
      setError('Network error. Please try again.');
      setStatus('idle');
    }
  }

  const promise = forwardOn
    ? `We send your request to up to 3 stores near you${autoreplyOn ? ' and email you their phone numbers' : ''}.`
    : autoreplyOn
      ? 'We email you the phone numbers of stores near you right away.'
      : 'One short form. We read every request.';

  if (status === 'done') {
    return (
      <div id="request" style={{ ...box, textAlign: 'center' }}>
        <div style={{ fontSize: 40, marginBottom: 8 }}>&#x2705;</div>
        <h2 style={{ fontSize: 18, fontWeight: 800, color: '#065F46', margin: '0 0 6px' }}>Request sent</h2>
        <p style={{ fontSize: 14, color: '#475569', margin: 0 }}>
          {autoreplyOn ? 'Check your email in a minute. ' : ''}The fastest way is still a phone call to a store on this page.
        </p>
      </div>
    );
  }

  return (
    <div id="request" style={box}>
      <h2 style={{ fontSize: 19, fontWeight: 800, color: '#0F172A', margin: '0 0 4px' }}>Tell us what you need in {place}</h2>
      <p style={{ fontSize: 14, color: '#475569', margin: '0 0 16px' }}>{promise}</p>
      <form onSubmit={submit} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 10 }}>
        <select name="applianceType" required value={f.applianceType} onChange={set} style={field} aria-label="Appliance">
          <option value="">Appliance</option>
          {APPLIANCES.map(a => <option key={a}>{a}</option>)}
        </select>
        {!city && cities?.length > 0 && (
          <select name="city" value={f.city} onChange={set} style={field} aria-label="City">
            <option value="">City (optional)</option>
            {cities.map(c => <option key={c}>{c}</option>)}
          </select>
        )}
        <input name="zip" inputMode="numeric" pattern="[0-9]{5}" required placeholder="Zip code" value={f.zip} onChange={set} style={field} aria-label="Zip code" />
        <input name="name" required placeholder="Your name" value={f.name} onChange={set} style={field} aria-label="Your name" />
        <input name="email" type="email" required placeholder="Email" value={f.email} onChange={set} style={field} aria-label="Email" />
        <input name="phone" type="tel" placeholder="Phone (optional)" value={f.phone} onChange={set} style={field} aria-label="Phone (optional)" />
        <textarea name="message" rows={2} placeholder="Size, brand, budget (optional)" value={f.message} onChange={set} style={{ ...field, gridColumn: '1 / -1', resize: 'vertical' }} aria-label="Details" />
        <div style={{ position: 'absolute', left: -9999 }} aria-hidden="true">
          <input name="website" tabIndex={-1} autoComplete="off" value={f.website} onChange={set} />
        </div>
        {error && <p style={{ gridColumn: '1 / -1', color: '#DC2626', fontSize: 13, margin: 0 }}>{error}</p>}
        <button type="submit" disabled={status === 'sending'}
          style={{ gridColumn: '1 / -1', background: status === 'sending' ? '#6b7280' : '#10B981', color: '#fff', padding: '12px 20px', borderRadius: 8, border: 'none', fontWeight: 700, fontSize: 15, cursor: 'pointer' }}>
          {status === 'sending' ? 'Sending...' : 'Send my request'}
        </button>
        <p style={{ gridColumn: '1 / -1', fontSize: 11, color: '#94A3B8', margin: 0 }}>
          {forwardOn ? 'We share your request with the stores we send it to. ' : ''}See our <a href="/privacy-policy" style={{ color: '#94A3B8' }}>privacy policy</a>.
        </p>
      </form>
    </div>
  );
}
