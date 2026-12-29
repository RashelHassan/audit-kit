#!/usr/bin/env node
// ui-inventory.mjs - static look at a repo's UI: screens, design tokens, PALETTE usage, type, shape, motion,
// i18n, quick a11y smells. Writes ui-inventory.md + ui-inventory.json. Heuristics: leads to verify, not facts.
import path from 'node:path';
import { parseArgs, walk, readText, posix, lineOf, writeOut, cap, mdTable } from './lib/common.mjs';
import { parseColor, toHex, hueFamily, toHsl } from './lib/color.mjs';

const args = parseArgs(process.argv.slice(2));
if (args.help || !args._[0]) { console.log('Usage: node ui-inventory.mjs <repo> [--out dir]\nOutput: <out>/ui-inventory.md and .json (default out: <repo>/.audit/ui)'); process.exit(args.help ? 0 : 1); }
const repo = path.resolve(args._[0]);
const out = path.resolve(args.out || path.join(repo, '.audit', 'ui'));
const files = walk(repo, { filter: (f) => /\.(?:[cm]?[jt]sx?|vue|svelte|astro|html|css|scss|less|json)$/i.test(f) }).map((f) => ({ f, rel: posix(path.relative(repo, f)), text: readText(f) })).filter((x) => x.text);
const src = files.filter((x) => /\.(?:[cm]?[jt]sx?|vue|svelte|astro|html)$/i.test(x.rel) && !/(?:\.|_)(?:test|spec)\./.test(x.rel) && !x.rel.startsWith('tests/'));
const styles = files.filter((x) => /\.(?:css|scss|less)$/i.test(x.rel));
const codeAndCss = [...src, ...styles];
const L = (x, i) => `${x.rel}:${lineOf(x.text, i)}`;
const flags = []; const json = {};
const tw = ['slate', 'gray', 'zinc', 'neutral', 'stone', 'red', 'orange', 'amber', 'yellow', 'lime', 'green', 'emerald', 'teal', 'cyan', 'sky', 'blue', 'indigo', 'violet', 'purple', 'fuchsia', 'pink', 'rose'];
const twNeutral = new Set(['slate', 'gray', 'zinc', 'neutral', 'stone']);
const twFamily = (n) => (twNeutral.has(n) ? 'neutral' : n === 'emerald' ? 'green' : n === 'sky' ? 'cyan' : n === 'fuchsia' ? 'purple' : n);
const count = (m, k, n = 1) => m.set(k, (m.get(k) || 0) + n);

