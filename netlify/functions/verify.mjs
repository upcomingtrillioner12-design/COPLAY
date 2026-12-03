import { json, ORDER, PRICE, BASE, cfHeaders, grant } from '../lib/cf.mjs';

/* GET ?order_id=... : asks Cashfree directly whether the order is paid, then grants the pass */
export default async (req) => {
  const oid = new URL(req.url).searchParams.get('order_id') || '';
  const m = ORDER.exec(oid);
  if (!m) return json({ error: 'bad order' }, 400);
  try {
    const r = await fetch(BASE + '/orders/' + oid, { headers: cfHeaders });
    const d = await r.json();
    if (d.order_status === 'PAID' && Number(d.order_amount) === PRICE) {
      const until = await grant(m[1], oid);
      return json({ ok: true, paid: true, until });
    }
    return json({ ok: false, status: d.order_status || 'UNKNOWN' });
  } catch (e) {
    return json({ error: 'could not check the payment' }, 502);
  }
};
