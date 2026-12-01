#!/usr/bin/env node
// contrast.mjs - WCAG contrast. Exit 1 if any checked pair fails AA, so it can gate a build.
//   node contrast.mjs <fg> <bg>          one pair
//   node contrast.mjs --pairs file.txt   lines: "fg bg label"
//   node contrast.mjs --css file.css     pairs guessed from custom-property names, per theme
import fs from 'node:fs';
import { parseArgs } from './lib/common.mjs';
import { parseColor, contrastRatio } from './lib/color.mjs';

const args = parseArgs(process.argv.slice(2));
if (args.help || (!args._.length && !args.pairs && !args.css)) { console.log('Usage: node contrast.mjs <fg> <bg> | --pairs file | --css file.css\nAA: 4.5 normal text, 3 large text/UI. AAA: 7.'); process.exit(args.help ? 0 : 1); }
let failed = 0;
function report(fg, bg, label = '') {
  const F = parseColor(fg), B = parseColor(bg);
  if (!F || !B) { console.log(`?  cannot parse "${fg}" / "${bg}" ${label}`); return; }
  const r = contrastRatio(F, B); const ok = r >= 4.5;
  if (!ok) failed++;
  console.log(`${r.toFixed(2).padStart(6)}:1  ${r >= 7 ? 'AAA' : ok ? 'AA ' : r >= 3 ? 'AA-large only' : 'FAIL'}  ${fg} on ${bg} ${label}`);
}
if (args.pairs) { let n = 0; for (const l of fs.readFileSync(args.pairs, 'utf8').split('\n')) { const t = l.trim(); if (!t || /^(#\s|\/\/)/.test(t)) continue; const p = t.split(/\s+/); if (p.length >= 2) { report(p[0], p[1], p.slice(2).join(' ')); n++; } } if (!n) { console.log('No pairs read. File lines look like: #476E66 #FFFFFF label (a comment is "# " with a space, or "//").'); process.exit(1); } }
else if (args.css) {
  const css = fs.readFileSync(args.css, 'utf8');
  // split into theme blocks: dark ones are recognised by selector text
  const themes = { light: {}, dark: {} };
  for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const sel = m[1]; const isDark = /dark/i.test(sel); const isRoot = /:root|html|body|\[data-theme|\.dark|@theme/i.test(sel);
    if (!isRoot) continue;
    for (const d of m[2].matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) { const c = parseColor(d[2].trim()); if (c) themes[isDark ? 'dark' : 'light'][d[1]] = d[2].trim(); }
  }
  for (const [theme, vars] of Object.entries(themes)) {
    const fgs = Object.entries(vars).filter(([k]) => /text|ink|fg|foreground|muted|on-|body/i.test(k) && !/bg|background|surface|line|border|divider|ring|shadow/i.test(k));
    const bgs = Object.entries(vars).filter(([k]) => /(^|-)(bg|background|surface|card|paper|canvas|panel)(-|$)/i.test(k) && !/text|ink|fg|foreground|border|on-/i.test(k));
    if (!fgs.length || !bgs.length) { console.log(`\n[${theme}] no text/background token pairs found (${Object.keys(vars).length} colour tokens)`); continue; }
    console.log(`\n[${theme}] ${fgs.length} text tokens x ${bgs.length} surfaces (name heuristics: check the pairs make sense)`);
    let pass = 0; const quiet = !args.all;
    const allBgs = Object.entries(vars).filter(([k]) => /primary|accent|brand|success|danger|error|warn|info|surface|bg|background/i.test(k) && !/text|ink|fg|foreground|border/i.test(k));
    for (const [fk, fv] of fgs) for (const [bk, bv] of (/(^|-)on-(\w+)/.test(fk) ? allBgs.filter(([k]) => k.includes(fk.match(/on-(\w+)/)[1])) : bgs)) {
      const F = parseColor(fv), B = parseColor(bv); if (!F || !B) continue;
      if (quiet && contrastRatio(F, B) >= 4.5) { pass++; continue; }
      report(fv, bv, `(${fk} on ${bk})`);
    }
    if (quiet) console.log(`  ${pass} pairs pass AA (use --all to list them)`);
  }
} else report(args._[0], args._[1]);
process.exit(failed ? 1 : 0);
