import crypto from 'node:crypto';
import { json, getUser, putUser, getJson, setJson, UID, PRICE, FREE_REJOIN_MS, FREE_PER_IP } from '../lib/cf.mjs';
import { mintToken } from '../lib/fbtoken.mjs';

/* POST { uid, fp, action: 'status' | 'enter', room }

   HARD RULE: one free session per device, ever.
   The free session is remembered under FOUR identifiers at once:
     1. uid  - random id kept in localStorage + a cookie in the browser
     2. dev  - random id in a server-set HttpOnly cookie (survives clearing localStorage)
     3. fp   - hash of the device (screen, GPU, hardware, canvas) computed in the page
     4. net  - server-side hash of IP + browser + language (catches a faked fp)
   If ANY of the four has used the free session before, the free session is gone.
   'enter' returns a Firebase custom token; the database rules only open a room while that
   token's access window (claim u) is valid, so the page cannot be bypassed. */

const FP = /^[a-f0-9]{64}$/;
const DEV = /^[a-f0-9]{32}$/;
const cookie = (req, n) => {
  const m = (req.headers.get('cookie') || '').match(new RegExp('(?:^|; )' + n + '=([^;]*)'));
  return m ? m[1] : '';
};

export default async (req, context) => {
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);
  let b;
  try { b = await req.json(); } catch { return json({ error: 'bad request' }, 400); }
  const uid = String(b.uid || '');
  if (!UID.test(uid)) return json({ error: 'bad id' }, 400);
  const fp = FP.test(String(b.fp || '')) ? String(b.fp) : '';

  let dev = cookie(req, 'cp_dev');
  let setCookie = false;
  if (!DEV.test(dev)) { dev = crypto.randomBytes(16).toString('hex'); setCookie = true; }
  const reply = (o, status = 200) => {
    const r = json(o, status);
    if (setCookie) r.headers.append('set-cookie', `cp_dev=${dev}; Max-Age=63072000; Path=/; HttpOnly; Secure; SameSite=Lax`);
    return r;
  };

  const ip0 = (context && context.ip) || 'unknown';
  const net = crypto.createHash('sha256').update(ip0 + '|' + (req.headers.get('user-agent') || '') + '|' + (req.headers.get('accept-language') || '')).digest('hex').slice(0, 32);
  const kU = 'free/u/' + uid, kD = 'free/d/' + dev, kF = fp ? 'free/f/' + fp : null, kN = 'free/n/' + net;
  const u = await getUser(uid);
  const paid = (u.paidUntil || 0) > Date.now();

  // earliest free-session record found under any of the identifiers
  const found = [u.free || null, await getJson(kU), await getJson(kD), kF ? await getJson(kF) : null, await getJson(kN)].filter(Boolean);
  let rec = found.sort((a, c) => a.at - c.at)[0] || null;

  if (b.action === 'status') {
    return reply({ ok: true, paid, until: paid ? u.paidUntil : null, freeUsed: !!rec, price: PRICE });
  }
  if (b.action !== 'enter') return reply({ error: 'bad action' }, 400);

  const room = String(b.room || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);
  if (room.length < 5) return reply({ error: 'bad room' }, 400);

  try {
    if (paid) {
      return reply({ ok: true, paid: true, until: u.paidUntil, token: mintToken(uid, { u: u.paidUntil, r: '*' }) });
    }

    if (!rec) {
      // a free session needs a verified device fingerprint
      if (!fp) return reply({ ok: false, reason: 'pay', freeUsed: true, price: PRICE });
      // and one network cannot farm free sessions either
      const ip = (context && context.ip) || 'unknown';
      const k = 'ip/' + crypto.createHash('sha256').update(ip).digest('hex').slice(0, 24);
      const ipr = (await getJson(k)) || { n: 0, at: Date.now() };
      if (Date.now() - ipr.at > 7 * 864e5) { ipr.n = 0; ipr.at = Date.now(); }
      if (ipr.n >= FREE_PER_IP) return reply({ ok: false, reason: 'pay', freeUsed: true, price: PRICE });
      ipr.n++;
      await setJson(k, ipr);
      rec = { at: Date.now(), room };
    }

    // remember the free session under every identifier of this device
    await Promise.all([setJson(kU, rec), setJson(kD, rec), setJson(kN, rec), kF ? setJson(kF, rec) : null].filter(Boolean));
    if (!u.free) { u.free = rec; await putUser(uid, u); }

    // the free session can only be re-entered in the SAME room, for 3 hours
    if (rec.room === room && Date.now() - rec.at < FREE_REJOIN_MS) {
      return reply({ ok: true, free: true, token: mintToken(uid, { u: rec.at + FREE_REJOIN_MS, r: room }) });
    }
    return reply({ ok: false, reason: 'pay', freeUsed: true, price: PRICE });
  } catch (e) {
    return reply({ error: e.message === 'server not configured' ? 'server not configured' : 'could not check access' }, 500);
  }
};
