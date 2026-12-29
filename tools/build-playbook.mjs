#!/usr/bin/env node
// build-playbook.mjs - make single-file versions of the skills for harnesses WITHOUT a skills feature.
// Output: PLAYBOOK-bughunt.md and PLAYBOOK-ui.md in the kit root. Run: node tools/build-playbook.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const kit = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(kit, p), 'utf8').replace(/\r\n/g, '\n');
const body = (t) => t.replace(/^---\n[\s\S]*?\n---\n/, '');
const SUITES = {
  'PLAYBOOK-bughunt.md': { title: 'Bug hunt and audit playbook', scripts: 'core/scripts', skills: ['audit-run', 'audit-map', 'audit-hunt', 'audit-fix'], refs: ['core/FORMATS.md', 'skills/audit-map/references/mapping-guide.md', 'skills/audit-hunt/references/bug-classes.md', 'skills/audit-hunt/references/stack-hints.md'], intro: 'Follow audit-run first; it tells you which later section to load.' },
  'PLAYBOOK-ui.md': { title: 'UI/UX audit playbook', scripts: 'core/ui-scripts', skills: ['ui-audit', 'ui-fix'], refs: ['skills/ui-audit/references/checklist.md', 'skills/ui-audit/references/palette-and-tokens.md', 'skills/ui-audit/references/states-and-stress.md', 'skills/ui-audit/references/i18n-scripts.md'], intro: 'Follow ui-audit to audit. Follow ui-fix only after the person picks what to fix.' },
};
for (const [file, s] of Object.entries(SUITES)) {
  let md = `# ${s.title}\n\nSingle-file version for agents without a "skills" feature. Paste or point your agent at this file, then say what to audit.\n\n**Where the scripts are:** wherever you unzipped audit-kit, in \`${s.scripts}/\` (below, \`<skill>/scripts/\` means that folder; the bug-hunt scripts are in \`core/scripts\`, the UI scripts in \`core/ui-scripts\`; \`validate.mjs\` is in \`core/scripts\`). Run them with \`node\`. \`<kit>\` = the audit-kit folder. In the text, "load the X skill" means: read the section called X below.\n\n${s.intro}\n\n`;
  for (const name of s.skills) md += `\n\n---\n\n# SECTION: ${name}\n\n${body(read(`skills/${name}/SKILL.md`))}`;
  md += `\n\n---\n\n# REFERENCE MATERIAL\n`;
  for (const r of s.refs) md += `\n\n## ${path.basename(r)}\n\n${read(r)}`;
  md = md.replace(/`?<skill>\/scripts\/validate\.mjs/g, (m) => m.replace('<skill>/scripts', 'core/scripts'))
    .replace(/<skill>\/scripts\//g, s.scripts + '/')
    .replace(/`?<skill>\/references\/([\w-]+)\.md`?/g, 'the "$1" section of REFERENCE MATERIAL')
    .replace(/`references\/([\w-]+)\.md`/g, 'the "$1" section of REFERENCE MATERIAL');
  fs.writeFileSync(path.join(kit, file), md);
  console.log(`${file}: ${md.split('\n').length} lines`);
}
