'use strict';
/**
 * store.js — completed orders and human-handoff requests, kept in local
 * JSON files. No database needed for v1. Files are created on first use.
 */

const fs = require('fs');
const path = require('path');

const DATA_DIR = process.env.FBD_DATA_DIR || path.join(__dirname, '..', 'data');

function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(path.join(DATA_DIR, file), 'utf8'));
  } catch (err) {
    return fallback;
  }
}

function writeJson(file, value) {
  const tmp = path.join(DATA_DIR, `.${file}.tmp`);
  fs.writeFileSync(tmp, JSON.stringify(value, null, 2), 'utf8');
  fs.renameSync(tmp, path.join(DATA_DIR, file));
}

function nextOrderId() {
  const orders = readJson('orders.json', []);
  const today = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  return `FBD-${today}-${String(orders.length + 1).padStart(4, '0')}`;
}

function saveOrder(order) {
  const orders = readJson('orders.json', []);
  const saved = {
    orderId: nextOrderId(),
    createdAt: new Date().toISOString(),
    ...order,
  };
  orders.push(saved);
  writeJson('orders.json', orders);
  return saved;
}

function logHandoff(entry) {
  const items = readJson('handoffs.json', []);
  items.push({ createdAt: new Date().toISOString(), ...entry });
  writeJson('handoffs.json', items);
}

function listOrders() {
  return readJson('orders.json', []);
}

function listHandoffs() {
  return readJson('handoffs.json', []);
}

module.exports = { saveOrder, logHandoff, listOrders, listHandoffs };
