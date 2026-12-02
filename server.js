'use strict';
/**
 * server.js — Fashion BD Shop chatbot server.
 *
 *  GET  /                          health + catalog status
 *  GET  /webhook/messenger         Meta webhook verification
 *  POST /webhook/messenger         Messenger messages (signature-checked)
 *  GET  /webhook/whatsapp          WhatsApp webhook verification
 *  POST /webhook/whatsapp          WhatsApp messages (signature-checked)
 *  GET  /api/products              current catalog (for the owner to inspect)
 *  POST /api/sync                  run the website sync now (ADMIN_TOKEN if set)
 *
 * Secrets come from environment variables only — see .env.example.
 * Run:  npm install && npm start
 */

require('./src/config'); // loads .env (if present) into process.env
const express = require('express');
const crypto = require('crypto');
const config = require('./src/config');
const { Catalog } = require('./src/catalog');
const { Engine } = require('./src/engine');
const { send } = require('./src/senders');
const { syncCatalog } = require('./src/website');
const store = require('./src/store');

const app = express();
const catalog = new Catalog();
const engine = new Engine(catalog);

// NOTE: the webhook routes must come BEFORE express.json() — they need the
// RAW request body for Meta's X-Hub-Signature-256 check. If express.json()
// parsed the body first, the raw bytes would be gone and the signature
// could never be verified.
const rawBody = express.raw({ type: 'application/json' });

// --- webhook verification (shared by Messenger and WhatsApp) ---
function verifyWebhook(req, res) {
  const mode = req.query['hub.mode'];
  const token = req.query['hub.verify_token'];
  const challenge = req.query['hub.challenge'];
  if (mode === 'subscribe' && token === config.verifyToken && challenge) {
    return res.status(200).send(challenge);
  }
  return res.sendStatus(403);
}

// --- signature check: X-Hub-Signature-256 over the raw body ---
function verifySignature(req, res, next) {
  if (!config.appSecret) {
    console.warn('[warn] APP_SECRET is not set — skipping signature verification (dev only).');
    req.body = safeParse(req.body);
    return next();
  }
  const signature = req.get('x-hub-signature-256') || '';
  const expected = 'sha256=' + crypto.createHmac('sha256', config.appSecret).update(req.body).digest('hex');
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    console.warn('[warn] webhook signature mismatch — rejecting');
    return res.sendStatus(403);
  }
  req.body = safeParse(req.body);
  return next();
}

function safeParse(raw) {
  if (Buffer.isBuffer(raw)) {
    try {
      return JSON.parse(raw.toString('utf8'));
    } catch (err) {
      return {};
    }
  }
  return raw || {};
}

async function handleReplies(channel, senderId, text) {
  const { replies } = engine.handleMessage(channel, senderId, text);
  for (const reply of replies) {
    await send(channel, senderId, reply);
  }
}

// --- Messenger ---
app.get('/webhook/messenger', verifyWebhook);
app.post('/webhook/messenger', rawBody, verifySignature, async (req, res) => {
  // Always answer Meta fast; replies are sent after.
  res.sendStatus(200);
  const body = req.body || {};
  if (body.object !== 'page') return;
  for (const entry of body.entry || []) {
    for (const event of entry.messaging || []) {
      const senderId = event.sender && event.sender.id;
      if (!senderId) continue;
      const msg = event.message;
      if (!msg || msg.is_echo) continue; // ignore our own echoes
      if (msg.text) {
        await handleReplies('messenger', senderId, msg.text);
      } else if (msg.attachments && msg.attachments.length > 0) {
        await handleReplies('messenger', senderId, 'ছবি পাঠিয়েছেন');
      }
    }
  }
});

// --- WhatsApp ---
app.get('/webhook/whatsapp', verifyWebhook);
app.post('/webhook/whatsapp', rawBody, verifySignature, async (req, res) => {
  res.sendStatus(200);
  const body = req.body || {};
  if (body.object !== 'whatsapp_business_account') return;
  for (const entry of body.entry || []) {
    for (const change of entry.changes || []) {
      const value = change.value || {};
      for (const message of value.messages || []) {
        const from = message.from;
        if (!from) continue;
        if (message.type === 'text' && message.text && message.text.body) {
          await handleReplies('whatsapp', from, message.text.body);
        } else if (message.type === 'image') {
          await handleReplies('whatsapp', from, 'ছবি পাঠিয়েছেন');
        }
      }
    }
  }
});

// JSON bodies for the non-webhook API routes only.
app.use(express.json());

app.get('/', (req, res) => {
  res.json({
    ok: true,
    shop: 'Fashion BD Shop',
    site: config.siteUrl,
    catalog: {
      products: catalog.count(),
      source: catalog.source,
      lastSyncAt: catalog.lastSyncAt,
      lastSyncNote: catalog.lastSyncNote,
    },
    messenger: Boolean(config.pageAccessToken),
    whatsapp: Boolean(config.whatsappToken && config.whatsappPhoneNumberId),
  });
});

app.get('/api/products', (req, res) => {
  res.json({
    count: catalog.count(),
    source: catalog.source,
    lastSyncAt: catalog.lastSyncAt,
    lastSyncNote: catalog.lastSyncNote,
    products: catalog.products,
  });
});

app.get('/api/orders', (req, res) => {
  res.json({ count: store.listOrders().length, orders: store.listOrders() });
});

app.get('/api/handoffs', (req, res) => {
  res.json({ count: store.listHandoffs().length, handoffs: store.listHandoffs() });
});

app.post('/api/sync', async (req, res) => {
  if (config.adminToken) {
    const token = req.get('x-admin-token');
    if (token !== config.adminToken) return res.status(401).json({ ok: false, error: 'unauthorized' });
  }
  const result = await syncCatalog(catalog, config);
  res.json(result);
});

// --- website live sync on a schedule ---
async function runSync(reason) {
  if (!config.websiteSyncEnabled) {
    console.log('[sync] disabled (WEBSITE_SYNC_ENABLED=false)');
    return;
  }
  console.log(`[sync] starting (${reason})...`);
  const result = await syncCatalog(catalog, config);
  console.log(`[sync] ${result.ok ? 'ok' : 'FAILED'} — ${result.note}`);
}

const PORT = config.port;
app.listen(PORT, () => {
  console.log(`Fashion BD Shop chatbot running on port ${PORT}`);
  console.log(`Catalog: ${catalog.count()} products (source: ${catalog.source})`);
  console.log(`Messenger: ${config.pageAccessToken ? 'token set' : 'NOT configured (dry-run mode)'}`);
  console.log(`WhatsApp: ${config.whatsappToken && config.whatsappPhoneNumberId ? 'token set' : 'NOT configured (dry-run mode)'}`);
  // First sync shortly after start (lets the server answer health checks first),
  // then on the configured interval. A failed sync never stops the server:
  // the bot keeps answering from the local products.json fallback.
  setTimeout(() => runSync('startup'), 5000);
  setInterval(() => runSync('interval'), config.websiteSyncMinutes * 60 * 1000);
});

module.exports = app;
