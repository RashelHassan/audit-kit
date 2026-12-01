#!/usr/bin/env node
// report.mjs - builds .audit/report.md skeleton from findings, invariants, ledger and the last sweep.
// The agent then adds the executive summary and the "what I could not verify" section by hand.
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from './lib/common.mjs';

const args = parseArgs(process.argv.slice(2));
if (args.help) { console.log('Usage: node report.mjs [<root>]\nWrites <root>/.audit/report.md (skeleton from findings.md, invariants.md, ledger.md, sweep-last.md).'); process.exit(0); }
const root = path.resolve(args._[0] || '.');
const dir = path.join(root, '.audit');
const read = (n) => { try { return fs.readFileSync(path.join(dir, n), 'utf8').replace(/\r\n/g, '\n'); } catch { return ''; } };
function blocks(text) {
  const out = []; let cur = null;
  for (const l of text.split('\n')) {
    const h = l.match(/^###\s+([A-Z]+-\d+)\s*\|?\s*(.*)$/);
    if (h) { cur = { id: h[1], title: h[2], f: {} }; out.push(cur); continue; }
    if (/^#{1,3}\s/.test(l)) { cur = null; continue; }
    const kv = cur && l.match(/^-\s+([a-z-]+):\s*(.*)$/); if (kv) { cur.last = kv[1]; cur.f[kv[1]] = kv[2]; } else if (cur && cur.last && /^\s+\S/.test(l)) cur.f[cur.last] += ' ' + l.trim();
  }
  return out;
}
const rank = { critical: 0, high: 1, medium: 2, low: 3, info: 4 };
const F = blocks(read('findings.md')).filter((b) => b.id.startsWith('FND'));
const st = (b) => (b.f.status || 'candidate').split(/\s/)[0];
const sev = (b) => (b.f.severity || 'info').split(/\s/)[0];
const by = (s) => F.filter((b) => st(b) === s).sort((a, b) => (rank[sev(a)] ?? 9) - (rank[sev(b)] ?? 9));
const row = (b) => `| ${b.id} | ${sev(b)} | ${b.title} | ${b.f.repo || ''} | ${b.f.where || ''} |`;
const head = '| id | severity | title | repo | where |\n|---|---|---|---|---|\n';
const open = [...by('confirmed')]; const fixed = by('fixed');
// "Only you can check": what the code cannot settle (needs-check) and repros that need a person (manual:)
const manualLine = {}; for (const l of read('repro.txt').split('\n')) { const p = l.split(' | '); if (p.length >= 3 && /^manual:/i.test(p.slice(2).join(' | ').trim())) manualLine[p[0].trim()] = p.slice(2).join(' | ').trim().replace(/^manual:\s*/i, ''); }
const checks = F.filter((b) => st(b) !== 'rejected' && b.f['needs-check']).sort((a, b) => (rank[sev(a)] ?? 9) - (rank[sev(b)] ?? 9));
const manuals = F.filter((b) => ['confirmed', 'fixed'].includes(st(b)) && (manualLine[b.id] || /^manual:/i.test(b.f.repro || ''))).sort((a, b) => (rank[sev(a)] ?? 9) - (rank[sev(b)] ?? 9));
const onlyYou = (checks.length ? '**Facts only you can check** (the code cannot settle them):\n\n' + checks.map((b) => `- ${b.id} (${sev(b)}, ${st(b)}) ${b.title}: ${b.f['needs-check']}`).join('\n') + '\n\n' : '') + (manuals.length ? `**Confirmed from the code but not reproduced by a command** (${manuals.length}; each needs a person or a live service to see it fail):\n\n` + manuals.map((b) => `- ${b.id} (${sev(b)}): ${(manualLine[b.id] || b.f.repro.replace(/^manual:\s*/i, '')).slice(0, 220)}`).join('\n') : '');
const inv = blocks(read('invariants.md')).filter((b) => b.id.startsWith('INV'));
const ledger = read('ledger.md').split('\n').filter((l) => /^\|/.test(l) && !/^\|\s*(unit|-)/i.test(l)).map((l) => l.split('|').slice(1, -1).map((s) => s.trim()));
const cov = ledger.filter((r) => r[3] === 'covered').length; const tot = ledger.filter((r) => r[3] !== 'out-of-scope').length;
const md = `# Audit report\n\nGenerated ${new Date().toISOString().slice(0, 10)} from .audit/ files.\n\n## Executive summary\n\n<!-- Agent: 5 lines max. What is the state of the system, the 3 most important findings, what to do first. -->\n\n## Numbers\n\n- findings: ${F.length} (confirmed open ${open.length}, fixed ${fixed.length}, needs-validation ${by('needs-validation').length}, rejected ${by('rejected').length}, candidate ${by('candidate').length})\n- coverage: ${tot ? Math.round((cov / tot) * 100) : 0}% of ${tot} units hunted\n- invariants tracked: ${inv.length}\n\n## Open confirmed findings (most severe first)\n\n${open.length ? head + open.map(row).join('\n') : '_none_'}\n\n## Fixed during the audit\n\n${fixed.length ? head + fixed.map(row).join('\n') : '_none_'}\n\n## Needs validation (cannot be decided from the code alone)\n\n${by('needs-validation').length ? head + by('needs-validation').map((b) => row(b) + '').join('\n') + '\n\n' + by('needs-validation').map((b) => `- ${b.id}: ${b.f['verdict-note'] || ''}`).join('\n') : '_none_'}\n\n## Only you can check\n\n${onlyYou || '_nothing: every finding has an executable repro or needs no outside fact_'}\n\n## Invariants\n\n${inv.length ? inv.map((b) => `- ${b.id} ${b.title} (enforced at ${b.f['enforced-at'] || '?'})`).join('\n') : '_none written_'}\n\n## Not covered\n\n${ledger.filter((r) => r[3] !== 'covered' && r[3] !== 'out-of-scope').map((r) => `- ${r[0]} (${r[1]}): ${r[3]}`).join('\n') || '_everything in scope was covered_'}\n\n## Last regression sweep\n\n${read('sweep-last.md') || '_not run_'}\n\n## What I could not verify\n\n<!-- Agent: list what needs a running system, real data, or the person's decision. Be specific. -->\n`;
fs.writeFileSync(path.join(dir, 'report.md'), md);
console.log(md);
