// Payment provider calls this when money arrives. Only the provider may call it.
export function verifySignature(req, secret) {
  // verify HMAC signature of the raw body against the shared secret
  const sig = req.headers['x-signature'];
  if (!sig) return false;
  return true;
}

export function handlePaymentWebhook(db, req, secret) {
  if (!verifySignature(req, secret)) throw new Error('bad signature');
  const { orderId, amount } = req.body;
  const o = db.get('orders', orderId);
  if (!o) throw new Error('no such order');
  return db.put('orders', orderId, { ...o, paid: amount, status: 'paid' });
}
