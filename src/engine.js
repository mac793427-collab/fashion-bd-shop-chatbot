'use strict';
/**
 * engine.js — the shared reply brain for Messenger and WhatsApp.
 *
 * Rules (from the shop owner, 2026-12-02 — see README):
 *  - Replies in Bengali, formal "আপনি", short and polite, like the owner.
 *  - Delivery 3-4 days; inside Dhaka 70 taka, outside 130 taka; cash on
 *    delivery (check the product, then pay).
 *  - Price reply: the exact catalog price, then "ডিসকাউন্ট পেতে ওয়েবসাইট
 *    থেকে কিনুন" + that product's website link (or the shop homepage when
 *    the product has no individual page link yet).
 *  - Negotiation: NEVER below the listed price. Max discount 50 taka and
 *    only for products over 1000 taka. Small products: no discount at all.
 *  - Order: no-size products use the owner's no-size form; sized products
 *    use the sized form. Collect name, mobile, address (+ product,
 *    quantity, size when needed) step by step, then save the order.
 *  - Never invent a price, a product, stock or a delivery promise.
 *  - Anything the bot cannot handle -> polite human handoff + log it.
 *
 * handleMessage(channel, senderId, text) returns
 *   { replies: [{ text, images: [url, ...] }], handoff?: {...} }
 * The caller (server.js) sends each reply through the right channel.
 * Sessions live in memory; a server restart resets an unfinished order
 * flow (documented in the README).
 */

const { normalize } = require('./catalog');
const store = require('./store');

const SITE_URL = 'https://fashon-bd-shop.blogspot.com/';
const DELIVERY_TEXT =
  'ডেলিভারি সময় ৩–৪ দিন। ঢাকার ভেতরে ডেলিভারি চার্জ ৭০ টাকা, ঢাকার বাইরে ১৩০ টাকা। পণ্য হাতে পেয়ে চেক করে পেমেন্ট করতে পারবেন (ক্যাশ অন ডেলিভারি)।';

const NO_SIZE_FORM =
  'অবশ্যই! 😊\n' +
  'আপনার অর্ডারটি কনফার্ম করার জন্য অনুগ্রহ করে নিচের তথ্যগুলো পাঠিয়ে দিন—\n' +
  '📝 নাম:\n' +
  '📞 মোবাইল নম্বর:\n' +
  '📍 সম্পূর্ণ ঠিকানা (জেলা, থানা, এলাকা):\n' +
  'তথ্যগুলো পেলেই আমরা আপনার অর্ডারটি নিশ্চিত করে দ্রুত প্রসেস করে দেব। ধন্যবাদ! 🌸';

const SIZED_FORM =
  '📦 আপনার অর্ডারটি কনফার্ম করতে নিচের তথ্যগুলো নির্ভুলভাবে প্রদান করুন:\n' +
  '👤 আপনার নাম:\n' +
  '📲 সচল মোবাইল নাম্বার:\n' +
  '🏠 পূর্ণ ঠিকানা (জেলা ও থানার নামসহ):\n' +
  '🛍️ অর্ডার ডিটেইলস\n' +
  '🔹 পণ্যের নাম: _\n' +
  '🔹 পরিমাণ: _\n' +
  '👕 প্রোডাক্টের সাইজ: (M, L, XL এর মধ্যে কোনটি লাগবে?)';

const BN_WORD_NUMBERS = { এক: 1, দুই: 2, তিন: 3, চার: 4, পাঁচ: 5, ছয়: 6, সাত: 7, আট: 8, নয়: 9, দশ: 10 };

function bnToAscii(s) {
  return String(s || '').replace(/[০-৯]/g, (d) => '০১২৩৪৫৬৭৮৯'.indexOf(d));
}

/** Format a number with Bengali digits for customer-facing replies,
 *  matching how the owner writes prices (৫৯৯ টাকা). */
function toBn(n) {
  return String(n).replace(/\d/g, (d) => '০১২৩৪৫৬৭৮৯'[Number(d)]);
}

