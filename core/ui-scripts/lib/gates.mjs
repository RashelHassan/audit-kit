// gates.mjs: hard-gate evaluation for shoot.mjs, kept pure so selftest can exercise it without a browser.
// Every gate has one of three states: PASS, FAIL, or NOT RUN. A check that did not run is never a pass.

/**
 * @param {object[]} results  one record per view: { label, error?, consoleErrors, ..., axe: null | array }
 * @param {{ axeSkippedByUser?: boolean }} opts
 * @returns {{ name: string, state: 'PASS'|'FAIL'|'NOT RUN', bad: string[], note?: string, required: boolean }[]}
 */
export function evaluateGates(results, opts = {}) {
  const ok = results.filter((r) => !r.error);
  const errored = results.filter((r) => r.error).map((r) => r.label);
  const plain = (name, test) => {
    const bad = ok.filter(test).map((r) => r.label);
    // a view that failed to load cannot have passed anything
    return { name, state: bad.length || errored.length ? 'FAIL' : 'PASS', bad: bad.concat(errored.map((l) => `${l} (did not load)`)), required: true };
  };
  const axeGate = (name, impact) => {
    const notRun = ok.filter((r) => !Array.isArray(r.axe)).map((r) => r.label);
    if (!ok.length || notRun.length) {
      return { name, state: 'NOT RUN', bad: notRun, required: !opts.axeSkippedByUser,
        note: opts.axeSkippedByUser ? 'skipped on request (--no-axe)' : 'axe-core did not run on ' + (notRun.length ? notRun.length + ' view(s)' : 'any view') + '. Install it (npm i -D axe-core) and re-run, or pass --no-axe to accept that this was not checked.' };
    }
    const bad = ok.filter((r) => r.axe.some((v) => v.impact === impact)).map((r) => r.label);
    return { name, state: bad.length || errored.length ? 'FAIL' : 'PASS', bad: bad.concat(errored.map((l) => `${l} (did not load)`)), required: true };
  };
  return [
    plain('console errors = 0', (r) => r.consoleErrors.length || r.pageErrors.length),
    plain('no HTTP 5xx / failed requests', (r) => r.httpErrors.some((h) => String(h).startsWith('5')) || r.failedRequests.length),
    plain('no horizontal overflow', (r) => r.overflow),
    axeGate('axe critical = 0', 'critical'),
    axeGate('axe serious = 0', 'serious'),
  ];
}

/** 0 only when nothing failed and nothing required was left unrun. */
export function gateExitCode(gates) {
  return gates.every((g) => g.state === 'PASS' || (g.state === 'NOT RUN' && !g.required)) ? 0 : 1;
}

export function renderGates(gates) {
  return gates.map((g) => `- ${g.state}  ${g.name}${g.bad.length ? '  <- ' + g.bad.slice(0, 6).join('; ') : ''}${g.note ? '  (' + g.note + ')' : ''}`).join('\n');
}
