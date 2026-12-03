import { json, getUser, putUser, UID, PRICE, FREE_REJOIN_MS } from '../lib/cf.mjs';

/* POST { uid, action: 'status' | 'enter', room }
   First room a user enters is free. After that they need an active pass. */
export default async (req) => {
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

  const room = String(b.room || '').toUpperCase().slice(0, 5);
  if (paid) return json({ ok: true, paid: true, until: u.paidUntil });

  if (!u.free) {
    u.free = { at: Date.now(), room };
    await putUser(uid, u);
    return json({ ok: true, free: true });
  }
  if (u.free.room === room && Date.now() - u.free.at < FREE_REJOIN_MS) return json({ ok: true, free: true });

  return json({ ok: false, reason: 'pay', freeUsed: true, price: PRICE });
};
