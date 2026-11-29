/**
 * Partner offers (growth plan G21 / G22). EMPTY until Ido signs up to a program.
 * Add one object per approved program. Only add a real tracking link from the
 * partner dashboard. Every link is shown as "Paid link".
 *
 * {
 *   id: 'warranty-x',              // short id, used in the partner_click event
 *   places: ['store', 'city', 'blog', 'email'],
 *   title: 'Protect your new appliance',
 *   text: 'Plans for refrigerators, washers and dryers. Compare prices before you buy.',
 *   cta: 'See plans',
 *   url: 'https://partner.example/track?id=...',
 * }
 */
export const partners = [];

export function partnersFor(place) {
  return partners.filter(p => p.url && (!p.places || p.places.includes(place)));
}
