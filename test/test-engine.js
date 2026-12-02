'use strict';
/**
 * test-engine.js — engine tests against the real 104-product catalog.
 * No network, no tokens. Orders/handoffs go to a temp dir.
 *
 *   node test/test-engine.js
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const assert = require('assert');

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fbd-test-'));
process.env.FBD_DATA_DIR = tmpDir;

const { Catalog } = require('../src/catalog');
const { Engine } = require('../src/engine');

const catalog = new Catalog();
assert.strictEqual(catalog.count(), 104, 'catalog should have 104 products');
const engine = new Engine(catalog);

let passed = 0;
function check(name, fn) {
  fn();
  passed += 1;
  console.log(`  ok — ${name}`);
}

// Simulate a conversation: returns all reply texts in order.
function convo(sender, messages) {
  const out = [];
  for (const m of messages) {
    const { replies } = engine.handleMessage('messenger', sender, m);
    for (const r of replies) out.push(r.text);
  }
  return out;
}

console.log('Engine tests:');

check('greeting', () => {
  const out = convo('u-greet', ['আসসালামু আলাইকুম']);
  assert.ok(out[0].includes('Fashion BD Shop'), 'greeting mentions the shop');
});

check('price of a unique product (OLEVS 9931)', () => {
  const out = convo('u-price', ['OLEVS 9931 ঘড়ির দাম কত']);
  assert.ok(out[0].includes('৭০০ টাকা'), `expected 700 taka, got: ${out[0]}`);
  assert.ok(out[0].includes('ডিসকাউন্ট পেতে ওয়েবসাইট থেকে কিনুন'), 'price reply has the website line');
  assert.ok(out[0].includes('https://'), 'price reply has a link');
});

check('same-name products ask which one, then answer the pick', () => {
  const out = convo('u-amb', ['জর্জেট শাড়ি উইথ ব্লাউজ পিসের দাম কত', '২']);
  assert.ok(out[0].includes('একই নামের'), `expected a choice question, got: ${out[0]}`);
  assert.ok(out[1].includes('১৬৯৯ টাকা'), `expected 1699 taka for choice 2, got: ${out[1]}`);
});

check('delivery time and charge', () => {
  const out = convo('u-del', ['ডেলিভারি চার্জ কত']);
  assert.ok(out[0].includes('৩–৪ দিন'), 'delivery time 3-4 days');
  assert.ok(out[0].includes('৭০ টাকা') && out[0].includes('১৩০ টাকা'), '70 inside / 130 outside Dhaka');
  assert.ok(out[0].includes('ক্যাশ অন ডেলিভারি'), 'COD mentioned');
});

check('negotiation refused for a small product (<= 1000)', () => {
  const out = convo('u-neg1', ['OLEVS 9931 ৬০০ টাকায় দিবেন?']);
  assert.ok(out[0].includes('ছাড় দেওয়া সম্ভব নয়'), `expected refusal, got: ${out[0]}`);
  assert.ok(!out[0].includes('৬০০ টাকা'), 'must not agree to the asked price');
});

check('negotiation capped at 50 taka for a large product', () => {
  const out = convo('u-neg2', ['সাফা বোরকা ২৪০০ টাকায় দিবেন?']);
  assert.ok(out[0].includes('২৪৪৯ টাকা'), `expected floor 2449, got: ${out[0]}`);
  const out2 = convo('u-neg3', ['সাফা বোরকা ২৪৫০ টাকায় দিবেন?']);
  assert.ok(out2[0].includes('২৪৫০ টাকায় দিতে পারবো'), `expected accept at 2450, got: ${out2[0]}`);
});

check('"কমলা" does not trigger negotiation', () => {
  const out = convo('u-kamla', ['কমলা রঙের শাড়ি আছে?']);
  assert.ok(!out[0].includes('ছাড়'), `must not negotiate on "কমলা", got: ${out[0]}`);
});

check('full order flow, no-size product', () => {
  const out = convo('u-order1', [
    'OLEVS 9931 অর্ডার করতে চাই',
    '১টি',
    'জুরাীর',
    '01776028093',
    'ঢাকা, ধানমন্ডি',
    'হ্যাঁ',
  ]);
  assert.ok(out.some((t) => t.includes('অর্ডারটি কনফার্ম করার জন্য')), 'no-size form shown');
  assert.ok(out.some((t) => t.includes('অর্ডারটি কনফার্ম হয়েছে')), 'order confirmed');
  assert.ok(out.some((t) => t.includes('FBD-')), 'order id given');
  const orders = JSON.parse(fs.readFileSync(path.join(tmpDir, 'orders.json'), 'utf8'));
  assert.strictEqual(orders.length, 1, 'one order saved');
  assert.strictEqual(orders[0].product, 'OLEVS 9931 – নারীদের জন্য স্টাইলিশ ফ্যাশন রিস্টওয়াচ');
  assert.strictEqual(orders[0].mobile, '01776028093');
  assert.strictEqual(orders[0].quantity, 1);
});

check('full order flow, sized product', () => {
  const out = convo('u-order2', [
    'সাফা বোরকা অর্ডার করতে চাই',
    '৫২',
    '২টি',
    'পরীক্ষা গ্রাহক',
    '01912345678',
    'চট্টগ্রাম, আগ্রাবাদ',
    'হ্যাঁ',
  ]);
  assert.ok(out.some((t) => t.includes('প্রোডাক্টের সাইজ')), 'sized form shown');
  assert.ok(out.some((t) => t.includes('সাইজ: 52')), 'size 52 recorded');
  assert.ok(out.some((t) => t.includes('অর্ডারটি কনফার্ম হয়েছে')), 'order confirmed');
  const orders = JSON.parse(fs.readFileSync(path.join(tmpDir, 'orders.json'), 'utf8'));
  assert.strictEqual(orders.length, 2, 'second order saved');
  assert.strictEqual(orders[1].size, '52');
  assert.strictEqual(orders[1].quantity, 2);
  assert.strictEqual(orders[1].total, 4998, '2499 x 2 = 4998');
});

check('human handoff', () => {
  const out = convo('u-human', ['অপারেটরের সাথে কথা বলতে চাই']);
  assert.ok(out[0].includes('প্রতিনিধিকে জানিয়ে দিচ্ছি'), 'handoff reply');
  const items = JSON.parse(fs.readFileSync(path.join(tmpDir, 'handoffs.json'), 'utf8'));
  assert.strictEqual(items.length, 1, 'handoff logged');
});

check('unknown message falls back politely', () => {
  const out = convo('u-unk', ['আবহাওয়া কেমন']);
  assert.ok(out[0].includes('বুঝতে পারিনি'), 'fallback reply');
});

console.log(`\n${passed} engine tests passed.`);
