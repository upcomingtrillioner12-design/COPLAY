import crypto from 'node:crypto';
import { json, getUser, putUser, getJson, setJson, UID, PRICE, FREE_REJOIN_MS, FREE_PER_IP } from '../lib/cf.mjs';
import { mintToken } from '../lib/fbtoken.mjs';

/* POST { uid, action: 'status' | 'enter', room }
   'enter' returns a Firebase custom token. The database rules only let a user touch a room
   while that token's access window (claim u) is still open, so the page cannot be bypassed. */
export default async (req, context) => {
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);
  let b;
  try { b = await req.json(); } catch { return json({ error: 'bad request' }, 400); }
  const uid = String(b.uid || '');
  if (!UID.test(uid)) return json({ error: 'bad id' }, 400);

  const u = await getUser(uid);
  const paid = (u.paidUntil || 0) > Date.now();

  if (b.action === 'status') {
    return json({ ok: true, paid, until: paid ? u.paidUntil : null, freeUsed: !!u.free, price: PRICE });
  }
  if (b.action !== 'enter') return json({ error: 'bad action' }, 400);

  const room = String(b.room || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);
  if (room.length < 5) return json({ error: 'bad room' }, 400);

  try {
    if (paid) {
      return json({ ok: true, paid: true, until: u.paidUntil, token: mintToken(uid, { u: u.paidUntil, r: '*' }) });
    }

    if (!u.free) {
      // new free session: limit how many one network can farm
      const ip = (context && context.ip) || 'unknown';
      const k = 'ip/' + crypto.createHash('sha256').update(ip).digest('hex').slice(0, 24);
      const rec = (await getJson(k)) || { n: 0, at: Date.now() };
      if (Date.now() - rec.at > 7 * 864e5) { rec.n = 0; rec.at = Date.now(); }
      if (rec.n >= FREE_PER_IP) return json({ ok: false, reason: 'pay', freeUsed: true, price: PRICE });
      rec.n++;
      await setJson(k, rec);
      u.free = { at: Date.now(), room };
      await putUser(uid, u);
    }

    if (u.free.room === room && Date.now() - u.free.at < FREE_REJOIN_MS) {
      return json({ ok: true, free: true, token: mintToken(uid, { u: u.free.at + FREE_REJOIN_MS, r: room }) });
    }
    return json({ ok: false, reason: 'pay', freeUsed: true, price: PRICE });
  } catch (e) {
    return json({ error: e.message === 'server not configured' ? 'server not configured: add FB_CLIENT_EMAIL and FB_PRIVATE_KEY in Netlify' : 'could not check access' }, 500);
  }
};
