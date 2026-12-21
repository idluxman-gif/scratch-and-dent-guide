import Link from 'next/link';
import { stores, stateNames, getCityPath } from '@/data/stores';

/**
 * National guide on the home page (2026-12-15). Server component: plain HTML, no extra JS.
 * Answers "scratch and dent appliances" for a shopper anywhere in the US.
 * Rules: no number we cannot back. Savings are worded as a typical range, not a promise.
 * Warranty lines follow the FTC consumer page on warranties.
 */

const box = { background: '#fff', border: '1px solid #E5E7EB', borderRadius: 12, padding: '18px 20px', marginBottom: 14 };
const h2 = { fontSize: 20, fontWeight: 800, color: '#0F172A', margin: '0 0 10px' };
const p = { fontSize: 15, color: '#334155', lineHeight: 1.7, margin: '0 0 10px' };
const li = { fontSize: 15, color: '#334155', lineHeight: 1.7, marginBottom: 4 };

const CHECKS = [
  ['Look at the damage.', 'See it in person, or ask the store for photos. Damage on a side that will sit against a wall or a cabinet does not show after you install the unit.'],
  ['Ask what you are buying.', 'Scratch and dent, floor model, open-box return or used are not the same thing. Ask which one it is.'],
  ['Check the model number for recalls.', 'Search it on the U.S. Consumer Product Safety Commission site, cpsc.gov/Recalls.'],
  ['Compare with the regular price.', 'Look up the same model number online first, so you know your real saving.'],
  ['Measure.', 'Measure the space, and the doors and halls the unit must go through.'],
  ['Check that all parts are there.', 'Shelves, drawers, racks, hoses, power cord, manual.'],
  ['Ask to see it work.', 'Many stores can plug the unit in or show that it runs.'],
  ['Ask about the extra costs.', 'Delivery, installation and haul-away of your old unit often cost extra.'],
  ['Get the return policy and warranty in writing.', 'Ask the store to write them on the receipt.'],
];

export default function HomeGuide() {
  const byCity = {};
  for (const s of stores) {
    const k = `${s.c}|${s.s}`;
    byCity[k] ??= { city: s.c, state: s.s, n: 0 };
    byCity[k].n += 1;
  }
  const topCities = Object.values(byCity).sort((a, b) => b.n - a.n || a.city.localeCompare(b.city)).slice(0, 12);

  return (
    <section id="guide" style={{ padding: '30px 20px 10px', background: '#F9FAFB' }}>
      <div style={{ maxWidth: 780, margin: '0 auto' }}>
        <div style={box}>
          <h2 style={h2}>What are scratch and dent appliances?</h2>
          <p style={p}>
            They are new appliances with damage on the outside: a scratch, a dent or a scuff. The damage usually happens
            in shipping, in the warehouse or on the showroom floor. The parts inside are new. The store cannot sell the
            unit at full price, so it sells it for less.
          </p>
          <p style={{ ...p, margin: 0 }}>
            Many of these stores also sell floor models, open-box returns, overstock and older models. A used appliance
            had an owner before; a scratch and dent unit did not. Always ask which kind you are buying.
          </p>
        </div>

        <div style={box}>
          <h2 style={h2}>How much can you save?</h2>
          <p style={p}>
            There is no fixed discount. It depends on how big the damage is and where it is, how old the model is, and
            the store. Discounts are often around 20% to 50% below the regular price. That range is our own rough estimate
            from shopping guides, not a promise. Small marks get smaller discounts. Big dents, older models
            and clearance units can go lower.
          </p>
          <p style={{ ...p, margin: 0 }}>
            To see your real saving, look up the regular price of the same model number before you go. Then add delivery,
            installation and haul-away, if the store charges for them.
          </p>
        </div>

        <div style={box}>
          <h2 style={h2}>What to check before you buy</h2>
          <ol style={{ paddingLeft: 20, margin: 0 }}>
            {CHECKS.map(([t, d]) => (
              <li key={t} style={li}><strong>{t}</strong> {d}</li>
            ))}
          </ol>
        </div>

        <div style={box}>
          <h2 style={h2}>Warranty basics</h2>
          <ul style={{ paddingLeft: 20, margin: '0 0 10px' }}>
            <li style={li}><strong>Manufacturer warranty.</strong> Some scratch and dent units keep the full manufacturer warranty. Others do not. Ask the store before you pay, and get the answer on your receipt.</li>
            <li style={li}><strong>The dent is not covered.</strong> A warranty covers parts and repairs. It does not cover damage you could see when you bought the unit.</li>
            <li style={li}><strong>&ldquo;As is&rdquo; sales.</strong> A unit sold &ldquo;as is&rdquo; may come with no warranty at all. Some states do not let stores sell consumer products &ldquo;as is&rdquo;. If the store gives you a written warranty, federal law does not let it take away your implied warranties.</li>
            <li style={li}><strong>Store warranties and extended plans.</strong> Read what they cover, for how long, and who does the repairs.</li>
          </ul>
          <p style={{ fontSize: 13, color: '#64748B', margin: 0 }}>
            Source: Federal Trade Commission,{' '}
            <a href="https://consumer.ftc.gov/articles/warranties" target="_blank" rel="noopener noreferrer" style={{ color: '#047857' }}>Warranties</a>.
            This is general information, not legal advice.
          </p>
        </div>

        <div style={box}>
          <h2 style={h2}>Guides by appliance</h2>
          <ul style={{ paddingLeft: 20, margin: 0 }}>
            <li style={li}><Link href="/blog/scratch-and-dent-refrigerator-buying-guide" style={{ color: '#047857', fontWeight: 700 }}>Scratch and dent refrigerators and freezers</Link>: which dents are a risk, door seals, what to test, delivery.</li>
            <li style={li}><Link href="/blog/scratch-and-dent-washer-dryer-guide" style={{ color: '#047857', fontWeight: 700 }}>Scratch and dent washers and dryers</Link>: door seals, shipping bolts, hoses, dryer vents, gas dryers.</li>
          </ul>
        </div>

        <div style={box}>
          <h2 style={h2}>Find scratch and dent stores near you</h2>
          <p style={p}>
            Pick your state in the <a href="#states" style={{ color: '#047857', fontWeight: 700 }}>list of all states</a> above,
            or search by city or zip code at the top of this page. Each store page has the address, phone number, map and Google rating.
            Call before you go: stock changes every day.
          </p>
          <h3 style={{ fontSize: 16, fontWeight: 800, color: '#0F172A', margin: '14px 0 8px' }}>Cities with the most stores</h3>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(170px,1fr))', gap: 7 }}>
            {topCities.map(c => (
              <Link key={c.city + c.state} href={getCityPath(c.state, c.city)} style={{ padding: '8px 10px', background: '#F9FAFB', border: '1px solid #E5E7EB', borderRadius: 7, textDecoration: 'none', display: 'block' }}>
                <div style={{ fontSize: 13, fontWeight: 700, color: '#0F172A' }}>{c.city}, {stateNames[c.state] || c.state}</div>
                <div style={{ fontSize: 11, color: '#64748B' }}>{c.n} stores</div>
              </Link>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
