import { blogArticles } from '@/app/blog/blogData';

/**
 * Local guides (blog articles) linked from state and city pages.
 * Only slugs that exist in blogData are shown.
 */
const STATE = {
  TX: ['best-scratch-and-dent-stores-houston', 'best-scratch-and-dent-stores-dallas', 'best-scratch-and-dent-stores-fort-worth'],
  FL: ['best-scratch-and-dent-stores-miami', 'best-scratch-and-dent-stores-jacksonville'],
  NE: ['scratch-and-dent-appliances-omaha'],
  MO: ['scratch-and-dent-appliances-kansas-city'],
  KS: ['scratch-and-dent-appliances-kansas-city'],
  PA: ['scratch-and-dent-appliances-pennsylvania'],
  GA: ['best-scratch-and-dent-stores-atlanta'],
  AZ: ['best-scratch-and-dent-stores-phoenix'],
  IL: ['best-scratch-and-dent-stores-chicago'],
  WA: ['best-scratch-and-dent-stores-seattle'],
  CO: ['best-scratch-and-dent-stores-denver'],
  MA: ['best-scratch-and-dent-stores-boston'],
  OR: ['best-scratch-and-dent-stores-portland'],
  CA: ['best-scratch-and-dent-stores-san-jose'],
  NC: ['best-scratch-and-dent-stores-charlotte'],
  IN: ['best-scratch-and-dent-stores-indianapolis'],
};

const CITY = {
  'TX-Houston': 'best-scratch-and-dent-stores-houston',
  'TX-Dallas': 'best-scratch-and-dent-stores-dallas',
  'TX-Fort Worth': 'best-scratch-and-dent-stores-fort-worth',
  'FL-Miami': 'best-scratch-and-dent-stores-miami',
  'FL-Miami Gardens': 'best-scratch-and-dent-stores-miami',
  'FL-Hialeah': 'best-scratch-and-dent-stores-miami',
  'FL-Jacksonville': 'best-scratch-and-dent-stores-jacksonville',
  'NE-Omaha': 'scratch-and-dent-appliances-omaha',
  'NE-Lincoln': 'scratch-and-dent-appliances-omaha',
  'NE-Fremont': 'scratch-and-dent-appliances-omaha',
  'MO-Kansas City': 'scratch-and-dent-appliances-kansas-city',
  'MO-Raytown': 'scratch-and-dent-appliances-kansas-city',
  'MO-Belton': 'scratch-and-dent-appliances-kansas-city',
  'KS-Kansas City': 'scratch-and-dent-appliances-kansas-city',
  'KS-Overland Park': 'scratch-and-dent-appliances-kansas-city',
  'GA-Atlanta': 'best-scratch-and-dent-stores-atlanta',
  'AZ-Phoenix': 'best-scratch-and-dent-stores-phoenix',
  'IL-Chicago': 'best-scratch-and-dent-stores-chicago',
  'WA-Seattle': 'best-scratch-and-dent-stores-seattle',
  'CO-Denver': 'best-scratch-and-dent-stores-denver',
  'MA-Boston': 'best-scratch-and-dent-stores-boston',
  'OR-Portland': 'best-scratch-and-dent-stores-portland',
  'CA-San Jose': 'best-scratch-and-dent-stores-san-jose',
  'NC-Charlotte': 'best-scratch-and-dent-stores-charlotte',
  'IN-Indianapolis': 'best-scratch-and-dent-stores-indianapolis',
};

const bySlug = new Map(blogArticles.map(a => [a.slug, a]));
const toLink = slug => {
  const a = bySlug.get(slug);
  return a ? { href: `/blog/${a.slug}`, title: a.title } : null;
};

export function stateGuides(stateCode) {
  return (STATE[stateCode] || []).map(toLink).filter(Boolean);
}

export function cityGuides(stateCode, cityName) {
  const link = toLink(CITY[`${stateCode}-${cityName}`]);
  return link ? [link] : [];
}
