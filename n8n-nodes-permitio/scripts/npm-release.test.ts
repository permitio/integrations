import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { checkFiles, isPublished, releaseChannel, verifyPublished } from '#scripts/npm-release';

const name = '@permitio/n8n-nodes-permitio';
const version = '1.10.0';
const archive = Buffer.from('tested archive');
const integrity = `sha512-${createHash('sha512').update(archive).digest('base64')}`;
const latest = '1.9.0';

const failed = async () => new Response('', { status: 503 });
const unexpectedWait = async () => assert.fail('permanent errors must not retry');
const mismatch = async () => Buffer.from('other bytes');

function registry(extra: Record<string, unknown> = {}, dates = {}): typeof fetch {
  return async () =>
    Response.json({
      name,
      'dist-tags': { latest },
      time: { [latest]: '2026-01-01', ...dates },
      versions: { [latest]: { name, version: latest }, ...extra },
    });
}

test('a new version is reported as missing and the same archive as published', async () => {
  const missing = await isPublished(version, archive, async (url) => {
    assert.equal(url, 'https://registry.npmjs.org/@permitio%2fn8n-nodes-permitio?write=true');
    return registry()(url);
  });
  assert.equal(missing, false);
  const matching = registry({ [version]: { name, version, dist: { integrity } } });
  assert.equal(await isPublished(version, archive, matching), true);
});

test('verification retries while npm does not serve the new version yet', async () => {
  let clock = 0;
  let reads = 0;
  await verifyPublished(
    version,
    archive,
    async (target, timeout) => {
      assert.equal(target, version);
      assert.equal(timeout, 60_000);
      reads += 1;
      if (reads === 1)
        throw Object.assign(new Error('registry unavailable'), {
          stderr: 'npm error code ETARGET',
        });
      if (reads === 2) throw Object.assign(new Error('registry unavailable'), { code: 'E503' });
      return archive;
    },
    () => clock,
    async (delay) => {
      clock += delay;
    },
  );
  assert.equal(clock, 30_000);
  assert.equal(reads, 3);
});

test('an unknown registry state, integrity conflict or a rollback stops the release', async () => {
  await assert.rejects(isPublished(version, archive, failed), /HTTP 503/u);
  for (const invalid of [{ name }, { name: 'wrong', versions: {} }, null]) {
    const incomplete = async () => Response.json(invalid);
    await assert.rejects(isPublished(version, archive, incomplete), /Incomplete/u);
  }
  const missing = registry({}, { [version]: '2026-06-01' });
  await assert.rejects(isPublished(version, archive, missing), /Incomplete/u);
  const conflict = registry({ [version]: { name, version, dist: { integrity: 'wrong' } } });
  await assert.rejects(isPublished(version, archive, conflict), /integrity/u);
  await assert.rejects(isPublished('1.8.0', archive, registry()), /latest/u);
});

test('permanent download failures and different bytes stop immediately', async () => {
  await assert.rejects(
    verifyPublished(version, archive, mismatch, Date.now, unexpectedWait),
    /differs/u,
  );
  for (const code of ['E401', 'E403', 'EINTEGRITY']) {
    const failure = Object.assign(new Error('permanent'), { code });
    const download = async (): Promise<Buffer> => {
      throw failure;
    };
    await assert.rejects(
      verifyPublished(version, archive, download, Date.now, unexpectedWait),
      failure,
    );
  }
});

test('registry propagation has a hard ten minute limit, including the last attempt', async () => {
  let clock = 0;
  let reads = 0;
  const download = async (_version: string, timeout: number): Promise<Buffer> => {
    reads += 1;
    assert.equal(timeout, Math.min(60_000, 600_000 - clock));
    throw Object.assign(new Error('registry unavailable'), { code: 'E404' });
  };
  const wait = async (delay: number) => {
    clock += delay;
  };
  await assert.rejects(
    verifyPublished(version, archive, download, () => clock, wait),
    /n8n-nodes-permitio@1\.10\.0 within 10 minutes.*Re-run failed jobs/u,
  );
  assert.equal(clock, 600_000);
  assert.equal(reads, 40);
});

test('stable versions go to latest and prereleases to their own channel', () => {
  assert.equal(releaseChannel('1.10.0'), 'latest');
  assert.equal(releaseChannel('1.10.0-rc.1'), 'rc');
  assert.equal(releaseChannel('1.10.0-beta.2'), 'beta');
  for (const invalid of ['', '1.2', '0.0.0-ci', '1.2.3-rc.01', 'v1.2.3', '1.0.0-rc.1-extra']) {
    assert.throws(() => releaseChannel(invalid), /Cannot release/u);
  }
});

test('the archive excludes fixtures and includes all declarations and runtime entry points', () => {
  const files = [
    'package/LICENSE.md',
    'package/README.md',
    'package/package.json',
    'package/dist/package.json',
    'package/dist/credentials/PermitApi.credentials.js',
    'package/dist/credentials/PermitApi.credentials.d.ts',
    'package/dist/nodes/Permit/Permit.node.js',
    'package/dist/nodes/Permit/Permit.node.d.ts',
    'package/dist/nodes/Permit/permit.svg',
  ];
  checkFiles(files);
  assert.throws(() => checkFiles(files.slice(1)));
  assert.throws(() => checkFiles([...files, 'package/dist/test.js']));
  assert.throws(() => checkFiles([...files.slice(1), 'package/README.md']));
});
