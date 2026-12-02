'use strict';
/**
 * enrich_from_feed.js — one-off helper: run the website live sync once
 * from the command line and print the result.
 *
 *   node scripts/enrich_from_feed.js
 *
 * Merges the public Blogger feed (+ WEBSITE_DATA_URL when set) into the
 * catalog and saves data/products.live.json. The server does the same
 * automatically on startup and every hour — this script is only for
 * checking the sync by hand.
 */
const config = require('../src/config');
const { Catalog } = require('../src/catalog');
const { syncCatalog } = require('../src/website');

(async () => {
  const catalog = new Catalog();
  console.log(`Local catalog: ${catalog.count()} products`);
  const result = await syncCatalog(catalog, config);
  console.log(result.ok ? 'SYNC OK' : 'SYNC FAILED');
  console.log(result.note);
  console.log(`Catalog now: ${catalog.count()} products (source: ${catalog.source})`);
  if (!result.ok) process.exitCode = 1;
})().catch((err) => {
  console.error('SYNC ERROR:', err.message);
  process.exitCode = 1;
});
