// Resolve extensionless relative imports to .ts/.tsx/index.ts so repo TypeScript runs on plain Node 22.7+.
import fs from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
export async function resolve(specifier, context, next) {
  if ((specifier.startsWith('.') || specifier.startsWith('/')) && context.parentURL?.startsWith('file:')) {
    const base = new URL(specifier, context.parentURL);
    const p = fileURLToPath(base);
    if (!/\.[cm]?[jt]sx?$|\.json$/.test(p) || !fs.existsSync(p)) {
      for (const ext of ['.ts', '.tsx', '/index.ts', '/index.tsx', '.mts']) {
        if (fs.existsSync(p + ext) && fs.statSync(p + ext).isFile()) return next(pathToFileURL(p + ext).href, context);
      }
    }
  }
  return next(specifier, context);
}
