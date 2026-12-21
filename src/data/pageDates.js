/**
 * Real "last changed" dates for the sitemap (lastmod). Do NOT use "today" here.
 *
 * Rule: a page's date is the latest of
 *   - the date its shared template text last changed (TEMPLATE_DATES), and
 *   - the date its own data last changed (store data, blog article dates).
 * When you change the visible text of a page type, or edit store data, bump the date here
 * in the same commit. Dates are YYYY-MM-DD.
 */
export const TEMPLATE_DATES = {
  home: '2026-12-21',      // 2026-12-21: links to the fridge and washer guides; ratings label, no "verified", no price filter; national guide; savings worded as estimate
  blogIndex: '2026-12-15', // article descriptions without "verified" or "30-70%"
  blogPost: '2026-12-21',  // 2026-12-21: missed 30%-to-70% forms fixed; shared CTA text without "verified"; no "30-70%" in text or meta description (titles unchanged)
  about: '2026-12-15',     // 766 stores, Google rating note
  contact: '2026-03-29',
  'privacy-policy': '2026-11-29',
  terms: '2026-03-29',
  state: '2026-12-21',     // 2026-12-21: editorial 30-65% fixed; store list first, rating label, no price label; no "30-70%"
  city: '2026-12-21',      // 2026-12-21: editorial 30-65% fixed; rating label, no price label, no "verified"; no "30-70%"
  store: '2026-12-15',     // no copied AggregateRating, rating label, no price label; hours, distances; no "30-70%"
};

/** Store data dates by id range (stores.js history). Newest range last. */
const STORE_DATA_DATES = [
  [1, 728, '2026-03-04'],   // Outscraper import, last data edit 2026-03-04
  [729, 740, '2026-11-30'], // N2: 12 checked stores
  [741, 766, '2026-11-30'], // 26 checked stores for the claim-email states
];

export function storeDataDate(id) {
  for (const [from, to, date] of STORE_DATA_DATES) if (id >= from && id <= to) return date;
  return STORE_DATA_DATES[STORE_DATA_DATES.length - 1][2];
}

export function latest(...dates) {
  return dates.filter(Boolean).sort().pop();
}
