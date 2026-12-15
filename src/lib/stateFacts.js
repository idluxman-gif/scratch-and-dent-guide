import { stores, stateNames, getStoresByCity } from '@/data/stores';

/**
 * Facts for one state, built from our own data (growth plan G17).
 * The text differs by state because the numbers differ.
 */
export function getStateFacts(stateCode) {
  const list = stores.filter(s => s.s === stateCode);
  const stateName = stateNames[stateCode];
  const cities = getStoresByCity(stateCode)
    .map(([city, cityStores]) => ({ city, count: cityStores.length }))
    .sort((a, b) => b.count - a.count || a.city.localeCompare(b.city));
  const rated = list.filter(s => s.v >= 20);
  const withRating = list.filter(s => s.v > 0);
  const best = [...(rated.length ? rated : withRating)].sort((a, b) => b.r - a.r || b.v - a.v)[0] || null;
  const mostReviewed = [...withRating].sort((a, b) => b.v - a.v)[0] || null;
  const budget = list.filter(s => s.pr === '$').length;
  const mid = list.length - budget;
  const withPhone = list.filter(s => s.p).length;
  const withWeb = list.filter(s => s.w).length;
  const avgRating = withRating.length ? (withRating.reduce((t, s) => t + (s.r || 0), 0) / withRating.length) : 0;
  return { stateName, total: list.length, cities, topCities: cities.slice(0, 5), best, mostReviewed, budget, mid, withPhone, withWeb, avgRating };
}

function plural(n, one, many) {
  return `${n} ${n === 1 ? one : many}`;
}

function joinList(items) {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

export function getStateQuestions(f, { forwardOn = false } = {}) {
  const top = f.topCities.slice(0, 3).map(c => `${c.city} (${c.count})`);
  const q = [];
  q.push({
    q: `How many scratch and dent appliance stores are in ${f.stateName}?`,
    a: f.cities.length === 1
      ? `We list ${plural(f.total, 'store', 'stores')} in ${f.stateName}, all in ${f.cities[0].city}.`
      : `We list ${plural(f.total, 'store', 'stores')} in ${plural(f.cities.length, 'city', 'cities')} in ${f.stateName}. The most are in ${joinList(top)}.`,
  });
  if (f.best) {
    q.push({
      q: `What is the highest-rated scratch and dent store in ${f.stateName}?`,
      a: `${f.best.n} in ${f.best.c} has ${f.best.r} stars from ${f.best.v.toLocaleString('en-US')} Google reviews (March 2026).`
        + (f.mostReviewed && f.mostReviewed.i !== f.best.i
          ? ` The store with the most reviews is ${f.mostReviewed.n} in ${f.mostReviewed.c} (${f.mostReviewed.v.toLocaleString('en-US')} Google reviews).`
          : ''),
    });
  }
  q.push({
    q: `How much can I save at scratch and dent stores in ${f.stateName}?`,
    a: `Discounts are often around 20% to 50% below the regular price (our rough estimate, not a promise). The size and place of the damage set the discount. Prices differ by store and by unit, so ask the store for the price of the unit you want.`,
  });
  q.push({
    q: `How do I check what a ${f.stateName} store has in stock?`,
    a: `${f.withPhone} of ${f.total} stores list a phone number and ${f.withWeb} list a website. Stock changes every day, so call before you drive.${forwardOn ? ' You can also send one request on this page and we pass it to stores near you.' : ''}`,
  });
  return q;
}
