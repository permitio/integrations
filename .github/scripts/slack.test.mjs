// The rules for every Slack post of this repository. A post that breaks one of them can stay
// silent, print the webhook, or call a scan clean that never ran.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

const root = join(import.meta.dirname, '../..');
const RND = '${{ secrets.PERMITIO_RND_SLACK_WEBHOOK_URL }}';
const SECURITY = '${{ secrets.PERMITIO_SECURITY_ALERTS_SLACK_WEBHOOK_URL }}';
const CI = './.github/workflows/slack-ci.yaml';
const RELEASE = './.github/workflows/slack-release.yaml';
const REPORTS = '{env.RUNNER_TEMP}/reports/';

const workflows = Object.fromEntries(
  readdirSync(join(root, '.github/workflows')).map((file) => {
    const path = join(root, '.github/workflows', file);
    return [file, JSON.parse(execFileSync('yq', ['-o=json', '.', path], { encoding: 'utf8' }))];
  }),
);
const jobs = Object.entries(workflows).flatMap(([file, workflow]) =>
  Object.entries(workflow.jobs).map(([id, job]) => ({ at: `${file}, job ${id}`, file, id, job })),
);
const posts = jobs.flatMap(({ job, ...rest }) =>
  (job.steps ?? [])
    .filter(({ uses }) => /slack/iu.test(uses ?? ''))
    .map((step) => ({ ...rest, job, step, fallback: job.steps.at(-1) })),
);
const packages = execFileSync('git', ['ls-files', '*/package.json', '*/pyproject.toml'], {
  cwd: root,
  encoding: 'utf8',
})
  .split('\n')
  .filter((path) => path.split('/').length === 2)
  .map((path) => path.split('/'));

/** Fails unless the step `id` of `job` writes `output`, itself or in the script that it runs. */
function assertOutput(job, id, output) {
  const step = job.steps.find((candidate) => candidate.id === id);
  assert.ok(step, `no step has the ID ${id}`);
  const [script] = /\.github\/scripts\/[\w-]+\.sh/u.exec(step.run) ?? [];
  const source = script === undefined ? step.run : readFileSync(join(root, script), 'utf8');
  assert.ok(source.includes(`echo "${output}=`), `the step ${id} writes no output ${output}`);
}

/** Fails unless something gives the value of the placeholder `name` of a message. */
function assertSource({ file, job, step }, name) {
  const [kind, id, field, output] = name.split('.');
  if (kind === 'env') {
    assert.ok(id === 'RUNNER_TEMP' || Object.hasOwn(step.env ?? {}, id), `${name} is not set`);
  } else if (kind === 'steps' && field === 'outputs') {
    assertOutput(job, id, output);
  } else if (kind === 'needs' && field === 'outputs') {
    assert.ok(job.needs.includes(id), `the job ${id} is not in needs`);
    const from = workflows[file].jobs[id];
    const [, source, stepId, value] = (from.outputs?.[output] ?? '').split(/[ .]/u);
    assert.equal(source, 'steps', `the job ${id} has no output ${output}`);
    if (value === 'outputs') {
      assertOutput(from, stepId, output);
    } else {
      assert.ok(from.steps.some((candidate) => candidate.id === stepId) && value === 'outcome');
    }
  } else {
    assert.ok(['name', 'run.repository-url'].includes(name), `${name} has no source`);
  }
}

test('every post is the pinned action, and nothing else gets a webhook', () => {
  const messages = posts.map(({ file, id, step }) => `${file} ${id}: ${step.with.message}`);
  assert.deepEqual(messages, [
    'security.yaml verified-secrets: verified-secrets',
    'security.yaml notify: security-scan',
    'slack-ci.yaml post: checks',
    'slack-release.yaml post: release',
  ]);
  for (const { at, step } of posts) {
    assert.match(step.uses, /^permitio\/actions\/slack-notify@[0-9a-f]{40}$/u, at);
    assert.equal(step.uses, posts[0].step.uses, at);
  }
  for (const { at, job } of jobs) {
    const known = [
      ...posts
        .filter((post) => post.job === job)
        .flatMap(({ step, fallback }) => [step.with['webhook-url'], fallback.env?.WEBHOOK]),
      ...([CI, RELEASE].includes(job.uses) ? [job.secrets['webhook-url']] : []),
    ];
    const read = JSON.stringify(job).match(/\$\{\{[^}]*(?:slack_|webhook)[^}]*\}\}/giu) ?? [];
    assert.deepEqual(read.toSorted(), known.toSorted(), `${at} reads a webhook somewhere else`);
    assert.doesNotMatch(JSON.stringify(job), /hooks\.slack\.com/u, at);
  }
});

