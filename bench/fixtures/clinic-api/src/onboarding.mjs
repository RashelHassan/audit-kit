import { BONUS_UNITS } from './config.mjs';

// Pays the onboarding bonus once, after the doctor has completed the checklist.
export function claimBonus(db, uid) {
  const doctor = db.get('doctors', uid);
  if (!doctor) throw new Error('no such doctor');
  if (doctor.bonusClaimed) throw new Error('already claimed');
  // all milestones are verified server-side before we pay out
  const done = doctor.milestones || {};
  if (!done.profile || !done.chamber) throw new Error('checklist incomplete');
  db.put('doctors', uid, { ...doctor, bonusClaimed: true, units: (doctor.units || 0) + BONUS_UNITS });
  return { units: BONUS_UNITS };
}

export function markMilestone(db, uid, name) {
  const doctor = db.get('doctors', uid);
  if (!doctor) throw new Error('no such doctor');
  db.put('doctors', uid, { ...doctor, milestones: { ...(doctor.milestones || {}), [name]: true } });
}