function extractMobile(text) {
  const t = bnToAscii(text).replace(/[\s-]/g, '');
  const m = t.match(/(?:\+?880|0)?1[3-9]\d{8}/);
  if (!m) return null;
  let n = m[0];
  if (n.startsWith('+880')) n = '0' + n.slice(4);
  else if (n.startsWith('880')) n = '0' + n.slice(3);
  else if (!n.startsWith('0')) n = '0' + n;
  return n.length === 11 ? n : null;
}

function extractQuantity(text) {
  const t = bnToAscii(text);
  const m = t.match(/(\d+)\s*(?:টা|টি|পিস|pc|pcs)?/i);
  if (m) {
    const n = parseInt(m[1], 10);
    if (n >= 1 && n <= 20) return n;
  }
  for (const [w, n] of Object.entries(BN_WORD_NUMBERS)) {
    if (text.includes(w)) return n;
  }
  return null;
}

function extractPriceNumber(text) {
  const t = bnToAscii(text);
  const m = t.match(/(\d[\d,]*)\s*(?:টাকা|tk|taka)?/i);
  return m ? parseInt(m[1].replace(/,/g, ''), 10) : null;
}

/**
 * Word matching that is safe for Bengali suffixes:
 *  - phrases (contain a space) match by substring;
 *  - single words match whole tokens, testing both the token as-is and
 *    the token with ONE trailing suffix removed (টি/টা/গুলো/কে/র/এর...),
 *    so "ঘড়িটি" matches "ঘড়ি" and "অপারেটরের" matches "অপারেটর",
 *    but "কমলা" never matches "কম" and "হাইব্রিড" never matches "হাই".
 *    Longer words (3+ chars) may also match a token that starts with
 *    them ("অর্ডারটি" matches "অর্ডার").
 */
const SUFFIXES = ['গুলো', 'গুলি', 'টিকে', 'টাকে', 'টির', 'টার', 'কে', 'এর', 'টি', 'টা', 'র', 'ে', 'য়'];

function stripOneSuffix(token) {
  for (const s of SUFFIXES) {
    if (token.length > s.length + 1 && token.endsWith(s)) {
      return token.slice(0, -s.length);
    }
  }
  return token;
}

function hasWord(norm, words) {
  const tokens = norm.split(' ').filter(Boolean);
  for (const w of words) {
    if (w.includes(' ')) {
      if (norm.includes(w)) return true;
      continue;
    }
    for (const tok of tokens) {
      for (const cand of [tok, stripOneSuffix(tok)]) {
        if (cand === w) return true;
        if (w.length >= 3 && cand.startsWith(w)) return true;
      }
    }
  }
  return false;
}

// --- intent keyword lists (normalized Bengali + English) ---
const GREETING = ['আসসালামু', 'সালাম', 'আদাব', 'হ্যালো', 'হাই', 'hello', 'hi', 'hey', 'salam', 'assalamu'];
const PRICE = ['দাম', 'প্রাইস', 'price', 'কত', 'rate', 'কতো', 'মূল্য'];
const AVAILABLE = ['আছে', 'available', 'এভেইলেবল', 'স্টক', 'stock', 'পাওয়া যাবে', 'পাওয়া যাচ্ছে', 'আসে কি'];
const PHOTOS = ['ছবি', 'photo', 'pic', 'picture', 'ফটো', 'দেখান', 'দেখতে চাই'];
const DELIVERY = ['ডেলিভারি', 'delivery', 'কতদিন', 'দিন লাগবে', 'চার্জ', 'খরচ', 'পৌঁছাবে', 'কুরিয়ার', 'courier', 'cod', 'ক্যাশ অন'];
const ORDER = ['অর্ডার', 'order', 'নিতে চাই', 'কিনতে চাই', 'নিবো', 'নেবো', 'নিতে পারব', 'কিনবো', 'কিনব', 'অর্ডার করতে'];
const NEGOTIATE = ['কম', 'কমাবে', 'কমান', 'কম হবে', 'কম রাখ', 'কম রাখবেন', 'discount', 'ডিসকাউন্ট', 'ছাড়', 'কম দামে', 'কিছু কম', 'দিবেন', 'দিবে', 'দেবেন', 'দেবে', 'দিতে পারবেন', 'দিতে পারবো'];
const HUMAN = ['মানুষ', 'অপারেটর', 'operator', 'কল', 'call', 'ফোন', 'এজেন্ট', 'সরাসরি কথা', 'দোকানদার', 'মালিক'];
const CANCEL = ['বাতিল', 'cancel', 'থাক', 'লাগবে না', 'ক্যানসেল'];
const YES = ['হ্যাঁ', 'হ্যা', 'জি', 'yes', 'ok', 'ওকে', 'ঠিক আছে', 'ঠিকাছে', 'হুম', 'হবে'];
const NO = ['না', 'no', 'নাহ'];

