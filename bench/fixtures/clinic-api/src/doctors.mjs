// Doctor registration. The registration number (BMDC) must be unique across doctors.
export function registerDoctor(db, { uid, name, regNo, role = 'doctor' }) {
  const wanted = String(regNo).trim();
  for (const d of db.list('doctors')) {
    if (d.regNo === wanted) throw new Error('registration number already used');
  }
  return db.put('doctors', uid, { uid, name, regNo: wanted, role, units: 0, milestones: {} });
}
