// ts-register.mjs - lets plain Node 22.7+ run a repo's TypeScript with NO install: node --experimental-transform-types --import ./ts-register.mjs probe.mjs
// (init.mjs copies ts-hooks.mjs, ts-register.mjs and probe-mockdb.mjs into .audit/probes/). Does not read tsconfig paths, JSX, or node_modules packages.
import { register } from 'node:module';
register('./ts-hooks.mjs', import.meta.url);