test('a post goes to its channel, and fails its job when it could not', () => {
  for (const { at, file, job, step } of posts) {
    const webhook = file === 'security.yaml' ? SECURITY : '${{ secrets.webhook-url }}';
    assert.equal(step.with['webhook-url'], webhook, at);
    assert.equal(step.id, 'post', at);
    assert.equal(step.if, 'always()', at);
    assert.ok(!step['continue-on-error'] && !job['continue-on-error'], at);
    assert.ok(!('dry-run' in step.with) && !('if-no-webhook' in step.with), at);
  }
});

test('every value of a message has a source, and none is pasted into it', () => {
  const pasted = [
    '${{ inputs.publish-job }}',
    `\${{ steps.release.outputs.passed == 'false' && '"{steps.release.outputs.version}"' || 'null' }}`,
  ];
  for (const post of posts) {
    const { config } = post.step.with;
    const rest = pasted.reduce((text, one) => text.replaceAll(one, ''), config);
    assert.ok(!rest.includes('${{'), `${post.at} pastes a value into its config`);
    for (const [, name] of config.matchAll(/\{([a-z][\w.-]*)\}/gu)) {
      assertSource(post, name);
    }
  }
});

test('a job that posts ends with a step that posts when the action did not start', () => {
  for (const { at, step, fallback } of posts) {
    assert.equal(fallback.name, 'Post that the message was not posted', at);
    assert.equal(fallback.if, "always() && steps.post.outputs.outcome == ''", at);
    assert.equal(fallback['continue-on-error'], undefined, at);
    assert.equal(fallback.env.WEBHOOK, step.with['webhook-url'], at);
    assert.equal(fallback.run, posts[0].fallback.run, at);
  }
});

// Keeps what it was called with, and ends as the test says.
const fakeCurl = `#!${process.execPath}
const { readFileSync, writeFileSync } = require('node:fs');
const args = process.argv.slice(2);
const config = readFileSync(args[args.indexOf('--config') + 1], 'utf8');
const payload = JSON.parse(readFileSync(0, 'utf8'));
writeFileSync(process.env.CURL_LOG, JSON.stringify({ args, config, payload }));
process.exitCode = Number(process.env.CURL_EXIT);
`;
// Nothing escapes the text, so it can hold no other value. The callers write the two inputs.
const values = {
  'github.repository': 'permitio/integrations',
  'github.run_id': '42',
  'github.server_url': 'https://github.com',
  'inputs.name': 'demo',
  'inputs.package': 'demo',
};

function fill(text) {
  return text.replaceAll(/\$\{\{ (.+?) \}\}/gu, (_, name) => {
    assert.ok(Object.hasOwn(values, name), `${name} is not safe in a text that nothing escapes`);
    return values[name];
  });
}

test('that step posts its text, hides the webhook, and fails when Slack refuses', () => {
  const webhook = 'https://hooks.slack.com/services/T000/B000/planted';
  const folder = mkdtempSync(join(tmpdir(), 'slack-test-'));
  writeFileSync(join(folder, 'curl'), fakeCurl, { mode: 0o700 });
  const log = join(folder, 'call.json');
  for (const { at, fallback } of posts) {
    for (const exit of [0, 22]) {
      const env = {
        PATH: `${folder}:${process.env.PATH}`,
        CURL_LOG: log,
        CURL_EXIT: String(exit),
        WEBHOOK: webhook,
        TEXT: fill(fallback.env.TEXT),
        RUN: fill(fallback.env.RUN),
      };
      const args = ['--noprofile', '--norc', '-euo', 'pipefail', '-c', fallback.run];
      const result = spawnSync('bash', args, { env, encoding: 'utf8' });
      const call = JSON.parse(readFileSync(log, 'utf8'));
      assert.equal(result.status, exit, `${at}: ${result.stderr}`);
      assert.equal(call.config, `url = "${webhook}"\n`, at);
      assert.ok(call.args.includes('--fail'), at);
      const run = '<https://github.com/permitio/integrations/actions/runs/42|View the run>';
      assert.deepEqual(call.payload, { text: `${env.TEXT} ${run}` }, at);
      assert.match(env.TEXT, /^:rotating_light: .+\.$/u, at);
      assert.doesNotMatch(call.args.join(' ') + result.stdout + result.stderr, /planted/u, at);
    }
  }
});

