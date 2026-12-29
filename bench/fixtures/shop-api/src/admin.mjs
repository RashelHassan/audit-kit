// Staff-only operations.
export function applyDiscount(db, orderId, percent) {
  const o = db.get('orders', orderId);
  if (!o) throw new Error('no such order');
  return db.put('orders', orderId, { ...o, total: o.total * (1 - percent / 100) });
}

export function deleteSeller(db, actor, uid) {
  if (!actor || actor.role !== 'admin') throw new Error('forbidden');
  const d = db.get('sellers', uid);
  if (!d) throw new Error('no such seller');
  return db.put('sellers', uid, { ...d, deleted: true });
}
