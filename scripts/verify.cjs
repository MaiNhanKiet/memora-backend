#!/usr/bin/env node
/**
 * Runs the full pre-merge check suite and prints one short line per check.
 * `boot` builds the API Gateway and starts it, to catch runtime-only load errors.
 * Usage: npm run verify            (all checks)
 *        npm run verify -- --build (also run `npm run build`)
 * Exit code is non-zero when any check fails; the tail of a failing check's output is shown.
 */
'use strict';

const { spawnSync } = require('node:child_process');

const withBuild = process.argv.includes('--build');

const checks = [
  { name: 'typecheck', cmd: 'npm run -s typecheck', summary: (out) => countMatches(out, /error TS\d+/g, 'errors') },
  { name: 'lint', cmd: 'npm run -s lint:check', summary: (out) => lastMatch(out, /✖ .*problems?.*/) },
  { name: 'jest', cmd: 'npx jest', summary: (out) => [lastMatch(out, /^Test Suites:.*$/m), lastMatch(out, /^Tests:.*$/m)].filter(Boolean).join(' | ') },
  { name: 'proto', cmd: 'npm run -s proto:check', summary: () => '' },
  { name: 'boundaries', cmd: 'node .claude/scripts/check-boundaries.cjs --all', summary: (out) => lastMatch(out, /MEMORA boundary check:.*/) },
  { name: 'guardrails', cmd: 'node --test .claude/tests/guardrails.test.cjs', summary: (out) => [lastMatch(out, /^# pass \d+/m), lastMatch(out, /^# fail \d+/m)].filter(Boolean).join(' ') },
  { name: 'boot', cmd: 'npx nest build api-gateway && node scripts/ci/check-gateway-boot.cjs', summary: (out) => lastMatch(out, /gateway boot (ok|failed):.*/) },
];
if (withBuild) {
  checks.push({ name: 'build', cmd: 'npm run -s build', summary: () => '' });
}

function lastMatch(text, re) {
  const matches = text.match(new RegExp(re.source, re.flags.includes('g') ? re.flags : `${re.flags}g`));
  return matches ? matches[matches.length - 1].trim() : '';
}

function countMatches(text, re, label) {
  const n = (text.match(re) || []).length;
  return n ? `${n} ${label}` : '';
}

let failed = 0;
for (const check of checks) {
  const started = Date.now();
  const result = spawnSync(check.cmd, {
    shell: true,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    env: { ...process.env, FORCE_COLOR: '0' },
  });
  const output = `${result.stdout || ''}\n${result.stderr || ''}`;
  const ok = result.status === 0;
  const seconds = ((Date.now() - started) / 1000).toFixed(0);
  const detail = check.summary(output);
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${check.name.padEnd(11)} ${seconds.padStart(3)}s  ${detail}`);
  if (!ok) {
    failed += 1;
    const tail = output.trim().split(/\r?\n/).slice(-25).join('\n');
    console.log(`----- ${check.name} output (last 25 lines) -----\n${tail}\n-----`);
  }
}

console.log(failed ? `\n${failed} check(s) failed` : '\nAll checks passed');
process.exit(failed ? 1 : 0);
