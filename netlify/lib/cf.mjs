import { getStore } from '@netlify/blobs';

/* Cashfree credentials. These live on the server only (never in public/).
   You can override them with Netlify environment variables CASHFREE_APP_ID / CASHFREE_SECRET. */
export const APP_ID = process.env.CASHFREE_APP_ID || '14064589e521751c728cd8d027f8546041';
export const SECRET = process.env.CASHFREE_SECRET || '<REDACTED>';
export const BASE = process.env.CASHFREE_BASE || 'https://api.cashfree.com/pg';

export const PRICE = 69;            // INR
export const PASS_DAYS = 60;        // 2 months
export const FREE_REJOIN_MS = 3 * 3600e3; // the free session can be re-entered for 3 hours

export const UID = /^[a-z0-9]{6,16}$/;
export const ORDER = /^cp_([a-z0-9]{6,16})_\d{10,14}$/;

export const cfHeaders = {
  'x-client-id': APP_ID,
  'x-client-secret': SECRET,
  'x-api-version': '2023-08-01',
  'content-type': 'application/json'
};

export const json = (o, status = 200) =>
  new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

const store = () => getStore('coplay');
export const getJson = async (k) => (await store().get(k, { type: 'json' })) || null;
export const setJson = (k, v) => store().setJSON(k, v);
export const FREE_PER_IP = 5;       // free sessions allowed per IP per 7 days

export async function getUser(uid) {
  return (await store().get('u/' + uid, { type: 'json' })) || {};
}
export async function putUser(uid, u) {
  await store().setJSON('u/' + uid, u);
}

/* Give one user a 2 month pass for one paid order. Safe to call twice for the same order. */
export async function grant(uid, orderId) {
  const st = store();
  const done = await st.get('o/' + orderId, { type: 'json' });
  if (done) return done.until;
  const u = await getUser(uid);
  const until = Math.max(Date.now(), u.paidUntil || 0) + PASS_DAYS * 864e5;
  await st.setJSON('o/' + orderId, { uid, until, at: Date.now() });
  u.paidUntil = until;
  await putUser(uid, u);
  return until;
}
