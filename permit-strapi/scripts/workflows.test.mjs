import { strict as assert } from 'node:assert';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';

function workflow(name) {
  return JSON.parse(execFileSync('yq', ['-o=json', '.', `../.github/workflows/${name}.yaml`]));
}

const ci = workflow('permit-strapi');
const publish = workflow('permit-strapi-publish');
const verify = workflow('permit-strapi-verify-npm');
const validation = workflow('permit-strapi-validate');

function run(script, env = {}) {
  const result = spawnSync('bash', ['--noprofile', '--norc', '-euo', 'pipefail', '-c', script], {
    env: { PATH: process.env.PATH, ...env },
    encoding: 'utf8',
  });
  if (result.error) throw result.error;
  return result;
}

test('a change to the package or its workflows runs every check', () => {
  const paths = ['permit-strapi/**', '.github/workflows/permit-strapi*.yaml'];
  assert.deepEqual(ci.on, {
    push: { branches: ['main'], paths },
    pull_request: { paths },
  });
  assert.equal(ci.jobs.candidate.if, undefined);
  assert.equal(ci.jobs.candidate.uses, './.github/workflows/permit-strapi-validate.yaml');
});

test('every remote action is pinned and checkouts discard credentials', () => {
  for (const { jobs } of [ci, publish, verify, validation]) {
    for (const job of Object.values(jobs)) {
      if (!job.steps) continue;
      assert.equal(job['runs-on'], 'ubuntu-24.04');
      assert.ok(job['timeout-minutes'] > 0);
      for (const { uses, with: inputs } of job.steps) {
        if (!uses) continue;
        assert.match(uses, /@[a-f0-9]{40}$/u);
        if (uses.startsWith('actions/checkout@')) {
          assert.equal(inputs['persist-credentials'], false);
        }
        if (uses.startsWith('actions/setup-node@')) {
          assert.equal(inputs['package-manager-cache'], false);
        }
      }
    }
  }
});

test('only a release tag may publish the tested archive, and only once', () => {
  assert.deepEqual(publish.on, { push: { tags: ['permit-strapi-v*'] } });
  assert.equal(publish.jobs.candidate.uses, ci.jobs.candidate.uses);
  const gate = validation.jobs.validate.steps.find((step) => step.env?.RELEASE_TAG);
  assert.equal(gate.if, "startsWith(github.ref, 'refs/tags/')");
  assert.match(gate.run, /check-release-tag\.sh permit-strapi "\$RELEASE_TAG"/u);
  assert.match(gate.run, /npm-release\.mjs validate/u);
  const { registry, publish: job, verify: download } = publish.jobs;
  assert.equal(registry.needs, 'candidate');
  assert.match(registry.steps.at(-1).run, /sha256sum --check -\n.*npm-release\.mjs check/u);
  assert.deepEqual(job.needs, ['candidate', 'registry']);
  assert.equal(job.environment.name, 'npm');
  assert.ok(!JSON.stringify(publish).includes('NPM_TOKEN'));
  const uploads = Object.values(publish.jobs)
    .flatMap(({ steps }) => steps ?? [])
    .filter((step) => step.run?.includes('npm publish'));
  assert.deepEqual(uploads, [job.steps.at(-1)]);
  assert.ok(download.needs.includes('publish'));
  assert.match(download.steps.at(-1).run, /npm-release\.mjs verify/u);
  assert.ok(download['timeout-minutes'] > 10);
});

test('the publish job can only request the npm token and runs no code of the package', () => {
  const job = publish.jobs.publish;
  assert.deepEqual(job.permissions, { 'id-token': 'write' });
  const actions = job.steps.flatMap(({ uses }) => uses?.split('@')[0] ?? []);
  assert.deepEqual(actions, ['actions/setup-node', 'actions/download-artifact']);
  assert.ok(job.steps.every(({ run: script = '' }) => !/\b(?:node|pnpm|npx)\b/u.test(script)));
  assert.match(job.steps.at(-2).run, /sha256sum --check/u);
});

test('every release job uses the Node.js version of .nvmrc', () => {
  const expected = readFileSync('.nvmrc', 'utf8').trim();
  const setups = [publish, verify]
    .flatMap(({ jobs }) => Object.values(jobs))
    .flatMap(({ steps }) => steps ?? [])
    .filter(({ uses }) => uses?.startsWith('actions/setup-node@'));
  assert.equal(setups.length, 4);
  for (const { with: inputs } of setups) assert.equal(inputs['node-version'], expected);
});

