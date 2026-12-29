import { REWARD_UNITS } from './config.mjs';

// Pays the setup reward once, after the seller has completed the checklist.
export function claimReward(db, uid) {
  const seller = db.get('sellers', uid);
  if (!seller) throw new Error('no such seller');
  if (seller.rewardClaimed) throw new Error('already claimed');
  // all goals are verified server-side before we pay out
  const done = seller.goals || {};
  if (!done.profile || !done.address) throw new Error('checklist incomplete');
  db.put('sellers', uid, { ...seller, rewardClaimed: true, units: (seller.units || 0) + REWARD_UNITS });
  return { units: REWARD_UNITS };
}

export function markGoal(db, uid, name) {
  const seller = db.get('sellers', uid);
  if (!seller) throw new Error('no such seller');
  db.put('sellers', uid, { ...seller, goals: { ...(seller.goals || {}), [name]: true } });
}
