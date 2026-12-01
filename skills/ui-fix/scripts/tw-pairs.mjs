#!/usr/bin/env node
// tw-pairs.mjs - find text-colour/background-colour class pairs in source and resolve them to hex, so
// contrast can be checked WITHOUT running the app (no browser, no install). Pipe into contrast.mjs.
//
//   node tw-pairs.mjs <file|dir> [--theme-css src/index.css] [--out pairs.txt]
//   node contrast.mjs --pairs pairs.txt
//
// How: every quoted string that holds classes is split into tokens. `text-teal-600` is the foreground,
// `bg-white` the background; both in the same string = a pair. A `dark:` token replaces its light twin in
// the dark pairs. State variants (hover:, focus:, disabled:) are ignored. Colours come from the Tailwind v4
// default palette (data/tailwind-colors.json) and from --color-* tokens in the app's own CSS (--theme-css),
// which win. Alpha on a background (bg-white/60) is skipped (needs the surface behind it); alpha on text
// is composited over the background.
// Limits (say so in the report): a string without a background is not paired (the real background is
// inherited from a parent); classes built at runtime (`text-${x}`) are invisible; text size is shown in
// the label, but large-text relaxation (3:1) is for you to judge.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs, walk, readText, lineOf, posix } from './lib/common.mjs';
import { parseColor, toHex, over } from './lib/color.mjs';

const args = parseArgs(process.argv.slice(2));
if (args.help || !args._[0]) { console.log('Usage: node tw-pairs.mjs <file|dir> [--theme-css file.css] [--out pairs.txt]\nPrints "#fg #bg label" lines for contrast.mjs --pairs. Palette: Tailwind v4 defaults + the app\'s own --color-* tokens.'); process.exit(args.help ? 0 : 1); }
const here = path.dirname(fileURLToPath(import.meta.url));
const palette = JSON.parse(fs.readFileSync(path.join(here, 'data', 'tailwind-colors.json'), 'utf8'));

// custom colours: --color-NAME(-SHADE): value, from the app's own CSS (light values only; dark blocks skipped)
const custom = {};
for (const f of [].concat(args['theme-css'] || [])) {
  const css = fs.readFileSync(f, 'utf8');
  for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (/dark/i.test(m[1])) continue;
    for (const d of m[2].matchAll(/--color-([\w-]+)\s*:\s*([^;]+);/g)) { const c = parseColor(d[2].trim()); if (c) custom[d[1]] = c; }
  }
}
const SIZES = /^(?:text-)(?:xs|sm|base|lg|xl|[2-9]xl|2xs|\[[\d.]+(?:px|rem)\])$/;
function resolve(name) { // 'teal-600' | 'white' | 'brand' -> {r,g,b,a} or null
  if (custom[name]) return custom[name];
  if (name === 'white' || name === 'black') return parseColor(palette[name]);
  const m = name.match(/^([a-z]+)-(\d{2,3})$/); if (m && palette[m[1]] && palette[m[1]][m[2]]) return parseColor(palette[m[1]][m[2]]);
  return null;
}
function colourToken(tok, prefix) { // tok without variants, e.g. 'text-teal-600/80'
  if (!tok.startsWith(prefix + '-') || (prefix === 'text' && SIZES.test(tok))) return null;
  const [name, alpha] = tok.slice(prefix.length + 1).split('/');
  const c = resolve(name); if (!c) return null;
  return { ...c, a: alpha ? Math.min(1, parseFloat(alpha) / 100) : 1, raw: tok };
}
const STATE = /^(?:hover|focus|focus-visible|focus-within|active|disabled|group-[\w-]+|peer-[\w-]+|placeholder|file|before|after|first|last|odd|even|aria-[\w-]+|data-[\w-]+|print|motion-[\w-]+|checked)$/;
const RESP = /^(?:sm|md|lg|xl|2xl|min-[\w-]+|max-[\w-]+)$/;

const files = fs.statSync(args._[0]).isDirectory() ? walk(path.resolve(args._[0]), { filter: (f) => /\.(?:[jt]sx|vue|svelte|html|astro)$/.test(f) }) : [path.resolve(args._[0])];
const pairs = { light: new Map(), dark: new Map() }; let strings = 0, fgOnly = 0, alphaBg = 0;
const root = fs.statSync(args._[0]).isDirectory() ? path.resolve(args._[0]) : path.dirname(path.resolve(args._[0]));
for (const f of files) {
  const text = readText(f); if (!text) continue; const rel = posix(path.relative(root, f)) || path.basename(f);
  for (const m of text.matchAll(/(["'`])((?:\\.|(?!\1)[^\\\n]){6,400})\1/g)) {
    const body = m[2]; if (!/(?:^|\s)(?:\w+:)*(?:text|bg)-/.test(body)) continue;
    strings++;
    const toks = body.split(/\s+/).filter(Boolean);
    const ctx = { light: { fg: null, bg: null }, dark: { fg: null, bg: null } }; let size = '';
    for (const t of toks) {
      const parts = t.split(':'); const base = parts.pop(); const vars = parts;
      if (vars.some((v) => STATE.test(v))) continue;
      const mode = vars.includes('dark') ? 'dark' : (vars.every((v) => RESP.test(v)) ? 'light' : null); if (!mode) continue;
      if (SIZES.test(base) && mode === 'light' && !size) size = base.slice(5);
      const fg = colourToken(base, 'text'), bg = colourToken(base, 'bg');
      if (fg) ctx[mode].fg = fg; if (bg) ctx[mode].bg = bg;
    }
    for (const mode of ['light', 'dark']) {
      const fg = ctx[mode].fg || (mode === 'dark' ? ctx.light.fg : null); const bg = ctx[mode].bg || (mode === 'dark' ? ctx.light.bg : null);
      if (mode === 'dark' && !ctx.dark.fg && !ctx.dark.bg) continue; // nothing dark-specific here
      if (!fg || !bg) { if (mode === 'light' && fg && !bg) fgOnly++; continue; }
      if (bg.a < 1) { alphaBg++; continue; }
      const F = fg.a < 1 ? over(fg, bg) : fg;
      const key = `${toHex(F)} ${toHex(bg)}`; const where = `${rel}:${lineOf(text, m.index)}`;
      const e = pairs[mode].get(key) || { n: 0, where: [], sizes: new Set(), cls: `${fg.raw} on ${bg.raw}` }; e.n++; if (e.where.length < 3) e.where.push(where); if (size) e.sizes.add(size); pairs[mode].set(key, e);
    }
  }
}
const lines = [`# tw-pairs: ${files.length} files, ${strings} class strings. Light then dark. Feed to: node contrast.mjs --pairs <this file>`,
  `# not paired: ${fgOnly} strings with a text colour but no background (inherited from a parent); ${alphaBg} with a translucent background`,
  `# Tailwind v4 default palette (${palette._source}); custom tokens from: ${[].concat(args['theme-css'] || ['none']).join(', ')}`];
for (const mode of ['light', 'dark']) {
  lines.push(`# --- ${mode} (${pairs[mode].size} distinct pairs)`);
  for (const [key, e] of [...pairs[mode]].sort((a, b) => b[1].n - a[1].n)) lines.push(`${key} ${mode}:${e.cls.replace(/\s/g, '_')}${e.sizes.size ? '[' + [...e.sizes].join('/') + ']' : ''}x${e.n}@${e.where.join(',')}`);
}
const out = lines.join('\n');
if (args.out) { fs.writeFileSync(args.out, out + '\n'); console.log(`wrote ${args.out}: ${pairs.light.size} light + ${pairs.dark.size} dark pairs`); } else console.log(out);