// ---- a. screens ----------------------------------------------------------------------
const routes = [];
for (const x of src) {
  for (const m of x.text.matchAll(/<Route[^>]*\bpath=\{?['"`]([^'"`]+)['"`]/g)) routes.push(['router', m[1], L(x, m.index)]);
  for (const m of x.text.matchAll(/\bpath:\s*['"`](\/[^'"`]*)['"`]/g)) routes.push(['router(path:)', m[1], L(x, m.index)]);
  const fm = x.rel.match(/^(?:src\/)?(?:app|pages|routes)\/(.+?)\/?(?:page|index|\+page)?\.(?:[jt]sx?|svelte|vue|astro)$/); if (fm) routes.push(['file route', '/' + fm[1].replace(/\/(page|index)$/, ''), x.rel]);
}
const stateScreens = new Map();
for (const x of src.filter((y) => /\.(?:[jt]sx|vue|svelte)$/.test(y.rel))) for (const m of x.text.matchAll(/\b(?:active\w*|current\w*|view|screen|page|tab|mode|route|section)\w*\s*(?:===|==)\s*['"`]([\w-]+)['"`]|case\s+['"`]([\w-]+)['"`]\s*:/g)) { const k = m[1] || m[2]; if (/^(string|number|boolean|object|function|undefined|bigint|symbol)$/.test(k)) continue; if (!stateScreens.has(k)) stateScreens.set(k, L(x, m.index)); }
const htmlPages = files.filter((x) => /\.html$/.test(x.rel) && x.rel.split('/').length <= 2).map((x) => x.rel);
json.screens = { routes, stateScreens: [...stateScreens.keys()], htmlPages };

// ---- b. components -------------------------------------------------------------------
const comps = src.filter((x) => /(?:^|\/)(?:components?|ui|views?|screens?|pages?)\//i.test(x.rel) && /\.(?:[jt]sx|vue|svelte)$/.test(x.rel)).map((x) => [x.rel, x.text.split('\n').length]).sort((a, b) => b[1] - a[1]);

// ---- c. tokens -----------------------------------------------------------------------
const tokens = []; const declared = new Set(); const darkSet = new Set();
/** [start,end) of every `@media (prefers-color-scheme: dark) { ... }` body, by brace matching. */
const darkRanges = (text) => { const r = []; for (const m of text.matchAll(/@media[^{]*prefers-color-scheme:\s*dark[^{]*\{/g)) { let d = 1, i = m.index + m[0].length; while (i < text.length && d) { const c = text[i++]; if (c === '{') d++; else if (c === '}') d--; } r.push([m.index, i]); } return r; };
for (const x of styles) {
  const dr = darkRanges(x.text);
  for (const b of x.text.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (!/:root|html|body|\[data-theme|\.dark|@theme|@media/i.test(b[1])) continue;
    const isDark = /\.dark\b|data-theme=["']?dark/.test(b[1]) || dr.some(([s0, e0]) => b.index > s0 && b.index < e0);
    for (const d of b[2].matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) { tokens.push([d[1], d[2].trim().slice(0, 40), L(x, b.index)]); declared.add(d[1]); if (isDark) darkSet.add(d[1]); }
  }
}
// exact counts per family, e.g. --color-status-* : 40 (28 without a dark value)
const groupOf = (t) => '--' + t.slice(2).split('-').slice(0, 2).join('-') + '-*';
const groups = new Map(); for (const t of declared) { const g = groupOf(t); const e = groups.get(g) || { n: 0, light: 0 }; e.n++; if (!darkSet.has(t)) e.light++; groups.set(g, e); }
const varUse = new Map();
for (const x of codeAndCss) for (const m of x.text.matchAll(/var\(\s*(--[\w-]+)/g)) count(varUse, m[1]);
const twVarUse = new Set(); for (const x of src) for (const m of x.text.matchAll(/\(--([\w-]+)\)/g)) twVarUse.add('--' + m[1]);
const deadTokens = [...declared].filter((t) => !varUse.has(t) && !twVarUse.has(t) && !codeAndCss.some((x) => x.text.includes(`theme(${t}`)));
const undeclared = [...varUse.keys()].filter((t) => !declared.has(t) && !/^--(tw|radix|framer)/.test(t));
const darkMode = [/prefers-color-scheme:\s*dark/, /data-theme/, /\.dark\b|dark:/].map((r, i) => (styles.concat(src).some((x) => r.test(x.text)) ? ['prefers-color-scheme', 'data-theme', '.dark/dark:'][i] : null)).filter(Boolean);
const designDoc = files.filter((x) => /(?:^|\/)(?:DESIGN\.md|tokens?\.json|theme\.[jt]s)$/i.test(x.rel)).map((x) => x.rel);

// ---- d. palette ----------------------------------------------------------------------
const lit = new Map(); const litFiles = new Map(); const fam = new Map(); const twUse = new Map(); const perFile = new Map();
const addLit = (val, x, kind) => { const c = parseColor(val); if (!c || c.a === 0) return; const hex = toHex(c) + (c.a < 1 ? `@${c.a.toFixed(2)}` : ''); count(lit, hex); const fl = litFiles.get(hex) || new Map(); count(fl, x.rel); litFiles.set(hex, fl); count(fam, hueFamily(c)); count(perFile, x.rel); };
const twRe = new RegExp(`(?<![\\w-])(?:[\\w-]+:)*(?:bg|text|border|ring|from|via|to|fill|stroke|divide|outline|accent|decoration|shadow|placeholder|caret)-(${tw.join('|')})-(?:50|100|200|300|400|500|600|700|800|900|950)\\b`, 'g');
for (const x of codeAndCss) {
  if (/^(?:tailwind\.config|postcss)/.test(path.basename(x.rel))) continue;
  const isTokenDecl = (idx) => { const ls = x.text.lastIndexOf('\n', idx) + 1; return /^\s*--[\w-]+\s*:/.test(x.text.slice(ls, idx + 1)) || /^\s*--[\w-]+\s*:/.test(x.text.slice(ls, x.text.indexOf('\n', idx))); };
  for (const m of x.text.matchAll(/#[0-9a-fA-F]{8}\b|#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3,4}\b/g)) { if (!isTokenDecl(m.index) && !/&#/.test(x.text.slice(Math.max(0, m.index - 1), m.index))) addLit(m[0], x); }
  for (const m of x.text.matchAll(/\b(?:rgba?|hsla?)\([^)]*\)/g)) if (!isTokenDecl(m.index)) addLit(m[0], x);
  if (!/\.css$|\.scss$/.test(x.rel)) for (const m of x.text.matchAll(twRe)) { const f = m[1]; count(twUse, f); count(fam, twFamily(f)); count(perFile, x.rel); }
}
const tokenColours = tokens.map(([n, v]) => [n, parseColor(v)]).filter(([, c]) => c);
const near = [];
for (const [hex, n] of [...lit].sort((a, b) => b[1] - a[1]).slice(0, 60)) { const c = parseColor(hex.split('@')[0]); const t = tokenColours.find(([, tc]) => Math.max(Math.abs(tc.r - c.r), Math.abs(tc.g - c.g), Math.abs(tc.b - c.b)) <= 12); if (t) near.push([hex, n, t[0]]); }
const totalCol = [...fam.values()].reduce((a, b) => a + b, 0) || 1;
const nonNeutral = [...fam].filter(([k]) => k !== 'neutral').sort((a, b) => b[1] - a[1]);
const isCol = (t) => parseColor(t[1]);
const brandTok = tokens.find((t) => /brand/i.test(t[0]) && /primary|main|base|accent|^--brand-?(color)?$|^--color-brand$/i.test(t[0]) && !/text|ink|bg|surface|line|border/i.test(t[0]) && isCol(t)) || tokens.find((t) => /brand|accent|primary/i.test(t[0]) && !/text|ink|bg|surface|line|border|foreground/i.test(t[0]) && isCol(t));
const brandFam = brandTok ? hueFamily(parseColor(brandTok[1])) : null;
const tokenUses = [...varUse.values()].reduce((a, b) => a + b, 0);
const litTotal = [...lit.values()].reduce((a, b) => a + b, 0) + [...twUse.values()].reduce((a, b) => a + b, 0);
const significant = nonNeutral.filter(([, n]) => n / totalCol >= 0.02);
if (significant.length > 3) flags.push(`PALETTE SPRAWL: ${significant.length} non-neutral hue families each used by >=2% of colours (${significant.map(([k]) => k).join(', ')}).`);
if (brandFam) { const off = significant.filter(([k]) => k !== brandFam && !['red', 'amber', 'orange', 'yellow'].includes(k)); if (off.length) flags.push(`OFF-BRAND: brand token ${brandTok[0]} is ${brandFam}, but code also uses ${off.map(([k, n]) => `${k} (${n})`).join(', ')}.`); }
if (litTotal && tokenUses / (tokenUses + litTotal) < 0.4) flags.push(`LOW TOKEN USE: ${Math.round((tokenUses / (tokenUses + litTotal)) * 100)}% of colour uses go through tokens (${tokenUses} var() vs ${litTotal} raw literals/palette classes).`);
const twByComp = new Map(); for (const x of src) { const n = (x.text.match(twRe) || []).length; if (n) twByComp.set(x.rel, [n, new Set([...x.text.matchAll(twRe)].map((m) => twFamily(m[1])))]); }
const offFiles = [...twByComp].filter(([, [, s]]) => [...s].some((k) => k !== 'neutral')).sort((a, b) => b[1][0] - a[1][0]);

// ---- e. type -------------------------------------------------------------------------
const fonts = new Map(); const sizes = new Map(); const weights = new Map();
for (const x of codeAndCss) {
  for (const m of x.text.matchAll(/font-family\s*:\s*([^;}\n]+)/g)) count(fonts, m[1].trim().split(',')[0].replace(/['"]/g, '').trim());
  for (const m of x.text.matchAll(/fonts\.googleapis\.com\/css2?\?family=([^&"'\s]+)/g)) count(fonts, decodeURIComponent(m[1]).split(':')[0].replace(/\+/g, ' ') + ' (google)');
  for (const m of x.text.matchAll(/font-size\s*:\s*([\d.]+(?:px|rem|em))/g)) count(sizes, m[1]);
  for (const m of x.text.matchAll(/(?<![\w-])text-(xs|sm|base|lg|xl|[2-9]xl|\[[\d.]+(?:px|rem)\])(?![\w-])/g)) count(sizes, 'tw:' + m[1]);
  for (const m of x.text.matchAll(/font-weight\s*:\s*(\d{3})|(?<![\w-])font-(thin|light|normal|medium|semibold|bold|extrabold|black)(?![\w-])/g)) count(weights, m[1] || m[2]);
}
if (sizes.size > 12) flags.push(`TYPE SCALE: ${sizes.size} distinct font sizes (aim for <= 8-10).`);
const tinyText = []; for (const x of src) for (const m of x.text.matchAll(/text-\[(\d+(?:\.\d+)?)px\]/g)) if (parseFloat(m[1]) < 12) tinyText.push(L(x, m.index) + ` (${m[1]}px)`);
if (tinyText.length) flags.push(`TINY TEXT: ${tinyText.length} uses of text under 12px (e.g. ${tinyText[0]}).`);

// ---- f. shape/spacing ----------------------------------------------------------------
const radii = new Map(); const arbSpacing = new Map(); let shadowLit = 0;
for (const x of codeAndCss) {
  for (const m of x.text.matchAll(/border-radius\s*:\s*([\d.]+(?:px|rem|%))/g)) count(radii, m[1]);
  for (const m of x.text.matchAll(/(?<![\w-])rounded(?:-[a-z]{1,2})?(?:-(none|sm|md|lg|xl|2xl|3xl|full|\[[^\]]+\]))?(?![\w-])/g)) count(radii, 'tw:rounded' + (m[1] ? '-' + m[1] : ''));
  for (const m of x.text.matchAll(/(?<![\w-])(?:p|m|gap|space-[xy]|w|h|top|left|right|bottom)[xytblr]?-\[(\d+(?:\.\d+)?px)\]/g)) count(arbSpacing, m[1]);
  shadowLit += (x.text.match(/box-shadow\s*:/g) || []).length;
}
if (radii.size > 7) flags.push(`SHAPE: ${radii.size} distinct corner radii (aim for 3-4).`);

// ---- g. motion -----------------------------------------------------------------------
let anim = 0, transAll = 0, reduced = 0;
for (const x of codeAndCss) { anim += (x.text.match(/@keyframes|animation\s*:|transition\s*:|animate-|transition-/g) || []).length; transAll += (x.text.match(/transition\s*:\s*all\b|(?<![\w-])transition-all\b/g) || []).length; reduced += (x.text.match(/prefers-reduced-motion|motion-reduce:|useReducedMotion/g) || []).length; }
if (anim > 5 && !reduced) flags.push('MOTION: animations exist but no prefers-reduced-motion handling found.');
if (transAll) flags.push(`MOTION: ${transAll} uses of "transition: all" / transition-all (animate named properties instead).`);

// ---- h. i18n -------------------------------------------------------------------------
const scripts = { Bengali: /[ঀ-৿]/g, Arabic: /[؀-ۿ]/g, Devanagari: /[ऀ-ॿ]/g, CJK: /[一-鿿]/g };
const scriptCount = {}; for (const x of src.concat(files.filter((y) => /\.json$/.test(y.rel) && /(?:locale|i18n|lang|translation)/i.test(y.rel)))) for (const [k, re] of Object.entries(scripts)) { const n = (x.text.match(re) || []).length; if (n) scriptCount[k] = (scriptCount[k] || 0) + n; }
const physical = src.reduce((n, x) => n + (x.text.match(/(?<![\w-])(?:ml|mr|pl|pr|left|right)-\d|text-(?:left|right)\b/g) || []).length, 0);
const logical = src.reduce((n, x) => n + (x.text.match(/(?<![\w-])(?:ms|me|ps|pe|start|end)-\d|text-(?:start|end)\b/g) || []).length, 0);
const localeDirs = files.filter((x) => /(?:^|\/)(?:locales?|i18n|lang|translations?|messages)\//i.test(x.rel)).map((x) => x.rel).slice(0, 8);
const noWrapScripts = Object.keys(scriptCount).length ? src.reduce((n, x) => n + (x.text.match(/\btruncate\b|whitespace-nowrap|text-ellipsis/g) || []).length, 0) : 0;

// ---- i. a11y smells ------------------------------------------------------------------
const smells = { 'img without alt': [], 'icon-only button without aria-label (rough)': [], 'onClick on div/span without role': [], 'outline removed without replacement': [], 'positive tabIndex': [], 'target=_blank without rel': [], 'zoom disabled': [] };
for (const x of src) {
  for (const m of x.text.matchAll(/<img\b(?![^>]*\balt=)[^>]*>/g)) smells['img without alt'].push(L(x, m.index));
  for (const m of x.text.matchAll(/<button\b(?![^>]*aria-label)(?![^>]*title=)[^>]*>\s*<(?:svg|[A-Z]\w*Icon|Icon|i\b)[^>]*\/?>\s*(?:<\/\w+>)?\s*<\/button>/g)) smells['icon-only button without aria-label (rough)'].push(L(x, m.index));
  for (const m of x.text.matchAll(/<(?:div|span)\b[^>]*\bonClick=[^>]*>/g)) if (!/role=|tabIndex/.test(m[0])) smells['onClick on div/span without role'].push(L(x, m.index));
  if (/outline-none|outline:\s*none/.test(x.text) && !/focus-visible|focus:ring|focus:outline|focus-within:ring|:focus-visible/.test(x.text)) smells['outline removed without replacement'].push(x.rel);
  for (const m of x.text.matchAll(/tabIndex=\{?["']?[1-9]/g)) smells['positive tabIndex'].push(L(x, m.index));
  for (const m of x.text.matchAll(/target=["']_blank["'](?![^>]*rel=)/g)) smells['target=_blank without rel'].push(L(x, m.index));
  for (const m of x.text.matchAll(/user-scalable=no|maximum-scale=1(?:\.0)?\b/g)) smells['zoom disabled'].push(L(x, m.index));
}
const noLang = files.filter((x) => /(?:^|\/)index\.html$/.test(x.rel) && /<html\b(?![^>]*\blang=)/.test(x.text)).map((x) => x.rel);
if (noLang.length) smells['html without lang'] = noLang;
for (const [k, v] of Object.entries(smells)) if (v.length) flags.push(`A11Y: ${k}: ${v.length} (e.g. ${v[0]})`);

// ---- report --------------------------------------------------------------------------
const top = (m, n = 10) => [...m].sort((a, b) => b[1] - a[1]).slice(0, n);
let md = `# UI inventory: ${path.basename(repo)} (${new Date().toISOString().slice(0, 10)})\n\n> Static scan. Heuristics only: confirm each lead by looking at the rendered screen. Nothing here was SEEN.\n\n`;
md += `## Top things to look at first\n\n${flags.length ? flags.map((f, i) => `${i + 1}. ${f}`).join('\n') : '_no automatic flags_'}\n\n`;
md += `## Screens\n\n- router routes: ${cap(routes.map((r) => `\`${r[1]}\` (${r[2]})`), 20).join(', ') || 'none found'}\n- state-based screens (heuristic, no router): ${cap([...stateScreens].map(([k, w]) => `\`${k}\` (${w})`), 25).join(', ') || 'none found'}\n- static html pages: ${htmlPages.join(', ') || 'none'}\n- component files: ${comps.length}; largest:\n${mdTable(['file', 'lines'], comps.slice(0, 12))}\n`;
md += `## Design tokens\n\n- declared custom properties: ${declared.size}; used via var(): ${[...declared].filter((t) => varUse.has(t)).length}; DESIGN.md/token files: ${designDoc.join(', ') || 'none'}; dark mode: ${darkMode.join(', ') || 'none found'}\n- token families (exact counts; "no dark" = declared but never redefined for dark): ${[...groups].sort((p, q) => q[1].n - p[1].n).slice(0, 10).map(([g, e]) => `\`${g}\` ${e.n}${darkMode.length ? ` (${e.light} no dark)` : ''}`).join(', ') || 'none'}\n- dead tokens (declared, never used): ${deadTokens.length}${deadTokens.length ? ' e.g. ' + cap(deadTokens, 8).join(', ') : ''}\n- var(--x) used but never declared: ${undeclared.length}${undeclared.length ? ' e.g. ' + cap(undeclared, 8).join(', ') : ''}\n\n`;
md += `## Palette report\n\n- brand token: ${brandTok ? `${brandTok[0]} = ${brandTok[1]} (family: ${brandFam})` : 'none detected'}\n- colour uses by hue family:\n${mdTable(['family', 'uses', '%'], [...fam].sort((a, b) => b[1] - a[1]).map(([k, n]) => [k, n, Math.round((n / totalCol) * 100) + '%']))}\n- Tailwind palette families used: ${top(twUse, 12).map(([k, n]) => `${k} ${n}`).join(', ') || 'none'}\n- token vs raw: ${tokenUses} var() uses vs ${litTotal} raw literals / palette classes\n\n**Most used raw colours**\n\n${mdTable(['value', 'uses', 'most used in'], top(lit, 15).map(([h, n]) => [h, n, top(litFiles.get(h), 2).map(([f, c]) => `${f} (${c})`).join(', ')]))}\n`;
if (near.length) md += `**Raw colours that match an existing token (replace with var())**\n\n${mdTable(['value', 'uses', 'token'], near.slice(0, 15))}\n`;
if (offFiles.length) md += `**Files using raw Tailwind palette classes (bypass the brand tokens; shades drift from ${brandTok ? brandTok[0] : 'the brand'}; check these first)**\n\n${mdTable(['file', 'palette-class uses', 'families'], offFiles.slice(0, 15).map(([f, [n, s]]) => [f, n, [...s].join(', ')]))}\n`;
md += `**Files with the most raw colour literals**\n\n${mdTable(['file', 'uses'], top(perFile, 10))}\n`;
md += `## Typography\n\n- fonts: ${top(fonts, 8).map(([k, n]) => `${k} (${n})`).join(', ') || 'none found'}\n- distinct font sizes: ${sizes.size}; most used: ${top(sizes, 8).map(([k, n]) => `${k} ${n}`).join(', ')}\n- weights: ${top(weights, 6).map(([k, n]) => `${k} ${n}`).join(', ')}\n\n`;
md += `## Shape and spacing\n\n- corner radii (${radii.size} distinct): ${top(radii, 10).map(([k, n]) => `${k} ${n}`).join(', ') || '-'}\n- literal box-shadow declarations: ${shadowLit}\n- arbitrary pixel spacing values: ${arbSpacing.size} distinct; top: ${top(arbSpacing, 8).map(([k, n]) => `${k} ${n}`).join(', ') || '-'}\n\n`;
md += `## Motion\n\n- animation/transition declarations: ${anim}; reduced-motion handling: ${reduced}; transition-all: ${transAll}\n\n`;
md += `## i18n and scripts\n\n- locale files: ${localeDirs.join(', ') || 'none found'}\n- script characters in source: ${Object.entries(scriptCount).map(([k, n]) => `${k} ${n}`).join(', ') || 'Latin only'}\n- physical vs logical direction utilities: ${physical} vs ${logical}${noWrapScripts ? `\n- truncate/nowrap uses in an app with non-Latin text: ${noWrapScripts} (check long strings in each script for clipping)` : ''}\n\n`;
md += `## Static accessibility smells\n\n${Object.entries(smells).map(([k, v]) => `- ${k}: ${v.length}${v.length ? ' (' + cap(v, 3).join(', ') + ')' : ''}`).join('\n')}\n`;
json.flags = flags; json.palette = { brand: brandTok, families: Object.fromEntries(fam), twFamilies: Object.fromEntries(twUse), tokenUses, rawUses: litTotal };
json.tokens = { families: Object.fromEntries(groups), withDark: [...darkSet], declared: [...declared], dead: deadTokens, undeclared }; json.type = { fonts: Object.fromEntries(fonts), sizes: sizes.size }; json.shape = { radii: Object.fromEntries(radii) };
writeOut(out, 'ui-inventory.md', md); writeOut(out, 'ui-inventory.json', JSON.stringify(json, null, 2));
console.log(md);
console.error(`\nWrote ${posix(path.join(out, 'ui-inventory.md'))}`);
