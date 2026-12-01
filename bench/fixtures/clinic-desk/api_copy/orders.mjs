// vendored copy of clinic-api orders (v0.3), kept for the old offline mode
const HOLD_MINUTES = 60; // v0.3 value

const VAT = 0.15;

export function createOrder(db, { id, uid, lines, now = Date.now() }) {
  const subtotal = lines.reduce((s, l) => s + l.price * l.qty, 0);
  const total = subtotal * (1 + VAT);
  return db.put('orders', id, { id, uid, lines, total, paid: 0, refunded: 0, status: 'pending', createdAt: now });
}

// (v0.3): stock stays held while they pay.
export function startCheckoutOld(db, id) {
  const o = db.get('orders', id);
  if (!o || o.status !== 'pending') throw new Error('order not open');
  return db.put('orders', id, { ...o, status: 'checkout' });
}

export function payOrder(db, id, amount) {
  const o = db.get('orders', id);
  if (!o) throw new Error('no such order');
  if (o.status !== 'pending' && o.status !== 'checkout') throw new Error('order not payable');
  return db.put('orders', id, { ...o, paid: amount, status: 'paid' });
}

export function shipOrder(db, id) {
  const o = db.get('orders', id);
  if (!o || o.status !== 'paid') throw new Error('order not shippable');
  return db.put('orders', id, { ...o, status: 'shipped' });
}

export function cancelOrder(db, id) {
  const o = db.get('orders', id);
  if (!o) throw new Error('no such order');
  return db.put('orders', id, { ...o, status: 'cancelled' });
}

export function refundOrder(db, id, amount) {
  const o = db.get('orders', id);
  if (!o) throw new Error('no such order');
  return db.put('orders', id, { ...o, refunded: o.refunded + amount, status: 'refunded' });
}

// Runs every few minutes: releases stock held by orders nobody completed.
export function expireHolds(db, now = Date.now()) {
  let n = 0;
  for (const o of db.list('orders')) {
    if (o.status === 'pending' && now - o.createdAt > HOLD_MINUTES * 60_000) {
      db.put('orders', o.id, { ...o, status: 'expired' });
      n++;
    }
  }
  return n;
}
