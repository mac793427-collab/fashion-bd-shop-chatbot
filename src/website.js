'use strict';
/**
 * website.js — live sync of the product catalog from the shop's own website.
 *
 * WHAT IS PUBLIC (verified 2026-12-02, read-only, no login):
 *   The shop is a Blogger site. Its public JSON feed
 *     https://fashon-bd-shop.blogspot.com/feeds/posts/default?alt=json
 *   lists the 7 original products as blog posts: title, labels
 *   ("sale|market" price labels + category label), the full post HTML
 *   (which contains ALL product photos as blogger.googleusercontent.com
 *   URLs) and the product page link. The sitemap confirms only those 7
 *   product posts exist publicly.
 *
 * WHAT IS NOT PUBLIC:
 *   The other 97 products were added through the admin panel
 *   (https://fashion-abmin.blogspot.com/) and are rendered on the
 *   homepage by JavaScript from the admin backend. That backend's data
 *   URL is not visible without logging in to the admin panel, and this
 *   bot never logs in there. So live sync covers the 7 feed products;
 *   everything else comes from the local products.json fallback, which
 *   is exactly what the owner verified on the site.
 *
 * If the owner later provides a public JSON endpoint for the admin
 * backend (e.g. a Firebase Realtime Database URL), set WEBSITE_DATA_URL
 * and the bot will merge that feed too — see normalizeGeneric().
 */

const fs = require('fs');
const { normalize, LIVE_FILE } = require('./catalog');

function bnToNum(s) {
  if (s === undefined || s === null) return null;
  const ascii = String(s).replace(/[০-৯]/g, (d) => '০১২৩৪৫৬৭৮৯'.indexOf(d));
  const n = parseInt(ascii.replace(/[^\d]/g, ''), 10);
  return Number.isFinite(n) ? n : null;
}

function stripEmoji(s) {
  return String(s || '')
    .replace(/[\u{1F000}-\u{1FAFF}\u2300-\u27BF\u2B00-\u2BFF\uFE0F\u200d]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim(' –—-?!.।')
    .trim();
}

/** Extract image URLs from a Blogger post's content HTML.
 *  Prefers the full-size <a href> targets; <img src> URLs are only kept
 *  when no full-size version of the same file was already found (compared
 *  by file name), with the size segment upgraded to s1600. Max 10. */
function extractImages(html) {
  const found = [];
  const seenFiles = new Set();
  const fileOf = (u) => u.split('/').pop().split('?')[0];
  const push = (u) => {
    if (!u) return;
    const f = fileOf(u);
    if (seenFiles.has(f)) return;
    seenFiles.add(f);
    found.push(u);
  };
  const h = String(html || '');
  for (const m of h.matchAll(/href="(https:\/\/blogger\.googleusercontent\.com[^"]+)"/g)) {
    push(m[1].replace(/&amp;/g, '&'));
  }
  for (const m of h.matchAll(/src="(https:\/\/blogger\.googleusercontent\.com[^"]+)"/g)) {
    push(m[1].replace(/&amp;/g, '&').replace(/\/s\d+(-c)?\//, '/s1600/'));
  }
  // Any other absolute image URL in the HTML (rare, but keep them).
  for (const m of h.matchAll(/https:\/\/[^"'\s<>]+\.(?:jpg|jpeg|png|webp)/gi)) {
    if (!m[0].includes('blogger.googleusercontent.com')) push(m[0]);
  }
  return found.slice(0, 10);
}

/** Parse one Blogger JSON feed (feeds/posts/default?alt=json) into
 *  partial product objects: { name, sale, market, category, images, website } */
function parseFeed(feedJson) {
  const feed = feedJson && feedJson.feed;
  const entries = (feed && feed.entry) || [];
  const products = [];
  for (const e of entries) {
    const title = e.title && e.title.$t;
    if (!title) continue;
    const name = stripEmoji(title);
    let sale = null;
    let market = null;
    let category = null;
    for (const c of e.category || []) {
      const term = c.term || '';
      const price = term.match(/^([০-৯\d]+)\|([০-৯\d]+)$/);
      if (price) {
        sale = bnToNum(price[1]);
        market = bnToNum(price[2]);
      } else if (term && !/^\d/.test(term)) {
        category = category || term;
      }
    }
    const content = (e.content && e.content.$t) || '';
    const images = extractImages(content);
    let website = null;
    for (const l of e.link || []) {
      if (l.rel === 'alternate' && l.href) website = l.href;
    }
    products.push({ name, sale, market, category, images, website });
  }
  return products;
}

/** Normalize one product object from a generic admin-backend JSON feed.
 *  Accepts loose field names; returns null when the entry has no usable name. */
function normalizeGeneric(item) {
  if (!item || typeof item !== 'object') return null;
  const name = stripEmoji(item.name || item.title || '');
  if (!name) return null;
  const asStr = (v) => (Array.isArray(v) ? v.join(', ') : v == null ? null : String(v));
  let images = [];
  const rawImages = item.images || item.photos || item.imageUrls || [];
  if (typeof rawImages === 'string') images = [rawImages];
  else if (Array.isArray(rawImages)) {
    images = rawImages
      .map((x) => (typeof x === 'string' ? x : x && (x.url || x.src)))
      .filter(Boolean);
  } else if (typeof item.image === 'string') images = [item.image];
  return {
    name,
    sale: bnToNum(item.sale ?? item.price ?? item.salePrice),
    market: bnToNum(item.market ?? item.marketPrice ?? item.regularPrice ?? item.mrp),
    category: item.category || null,
    sizes: asStr(item.sizes || item.size) || null,
    colours: asStr(item.colours || item.colors || item.color) || null,
    images: images.slice(0, 10),
    website: item.website || item.link || item.url || null,
  };
}

function parseGeneric(data) {
  const list = Array.isArray(data) ? data : (data && data.products) || [];
  return list.map(normalizeGeneric).filter(Boolean);
}

/** Merge live products into the local catalog.
 *  Match by normalized name; update price/images/website/category/sizes
 *  when the live entry has them. Unmatched live entries are appended as
 *  new products. Local-only fields (sizes, colours) are kept. */
function mergeProducts(local, live) {
  const merged = local.map((p) => ({ ...p }));
  const byName = new Map(merged.map((p) => [normalize(p.name), p]));
  let updated = 0;
  let added = 0;
  let maxId = merged.reduce((m, p) => Math.max(m, p.id || 0), 0);
  for (const item of live) {
    const key = normalize(item.name);
    const existing = byName.get(key);
    if (existing) {
      let changed = false;
      for (const f of ['sale', 'market', 'category', 'sizes', 'colours', 'website']) {
        if (item[f] !== null && item[f] !== undefined && item[f] !== '' && existing[f] !== item[f]) {
          existing[f] = item[f];
          changed = true;
        }
      }
      if (Array.isArray(item.images) && item.images.length > 0) {
        existing.images = item.images;
        changed = true;
      }
      if (changed) updated += 1;
    } else {
      maxId += 1;
      merged.push({
        id: maxId,
        name: item.name,
        sale: item.sale ?? null,
        market: item.market ?? null,
        category: item.category || null,
        sizes: item.sizes || null,
        colours: item.colours || null,
        website: item.website || null,
        facebook: null,
        keywords: [],
        images: Array.isArray(item.images) ? item.images : [],
        _liveOnly: true,
      });
      added += 1;
    }
  }
  return { products: merged, updated, added };
}

async function fetchJson(url, timeoutMs = 15000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: ctrl.signal, headers: { Accept: 'application/json' } });
    if (!res.ok) throw new Error(`HTTP ${res.status} from ${url}`);
    return await res.json();
  } finally {
    clearTimeout(t);
  }
}

