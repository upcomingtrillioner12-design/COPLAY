import { json, UID, PRICE, BASE, cfHeaders } from '../lib/cf.mjs';

/* POST { uid, name, phone } -> { payment_session_id, order_id } */
export default async (req) => {
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);
  let b;
  try { b = await req.json(); } catch { return json({ error: 'bad request' }, 400); }
  const uid = String(b.uid || '');
  const phone = String(b.phone || '');
  if (!UID.test(uid)) return json({ error: 'bad id' }, 400);
  if (!/^[6-9]\d{9}$/.test(phone)) return json({ error: 'enter a valid 10 digit mobile number' }, 400);

  const origin = new URL(req.url).origin;
  const order_id = `cp_${uid}_${Date.now()}`;
  const body = {
    order_id,
    order_amount: PRICE,
    order_currency: 'INR',
    customer_details: {
      customer_id: uid,
      customer_phone: phone,
      customer_name: String(b.name || 'coplay user').replace(/[^\w ]/g, '').slice(0, 30) || 'coplay user'
    },
    order_meta: {
      return_url: origin + '/?order_id={order_id}',
      notify_url: origin + '/.netlify/functions/webhook'
    },
    order_note: 'coplay 2 month pass'
  };

  try {
    const r = await fetch(BASE + '/orders', { method: 'POST', headers: cfHeaders, body: JSON.stringify(body) });
    const d = await r.json();
    if (!r.ok || !d.payment_session_id) return json({ error: d.message || 'could not create the order' }, 502);
    return json({ payment_session_id: d.payment_session_id, order_id });
  } catch (e) {
    return json({ error: 'payment service not reachable' }, 502);
  }
};
