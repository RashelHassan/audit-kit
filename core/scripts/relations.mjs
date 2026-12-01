#!/usr/bin/env node
// relations.mjs - find CANDIDATE links between repos: package refs, HTTP routes vs callers, shared data
// names, shared env vars, copied/drifted files, hosts. Writes relations.candidates.md. Heuristic output.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { parseArgs, walk, readText, findRepos, posix, lineOf, writeOut, cap, mdTable, CODE_EXT, isTest } from './lib/common.mjs';

const args = parseArgs(process.argv.slice(2));
if (args.help || !args._[0]) {
  console.log('Usage: node relations.mjs <root> [--out dir] [--depth 2]\nCandidate links between the repos under <root>. Output: <out>/relations.candidates.md (default out: <root>/.audit)');
  process.exit(args.help ? 0 : 1);
}
const root = path.resolve(args._[0]);
const out = path.resolve(args.out || path.join(root, '.audit'));
const repos = findRepos(root, Number(args.depth || 2));
const name = (r) => path.basename(r);

// ---- load every file once -------------------------------------------------
const data = repos.map((repo) => ({ repo, files: walk(repo).map((f) => ({ f, rel: posix(path.relative(repo, f)), text: readText(f) })).filter((x) => x.text) }));
const loc = (r, x, idx) => `${name(r)}/${x.rel}:${lineOf(x.text, idx)}`;

