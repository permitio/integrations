import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';

const script = join(import.meta.dirname, 'security-scan.sh');

function audit(advisories: object, high: number, totalDependencies = 453): string {
  const vulnerabilities = { info: 0, low: 0, moderate: 0, high, critical: 0 };
  return JSON.stringify({ advisories, metadata: { vulnerabilities, totalDependencies } });
}

function scan(changes: object = {}): string {
  return JSON.stringify({
    package: '@permitio/n8n-nodes-permitio',
    version: '0.3.0',
    status: 'passed',
    message: null,
    findings: [],
    skippedChecks: [],
    ...changes,
  });
}

/** What pnpm answers in place of the registry and the scanner, with its exit codes. */
const clean = { audit: audit({}, 0), auditCode: 0, installCode: 0, scan: scan(), scanCode: 0 };

const pnpm = `#!/usr/bin/env bash
case $1 in
  audit) printf %s "$AUDIT"; exit "$AUDIT_CODE" ;;
  install) exit "$INSTALL_CODE" ;;
  exec) printf %s "$SCAN" >"$5"; exit "$SCAN_CODE" ;;
esac
`;

function run(t: TestContext, changes: Partial<typeof clean> = {}) {
  const folder = mkdtempSync(join(tmpdir(), 'security-scan-'));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  writeFileSync(join(folder, 'pnpm'), pnpm, { mode: 0o755 });
  // A report of an earlier run, which must not pass for one of this run.
  writeFileSync(join(folder, 'n8n-scan.json'), '{"result": "passed", "version": "0.0.1"}');
  const answers = { ...clean, ...changes };
  const { status, stdout } = spawnSync('bash', [script, folder], {
    encoding: 'utf8',
    env: {
      ...process.env,
      PATH: `${folder}:${process.env['PATH']}`,
      AUDIT: answers.audit,
      AUDIT_CODE: String(answers.auditCode),
      INSTALL_CODE: String(answers.installCode),
      SCAN: answers.scan,
      SCAN_CODE: String(answers.scanCode),
    },
  });
  return { status, stdout, report: readFileSync(join(folder, 'n8n-scan.json'), 'utf8') };
}

test('two clean scans complete', (t) => {
  const { status, report } = run(t);
  assert.equal(status, 0);
  assert.equal(JSON.parse(report).result, 'passed');
});

test('findings do not fail the scan, and the message gets a line for each', (t) => {
  const finding = { origin: 'source', file: 'package.json', line: 3, message: 'No homepage.' };
  const { status, report } = run(t, {
    audit: audit({ 1: {} }, 1),
    auditCode: 1,
    scan: scan({ status: 'failed', message: 'ESLint violations', findings: [finding] }),
    scanCode: 2,
  });
  assert.equal(status, 0);
  assert.equal(JSON.parse(report).result, 'found');
  assert.deepEqual(JSON.parse(report).lines, ['`source/package.json:3` No homepage.']);
});

test('a version without provenance has no lint findings, so its line is the message', (t) => {
  const message = 'Package was not published with npm provenance.';
  const failed = { scan: scan({ status: 'failed', message }), scanCode: 2 };
  assert.deepEqual(JSON.parse(run(t, failed).report).lines, [message]);
});

const incomplete: Record<string, Partial<typeof clean>> = {
  'an empty audit report': { audit: '' },
  'an audit report that was cut off': { audit: '{"advisories": {}' },
  'an audit without an answer of the registry': {
    audit: '{"error": {"message": "no answer"}}',
    auditCode: 1,
  },
  'an audit that read no package': { audit: audit({}, 0, 0) },
  'an audit that counts a finding and does not list it': { audit: audit({}, 1) },
  'a clean audit report with the exit code of a failure': { auditCode: 1 },
  'an install that failed': { installCode: 1 },
  'an empty scanner report': { scan: '' },
  'a scanner that could not tell': {
    scan: scan({ status: 'error', message: 'no answer' }),
    scanCode: 1,
  },
  'a scanner that passed with the exit code of a failure': { scanCode: 1 },
  'a scan of the local folder only': { scan: scan({ skippedChecks: ['provenance'] }) },
  'a scan of another package': { scan: scan({ package: 'n8n-nodes-other' }) },
};
for (const [name, changes] of Object.entries(incomplete)) {
  test(`${name} is no result`, (t) => {
    const { status, stdout } = run(t, changes);
    assert.equal(status, 2);
    assert.match(stdout, /^::error title=The security scan did not complete::/mu);
  });
}

test('the log says why a scan did not complete, on one line', (t) => {
  const error = { message: 'no answer\n::warning::planted' };
  const { stdout } = run(t, { audit: JSON.stringify({ error }), auditCode: 1 });
  assert.match(stdout, /no answer ::warning::planted$/mu);
});