function detectIntent(norm) {
  if (hasWord(norm, HUMAN)) return 'human';
  if (hasWord(norm, CANCEL)) return 'cancel';
  if (hasWord(norm, ORDER)) return 'order';
  if (hasWord(norm, DELIVERY)) return 'delivery';
  if (hasWord(norm, NEGOTIATE)) return 'negotiate';
  if (hasWord(norm, AVAILABLE)) return 'availability';
  if (hasWord(norm, PHOTOS)) return 'photos';
  if (hasWord(norm, PRICE)) return 'price';
  if (hasWord(norm, GREETING)) return 'greeting';
  return 'unknown';
}

function priceLine(product) {
  const link = product.website || SITE_URL;
  return `${product.name} — ${toBn(product.sale)} টাকা।\nডিসকাউন্ট পেতে ওয়েবসাইট থেকে কিনুন: ${link}`;
}

function productCard(product) {
  const lines = [`${product.name} — ${toBn(product.sale)} টাকা`];
  if (product.market && product.market > product.sale) {
    lines[0] = `${product.name} — ${toBn(product.sale)} টাকা (বাজারমূল্য ${toBn(product.market)} টাকা)`;
  }
  if (product.colours) lines.push(`রং: ${product.colours}`);
  if (product.sizes) lines.push(`সাইজ: ${product.sizes}`);
  lines.push(`ডিসকাউন্ট পেতে ওয়েবসাইট থেকে কিনুন: ${product.website || SITE_URL}`);
  return lines.join('\n');
}

class Engine {
  constructor(catalog) {
    this.catalog = catalog;
    this.sessions = new Map(); // key: `${channel}:${senderId}`
  }

  sessionKey(channel, senderId) {
    return `${channel}:${senderId}`;
  }

  getSession(channel, senderId) {
    const key = this.sessionKey(channel, senderId);
    if (!this.sessions.has(key)) {
      this.sessions.set(key, { step: 'idle', productId: null, size: null, qty: 1, name: null, mobile: null, address: null, lastProductId: null, negotiated: false });
    }
    return this.sessions.get(key);
  }

  resetSession(channel, senderId) {
    this.sessions.delete(this.sessionKey(channel, senderId));
  }

  productOf(session) {
    return session.productId ? this.catalog.byId(session.productId) : null;
  }

