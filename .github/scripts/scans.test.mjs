// The scans of the whole repository, with stand-ins for the scanners: a scan that did not complete
// never ends well, and a secret never reaches the log, an output or a file.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';

const root = join(import.meta.dirname, '../..');
const SECRET = 'planted-secret';

function git(cwd, ...args) {
  const author = ['-c', 'user.name=test', '-c', 'user.email=test@example.com'];
  return execFileSync('git', ['-c', 'core.hooksPath=/dev/null', ...author, ...args], { cwd });
}

/** A repository with a commit for each of `commits`, which name the files that they write. */
function repository(...commits) {
  const cwd = mkdtempSync(join(tmpdir(), 'scan-test-'));
  git(cwd, 'init', '--quiet');
  for (const files of commits) {
    for (const [path, content] of Object.entries(files)) {
      mkdirSync(join(cwd, dirname(path)), { recursive: true });
      writeFileSync(join(cwd, path), content);
    }
    git(cwd, 'add', '.');
    git(cwd, 'commit', '--quiet', '--message', 'test');
  }
  return cwd;
}

/** Runs `script` in `cwd` with the shell script `body` in place of the scanner `tool`. */
function scan(script, cwd, tool = '', body = '') {
  const bin = mkdtempSync(join(tmpdir(), 'scan-test-'));
  if (tool !== '') writeFileSync(join(bin, tool), `#!/bin/bash\n${body}\n`, { mode: 0o700 });
  const env = { PATH: `${bin}:${process.env.PATH}`, GITHUB_OUTPUT: join(bin, 'output') };
  const file = join(bin, 'result');
  const command = join(root, '.github/scripts', script);
  const { status, stdout, stderr } = spawnSync(command, [file], { cwd, env, encoding: 'utf8' });
  const read = (path) => (existsSync(path) ? readFileSync(path, 'utf8') : '');
  return { status, log: stdout + stderr, output: read(env.GITHUB_OUTPUT), result: read(file) };
}

const accepted = (toml) =>
  scan('accepted-findings.py', repository({ 'demo/osv-scanner.toml': toml }));
const entry =
  '[[IgnoredVulns]]\nid = "CVE-2099-0001"\neffectiveUntil = 2099-01-31\nreason = "No fix."\n';

test('the accepted advisories of every osv-scanner.toml are in one list', () => {
  const { status, result, log } = accepted(`# A comment\n${entry}`);
  assert.equal(status, 0, log);
  assert.deepEqual(JSON.parse(result), [
    {
      id: 'CVE-2099-0001',
      until: '2099-01-31',
      reason: 'No fix.',
      file: 'demo/osv-scanner.toml',
    },
  ]);
  assert.deepEqual(JSON.parse(scan('accepted-findings.py', repository({ a: '' })).result), []);
});

test('an entry that the message can not take over is an error, and there is no list', () => {
  const broken = {
    'needs a day': entry.replace('effectiveUntil = 2099-01-31\n', ''),
    'CVE-2099-0001 needs a day': entry.replace('2099-01-31', '2099-01-31T00:00:00Z'),
    'needs an id and a reason': entry.replace('No fix.', ''),
    'has PackageOverrides': `${entry}[[PackageOverrides]]\nname = "demo"\nignore = true\n`,
    'is not TOML': '[[IgnoredVulns',
  };
  for (const [why, toml] of Object.entries(broken)) {
    const { status, result, log } = accepted(toml);
    assert.equal(status, 1, why);
    assert.ok(log.startsWith('::error title=Accepted findings::demo/osv-scanner.toml'), log);
    assert.ok(log.includes(why), log);
    assert.equal(result, '', why);
  }
});

test('the message can take over the accepted advisories of this repository', () => {
  const { status, log } = scan('accepted-findings.py', root);
  assert.equal(status, 0, log);
});

/** Scans a repository with `files`, where osv-scanner reports the packages in `report`. */
function lockfiles(files, report, code) {
  // osv-scanner names each file with its whole path.
  const results = Object.entries(report).map(
    ([path, packages]) => `{"source": {"path": "'"$PWD"'/${path}"}, "packages": [${packages}]}`,
  );
  const body = [
    '[[ $* == *"--config /dev/null --all-packages"* ]] || exit 99',
    `echo '{"results": [${results.join(', ')}]}'`,
    `exit ${code}`,
  ].join('\n');
  const cwd = repository(Object.fromEntries(files.map((path) => [path, ''])));
  return scan('scan-lockfiles.sh', cwd, 'osv-scanner', body);
}

