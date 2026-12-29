// plan.mjs - single source of truth for which shared files each skill ships.
// sync.mjs copies these; check.mjs verifies them. Add a script here when a skill starts using it.
export const UI_FILES = ['ui-inventory.mjs', 'contrast.mjs', 'tw-pairs.mjs', 'shoot.mjs', 'lib/common.mjs', 'lib/color.mjs', 'lib/gates.mjs', 'data/tailwind-colors.json'];

export const PLAN = {
  'audit-run': { scripts: ['init', 'fresh', 'delta', 'validate', 'sweep', 'report', 'ts-hooks', 'ts-register', 'probe-mockdb'], formats: true },
  'audit-map': { scripts: ['init', 'fresh', 'delta', 'scan', 'relations', 'validate', 'ts-hooks', 'ts-register', 'probe-mockdb'], formats: true },
  'audit-hunt': { scripts: ['validate', 'probe-mockdb'], formats: true },
  'audit-fix': { scripts: ['fresh', 'impact', 'sweep', 'validate', 'probe-mockdb'], formats: true },
  'ui-audit': { scripts: ['validate'], ui: true },
  'ui-fix': { scripts: [], ui: true },
};

/** Skill-relative path -> path inside the kit, for every file sync must place in `name`. */
export function filesFor(name) {
  const p = PLAN[name]; const out = {};
  for (const s of p.scripts) out[`scripts/${s}.mjs`] = `core/scripts/${s}.mjs`;
  // A UI skill gets lib/common.mjs from ui-scripts (the two core copies must stay identical; check.mjs enforces it).
  if (p.scripts.length && !p.ui) out['scripts/lib/common.mjs'] = 'core/scripts/lib/common.mjs';
  if (p.formats) out['references/formats.md'] = 'core/FORMATS.md';
  if (p.ui) for (const f of UI_FILES) out[`scripts/${f}`] = `core/ui-scripts/${f}`;
  return out;
}
