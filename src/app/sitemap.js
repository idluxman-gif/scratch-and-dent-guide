import { stores, stateNames, getStateSlug, getCitySlug, getStoreSlug } from '@/data/stores';
import { blogArticles } from './blog/blogData';
import { siteConfig } from '@/config/site';
import { TEMPLATE_DATES, storeDataDate, latest } from '@/data/pageDates';
import { meetsSitemapBar } from '@/lib/storeData';

// lastmod = the real last change of the page (src/data/pageDates.js), never "today".
const d = (date) => new Date(`${date}T00:00:00Z`);

export default function sitemap() {
  const baseUrl = siteConfig.domain;

  // Homepage
  const routes = [
    {
      url: baseUrl,
      lastModified: d(TEMPLATE_DATES.home),
      changeFrequency: 'weekly',
      priority: 1.0,
    },
  ];

  // Blog listing page
  routes.push({
    url: `${baseUrl}/blog`,
    lastModified: d(latest(TEMPLATE_DATES.blogIndex, ...blogArticles.map(a => a.updatedDate || a.publishDate))),
    changeFrequency: 'weekly',
    priority: 0.8,
  });

  // Blog article pages
  for (const article of blogArticles) {
    routes.push({
      url: `${baseUrl}/blog/${article.slug}`,
      lastModified: d(latest(TEMPLATE_DATES.blogPost, article.updatedDate, article.publishDate)),
      changeFrequency: 'monthly',
      priority: 0.7,
    });
  }

  // Legal / trust pages
  for (const page of ['about', 'contact', 'privacy-policy', 'terms']) {
    routes.push({
      url: `${baseUrl}/${page}`,
      lastModified: d(TEMPLATE_DATES[page]),
      changeFrequency: 'monthly',
      priority: 0.4,
    });
  }

  // State pages
  const states = [...new Set(stores.map(s => s.s))];
  for (const stateCode of states) {
    routes.push({
      url: `${baseUrl}/stores/${getStateSlug(stateCode)}`,
      lastModified: d(latest(TEMPLATE_DATES.state, ...stores.filter(s => s.s === stateCode).map(s => storeDataDate(s.i)))),
      changeFrequency: 'weekly',
      priority: 0.8,
    });
  }

  // City pages — only include cities with 3+ stores (thin pages are noindexed)
  const cityCounts = {};
  for (const store of stores) {
    const key = `${store.s}-${store.c}`;
    cityCounts[key] = (cityCounts[key] || 0) + 1;
  }
  const cityCombos = new Set();
  for (const store of stores) {
    const key = `${store.s}-${store.c}`;
    if (!cityCombos.has(key) && cityCounts[key] >= 3) {
      cityCombos.add(key);
      routes.push({
        url: `${baseUrl}/stores/${getStateSlug(store.s)}/${getCitySlug(store.c)}`,
        lastModified: d(latest(TEMPLATE_DATES.city, ...stores.filter(s => s.s === store.s && s.c === store.c).map(s => storeDataDate(s.i)))),
        changeFrequency: 'weekly',
        priority: 0.7,
      });
    }
  }

  // Individual store pages: only those that pass the real-data bar (src/lib/storeData.js meetsSitemapBar).
  // The others stay live and linked from city and state pages, with no noindex.
  for (const store of stores.filter(meetsSitemapBar)) {
    routes.push({
      url: `${baseUrl}/stores/${getStateSlug(store.s)}/${getCitySlug(store.c)}/${getStoreSlug(store)}`,
      lastModified: d(latest(TEMPLATE_DATES.store, storeDataDate(store.i))),
      changeFrequency: 'monthly',
      priority: 0.6,
    });
  }

  return routes;
}
