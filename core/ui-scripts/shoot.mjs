#!/usr/bin/env node
// shoot.mjs - screenshot matrix + browser gates (console errors, failed requests, overflow, tap targets,
// keyboard focus, axe, vitals). Needs Playwright (optional dependency). Exit 1 if a hard gate fails.
//   node shoot.mjs --base http://localhost:3000 --routes "/,/a" [--out dir] [--widths 375,768,1440]
//        [--schemes light,dark] [--storage state.json] [--actions actions.json] [--offline] [--reduced-motion]
//        [--wait-ms 800] [--no-axe]
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { parseArgs, writeOut, ensureDir, posix } from './lib/common.mjs';

const args = parseArgs(process.argv.slice(2));
if (args.help || !args.base) {
  console.log('Usage: node shoot.mjs --base <url> --routes "/,/x" [--out dir] [--widths 375,768,1440] [--schemes light,dark]\n       [--storage state.json] [--actions actions.json] [--offline] [--reduced-motion] [--wait-ms 800] [--no-axe] [--ignore host,text]\nactions.json: [{"name":"empty","route":"/x","width":375,"scheme":"light","steps":[{"click":"text=Add"},{"fill":["#name","Test"]},{"press":"Enter"},{"wait":500}]}]');
  process.exit(args.help ? 0 : 1);
}
const out = path.resolve(args.out || path.join('.audit', 'ui'));
const base = String(args.base).replace(/\/$/, '');
const widths = String(args.widths || '375,768,1440').split(',').map(Number);
const schemes = String(args.schemes || 'light,dark').split(',');
const routes = String(args.routes || '/').split(',').map((s) => s.trim()).filter(Boolean);
const waitMs = Number(args['wait-ms'] || 800);
// --ignore "fonts.googleapis.com,analytics": skip console/network noise whose text matches (e.g. no network in a sandbox)
const ignore = String(args.ignore && args.ignore !== true ? args.ignore : '').split(',').map((s) => s.trim()).filter(Boolean);
const ignored = (t) => ignore.some((i) => t.includes(i));

// ---- locate Playwright (and axe-core) ----------------------------------------------------
function locate(pkg) {
  const roots = [import.meta.url, pathToFileURL(path.join(process.cwd(), 'noop.js')).href];
  for (const r of roots) { try { return createRequire(r).resolve(pkg); } catch { /* next */ } }
  for (const np of (process.env.NODE_PATH || '').split(path.delimiter).filter(Boolean)) { try { return createRequire(path.join(np, 'x.js')).resolve(pkg); } catch { /* next */ } }
  try { const g = execFileSync('npm', ['root', '-g'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], shell: process.platform === 'win32' }).trim(); return createRequire(path.join(g, 'x.js')).resolve(pkg); } catch { return null; }
}
const pwPath = locate('playwright') || locate('playwright-core');
if (!pwPath) {
  console.error('Playwright not found.\n  Install: npm i -D playwright && npx playwright install chromium\n  Or run ui-inventory.mjs only (code-only mode: mark every finding NOT SEEN).');
  process.exit(2);
}
const { chromium } = createRequire(import.meta.url)(pwPath);
const axePath = args['no-axe'] ? null : locate('axe-core/axe.min.js');
const axeSrc = axePath ? fs.readFileSync(axePath, 'utf8') : null;

const slug = (s) => (s.replace(/^\/+/, '').replace(/[^\w]+/g, '-').replace(/^-|-$/g, '') || 'home').slice(0, 50);