  /** Main entry: one incoming text message -> list of replies to send. */
  handleMessage(channel, senderId, rawText) {
    const text = (rawText || '').trim();
    const session = this.getSession(channel, senderId);
    const norm = normalize(text);
    const replies = [];
    const reply = (t, images = []) => replies.push({ text: t, images });

    // A fresh greeting restarts a stuck flow politely.
    if (hasWord(norm, GREETING) && session.step === 'idle') {
      reply('আসসালামু আলাইকুম! Fashion BD Shop-এ স্বাগতম। 😊\nআপনি কোন পণ্যটি সম্পর্কে জানতে চান? পণ্যের নাম লিখুন, অথবা "অর্ডার করতে চাই" লিখুন।');
      return { replies };
    }
    if (hasWord(norm, CANCEL) && session.step !== 'idle') {
      this.resetSession(channel, senderId);
      reply('ঠিক আছে, অর্ডারটি বাতিল করা হয়েছে। আর কিছু জানতে চাইলে লিখুন। ধন্যবাদ! 🌸');
      return { replies };
    }

    // --- inside an order flow, the message is an answer to the current step ---
    if (session.step !== 'idle') {
      return { replies: this.handleOrderStep(channel, senderId, session, text, norm) };
    }

    const intent = detectIntent(norm);

    if (intent === 'human') {
      store.logHandoff({ channel, customerId: senderId, reason: 'customer asked for a person', lastMessage: text });
      reply('ঠিক আছে, আমি বিষয়টি আমাদের প্রতিনিধিকে জানিয়ে দিচ্ছি। তিনি শীঘ্রই আপনাকে উত্তর দেবেন। ধন্যবাদ! 🌸');
      return { replies };
    }

    if (intent === 'greeting') {
      reply('আসসালামু আলাইকুম! Fashion BD Shop-এ স্বাগতম। 😊\nআপনি কোন পণ্যটি সম্পর্কে জানতে চান?');
      return { replies };
    }

    if (intent === 'delivery') {
      reply(DELIVERY_TEXT);
      return { replies };
    }

    // Product-dependent intents need a product match first.
    if (['price', 'availability', 'photos', 'order', 'negotiate'].includes(intent)) {
      const found = this.catalog.findBest(text);
      if (found.status === 'none') {
        if (intent === 'order') {
          session.step = 'await_product';
          reply('অবশ্যই! 😊 কোন পণ্যটি নিতে চান? পণ্যের নামটি লিখুন।');
        } else {
          reply('কোন পণ্যটির কথা বলছেন? পণ্যের নামটি লিখুন, তাহলে দাম জানিয়ে দিচ্ছি।');
        }
        return { replies };
      }
      if (found.status === 'many') {
        const list = found.products
          .map((p, i) => `${i + 1}. ${p.name} — ${toBn(p.sale)} টাকা`)
          .join('\n');
        reply(`একই নামের একাধিক পণ্য আছে। কোনটি চান?\n${list}\n\nনম্বরটি লিখুন (যেমন: ১) অথবা দামসহ নামটি লিখুন।`);
        session.step = 'await_choice';
        session.choices = found.products.map((p) => p.id);
        session.choicePurpose = intent; // price | availability | photos | order | negotiate
        return { replies };
      }
      const product = found.product;
      session.lastProductId = product.id;
      session.productId = product.id;

      if (intent === 'price') {
        reply(priceLine(product), product.images.slice(0, 1));
        return { replies };
      }
      if (intent === 'availability') {
        reply(`হ্যাঁ, ${product.name} এখন পাওয়া যাচ্ছে। দাম ${toBn(product.sale)} টাকা।\nডিসকাউন্ট পেতে ওয়েবসাইট থেকে কিনুন: ${product.website || SITE_URL}`, product.images.slice(0, 1));
        return { replies };
      }
      if (intent === 'photos') {
        if (product.images.length > 0) {
          reply(`এই নিন ${product.name}-এর ছবি। দাম ${toBn(product.sale)} টাকা।\nডিসকাউন্ট পেতে ওয়েবসাইট থেকে কিনুন: ${product.website || SITE_URL}`, product.images.slice(0, 3));
        } else {
          reply(`${product.name}-এর সব ছবি ওয়েবসাইটে দেখতে পারবেন:\n${product.website || SITE_URL}\nদাম ${toBn(product.sale)} টাকা।`);
        }
        return { replies };
      }
      if (intent === 'negotiate') {
        return { replies: this.handleNegotiation(session, product, text) };
      }
      if (intent === 'order') {
        return { replies: this.startOrder(session, product) };
      }
    }

    // --- fallback: do not guess. Offer help or a person. ---
    store.logHandoff({ channel, customerId: senderId, reason: 'bot could not understand', lastMessage: text });
    reply('দুঃখিত, বুঝতে পারিনি। 😊\nআপনি পণ্যের নাম লিখে দাম জানতে পারেন, "ডেলিভারি" লিখে ডেলিভারি জানতে পারেন, অথবা "অর্ডার করতে চাই" লিখুন। মানুষের সাথে কথা বলতে চাইলে "অপারেটর" লিখুন।');
    return { replies };
  }