test('the upload is skipped only when npm has the tested archive', (context) => {
  const directory = mkdtempSync(join(tmpdir(), 'plugin-publish-'));
  context.after(() => rmSync(directory, { recursive: true, force: true }));
  const { run: script } = publish.jobs.publish.steps.at(-1);
  function upload(published) {
    const result = run(
      `cd "$DIRECTORY"
      mkdir -p candidate
      printf tested >candidate/plugin.tgz
      npm() {
        if [[ $1 == view ]]; then
          [[ $2 == @permitio/permit-strapi@2.0.0 ]] || exit 9
          ${published}
        else
          echo "npm $*"
        fi
      }
      ${script}`,
      { DIRECTORY: directory, TAG: 'permit-strapi-v2.0.0' },
    );
    assert.equal(result.status, 0, result.stderr);
    return result.stdout;
  }
  const command =
    'npm publish ./candidate/plugin.tgz --ignore-scripts --access public --provenance\n';
  assert.equal(upload('return 1'), command);
  assert.equal(upload('echo sha512-other'), command);
  const digest = createHash('sha512').update('tested').digest('base64');
  assert.match(upload(`echo sha512-${digest}`), /already has this archive/u);
});

test('R&D hears of a failed push to main and of every release, whichever job fails', () => {
  for (const [{ jobs }, message] of [
    [ci, 'slack-ci'],
    [publish, 'slack-release'],
  ]) {
    const { notify, ...others } = jobs;
    assert.equal(notify.uses, `./.github/workflows/${message}.yaml`);
    assert.deepEqual(notify.needs, Object.keys(others));
    assert.deepEqual(notify.permissions, {});
    assert.ok(Object.values(others).every(({ needs = [] }) => !needs.includes('notify')));
  }
  assert.equal(publish.jobs.notify.if, 'always()');
  assert.match(ci.jobs.notify.if, /^always\(\) && github\.event_name == 'push' && /u);
  for (const result of ['failure', 'cancelled']) {
    assert.ok(ci.jobs.notify.if.includes(`contains(needs.*.result, '${result}')`));
  }
});

test('a manual verification cannot publish or run scripts from the release archive', () => {
  assert.deepEqual(verify.permissions, { contents: 'read' });
  assert.deepEqual(verify.jobs.verify.permissions, { actions: 'read', contents: 'read' });
  assert.deepEqual(Object.keys(verify.on), ['workflow_dispatch']);
  assert.match(verify.jobs.verify.if, /refs\/heads\/main/u);
  assert.equal(verify.jobs.verify.environment, undefined);
  assert.ok(!JSON.stringify(verify).includes('npm publish'));
  const last = verify.jobs.verify.steps.at(-1).run;
  assert.equal(last, 'node permit-strapi/scripts/npm-release.mjs verify');
});

test('manual verification only accepts completed release runs with matching artifacts', () => {
  const repo = 'permitio/integrations';
  const source = {
    repository: { full_name: repo },
    event: 'push',
    status: 'completed',
    path: '.github/workflows/permit-strapi-publish.yaml',
    head_branch: 'permit-strapi-v2.0.0',
  };
  function check(overrides, { expired = false, name = 'permit-strapi-package-1' } = {}) {
    return run(
      `gh() {
        if [[ "$2" == */artifacts* ]]; then echo "$ARTIFACTS"; else echo "$SOURCE"; fi
      }
      source scripts/release-run.sh`,
      {
        RUN_ID: '123',
        GITHUB_REPOSITORY: repo,
        SOURCE: JSON.stringify({ ...source, ...overrides }),
        ARTIFACTS: JSON.stringify({ artifacts: [{ id: 42, name, expired }] }),
      },
    );
  }
  assert.equal(check({}).stdout, 'tag=permit-strapi-v2.0.0\nartifact=42\n');
  for (const overrides of [
    { event: 'workflow_dispatch' },
    { repository: { full_name: 'other/repo' } },
    { path: '.github/workflows/permit-strapi.yaml' },
    { status: 'in_progress' },
    { head_branch: 'main' },
    { head_branch: 'permit-prisma-v2.0.0' },
  ]) {
    assert.notEqual(check(overrides).status, 0);
  }
  assert.notEqual(check({}, { expired: true }).status, 0);
  assert.notEqual(check({}, { name: 'permit-prisma-package-1' }).status, 0);
});

