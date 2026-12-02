'use strict';
/**
 * senders.js — deliver a reply ({ text, images }) on Messenger or WhatsApp.
 *
 * Without tokens configured, sending is a dry run: the reply is logged and
 * NOT sent. This keeps local testing safe — the bot never messages anyone
 * until the owner puts real tokens in .env.
 *
 * Messenger: Send API. Text first, then up to 3 image attachments.
 *   (Outside Meta's 24-hour messaging window a free-form reply is rejected
 *   by Facebook — the error is logged, not retried.)
 * WhatsApp: Cloud API. First image (if any) goes with the text as caption,
 *   then any extra images, then text on its own if there was no image.
 */

const config = require('./config');

const GRAPH = `https://graph.facebook.com/${config.graphVersion}`;

async function postJson(url, token, body) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(`Graph API ${res.status}: ${JSON.stringify(data)}`);
  }
  return data;
}

function dryRun(channel, to, reply) {
  console.log(`[dry-run] ${channel} -> ${to}: ${reply.text.split('\n')[0]}` +
    (reply.images.length ? ` [+${reply.images.length} image(s)]` : ''));
  return { dryRun: true };
}

async function sendMessenger(psid, reply) {
  if (!config.pageAccessToken) return dryRun('messenger', psid, reply);
  if (reply.text) {
    await postJson(`${GRAPH}/me/messages`, config.pageAccessToken, {
      recipient: { id: psid },
      message: { text: reply.text },
    });
  }
  for (const url of (reply.images || []).slice(0, 3)) {
    await postJson(`${GRAPH}/me/messages`, config.pageAccessToken, {
      recipient: { id: psid },
      message: { attachment: { type: 'image', payload: { url, is_reusable: true } } },
    });
  }
  return { sent: true };
}

async function sendWhatsApp(to, reply) {
  if (!config.whatsappToken || !config.whatsappPhoneNumberId) return dryRun('whatsapp', to, reply);
  const url = `${GRAPH}/${config.whatsappPhoneNumberId}/messages`;
  const images = reply.images || [];
  if (images.length > 0) {
    // First image carries the text as its caption (WhatsApp caption limit: 1024 chars).
    const caption = (reply.text || '').slice(0, 1024);
    await postJson(url, config.whatsappToken, {
      messaging_product: 'whatsapp',
      to,
      type: 'image',
      image: { link: images[0], caption },
    });
    for (const img of images.slice(1, 3)) {
      await postJson(url, config.whatsappToken, {
        messaging_product: 'whatsapp',
        to,
        type: 'image',
        image: { link: img },
      });
    }
    if ((reply.text || '').length > 1024) {
      await postJson(url, config.whatsappToken, {
        messaging_product: 'whatsapp',
        to,
        type: 'text',
        body: reply.text,
      });
    }
  } else if (reply.text) {
    await postJson(url, config.whatsappToken, {
      messaging_product: 'whatsapp',
      to,
      type: 'text',
      body: reply.text,
    });
  }
  return { sent: true };
}

async function send(channel, to, reply) {
  try {
    if (channel === 'messenger') return await sendMessenger(to, reply);
    if (channel === 'whatsapp') return await sendWhatsApp(to, reply);
    throw new Error(`unknown channel: ${channel}`);
  } catch (err) {
    console.error(`[send failed] ${channel} -> ${to}: ${err.message}`);
    return { sent: false, error: err.message };
  }
}

module.exports = { send, sendMessenger, sendWhatsApp };