  /** After the customer picks one of several same-name products, answer
   *  according to why we asked (price / availability / photos / order /
   *  negotiate). */
  resolveChoice(session, product, purpose) {
    session.choices = null;
    session.choicePurpose = null;
    session.step = 'idle';
    session.lastProductId = product.id;
    session.productId = product.id;
    if (purpose === 'order') return this.startOrder(session, product);
    if (purpose === 'availability') {
      return [{ text: `হ্যাঁ, ${product.name} এখন পাওয়া যাচ্ছে। দাম ${toBn(product.sale)} টাকা।\nডিসকাউন্ট পেতে ওয়েবসাইট থেকে কিনুন: ${product.website || SITE_URL}`, images: product.images.slice(0, 1) }];
    }
    if (purpose === 'photos') {
      if (product.images.length > 0) {
        return [{ text: `এই নিন ${product.name}-এর ছবি। দাম ${toBn(product.sale)} টাকা।\nডিসকাউন্ট পেতে ওয়েবসাইট থেকে কিনুন: ${product.website || SITE_URL}`, images: product.images.slice(0, 3) }];
      }
      return [{ text: `${product.name}-এর সব ছবি ওয়েবসাইটে দেখতে পারবেন:\n${product.website || SITE_URL}\nদাম ${toBn(product.sale)} টাকা।`, images: [] }];
    }
    if (purpose === 'negotiate') {
      return this.handleNegotiation(session, product, '');
    }
    return [{ text: priceLine(product), images: product.images.slice(0, 1) }];
  }

  handleNegotiation(session, product, text) {
    const replies = [];
    const asked = extractPriceNumber(text);
    if (product.sale <= 1000) {
      replies.push({
        text: `দুঃখিত, ${product.name}-এর দাম ${toBn(product.sale)} টাকাই। এই পণ্যটিতে ছাড় দেওয়া সম্ভব নয়।\nডিসকাউন্ট পেতে ওয়েবসাইট থেকে কিনুন: ${product.website || SITE_URL}`,
        images: [],
      });
      return replies;
    }
    const floor = product.sale - 50; // hard rule: max 50 taka off, only above 1000
    if (asked !== null && asked >= floor && asked < product.sale) {
      session.negotiated = true;
      replies.push({ text: `ঠিক আছে, ${product.name} ${toBn(asked)} টাকায় দিতে পারবো। অর্ডার করতে চাইলে "অর্ডার করতে চাই" লিখুন।`, images: [] });
      return replies;
    }
    if (asked !== null && asked < floor) {
      replies.push({ text: `দুঃখিত, ${toBn(asked)} টাকায় দেওয়া সম্ভব নয়। সর্বোচ্চ ৫০ টাকা ছাড় দিতে পারবো — তাহলে দাম হবে ${toBn(floor)} টাকা।`, images: [] });
      return replies;
    }
    session.negotiated = true;
    replies.push({ text: `সর্বোচ্চ ৫০ টাকা ছাড় দিতে পারবো। তাহলে ${product.name}-এর দাম হবে ${toBn(floor)} টাকা। অর্ডার করতে চাইলে "অর্ডার করতে চাই" লিখুন।`, images: [] });
    return replies;
  }