/**
 * Run one sync: Blogger feed (+ optional generic admin-backend JSON),
 * merge into the catalog, persist the merged list to data/products.live.json.
 * On any failure the existing catalog is left untouched and the error is
 * returned — the bot keeps answering from the local fallback.
 */
async function syncCatalog(catalog, config) {
  const notes = [];
  let live = [];
  if (config.websiteFeedUrl) {
    try {
      const feed = await fetchJson(config.websiteFeedUrl);
      const parsed = parseFeed(feed);
      live = live.concat(parsed);
      notes.push(`Blogger feed: ${parsed.length} products`);
    } catch (err) {
      notes.push(`Blogger feed failed: ${err.message}`);
    }
  }
  if (config.websiteDataUrl) {
    try {
      const data = await fetchJson(config.websiteDataUrl);
      const parsed = parseGeneric(data);
      live = live.concat(parsed);
      notes.push(`admin backend (${config.websiteDataUrl}): ${parsed.length} products`);
    } catch (err) {
      notes.push(`admin backend failed: ${err.message}`);
    }
  }
  if (live.length === 0) {
    return { ok: false, note: `live sync found 0 products — ${notes.join('; ')}` };
  }
  const { products, updated, added } = mergeProducts(catalog.products, live);
  catalog.replace(products, notes.join('; '));
  try {
    fs.writeFileSync(LIVE_FILE, JSON.stringify(products, null, 2), 'utf8');
  } catch (err) {
    notes.push(`could not save live file: ${err.message}`);
  }
  return {
    ok: true,
    updated,
    added,
    total: products.length,
    note: `${notes.join('; ')} — updated ${updated}, added ${added}, total ${products.length}`,
  };
}

module.exports = { parseFeed, parseGeneric, mergeProducts, extractImages, syncCatalog, stripEmoji };