// Runs inside the page: returns layout/a11y facts.
function pageFacts() {
  const vis = (el) => { const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none'; };
  const sel = (el) => el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.') : '');
  const W = document.documentElement.clientWidth;
  const hasOverflow = document.documentElement.scrollWidth > window.innerWidth + 1;
  const overflowEls = !hasOverflow ? [] : [...document.querySelectorAll('body *')].filter((e) => vis(e) && e.getBoundingClientRect().right > W + 1).slice(0, 5).map((e) => `${sel(e)} right=${Math.round(e.getBoundingClientRect().right)}`);
  const taps = [...document.querySelectorAll('a[href],button,input:not([type=hidden]),select,textarea,[role=button],[onclick]')].filter(vis).filter((e) => { const r = e.getBoundingClientRect(); return r.width > 2 && r.height > 2 && (r.width < 44 || r.height < 44); });
  const tiny = [...document.querySelectorAll('body *')].filter((e) => e.childNodes.length && [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) && vis(e) && parseFloat(getComputedStyle(e).fontSize) < 12).length;
  return {
    scrollWidth: document.documentElement.scrollWidth, innerWidth: window.innerWidth, overflow: document.documentElement.scrollWidth > window.innerWidth + 1, overflowEls,
    smallTaps: taps.length, smallTapSamples: taps.slice(0, 5).map((e) => `${sel(e)} ${Math.round(e.getBoundingClientRect().width)}x${Math.round(e.getBoundingClientRect().height)}`),
    imgNoAlt: [...document.querySelectorAll('img:not([alt])')].length, tinyText: tiny, title: document.title, lang: document.documentElement.lang || '',
  };
}

async function collect(page, label, file) {
  const facts = await page.evaluate(pageFacts);
  const vitals = await page.evaluate(() => new Promise((res) => { let lcp = 0, cls = 0; try { new PerformanceObserver((l) => { for (const e of l.getEntries()) lcp = e.startTime; }).observe({ type: 'largest-contentful-paint', buffered: true }); new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) cls += e.value; }).observe({ type: 'layout-shift', buffered: true }); } catch { /* unsupported */ } setTimeout(() => res({ lcp: Math.round(lcp), cls: +cls.toFixed(3) }), 200); }));
  // keyboard trace
  const focus = [];
  await page.evaluate(() => document.activeElement && document.activeElement.blur());
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press('Tab');
    focus.push(await page.evaluate(() => { const e = document.activeElement; if (!e || e === document.body) return null; const cs = getComputedStyle(e); return { tag: e.tagName.toLowerCase(), text: (e.getAttribute('aria-label') || e.textContent || e.getAttribute('placeholder') || '').trim().slice(0, 30), visible: (cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0) || cs.boxShadow !== 'none' }; }));
  }
  const stops = focus.filter(Boolean); const noFocus = stops.filter((s) => !s.visible).length;
  let axe = null;
  if (axeSrc) { try { await page.evaluate(axeSrc); axe = await page.evaluate(async () => { const r = await window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'] } }); return r.violations.map((v) => ({ id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.length, targets: v.nodes.slice(0, 3).map((n) => n.target.join(' ')) })); }); } catch (e) { axe = [{ id: 'axe-failed', impact: 'minor', help: String(e.message).slice(0, 80), nodes: 0, targets: [] }]; } }
  await page.screenshot({ path: file, fullPage: true });
  return { label, shot: posix(path.relative(process.cwd(), file)), ...facts, vitals, focusStops: stops.length, noFocus, axe };
}

async function run() {
  let browser;
  try { browser = await chromium.launch(); } catch (e) { console.error(`Could not start Chromium: ${String(e.message).split('\n')[0]}\n  Run: npx playwright install chromium`); process.exit(2); }
  ensureDir(path.join(out, 'shots'));
  const results = [];
  const jobs = [];
  for (const r of routes) for (const w of widths) for (const s of schemes) jobs.push({ name: slug(r), route: r, width: w, scheme: s, steps: null });
  if (args.actions) { let acts = []; try { acts = JSON.parse(fs.readFileSync(args.actions, 'utf8')); } catch (e) { console.error(`Cannot read --actions: ${e.message}`); process.exit(2); } for (const a of acts) jobs.push({ name: slug(a.name || a.route), route: a.route || '/', width: a.width || 375, scheme: a.scheme || 'light', steps: a.steps || [] }); }

  for (const j of jobs) {
    const label = `${j.name} @${j.width} ${j.scheme}${j.steps ? ' (state)' : ''}`;
    const ctx = await browser.newContext({ viewport: { width: j.width, height: j.width < 600 ? 800 : 900 }, colorScheme: j.scheme, reducedMotion: args['reduced-motion'] ? 'reduce' : 'no-preference', storageState: args.storage && args.storage !== true ? args.storage : undefined, offline: false });
    const page = await ctx.newPage(); const consoleErr = [], consoleWarn = [], failed = [], http = [], pageErr = [];
    page.on('console', (m) => { const t = m.type(); if (t === 'error') { const loc = m.location().url || ''; if (!ignored(m.text()) && !ignored(loc)) consoleErr.push(m.text().slice(0, 160)); } else if (t === 'warning') consoleWarn.push(m.text().slice(0, 160)); });
    page.on('pageerror', (e) => pageErr.push(String(e.message).slice(0, 160)));
    page.on('requestfailed', (r) => !ignored(r.url()) && failed.push(`${r.method()} ${r.url().slice(0, 100)} ${r.failure()?.errorText || ''}`));
    page.on('response', (r) => { if (r.status() >= 400 && !ignored(r.url())) http.push(`${r.status()} ${r.url().slice(0, 100)}`); });
    try {
      await page.goto(base + j.route, { waitUntil: 'load', timeout: 30000 }); await page.waitForTimeout(waitMs);
      if (args.offline) await ctx.setOffline(true);
      for (const st of j.steps || []) {
        if (st.click) await page.click(st.click, { timeout: 8000 });
        else if (st.fill) await page.fill(st.fill[0], st.fill[1], { timeout: 8000 });
        else if (st.press) await page.keyboard.press(st.press);
        else if (st.goto) await page.goto(base + st.goto, { waitUntil: 'load' });
        else if (st.wait) await page.waitForTimeout(st.wait);
        else throw new Error(`unknown step ${JSON.stringify(st)} (use click, fill, press, goto, wait)`);
      }
      const rec = await collect(page, label, path.join(out, 'shots', `${j.name}__${j.width}__${j.scheme}.png`));
      Object.assign(rec, { consoleErrors: consoleErr, consoleWarnings: consoleWarn.length, pageErrors: pageErr, failedRequests: failed, httpErrors: http });
      results.push(rec);
    } catch (e) { results.push({ label, error: String(e.message).split('\n')[0] }); }
    await ctx.close();
  }
  await browser.close();

  // gates
  const ok = results.filter((r) => !r.error);
  const gate = (name, test) => { const bad = ok.filter(test).map((r) => r.label); return { name, pass: !bad.length && !results.some((r) => r.error), bad }; };
  const gates = [
    gate('console errors = 0', (r) => r.consoleErrors.length || r.pageErrors.length),
    gate('no HTTP 5xx / failed requests', (r) => r.httpErrors.some((h) => h.startsWith('5')) || r.failedRequests.length),
    gate('no horizontal overflow', (r) => r.overflow),
    gate('axe critical = 0', (r) => (r.axe || []).some((v) => v.impact === 'critical')),
    gate('axe serious = 0', (r) => (r.axe || []).some((v) => v.impact === 'serious')),
  ];
  let md = `# UI gates (${new Date().toISOString().slice(0, 16)})\n\nBase: ${base}. Open every screenshot in the table before judging the design. axe: ${axeSrc ? 'on' : 'NOT RUN (axe-core not installed: npm i -D axe-core)'}.\n\n## Hard gates\n\n${gates.map((g) => `- ${g.pass ? 'PASS' : 'FAIL'}  ${g.name}${g.bad.length ? '  <- ' + g.bad.slice(0, 6).join('; ') : ''}`).join('\n')}\n\n## Matrix\n\n| view | console err | failed/4xx+ | overflow | small taps | no-focus stops | axe c/s/o | LCP ms | CLS | screenshot |\n|---|---|---|---|---|---|---|---|---|---|\n`;
  for (const r of results) {
    if (r.error) { md += `| ${r.label} | ERROR: ${r.error} |||||||||\n`; continue; }
    const a = r.axe ? ['critical', 'serious'].map((k) => r.axe.filter((v) => v.impact === k).length).concat(r.axe.length).join('/') : 'n/a';
    md += `| ${r.label} | ${r.consoleErrors.length + r.pageErrors.length} | ${r.failedRequests.length + r.httpErrors.length} | ${r.overflow ? 'YES ' + r.overflowEls[0] : 'no'} | ${r.smallTaps} | ${r.noFocus}/${r.focusStops} | ${a} | ${r.vitals.lcp} | ${r.vitals.cls} | ${r.shot} |\n`;
  }
  md += `\n## Details\n\n`;
  for (const r of results.filter((x) => !x.error)) {
    const lines = [...r.consoleErrors.map((t) => `console error: ${t}`), ...r.pageErrors.map((t) => `page error: ${t}`), ...r.httpErrors.slice(0, 5).map((t) => `http: ${t}`), ...r.failedRequests.slice(0, 5).map((t) => `failed: ${t}`), ...r.overflowEls.map((t) => `overflow: ${t}`), ...r.smallTapSamples.map((t) => `small tap: ${t}`), ...(r.axe || []).slice(0, 6).map((v) => `axe ${v.impact} ${v.id} x${v.nodes}: ${v.help} (${v.targets[0] || ''})`), ...(r.imgNoAlt ? [`${r.imgNoAlt} img without alt`] : []), ...(r.tinyText ? [`${r.tinyText} text nodes under 12px`] : []), ...(!r.lang ? ['html has no lang attribute'] : [])];
    if (lines.length) md += `**${r.label}**\n${lines.map((l) => `- ${l}`).join('\n')}\n\n`;
  }
  writeOut(out, 'ui-gates.json', JSON.stringify({ base, gates, results }, null, 2)); writeOut(out, 'ui-gates.md', md);
  console.log(md);
  process.exit(gates.every((g) => g.pass) ? 0 : 1);
}
run();
