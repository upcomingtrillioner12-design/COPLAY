import crypto from 'node:crypto';
import { SECRET, ORDER, PRICE, grant } from '../lib/cf.mjs';

/* Cashfree calls this when a payment succeeds, even if the user closed the tab. */
export default async (req) => {
  const raw = await req.text();
  const sig = req.headers.get('x-webhook-signature') || '';
  const ts = req.headers.get('x-webhook-timestamp') || '';
  const exp = crypto.createHmac('sha256', SECRET).update(ts + raw).digest('base64');
  const a = Buffer.from(sig), b = Buffer.from(exp);
  if (!sig || !ts || a.length !== b.length || !crypto.timingSafeEqual(a, b)) return new Response('bad signature', { status: 400 });

  try {
    const e = JSON.parse(raw);
    if (e.type === 'PAYMENT_SUCCESS_WEBHOOK') {
      const oid = e.data && e.data.order && e.data.order.order_id;
      const m = ORDER.exec(oid || '');
      if (m && Number(e.data.order.order_amount) === PRICE) await grant(m[1], oid);
    }
  } catch (err) { /* ignore malformed events */ }
  return new Response('ok');
};