test('an empty, incomplete or failed scan cannot pass as a clean audit', (context) => {
  const directory = mkdtempSync(join(tmpdir(), 'plugin-audit-'));
  context.after(() => rmSync(directory, { recursive: true, force: true }));
  const metadata = {
    totalDependencies: 1,
    vulnerabilities: { critical: 0, high: 0, moderate: 0, low: 0 },
  };
  const packages = { Type: 'pnpm', Target: 'pnpm-lock.yaml', Packages: [{ Name: 'permitio' }] };
  function check({ report = { metadata, advisories: {} }, scans = [packages], status = 0 }) {
    return run(
      `cd "$RUNNER_TEMP"
      touch pnpm-lock.yaml
      pnpm() { echo "$REPORT"; return "$STATUS"; }
      trivy() { echo "$SCAN" >"$RUNNER_TEMP/trivy.json"; }
      source "$AUDIT"`,
      {
        RUNNER_TEMP: directory,
        AUDIT: resolve('scripts/audit.sh'),
        REPORT: JSON.stringify(report),
        SCAN: JSON.stringify({ SchemaVersion: 2, Results: scans }),
        STATUS: String(status),
      },
    );
  }
  assert.equal(check({}).status, 0);
  assert.equal(check({ scans: [] }).status, 2);
  assert.equal(check({ scans: [{ ...packages, Packages: [] }] }).status, 2);
  assert.equal(check({ report: { error: 'Unavailable' } }).status, 2);
  assert.equal(check({ status: 1 }).status, 2);
  assert.equal(check({ status: 2 }).status, 2);
  const vulnerabilities = [{ Severity: 'HIGH', FixedVersion: '1.2.3' }];
  assert.equal(check({ scans: [{ ...packages, Vulnerabilities: vulnerabilities }] }).status, 1);
  metadata.vulnerabilities.high = 1;
  assert.equal(check({}).status, 2);
  assert.equal(check({ status: 1, report: { metadata, advisories: { id: {} } } }).status, 1);
});

test('the weekly scan keeps each report and fails only when a scan did not complete', (context) => {
  const directory = mkdtempSync(join(tmpdir(), 'plugin-scan-'));
  context.after(() => rmSync(directory, { recursive: true, force: true }));
  // `failing` is the scan and the command that fails, such as `latest install`.
  function scan({ failing = '', high = 0 }) {
    const out = mkdtempSync(join(directory, 'out-'));
    const vulnerabilities = { critical: 0, high, moderate: 0, low: 0 };
    const { status } = run(
      `answer() {
        local scan=locked
        [[ $PWD != */consumer ]] || scan=latest
        [[ $FAILING != "$scan $1" ]] || return 1
        jq --arg scan "$scan" '. + {$scan}' <<<"$2"
      }
      pnpm() {
        answer "$1" "$REPORT" || return
        if [[ $1 == install ]]; then
          [[ $pnpm_config_minimum_release_age == 0 ]] && touch pnpm-lock.yaml
        else
          return "$STATUS"
        fi
      }
      trivy() {
        until [[ $1 == --output ]]; do shift; done
        answer trivy "$SCAN" >"$2" || return
      }
      export -f answer pnpm trivy
      scripts/security-scan.sh "$OUT"`,
      {
        OUT: out,
        RUNNER_TEMP: directory,
        FAILING: failing,
        STATUS: String(high),
        REPORT: JSON.stringify({
          advisories: high ? { id: {} } : {},
          metadata: { totalDependencies: 1, vulnerabilities },
        }),
        SCAN: JSON.stringify({
          SchemaVersion: 2,
          Results: [{ Type: 'pnpm', Target: 'pnpm-lock.yaml', Packages: [{ Name: 'permitio' }] }],
        }),
      },
    );
    function complete(name) {
      return ['pnpm-audit', 'trivy'].every((scanner) => {
        const report = readFileSync(join(out, `${scanner}-${name}.json`), 'utf8');
        return report !== '' && JSON.parse(report).scan === name;
      });
    }
    return { status, complete };
  }
  for (const high of [0, 1]) {
    const { status, complete } = scan({ high });
    assert.equal(status, 0);
    assert.ok(complete('locked') && complete('latest'));
  }
  for (const [name, other, commands] of [
    ['locked', 'latest', ['audit', 'trivy']],
    ['latest', 'locked', ['install', 'audit', 'trivy']],
  ]) {
    for (const command of commands) {
      const { status, complete } = scan({ failing: `${name} ${command}` });
      assert.equal(status, 2, `${name} ${command}`);
      assert.ok(complete(other), `${name} ${command}`);
    }
  }
});
