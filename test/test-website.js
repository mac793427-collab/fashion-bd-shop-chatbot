'use strict';
/**
 * test-website.js — website sync parsing tests (no network; a sample
 * Blogger feed entry is embedded, mimicking the real feed shape).
 *
 *   node test/test-website.js
 */
const assert = require('assert');
const { parseFeed, parseGeneric, mergeProducts, extractImages } = require('../src/website');

let passed = 0;
function check(name, fn) {
  fn();
  passed += 1;
  console.log(`  ok — ${name}`);
}

console.log('Website sync tests:');

// Sample entry shaped like the real Blogger JSON feed for the padding jacket.
const sampleFeed = {
  feed: {
    entry: [
      {
        title: { $t: '🖤 প্রিমিয়াম সুইং কুইল্টেড প্যাডিং জ্যাকেট 🖤' },
        category: [{ term: 'প্যাডিং জ্যাকেট' }, { term: '৮৮০|১১৫০' }],
        content: {
          $t:
            '<a href="https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEh1/s1312/1000171588.png">' +
            '<img src="https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEh1/s320/1000171588.png"></a>' +
            '<a href="https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEh2/s1536/1000171585.jpg">' +
            '<img src="https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEh2/s320/1000171585.jpg"></a>',
        },
        link: [
          { rel: 'alternate', href: 'https://fashon-bd-shop.blogspot.com/2026/11/blog-post_08.html' },
        ],
      },
    ],
  },
};

check('parseFeed reads name, prices, category, images, link', () => {
  const [p] = parseFeed(sampleFeed);
  assert.strictEqual(p.name, 'প্রিমিয়াম সুইং কুইল্টেড প্যাডিং জ্যাকেট');
  assert.strictEqual(p.sale, 880);
  assert.strictEqual(p.market, 1150);
  assert.strictEqual(p.category, 'প্যাডিং জ্যাকেট');
  assert.strictEqual(p.images.length, 2, 'both full-size images');
  assert.ok(p.images[0].includes('/s1312/'), 'prefers the full-size href');
  assert.ok(p.images[1].includes('/s1536/'), 'second full-size href');
  assert.strictEqual(p.website, 'https://fashon-bd-shop.blogspot.com/2026/11/blog-post_08.html');
});

check('extractImages upgrades s320 src URLs to s1600', () => {
  const imgs = extractImages(
    '<img src="https://blogger.googleusercontent.com/img/b/x/s320/a.jpg">'
  );
  assert.strictEqual(imgs.length, 1);
  assert.ok(imgs[0].includes('/s1600/'), imgs[0]);
});

check('parseGeneric normalizes a loose admin-backend JSON shape', () => {
  const [p] = parseGeneric({
    products: [
      {
        name: 'টেস্ট শাড়ি',
        price: 1200,
        mrp: 1500,
        category: 'শাড়ি',
        sizes: ['Free Size'],
        colors: 'লাল, নীল',
        images: [{ url: 'https://example.com/a.jpg' }, 'https://example.com/b.jpg'],
        link: 'https://example.com/p/1',
      },
    ],
  });
  assert.strictEqual(p.name, 'টেস্ট শাড়ি');
  assert.strictEqual(p.sale, 1200);
  assert.strictEqual(p.market, 1500);
  assert.strictEqual(p.sizes, 'Free Size');
  assert.strictEqual(p.colours, 'লাল, নীল');
  assert.strictEqual(p.images.length, 2);
  assert.strictEqual(p.website, 'https://example.com/p/1');
});

check('mergeProducts updates a match and appends a new one', () => {
  const local = [
    { id: 1, name: 'প্রিমিয়াম সুইং কুইল্টেড প্যাডিং জ্যাকেট', sale: 880, market: 1150, category: null, sizes: null, colours: null, website: null, images: [] },
    { id: 2, name: 'অন্য পণ্য', sale: 100, market: 200, category: null, sizes: null, colours: null, website: null, images: [] },
  ];
  const live = parseFeed(sampleFeed).concat([
    { name: 'একদম নতুন পণ্য', sale: 500, market: 700, category: 'গ্যাজেট', images: ['https://example.com/n.jpg'], website: null },
  ]);
  const { products, updated, added } = mergeProducts(local, live);
  assert.strictEqual(updated, 1, 'one matched product updated');
  assert.strictEqual(added, 1, 'one new product added');
  assert.strictEqual(products.length, 3);
  const jacket = products.find((p) => p.id === 1);
  assert.strictEqual(jacket.images.length, 2, 'images merged in');
  assert.strictEqual(jacket.website, 'https://fashon-bd-shop.blogspot.com/2026/11/blog-post_08.html');
  assert.strictEqual(jacket.sale, 880, 'price kept from live feed');
});

console.log(`\n${passed} website tests passed.`);