  startOrder(session, product) {
    const replies = [];
    session.productId = product.id;
    const form = product.sizes ? SIZED_FORM : NO_SIZE_FORM;
    replies.push({ text: `${form}`, images: [] });
    if (product.sizes) {
      session.step = 'await_size';
      replies.push({ text: `সাইজগুলো: ${product.sizes}\nকোন সাইজটি লাগবে?`, images: [] });
    } else {
      session.step = 'await_qty';
      replies.push({ text: 'কয়টি নিতে চান? (যেমন: ১টি)', images: [] });
    }
    return replies;
  }

  askNext(session) {
    if (!session.name) return 'আপনার নামটি লিখুন।';
    if (!session.mobile) return 'আপনার মোবাইল নম্বরটি লিখুন।';
    if (!session.address) return 'আপনার সম্পূর্ণ ঠিকানাটি লিখুন (জেলা, থানা, এলাকা)।';
    return null;
  }

  handleOrderStep(channel, senderId, session, text, norm) {
    const replies = [];
    const product = this.productOf(session);
    const push = (t, images = []) => replies.push({ text: t, images });

    if (session.step === 'await_product') {
      const found = this.catalog.findBest(text);
      if (found.status === 'one') {
        return this.startOrder(session, found.product);
      }
      if (found.status === 'many') {
        const list = found.products.map((p, i) => `${i + 1}. ${p.name} — ${toBn(p.sale)} টাকা`).join('\n');
        session.step = 'await_choice';
        session.choices = found.products.map((p) => p.id);
        session.choicePurpose = 'order';
        push(`একই নামের একাধিক পণ্য আছে। কোনটি চান?\n${list}\n\nনম্বরটি লিখুন (যেমন: ১)।`);
        return replies;
      }
      push('এই নামের কোনো পণ্য পেলাম না। পণ্যের নামটি আবার লিখুন, অথবা ক্যাটাগরি লিখুন (যেমন: শাড়ি, ঘড়ি, থ্রি-পিস)।');
      return replies;
    }

    if (session.step === 'await_choice' && session.choices) {
      const purpose = session.choicePurpose || 'price';
      const n = parseInt(bnToAscii(text), 10);
      if (n >= 1 && n <= session.choices.length) {
        const p = this.catalog.byId(session.choices[n - 1]);
        return this.resolveChoice(session, p, purpose);
      }
      const found = this.catalog.findBest(text);
      if (found.status === 'one') {
        return this.resolveChoice(session, found.product, purpose);
      }
      push('নম্বরটি বুঝতে পারিনি। তালিকা থেকে নম্বরটি লিখুন (যেমন: ১)।');
      return replies;
    }

    if (session.step === 'await_size') {
      const sizes = (product.sizes || '').toUpperCase();
      const up = bnToAscii(text).toUpperCase().replace(/\s+/g, '');
      const sizeTokens = ['XXL', 'XL', 'XXXL', 'XXS', 'XS', 'S', 'M', 'L'];
      let picked = null;
      for (const tok of sizeTokens) {
        if (up.includes(tok) && sizes.includes(tok)) { picked = tok; break; }
      }
      if (!picked) {
        const num = bnToAscii(text).match(/\d+/);
        if (num && sizes.includes(num[0])) picked = num[0];
      }
      if (!picked) {
        const free = norm.includes('ফ্রি') || norm.includes('free');
        if (free && /FREE/i.test(sizes)) picked = 'Free Size';
      }
      if (!picked) {
        push(`এই সাইজটি নেই। সাইজগুলো: ${product.sizes}\nকোনটি লাগবে?`);
        return replies;
      }
      session.size = picked;
      session.step = 'await_qty';
      push('কয়টি নিতে চান? (যেমন: ১টি)');
      return replies;
    }

    if (session.step === 'await_qty') {
      const qty = extractQuantity(text);
      if (!qty) {
        push('পরিমাণটি বুঝতে পারিনি। কয়টি নিতে চান? (যেমন: ১টি)');
        return replies;
      }
      session.qty = qty;
      session.step = 'await_name';
      push('আপনার নামটি লিখুন।');
      return replies;
    }

    if (session.step === 'await_name') {
      const name = text.replace(/^(নাম|আমার নাম|নাম:)\s*/i, '').trim();
      if (name.length < 2 || /\d{6,}/.test(bnToAscii(name))) {
        push('নামটি ঠিকভাবে লিখুন।');
        return replies;
      }
      session.name = name;
      session.step = 'await_mobile';
      push('আপনার মোবাইল নম্বরটি লিখুন।');
      return replies;
    }

    if (session.step === 'await_mobile') {
      const mobile = extractMobile(text);
      if (!mobile) {
        push('মোবাইল নম্বরটি ঠিক হয়নি। ১১ সংখ্যার মোবাইল নম্বরটি লিখুন (যেমন: 01XXXXXXXXX)।');
        return replies;
      }
      session.mobile = mobile;
      session.step = 'await_address';
      push('আপনার সম্পূর্ণ ঠিকানাটি লিখুন (জেলা, থানা, এলাকা)।');
      return replies;
    }

    if (session.step === 'await_address') {
      if (text.trim().length < 5) {
        push('ঠিকানাটি সম্পূর্ণ লিখুন (জেলা, থানা, এলাকা)।');
        return replies;
      }
      session.address = text.trim();
      session.step = 'await_confirm';
      const total = (product.sale || 0) * (session.qty || 1);
      const sizeLine = session.size ? `\n👕 সাইজ: ${session.size}` : '';
      push(
        `অর্ডারের বিবরণ:\n` +
        `🛍️ পণ্য: ${product.name}${sizeLine}\n` +
        `🔹 পরিমাণ: ${toBn(session.qty)}টি\n` +
        `💰 পণ্যের মোট: ${toBn(total)} টাকা\n` +
        `👤 নাম: ${session.name}\n` +
        `📲 মোবাইল: ${session.mobile}\n` +
        `🏠 ঠিকানা: ${session.address}\n` +
        `📦 ডেলিভারি চার্জ ঠিকানা অনুযায়ী যোগ হবে (ঢাকার ভেতরে ৭০ টাকা, বাইরে ১৩০ টাকা)।\n\n` +
        `সব ঠিক আছে? "হ্যাঁ" লিখলে অর্ডারটি কনফার্ম হবে।`
      );
      return replies;
    }

    if (session.step === 'await_confirm') {
      if (hasWord(norm, YES)) {
        const total = (product.sale || 0) * (session.qty || 1);
        const saved = store.saveOrder({
          channel,
          customerId: senderId,
          productId: product.id,
          product: product.name,
          salePrice: product.sale,
          quantity: session.qty,
          size: session.size || null,
          total,
          name: session.name,
          mobile: session.mobile,
          address: session.address,
          status: 'confirmed',
        });
        this.resetSession(channel, senderId);
        push(
          `অর্ডারটি কনফার্ম হয়েছে! 😊\n` +
          `অর্ডার নম্বর: ${saved.orderId}\n` +
          `পণ্য: ${product.name} (${toBn(session.qty)}টি) — ${toBn(total)} টাকা\n` +
          `ডেলিভারি সময় ৩–৪ দিন। পণ্য হাতে পেয়ে চেক করে পেমেন্ট করবেন। ধন্যবাদ! 🌸`
        );
        return replies;
      }
      if (hasWord(norm, NO)) {
        this.resetSession(channel, senderId);
        push('ঠিক আছে, অর্ডারটি বাতিল করা হয়েছে। আর কিছু জানতে চাইলে লিখুন। ধন্যবাদ! 🌸');
        return replies;
      }
      push('অর্ডারটি কনফার্ম করতে "হ্যাঁ" লিখুন, বাতিল করতে "না" লিখুন।');
      return replies;
    }

    // Unknown step — reset safely.
    this.resetSession(channel, senderId);
    push('দুঃখিত, কিছু একটা গোলমাল হয়েছে। আবার "অর্ডার করতে চাই" লিখুন।');
    return replies;
  }
}

module.exports = { Engine, DELIVERY_TEXT, NO_SIZE_FORM, SIZED_FORM };