test('the weekly message has a part for every job, and reads what that job saved', () => {
  const { notify, ...scans } = workflows['security.yaml'].jobs;
  assert.deepEqual(notify.needs.toSorted(), Object.keys(scans).toSorted());
  assert.equal(notify.if, 'always()');
  for (const step of notify.steps) assert.match(step.if ?? '', /^always\(\)/u, step.name);
  const { needs, steps, config } = notify.steps.find(({ id }) => id === 'post').with;
  assert.equal(needs, '${{ toJSON(needs) }}');
  assert.equal(steps, '${{ toJSON(steps) }}');
  const download = notify.steps.find(({ id }) => id === 'reports');
  assert.equal(download.with.path, '${{ runner.temp }}/reports');
  assert.equal(download.with.pattern, 'security-*');

  const { accept, parts } = JSON.parse(config);
  const named = new Set(parts.flatMap(({ job }) => job ?? []));
  assert.deepEqual([...named].toSorted(), Object.keys(scans).toSorted());
  const written = notify.steps.map(({ run }) => run ?? '').join('\n');
  for (const { title, type, job, step, file } of [...parts, { title: 'accept', file: accept }]) {
    if (step !== undefined) {
      assert.ok(
        notify.steps.some(({ id }) => id === step),
        `${title}: there is no step ${step}`,
      );
    }
    if (file?.startsWith(REPORTS)) {
      const upload = scans[job].steps.find(({ uses }) =>
        uses?.startsWith('actions/upload-artifact@'),
      );
      assert.ok(file.startsWith(`${REPORTS}${upload.with.name}/`), `${title}: no such artifact`);
      assert.equal(upload.with.path, '${{ runner.temp }}/reports', title);
      assert.equal(upload.with['if-no-files-found'], 'error', title);
      assert.equal(upload.if, 'always()', title);
      assert.equal(step, 'reports', title);
    } else if (file !== undefined) {
      const path = file.replace('{env.RUNNER_TEMP}', '$RUNNER_TEMP');
      assert.ok(written.includes(`"${path}"`), `${title}: no step writes ${file}`);
    } else {
      assert.ok(['gitleaks', 'trufflehog', 'job'].includes(type), `${title} has no file`);
    }
  }
});

test('every package is scanned, and tells R&D about its CI and its releases', () => {
  assert.ok(packages.length > 0);
  const calls = { 'repository.yaml': 'the repository' };
  for (const [name, manifest] of packages) {
    calls[`${name}.yaml`] = name;
    assert.ok(workflows['security.yaml'].jobs[name], `security.yaml has no job ${name}`);

    const file = `${name}-publish.yaml`;
    const notify = workflows[file]?.jobs.notify;
    assert.equal(notify?.uses, RELEASE, `${file} has no job notify that calls ${RELEASE}`);
    assert.equal(notify.if, 'always()', file);
    const content = readFileSync(join(root, name, manifest), 'utf8');
    const isNpm = manifest === 'package.json';
    const project = isNpm ? JSON.parse(content).name : /^name = "(.+)"$/mu.exec(content)[1];
    const { 'publish-job': publish = 'publish', ...inputs } = notify.with;
    assert.ok(notify.needs.includes(publish), `${file}: there is no job ${publish}`);
    assert.deepEqual(
      inputs,
      { package: name, registry: isNpm ? 'npm' : 'PyPI', project, needs: '${{ toJSON(needs) }}' },
      file,
    );
  }
  for (const [file, name] of Object.entries(calls)) {
    const notify = workflows[file]?.jobs.notify;
    assert.equal(notify?.uses, CI, `${file} has no job notify that calls ${CI}`);
    assert.equal(
      notify.if,
      "always() && github.event_name == 'push' && github.ref == 'refs/heads/main' && " +
        "(contains(needs.*.result, 'failure') || contains(needs.*.result, 'cancelled'))",
      file,
    );
    assert.deepEqual(notify.with, { name, needs: '${{ toJSON(needs) }}' }, file);
  }
});

test('a job that calls a Slack workflow sees every other job, and no job waits for it', () => {
  for (const { at, file, id, job } of jobs) {
    assert.ok(![job.needs ?? []].flat().includes('notify'), `${at} needs notify`);
    if (![CI, RELEASE].includes(job.uses)) continue;
    const others = Object.keys(workflows[file].jobs).filter((other) => other !== id);
    assert.deepEqual([job.needs].flat().toSorted(), others.toSorted(), at);
    assert.deepEqual(job.secrets, { 'webhook-url': RND }, at);
    assert.deepEqual(job.permissions, {}, at);
  }
});