test('the lockfile scan ends well only when every lockfile was read', () => {
  const two = ['a/uv.lock', 'b/pnpm-lock.yaml'];
  const both = { 'a/uv.lock': '{}', 'b/pnpm-lock.yaml': '{}' };
  for (const code of [0, 1]) {
    const { status, output, log } = lockfiles(two, both, code);
    assert.equal(status, 0, log);
    assert.equal(output, `exit-code=${code}\n`);
  }
  const cases = [
    [two, both, 127, 'osv-scanner ended with 127.'],
    [two, { 'a/uv.lock': '{}' }, 1, 'read no package of b/pnpm-lock.yaml.'],
    [two, { ...both, 'b/pnpm-lock.yaml': '' }, 0, 'read no package of b/pnpm-lock.yaml.'],
    [[...two, 'c/Cargo.lock', 'go.mod'], both, 0, 'read no package of c/Cargo.lock, go.mod.'],
    [['README.md'], {}, 0, 'git has no lockfile.'],
  ];
  for (const [files, report, code, why] of cases) {
    const { status, log } = lockfiles(files, report, code);
    assert.equal(status, 2, log);
    assert.ok(log.includes(why), log);
  }
});

const history = [{ a: 'one\n' }, { b: 'two\n' }];
const place = (text) =>
  `{"locations": [{"physicalLocation": {"region": {"snippet": {"text": "${text}"}}}}]}`;

function gitleaks(cwd, { commits = 2, results = '', log = '' } = {}) {
  const body = [
    'while [[ $1 != --report-path ]]; do shift; done',
    `echo '{"runs": [{"results": [${results}]}]}' >"$2"`,
    `echo '1:00PM INF ${commits} commits scanned.${log}' >&2`,
  ].join('\n');
  return scan('scan-history.sh', cwd, 'gitleaks', body);
}

test('the scan of the history gives only a count, and only of the whole history', () => {
  const clean = gitleaks(repository(...history));
  assert.equal(clean.status, 0, clean.log);
  assert.equal(clean.output, 'count=0\n');
  const found = gitleaks(repository(...history), {
    results: `${place('REDACTED')}, ${place('REDACTED')}`,
  });
  assert.equal(found.status, 0, found.log);
  assert.equal(found.output, 'count=2\n');

  const shallow = join(mkdtempSync(join(tmpdir(), 'scan-test-')), 'clone');
  git(root, 'clone', '--quiet', '--depth=1', `file://${repository(...history)}`, shallow);
  const cases = [
    [repository(...history), { commits: 1 }, /gitleaks scanned 1 of 2 commits/u],
    [repository(...history), { commits: 0 }, /gitleaks scanned 0 of 2 commits/u],
    [repository(...history), { log: '\n1:00PM ERR failed to scan' }, /gitleaks logged an error/u],
    [repository(...history), { results: place(SECRET) }, /the report is not redacted/u],
    [shallow, {}, /the clone is shallow/u],
  ];
  for (const [cwd, options, why] of cases) {
    const { status, output, log } = gitleaks(cwd, options);
    assert.equal(status, 2, log);
    assert.match(log, why);
    assert.equal(output, '');
    assert.ok(!log.includes(SECRET));
  }
});

function trufflehog(found, code, chunks = 5) {
  const result = {
    DetectorName: 'Demo',
    Verified: true,
    Raw: SECRET,
    SourceMetadata: {
      Data: { Git: { file: 'src/app.ts', line: 3, commit: 'c0ffee', email: 'a@b' } },
    },
  };
  const body = [
    ...(found ? [`echo '${JSON.stringify(result)}'`] : []),
    `echo '{"msg": "finished scanning", "chunks": ${chunks}}' >&2`,
    `echo 'could not try ${SECRET}' >&2`,
    `exit ${code}`,
  ].join('\n');
  return scan('scan-verified-secrets.sh', repository(...history), 'trufflehog', body);
}

test('a secret that still works fails the scan, and only the file has its place', () => {
  for (const code of [183, 1]) {
    const { status, output, log, result } = trufflehog(true, code);
    assert.equal(status, 1, log);
    assert.equal(output, 'verified=1\n');
    assert.deepEqual(JSON.parse(result), {
      DetectorName: 'Demo',
      Verified: true,
      SourceMetadata: { Data: { Git: { file: 'src/app.ts', line: 3, commit: 'c0ffee' } } },
    });
    assert.doesNotMatch(log, /Demo|app\.ts|c0ffee|planted/u);
  }
});

test('the scan for secrets that still work gives a count only when it completed', () => {
  const clean = trufflehog(false, 0);
  assert.equal(clean.status, 0, clean.log);
  assert.equal(clean.output, 'verified=0\n');
  for (const [code, chunks] of [
    [1, 5],
    [183, 5],
    [0, 0],
  ]) {
    const { status, output, log } = trufflehog(false, code, chunks);
    assert.equal(status, 2, log);
    assert.equal(output, '');
    assert.ok(!log.includes(SECRET));
  }
});
