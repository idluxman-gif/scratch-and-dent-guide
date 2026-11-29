'use client';

import { useEffect } from 'react';

/**
 * GA4 events + own counters (growth plan G2, G3).
 * Every money click calls trackEvent(name, params).
 * Params use store_id, city, state where known.
 */
export function trackEvent(name, params = {}) {
  if (typeof window === 'undefined') return;
  try {
    if (window.gtag) window.gtag('event', name, params);
  } catch {
    // ignore
  }
}

/** Own counter: POST /api/track with sendBeacon. kind: view | call | web */
export function countStat(storeId, kind) {
  if (typeof window === 'undefined' || storeId == null) return;
  try {
    const body = JSON.stringify({ id: storeId, k: kind });
    if (navigator.sendBeacon) {
      navigator.sendBeacon('/api/track', new Blob([body], { type: 'text/plain' }));
    } else {
      fetch('/api/track', { method: 'POST', body, keepalive: true }).catch(() => {});
    }
  } catch {
    // ignore
  }
}

function storeParams(storeId, city, state) {
  const p = {};
  if (storeId != null) p.store_id = String(storeId);
  if (city) p.city = city;
  if (state) p.state = state;
  return p;
}

export function PhoneLink({ href, style, children, storeId, city, state }) {
  const handleClick = () => {
    trackEvent('click_to_call', { event_category: 'conversion', event_label: href, ...storeParams(storeId, city, state) });
    countStat(storeId, 'call');
  };
  return <a href={href} onClick={handleClick} style={style}>{children}</a>;
}

export function OutboundLink({ href, style, children, storeId, city, state }) {
  const handleClick = () => {
    trackEvent('outbound_click', { event_category: 'engagement', event_label: href, ...storeParams(storeId, city, state) });
    countStat(storeId, 'web');
  };
  return <a href={href} onClick={handleClick} style={style} target="_blank" rel="noopener noreferrer">{children}</a>;
}

/** A normal link that also sends one GA4 event. */
export function TrackedLink({ href, style, children, event, storeId, city, state, extra, className, rel, target }) {
  const handleClick = () => trackEvent(event, { ...storeParams(storeId, city, state), ...(extra || {}) });
  return <a href={href} onClick={handleClick} style={style} className={className} rel={rel} target={target}>{children}</a>;
}

/** Counts one store page view (own counter). Renders nothing. */
export function StoreViewBeacon({ storeId }) {
  useEffect(() => {
    countStat(storeId, 'view');
  }, [storeId]);
  return null;
}

/** Sends one GA4 event when the page opens. Renders nothing. */
export function PageEvent({ name, storeId, city, state, extra }) {
  useEffect(() => {
    trackEvent(name, { ...storeParams(storeId, city, state), ...(extra || {}) });
  }, [name, storeId, city, state]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}
