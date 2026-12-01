// Staff-only operations.
export function applyDiscount(db, orderId, percent) {
  const o = db.get('orders', orderId);
  if (!o) throw new Error('no such order');
  return db.put('orders', orderId, { ...o, total: o.total * (1 - percent / 100) });
}

export function deleteDoctor(db, actor, uid) {
  if (!actor || actor.role !== 'admin') throw new Error('forbidden');
  const d = db.get('doctors', uid);
  if (!d) throw new Error('no such doctor');
  return db.put('doctors', uid, { ...d, deleted: true });
}
