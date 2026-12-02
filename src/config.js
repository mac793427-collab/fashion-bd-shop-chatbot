'use strict';
/**
 * config.js — reads all settings from environment variables.
 * No secret is ever hard-coded here. Copy .env.example to .env locally.
 *
 * A tiny .env loader is built in (no extra dependency): lines like
 * KEY=value in a .env file next to package.json are loaded into
 * process.env when they are not already set in the real environment.
 */
const fs = require('fs');
const path = require('path');

(function loadDotEnv() {
  try {
    const file = path.join(__dirname, '..', '.env');
    if (!fs.existsSync(file)) return;
    for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
      const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
      if (!m) continue;
      const key = m[1];
      let val = m[2].trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      if (process.env[key] === undefined) process.env[key] = val;
    }
  } catch (err) {
    console.warn('[warn] could not read .env:', err.message);
  }
})();

function env(name, fallback) {
  const v = process.env[name];
  return v === undefined || v === '' ? fallback : v;
}

const config = {
  port: parseInt(env('PORT', '3000'), 10),
  appSecret: env('APP_SECRET', ''),
  verifyToken: env('VERIFY_TOKEN', 'fashion-bd-shop-verify'),
  pageAccessToken: env('PAGE_ACCESS_TOKEN', ''),
  graphVersion: env('GRAPH_VERSION', 'v21.0'),
  whatsappToken: env('WHATSAPP_TOKEN', ''),
  whatsappPhoneNumberId: env('WHATSAPP_PHONE_NUMBER_ID', ''),
  websiteFeedUrl: env(
    'WEBSITE_FEED_URL',
    'https://fashon-bd-shop.blogspot.com/feeds/posts/default?alt=json&max-results=150'
  ),
  websiteSyncEnabled: env('WEBSITE_SYNC_ENABLED', 'true') === 'true',
  websiteSyncMinutes: parseInt(env('WEBSITE_SYNC_MINUTES', '60'), 10),
  websiteDataUrl: env('WEBSITE_DATA_URL', ''),
  adminToken: env('ADMIN_TOKEN', ''),
  siteUrl: 'https://fashon-bd-shop.blogspot.com/',
};

module.exports = config;
