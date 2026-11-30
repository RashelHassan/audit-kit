#!/usr/bin/env node
// scan.mjs - inventory every repo under <root>: stack, entry points, config, env vars, data stores,
// third parties, tests, hotspots. Writes inventory.md + inventory.json. Heuristics: verify before relying.
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs, walk, readText, findRepos, git, posix, shown, lineOf, writeOut, cap, mdTable, isTest } from './lib/common.mjs';

const args = parseArgs(process.argv.slice(2));
if (args.help || !args._[0]) {
  console.log('Usage: node scan.mjs <root> [--out dir] [--depth 2]\nInventories every git repo under <root> (or <root> itself). Output: <out>/inventory.md and inventory.json (default out: <root>/.audit)');
  process.exit(args.help ? 0 : 1);
}
const root = path.resolve(args._[0]);
const out = path.resolve(args.out || path.join(root, '.audit'));
const repos = findRepos(root, Number(args.depth || 2));

const FRAMEWORKS = { react: 'react', vue: 'vue', svelte: 'svelte', next: 'next', nuxt: 'nuxt', astro: 'astro', vite: 'vite', express: 'express', hono: 'hono', fastify: 'fastify', koa: 'koa', 'itty-router': 'itty-router', tailwindcss: 'tailwind', typescript: 'typescript', flask: 'flask', django: 'django', fastapi: 'fastapi', 'react-native': 'react-native', expo: 'expo', electron: 'electron', wrangler: 'cloudflare-wrangler', vitest: 'vitest', jest: 'jest', '@playwright/test': 'playwright', playwright: 'playwright', cypress: 'cypress', mocha: 'mocha' };
const DATASTORES = { firebase: 'firebase', 'firebase-admin': 'firebase-admin', '@firebase/firestore': 'firestore', supabase: 'supabase', '@supabase/supabase-js': 'supabase', prisma: 'prisma', '@prisma/client': 'prisma', mongoose: 'mongoose', mongodb: 'mongodb', 'better-sqlite3': 'sqlite', sqlite3: 'sqlite', pg: 'postgres', mysql2: 'mysql', redis: 'redis', ioredis: 'redis', dexie: 'indexeddb(dexie)', idb: 'indexeddb', '@upstash/redis': 'upstash-redis' };
const THIRD = { resend: 'resend (email)', sendgrid: 'sendgrid', '@sendgrid/mail': 'sendgrid', nodemailer: 'smtp (nodemailer)', stripe: 'stripe', twilio: 'twilio', openai: 'openai', '@anthropic-ai/sdk': 'anthropic', '@google/genai': 'google-genai', '@google/generative-ai': 'google-genai', openrouter: 'openrouter', '@sentry/browser': 'sentry', '@sentry/node': 'sentry', 'posthog-js': 'posthog', 'firebase-admin': 'firebase-admin', bkash: 'bkash', sslcommerz: 'sslcommerz' };
const ENV_RES = [/process\.env\.([A-Z][A-Z0-9_]{2,})/g, /import\.meta\.env\.([A-Z][A-Z0-9_]{2,})/g, /\benv\.([A-Z][A-Z0-9_]{2,})\b/g, /os\.environ(?:\.get)?\(?\[?['"]([A-Z][A-Z0-9_]{2,})['"]/g, /os\.getenv\(['"]([A-Z][A-Z0-9_]{2,})['"]/g];
const SRC_EXT = /\.(?:[cm]?[jt]sx?|vue|svelte|astro|py|go|rb|php|java|kt|rs|dart)$/i;

function readJson(file) { try { return JSON.parse(readText(file)); } catch { return null; } }
const lines = (t) => (t ? t.split('\n').length : 0);

function scanRepo(repo) {
  const files = walk(repo);
  const rel = (f) => posix(path.relative(repo, f));
  const info = { name: path.basename(repo), path: repo, git: {}, loc: {}, manifests: [], tooling: new Set(), entry: [], config: [], env: {}, datastores: new Set(), thirdParty: new Set(), tests: { files: 0, frameworks: new Set() }, hotspots: [], crons: [] };

  // git facts
  info.git.branch = git(repo, ['rev-parse', '--abbrev-ref', 'HEAD']);
  info.git.head = git(repo, ['rev-parse', '--short', 'HEAD']);
  info.git.lastCommit = git(repo, ['log', '-1', '--format=%cs %s']);
  info.git.commits90d = Number(git(repo, ['rev-list', '--count', '--since=90.days', 'HEAD']) || 0);
  const names = git(repo, ['log', '--name-only', '--since=180.days', '--format=']).split('\n').filter(Boolean);
  const freq = {}; for (const n of names) freq[n] = (freq[n] || 0) + 1;
  info.git.hot = Object.entries(freq).sort((a, b) => b[1] - a[1]).slice(0, 15);

  const fileLines = [];
  for (const f of files) {
    const r = rel(f); const base = path.basename(f); const ext = path.extname(f).toLowerCase() || base;
    const text = readText(f);
    if (!text) continue;
    const n = lines(text);
    info.loc[ext] = (info.loc[ext] || 0) + n;
    if (SRC_EXT.test(f)) {
      fileLines.push([r, n]);
      for (const re of ENV_RES) { re.lastIndex = 0; let m; while ((m = re.exec(text))) { const k = m[1]; (info.env[k] ||= { count: 0, first: `${r}:${lineOf(text, m.index)}` }).count++; } }
    }
    if (isTest(r)) info.tests.files++;
    // manifests
    if (base === 'package.json' && !r.includes('/node_modules/')) {
      const j = readJson(f);
      if (j) {
        const deps = { ...j.dependencies, ...j.devDependencies };
        info.manifests.push({ file: r, name: j.name, version: j.version, scripts: Object.fromEntries(['dev', 'start', 'build', 'test', 'lint', 'typecheck'].filter((k) => j.scripts?.[k]).map((k) => [k, j.scripts[k]])), deps: Object.keys(deps).slice(0, 40), main: j.main || j.module });
        for (const d of Object.keys(deps)) {
          if (FRAMEWORKS[d]) { info.tooling.add(FRAMEWORKS[d]); if (/vitest|jest|playwright|cypress|mocha/.test(d)) info.tests.frameworks.add(FRAMEWORKS[d]); }
          if (DATASTORES[d]) info.datastores.add(DATASTORES[d]);
          if (THIRD[d]) info.thirdParty.add(THIRD[d]);
        }
      }
    } else if (/^(requirements.*\.txt|pyproject\.toml|go\.mod|Cargo\.toml|pom\.xml|build\.gradle(\.kts)?|pubspec\.yaml|composer\.json|Gemfile)$/.test(base)) info.manifests.push({ file: r });
    // config / infra
    if (/^(firebase\.json|firestore\.rules|firestore\.indexes\.json|storage\.rules|vercel\.json|netlify\.toml|Dockerfile|docker-compose.*\.ya?ml|wrangler\.(jsonc?|toml)|vite\.config\.[cm]?[jt]s|next\.config\.[cm]?[jt]s|nuxt\.config\.[jt]s|astro\.config\.[mc]?[jt]s|tailwind\.config\.[cm]?[jt]s|tsconfig\.json|\.env\.(example|sample))$/.test(base) || r.startsWith('.github/workflows/')) info.config.push(r);
    if (/^wrangler\.(jsonc?|toml)$/.test(base)) {
      const crons = text.match(/crons?["']?\s*[:=]\s*\[([^\]]*)\]/); if (crons) info.crons.push(`${r}: ${crons[1].replace(/\s+/g, ' ').trim()}`);
      const nm = text.match(/"?name"?\s*[:=]\s*"([^"]+)"/); info.entry.push(`wrangler worker "${nm ? nm[1] : '?'}" (${r})`);
      for (const k of ['kv_namespaces', 'd1_databases', 'r2_buckets', 'durable_objects', 'queues', 'ratelimits', 'unsafe', 'send_email', 'ai', 'vectorize', 'services']) if (text.includes(k)) info.datastores.add(`cloudflare:${k}`);
    }
    if (r.startsWith('.github/workflows/') && /schedule:/.test(text)) { const c = text.match(/cron:\s*['"]?([^'"\n]+)/); info.crons.push(`${r}: ${c ? c[1].trim() : 'schedule'}`); }
    if (/^\.env\.(example|sample)$/.test(base)) for (const l of text.split('\n')) { const m = l.match(/^\s*([A-Z][A-Z0-9_]+)\s*=/); if (m) (info.env[m[1]] ||= { count: 0, first: `${r} (example)` }); }
    // entry points
    if (/^(main|index|server|app)\.[cm]?[jt]sx?$/.test(base) && r.split('/').length <= 3) info.entry.push(r);
    if (/^(api|functions|worker|workers|server)$/.test(r.split('/')[0]) && r.split('/').length >= 2 && SRC_EXT.test(f)) (info.dirs ||= {})[r.split('/')[0] + '/'] = ((info.dirs ||= {})[r.split('/')[0] + '/'] || 0) + 1;
    if (/^src\/main\.[jt]sx?$/.test(r)) info.entry.push(r);
    // datastores / third parties by content (cheap checks)
    if (SRC_EXT.test(f)) {
      if (/firebase\/firestore|firebase-admin|firestore\.googleapis\.com/.test(text)) info.datastores.add('firestore');
      if (/\bindexedDB\b/.test(text)) info.datastores.add('indexeddb');
      if (/api\.resend\.com/.test(text)) info.thirdParty.add('resend (email)');
      if (/api\.stripe\.com/.test(text)) info.thirdParty.add('stripe');
      if (/openrouter\.ai/.test(text)) info.thirdParty.add('openrouter');
      if (/generativelanguage\.googleapis\.com/.test(text)) info.thirdParty.add('google-genai');
      if (/api\.anthropic\.com/.test(text)) info.thirdParty.add('anthropic');
      if (/setInterval\(/.test(text) && !/^\s+/.test(text.slice(text.indexOf('setInterval(') - 1, text.indexOf('setInterval(')))) { /* module-level check is too rough; counted below */ }
    }
  }
  if (!info.tests.frameworks.size && info.tests.files) info.tests.frameworks.add('unknown');
  info.hotspots = fileLines.sort((a, b) => b[1] - a[1]).slice(0, 10);
  info.entry = [...new Set(info.entry)].slice(0, 25);
  for (const [d, n] of Object.entries(info.dirs || {})) info.entry.push(`${d} (${n} source files: server/API code)`);
  return info;
}

const results = repos.map(scanRepo);
const set = (s) => [...s].join(', ') || '-';
let md = `# Inventory (generated ${new Date().toISOString().slice(0, 10)})\n\n> Generated by scan.mjs. Heuristic: every row is a lead to verify, not a fact.\n\n`;
md += mdTable(['repo', 'branch@head', 'last commit', 'commits 90d', 'tooling', 'tests (files)'], results.map((r) => [r.name, `${r.git.branch}@${r.git.head}`, r.git.lastCommit, r.git.commits90d, set(r.tooling), `${set(r.tests.frameworks)} (${r.tests.files})`]));
for (const r of results) {
  md += `\n## ${r.name}\n\n- path: \`${posix(r.path)}\`\n`;
  const locs = Object.entries(r.loc).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, v]) => `${k} ${v}`).join(', ');
  md += `- lines by type: ${locs}\n- data stores: ${set(r.datastores)}\n- third parties: ${set(r.thirdParty)}\n`;
  md += `- manifests:\n${r.manifests.map((m) => `  - \`${m.file}\`${m.name ? ` (${m.name}${m.version ? '@' + m.version : ''})` : ''}${m.scripts && Object.keys(m.scripts).length ? ' scripts: ' + Object.entries(m.scripts).map(([k, v]) => `${k}=\`${v}\``).join(' ') : ''}`).join('\n') || '  - none'}\n`;
  md += `- entry points: ${cap(r.entry, 12).join('; ') || '-'}\n- config/infra: ${cap(r.config, 15).join(', ') || '-'}\n- cron/background: ${r.crons.join('; ') || '-'}\n`;
  const env = Object.entries(r.env).sort((a, b) => b[1].count - a[1].count);
  md += `- env var names (${env.length}): ${cap(env.map(([k, v]) => `${k} (${v.count}, ${v.first})`), 25).join('; ') || '-'}\n`;
  md += `\n**Complexity hotspots (largest source files)**\n\n${mdTable(['file', 'lines'], r.hotspots)}`;
  md += `\n**Most changed files, last 180 days**\n\n${mdTable(['file', 'commits'], r.git.hot)}`;
}
const json = results.map((r) => ({ ...r, tooling: [...r.tooling], datastores: [...r.datastores], thirdParty: [...r.thirdParty], tests: { files: r.tests.files, frameworks: [...r.tests.frameworks] } }));
writeOut(out, 'inventory.md', md);
writeOut(out, 'inventory.json', JSON.stringify(json, null, 2));
console.log(md);
console.error(`\nWrote ${posix(path.join(out, 'inventory.md'))}`);
