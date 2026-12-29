// Seller registration. The registration number must be unique across sellers.
export function registerSeller(db, { uid, name, regNo, role = 'seller' }) {
  const wanted = String(regNo).trim();
  for (const d of db.list('sellers')) {
    if (d.regNo === wanted) throw new Error('registration number already used');
  }
  return db.put('sellers', uid, { uid, name, regNo: wanted, role, units: 0, goals: {} });
}