// ---- HTTP -----------------------------------------------------------------
const norm = (p) => p.split(/[?#]/)[0].replace(/\$\{[^}]*\}|:[A-Za-z_]\w*|\{[^}]*\}|\[[^\]]*\]/g, '*').replace(/\/+$/, '') || '/';
const SERVER_RES = [
  /(?:path|pathname|url\.pathname|req\.path)\s*(?:===|==|\.startsWith\()\s*\(?\s*['"`](\/[^'"`\s]*)['"`]/g,
  /\b(?:app|router|route|server|api)\.(?:get|post|put|patch|delete|all|use)\(\s*['"`](\/[^'"`\s]*)['"`]/g,
  /case\s+['"`](\/api\/[^'"`\s]*)['"`]/g,
  /new URLPattern\(\{\s*pathname:\s*['"`](\/[^'"`]*)['"`]/g,
];
// Client calls: fetch/axios/ky style, api./http./client.<verb>(...), and local wrappers such as post('/api/x', ...)
// or apiPost(...). A bare verb must not follow a dot, so server registrations like app.post('/x') are not clients.
const CLIENT_RE = /(?:\b(?:fetch|axios(?:\.\w+)?|\$fetch|ky(?:\.\w+)?|request|apiFetch|apiPost|apiGet|apiPut|apiPatch|apiDelete|(?:api|http|client|\$http|httpClient)\.(?:get|post|put|patch|delete|request))|(?<![.\w$])(?:get|post|put|patch|del|remove|postJson|getJson|callApi|call)\b)\(\s*(?:`([^`]*)`|'([^']*)'|"([^"]*)")/g;
const servers = []; const clients = [];
for (const { repo, files } of data) for (const x of files) {
  const posixRel = x.rel;
  // file-based routes (Next/Nuxt/SvelteKit style)
  const m = posixRel.match(/^(?:src\/)?(?:app|pages)\/(api\/.*?)(?:\/route|\/index)?\.(?:[jt]sx?)$/);
  if (m) servers.push({ repo, p: norm('/' + m[1]), where: `${name(repo)}/${x.rel}:1`, via: 'file route' });
  if (!CODE_EXT.test(x.rel)) continue;
  for (const re of SERVER_RES) { re.lastIndex = 0; let k; while ((k = re.exec(x.text))) if (k[1].length > 1) servers.push({ repo, p: norm(k[1]), where: loc(repo, x, k.index), via: 'route literal' }); }
  CLIENT_RE.lastIndex = 0; let c;
  while ((c = CLIENT_RE.exec(x.text))) {
    const lit = c[1] ?? c[2] ?? c[3] ?? '';
    const u = lit.match(/^(?:https?:\/\/[^/]+)?(\/[^\s'"`]*)/);
    if (u && u[1].length > 1) clients.push({ repo, p: norm(u[1]), where: loc(repo, x, c.index), raw: lit.slice(0, 60), inTest: isTest(x.rel) });
  }
}
const segMatch = (a, b) => { const A = a.split('/'), B = b.split('/'); return A.length === B.length && A.every((s, i) => s === B[i] || s === '*' || B[i] === '*'); };
const httpRows = []; const orphanClients = new Map(); const selfServed = new Map();
for (const c of clients) {
  const hits = servers.filter((s) => segMatch(s.p, c.p));
  const cross = hits.filter((s) => s.repo !== c.repo);
  const own = hits.filter((x) => x.repo === c.repo);
  if (cross.length && own.length) selfServed.set(c.p, [...new Set(cross.map((x) => name(x.repo)))]); // the caller's own repo serves it: the other copies are duplicates, not providers
  else if (cross.length) { const others = [...new Set(cross.map((x) => name(x.repo)))]; httpRows.push([c.p, `${cross[0].where}${others.length > 1 ? ` (ALSO served by: ${others.slice(1).join(', ')})` : ''}`, c.where]); }
  else if (!hits.length && !c.inTest && /^\/(?:api|v\d|rest|graphql)/.test(c.p)) orphanClients.set(c.p, c.where); // tests call with concrete ids; not a sign of a dead route
}
const serverCounts = repos.map((r) => `${name(r)}: ${new Set(servers.filter((s) => s.repo === r).map((s) => s.p)).size} routes`).join(', ');

// ---- DATA names -------------------------------------------------------------
const DATA_RES = [/\bcollection\(\s*(?:[\w.]+\s*,\s*)?['"`]([A-Za-z][\w-]*)['"`]/g, /\bcollectionGroup\(\s*['"`]([A-Za-z][\w-]*)['"`]/g, /\.from\(\s*['"`]([a-z_][\w]*)['"`]\s*\)/g, /\bdoc\(\s*(?:[\w.]+\s*,\s*)?['"`]([A-Za-z][\w-]*)\//g, /^\s*match\s+\/([A-Za-z][\w-]*)\/\{/gm, /^model\s+([A-Z]\w*)\s*\{/gm, /\bCOLLECTIONS?\.\w+\s*=\s*['"`]([A-Za-z][\w-]*)['"`]/g, /\b(?:collections?|COLLECTIONS?)\s*[:=]\s*\{[^}]*?\b\w+\s*:\s*['"`]([a-z][\w]*_?[\w]*)['"`]/g];
const dataMap = new Map();
for (const { repo, files } of data) for (const x of files) {
  if (!CODE_EXT.test(x.rel) && !/\.rules$/.test(x.rel) && !/\.prisma$/.test(x.rel)) continue;
  for (const re of DATA_RES) { re.lastIndex = 0; let k; while ((k = re.exec(x.text))) { const n = k[1]; if (n.length < 3) continue; const e = dataMap.get(n) || new Map(); if (!e.has(name(repo))) e.set(name(repo), loc(repo, x, k.index)); dataMap.set(n, e); } }
}
const dataShared = [...dataMap].filter(([, v]) => v.size >= 2).sort((a, b) => b[1].size - a[1].size);

// ---- ENV ----------------------------------------------------------------------
const ENV_RE = /(?:process\.env\.|import\.meta\.env\.|\benv\.)([A-Z][A-Z0-9_]{2,})\b/g;
const envMap = new Map();
for (const { repo, files } of data) for (const x of files) { if (!CODE_EXT.test(x.rel)) continue; ENV_RE.lastIndex = 0; let k; while ((k = ENV_RE.exec(x.text))) { const e = envMap.get(k[1]) || new Map(); if (!e.has(name(repo))) e.set(name(repo), loc(repo, x, k.index)); envMap.set(k[1], e); } }
const envShared = [...envMap].filter(([k, v]) => v.size >= 2 && !/^(NODE_ENV|PORT|DEV|PROD|MODE|BASE_URL|SSR)$/.test(k));

// ---- DUP ----------------------------------------------------------------------
const hashes = new Map(); const byBase = new Map();
for (const { repo, files } of data) for (const x of files) {
  if (x.text.length < 200 || /\.(md|json|lock|svg|txt|snap)$/i.test(x.rel) || /(?:^|\/)(?:README|LICENSE|CHANGELOG)/i.test(x.rel)) continue;
  const h = crypto.createHash('sha1').update(x.text.replace(/\r\n/g, '\n')).digest('hex');
  (hashes.get(h) || hashes.set(h, []).get(h)).push({ repo, rel: x.rel, size: x.text.length });
  const b = path.basename(x.rel); (byBase.get(b) || byBase.set(b, []).get(b)).push({ repo, rel: x.rel, size: x.text.length, h });
}
const dupSame = [...hashes.values()].filter((v) => new Set(v.map((e) => e.repo)).size >= 2);
const dupDrift = [];
for (const [b, v] of byBase) { if (b.length < 6 || /^(index|main|app|types|utils|config)\.[a-z]+$/i.test(b)) continue; for (let i = 0; i < v.length; i++) for (let j = i + 1; j < v.length; j++) if (v[i].repo !== v[j].repo && v[i].h !== v[j].h && Math.abs(v[i].size - v[j].size) / Math.max(v[i].size, v[j].size) < 0.3) dupDrift.push([v[i], v[j]]); }

// ---- PKG / HOST ---------------------------------------------------------------
const pkgRows = []; const hostRows = [];
const names = repos.map(name);
for (const { repo, files } of data) for (const x of files) {
  if (path.basename(x.rel) === 'package.json') {
    let j; try { j = JSON.parse(x.text); } catch { continue; }
    for (const [dep, ver] of Object.entries({ ...j.dependencies, ...j.devDependencies })) for (const o of names) if (o !== name(repo) && (dep === o || dep.endsWith('/' + o) || String(ver).includes(o))) pkgRows.push([name(repo), o, `${dep}@${ver}`, `${name(repo)}/${x.rel}`]);
  }
  if (!CODE_EXT.test(x.rel) && !/\.(jsonc?|toml|ya?ml|env\.example)$/.test(x.rel)) continue;
  const H = /https?:\/\/([a-z0-9][a-z0-9.-]*\.(?:workers\.dev|vercel\.app|pages\.dev|web\.app|netlify\.app|firebaseapp\.com|run\.app|com\.bd))\b/gi; let k;
  while ((k = H.exec(x.text))) hostRows.push([k[1], name(repo), `${name(repo)}/${x.rel}:${lineOf(x.text, k.index)}`]);
}
const hostAgg = new Map(); for (const [h, r, w] of hostRows) { const e = hostAgg.get(h) || { repos: new Set(), n: 0, w }; e.repos.add(r); e.n++; hostAgg.set(h, e); }

// ---- EVENT --------------------------------------------------------------------
const EV_RES = [/new BroadcastChannel\(\s*['"`]([^'"`]+)['"`]/g, /\b(?:EventSource|WebSocket)\(\s*['"`]([^'"`]+)['"`]/g];
const evMap = new Map();
for (const { repo, files } of data) for (const x of files) { if (!CODE_EXT.test(x.rel)) continue; for (const re of EV_RES) { re.lastIndex = 0; let k; while ((k = re.exec(x.text))) { const e = evMap.get(k[1]) || new Map(); if (!e.has(name(repo))) e.set(name(repo), loc(repo, x, k.index)); evMap.set(k[1], e); } } }

// ---- report ---------------------------------------------------------------------
let md = `# Relation candidates (generated ${new Date().toISOString().slice(0, 10)})\n\n> UNVERIFIED. Every row is a lead. Open BOTH ends before copying it into relations.md.\n> Repos: ${names.join(', ')}\n\n`;
md += `## HTTP: client call in one repo, matching server route in another\n\n${httpRows.length ? mdTable(['path', 'provider (route)', 'consumer (call)'], cap(httpRows, 60, (k) => `+${k} more`).map((r) => Array.isArray(r) ? r : [r, '', ''])) : '_none found_\n'}\nServer routes seen: ${serverCounts}\n${selfServed.size ? `\nCalls served by the caller's OWN repo, so not cross-repo links. Same route also exists in another repo (vendored/dead copy? check what is deployed): ${[...selfServed].slice(0, 12).map(([p, r]) => `${p} -> ${r.join('/')}`).join('; ')}${selfServed.size > 12 ? ` (+${selfServed.size - 12} more)` : ''}\n` : ''}\n`;
md += `Client calls to internal-looking paths with NO matching server route found (renamed/dead/unfound): ${orphanClients.size}\n${cap([...orphanClients].map(([p, w]) => `- \`${p}\` at ${w}`), 15).join('\n')}\n\n`;
md += `## DATA: names used by 2+ repos (shared database/collection contracts)\n\n${dataShared.length ? mdTable(['name', 'repos and first location'], cap(dataShared, 60).map((e) => Array.isArray(e) ? [e[0], [...e[1]].map(([r, w]) => `${r}: ${w}`).join('<br>')] : [e, ''])) : '_none found_\n'}\n`;
md += `## ENV: variable names used by 2+ repos\n\n${envShared.length ? mdTable(['name', 'repos and first location'], cap(envShared, 40).map((e) => Array.isArray(e) ? [e[0], [...e[1]].map(([r, w]) => `${r}: ${w}`).join('<br>')] : [e, ''])) : '_none found_\n'}\n`;
md += `## DUP: identical files in different repos (copied code: fixes must be applied in every copy)\n\n${dupSame.length ? cap(dupSame.map((v) => `- ${v.map((e) => `${name(e.repo)}/${e.rel}`).join('  =  ')}`), 40).join('\n') : '_none found_'}\n\n`;
md += `## DUP-DRIFT: same file name, similar size, different content (copies that have drifted)\n\n${dupDrift.length ? cap(dupDrift.map(([a, b]) => `- ${name(a.repo)}/${a.rel} (${a.size}b)  vs  ${name(b.repo)}/${b.rel} (${b.size}b)`), 40).join('\n') : '_none found_'}\n\n`;
md += `## PKG: dependency or path reference to a sibling repo\n\n${pkgRows.length ? mdTable(['from', 'to', 'dependency', 'file'], cap(pkgRows, 30)) : '_none found_\n'}\n`;
md += `## HOST: deployed hostnames mentioned in code/config\n\n${hostAgg.size ? mdTable(['host', 'repos', 'count', 'example'], cap([...hostAgg].sort((a, b) => b[1].n - a[1].n).map(([h, e]) => [h, [...e.repos].join(', '), e.n, ''] ), 30)) : '_none found_\n'}\n`;
md += `## EVENT: channel / socket names\n\n${evMap.size ? cap([...evMap].map(([k, v]) => `- \`${k}\`: ${[...v].map(([r, w]) => `${r} ${w}`).join('; ')}`), 20).join('\n') : '_none found_'}\n\n`;
md += `## How to verify\n\nFor each row you keep: open the provider and the consumer, confirm they really talk to each other, write the contract (request, response, errors) and the drift risk into \`relations.md\` as REL-###. Rows you cannot confirm: drop them.\n`;
writeOut(out, 'relations.candidates.md', md);
console.log(md);
console.error(`\nWrote ${posix(path.join(out, 'relations.candidates.md'))}`);
