'use strict';
/**
 * catalog.js — product catalog: load, search and match.
 *
 * The base catalog is data/products.json (generated from the shop's product
 * list). The website sync (src/website.js) merges live data on top of it.
 * Nothing here invents a price: every price comes from the catalog.
 */

const fs = require('fs');
const path = require('path');

const DATA_DIR = path.join(__dirname, '..', 'data');
const BASE_FILE = path.join(DATA_DIR, 'products.json');
const LIVE_FILE = path.join(DATA_DIR, 'products.live.json');

const BN_DIGITS = '০১২৩৪৫৬৭৮৯';
const ASCII_DIGITS = '0123456789';

/** Normalize text for matching: Bengali digits -> ASCII, unify Bengali
 *  letter variants (ড়/ঢ়/য় written with nukta vs precomposed), lower-case,
 *  strip punctuation. Applied to both the customer's message and keywords. */
function normalize(text) {
  if (!text) return '';
  let s = String(text);
  for (let i = 0; i < 10; i++) s = s.split(BN_DIGITS[i]).join(ASCII_DIGITS[i]);
  s = s
    .replace(/ড\u09BC/g, 'ড়') // ড + nukta  -> ড়
    .replace(/ঢ\u09BC/g, 'ঢ়') // ঢ + nukta  -> ঢ়
    .replace(/য\u09BC/g, 'য়') // য + nukta  -> য়
    .toLowerCase();
  s = s.replace(/[^\p{L}\p{M}\p{N}\s]/gu, ' '); // keep letters + vowel signs (marks) + numbers
  return s.replace(/\s+/g, ' ').trim();
}

function tokenize(text) {
  return normalize(text).split(' ').filter((t) => t.length >= 2);
}

/** Keywords worth matching, from the name + category. Generic filler words
 *  are dropped so "প্রিমিয়াম" alone never matches everything. */
const STOPWORDS = new Set([
  'প্রিমিয়াম', 'স্টাইলিশ', 'এক্সক্লুসিভ', 'নতুন', 'কালেকশন', 'স্পেশাল',
  'লেডিস', 'মেয়েদের', 'স্টাইল', 'ডিজাইন', 'সুন্দর', 'আকর্ষণীয়', 'ফ্যাশন',
  'ট্রেন্ডি', 'লাক্সারি', 'রয়্যাল', 'এলিগেন্ট', 'নজরকাড়া', 'গর্জিয়াস',
  'অভিজাত', 'সেট', 'কম্বো', 'প্যাক', 'সেমি', 'স্টিচড', 'রেডিমেড',
]);

function buildKeywords(product) {
  const words = new Set();
  for (const t of tokenize(`${product.name || ''} ${product.category || ''}`)) {
    if (!STOPWORDS.has(t)) words.add(t);
  }
  for (const k of product.keywords || []) {
    for (const t of tokenize(k)) if (!STOPWORDS.has(t)) words.add(t);
  }
  return [...words];
}

function prepare(product) {
  const p = { ...product };
  p.images = Array.isArray(product.images) ? product.images : [];
  p.keywords = buildKeywords(p);
  p._normName = normalize(p.name || '');
  return p;
}

class Catalog {
  constructor() {
    this.products = [];
    this.source = 'local';
    this.lastSyncAt = null;
    this.lastSyncNote = 'not synced yet';
    this.loadLocal();
  }

  loadLocal() {
    const raw = JSON.parse(fs.readFileSync(BASE_FILE, 'utf8'));
    this.products = raw.map(prepare);
    this.source = 'local';
  }

  /** Replace the in-memory catalog with a merged list (from website sync). */
  replace(products, note) {
    this.products = products.map(prepare);
    this.source = 'live+local';
    this.lastSyncAt = new Date().toISOString();
    this.lastSyncNote = note;
  }

  count() {
    return this.products.length;
  }

  byId(id) {
    return this.products.find((p) => p.id === id) || null;
  }

  /**
   * Match a customer message against the catalog.
   * Returns { matches: [{ product, score }...] } sorted by score desc.
   * Score = sum of matched keyword lengths (longer keywords count more),
   * plus a bonus when the message contains a long chunk of the product name.
   */
  match(text) {
    const norm = normalize(text);
    if (!norm) return { matches: [] };
    const msgTokens = new Set(tokenize(text));
    const scored = [];
    for (const p of this.products) {
      let score = 0;
      for (const kw of p.keywords) {
        const nkw = normalize(kw);
        if (nkw.length < 2) continue;
        // Match whole tokens first, then substrings (handles "ঘড়ি" in "ঘড়িটি").
        if (msgTokens.has(nkw)) score += Math.min(nkw.length, 8) + 2;
        else if (norm.includes(nkw)) score += Math.min(nkw.length, 8);
      }
      // Bonus: a long distinctive chunk of the name appears in the message.
      if (p._normName.length >= 8 && norm.length >= 4) {
        const nameWords = p._normName.split(' ').filter((w) => w.length >= 4);
        const hit = nameWords.filter((w) => norm.includes(w)).length;
        if (hit >= 2) score += hit * 3;
      }
      if (score > 0) scored.push({ product: p, score });
    }
    scored.sort((a, b) => b.score - a.score || a.product.id - b.product.id);
    return { matches: scored };
  }

  /**
   * Best match for a message. Returns:
   *  { status: 'none' } | { status: 'one', product } |
   *  { status: 'many', products }  (top score shared by several products,
   *  e.g. two listings with the same name at different prices)
   */
  findBest(text) {
    const { matches } = this.match(text);
    if (matches.length === 0) return { status: 'none' };
    const top = matches[0].score;
    const tied = matches.filter((m) => m.score === top);
    if (tied.length === 1) return { status: 'one', product: tied[0].product };
    return { status: 'many', products: tied.slice(0, 3).map((m) => m.product) };
  }
}

module.exports = { Catalog, normalize, tokenize, LIVE_FILE };
