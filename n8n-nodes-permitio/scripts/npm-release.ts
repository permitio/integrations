import { execFile, execFileSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { appendFileSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { promisify } from 'node:util';

const name = '@permitio/n8n-nodes-permitio';
const registry = 'https://registry.npmjs.org';
const archivePath = 'candidate/node.tgz';
const sbomPath = 'candidate/sbom.cdx.json';
const run = promisify(execFile);

const stable = /^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)$/u;
const preview = /^(?:alpha|beta|rc)\.(?:0|[1-9]\d*)$/u;

/** The npm dist-tag for a version: latest, or alpha, beta or rc for a prerelease. */
export function releaseChannel(version: string): string {
  const [base, suffix, ...extra] = version.split('-');
  if (
    !stable.test(base ?? '') ||
    extra.length > 0 ||
    (suffix !== undefined && !preview.test(suffix))
  ) {
    throw new Error(`Cannot release ${version}. Use x.y.z, or x.y.z-alpha.N, -beta.N or -rc.N.`);
  }
  return suffix?.split('.')[0] ?? 'latest';
}

interface RegistryEntry {
  name: string;
  version: string;
  dist: { integrity: string };
}

interface RegistryData {
  name: string;
  'dist-tags': Record<string, string> & { latest: string };
  time: Record<string, string>;
  versions: Record<string, RegistryEntry>;
}

function newerStable(version: string, latest: string): boolean {
  const [major, minor, patch] = latest.split('.').map(Number);
  const [nextMajor, nextMinor, nextPatch] = version.split('.').map(Number);
  if (nextMajor !== major) return Number(nextMajor) > Number(major);
  if (nextMinor !== minor) return Number(nextMinor) > Number(minor);
  return Number(nextPatch) > Number(patch);
}

/**
 * Report whether npm already serves this exact archive. Throws if npm holds other bytes for the
 * version, or if publishing it would move latest back.
 */
export async function isPublished(
  version: string,
  archive: Buffer,
  request = fetch,
): Promise<boolean> {
  const response = await request(`${registry}/${name.replaceAll('/', '%2f')}?write=true`, {
    redirect: 'error',
    signal: AbortSignal.timeout(60_000),
  });
  if (response.status !== 200) {
    throw new Error(`Cannot read ${name} versions from npm (HTTP ${response.status}).`);
  }
  const data = (await response.json()) as RegistryData;
  const latest = data?.['dist-tags']?.latest;
  const versions = data?.versions;
  if (
    data?.name !== name ||
    !stable.test(latest) ||
    versions?.[latest]?.version !== latest ||
    versions[latest]?.name !== name ||
    typeof data.time?.[latest] !== 'string' ||
    Object.values(data['dist-tags']).some((tag) => versions[tag]?.version !== tag) ||
    (Object.hasOwn(data.time, version) && !Object.hasOwn(versions, version))
  ) {
    throw new Error(`Incomplete npm registry response for ${name}. Refusing to publish.`);
  }
  const existing = versions[version];
  if (Object.hasOwn(versions, version)) {
    const integrity = `sha512-${createHash('sha512').update(archive).digest('base64')}`;
    if (
      existing?.name !== name ||
      existing.version !== version ||
      existing.dist?.integrity !== integrity
    ) {
      throw new Error(
        `The integrity of ${name}@${version} on npm differs from the tested archive.`,
      );
    }
    return true;
  }
  if (stable.test(version) && !newerStable(version, latest)) {
    throw new Error(`Refusing to move latest from ${latest} back to ${version}.`);
  }
  return false;
}

async function downloadPackage(version: string, timeout: number): Promise<Buffer> {
  const cwd = mkdtempSync(join(tmpdir(), 'n8n-permit-consumer-'));
  try {
    await run(
      'npm',
      [
        'pack',
        `${name}@${version}`,
        '--prefer-online',
        '--ignore-scripts',
        '--fetch-retries=0',
        '--color=false',
        '--registry',
        registry,
        '--cache',
        join(cwd, 'cache'),
      ],
      { cwd, timeout },
    );
    return readFileSync(join(cwd, `permitio-n8n-nodes-permitio-${version}.tgz`));
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
}

const transient = new Set([
  'E404',
  'ETARGET',
  'E429',
  'E500',
  'E502',
  'E503',
  'E504',
  'EAI_AGAIN',
  'ECONNECTIONTIMEOUT',
  'ECONNREFUSED',
  'ECONNRESET',
  'EIDLETIMEOUT',
  'ENOTFOUND',
  'ERESPONSETIMEOUT',
  'ERR_SOCKET_TIMEOUT',
  'ETIMEDOUT',
  'ETRANSFERTIMEOUT',
]);

/** Fetch this exact version from an empty cache, allowing ten minutes for npm propagation. */
export async function verifyPublished(
  version: string,
  archive: Buffer,
  download = downloadPackage,
  now = Date.now,
  wait: (ms: number) => Promise<void> = sleep,
): Promise<void> {
  const deadline = now() + 600_000;
  let remaining = deadline - now();
  while (remaining > 0) {
    try {
      const downloaded = await download(version, Math.min(60_000, remaining));
      if (!archive.equals(downloaded)) {
        throw new Error(`Downloaded ${name}@${version} differs from the tested archive.`);
      }
      return;
    } catch (error) {
      const failure = error as { stderr?: string; killed?: boolean; code?: string };
      const code =
        /^npm error code (?<code>\S+)$/mu.exec(failure.stderr ?? '')?.groups?.['code'] ??
        failure.code;
      if (!failure.killed && !transient.has(code ?? '')) throw error;
      const delay = Math.min(15_000, deadline - now());
      if (delay > 0) await wait(delay);
      remaining = deadline - now();
    }
  }
  throw new Error(
    `npm did not serve ${name}@${version} within 10 minutes. Re-run failed jobs to verify again.`,
  );
}

function output(key: string, value: string): void {
  const path = process.env['GITHUB_OUTPUT'];
  if (!path) throw new Error('GITHUB_OUTPUT is missing.');
  const delimiter = randomUUID();
  appendFileSync(path, `${key}<<${delimiter}\n${value}\n${delimiter}\n`);
}

/** Reject both extra files and missing n8n entry points before uploading the candidate. */
export function checkFiles(files: string[]): void {
  const allowed = new Set([
    'package/LICENSE.md',
    'package/README.md',
    'package/package.json',
    'package/dist/package.json',
    'package/dist/credentials/PermitApi.credentials.js',
    'package/dist/credentials/PermitApi.credentials.d.ts',
    'package/dist/nodes/Permit/Permit.node.js',
    'package/dist/nodes/Permit/Permit.node.d.ts',
    'package/dist/nodes/Permit/permit.svg',
  ]);
  if (files.length !== allowed.size || files.some((file) => !allowed.delete(file))) {
    throw new Error('Unexpected or missing n8n package files. Check the archive contents.');
  }
}

if (process.argv[1] === import.meta.filename) {
  const command = process.argv[2];
  const archive = readFileSync(archivePath);
  const files = execFileSync('tar', ['-tzf', archivePath], { encoding: 'utf8' }).trim().split('\n');
  checkFiles(files);
  const manifest = JSON.parse(
    execFileSync('tar', ['-xOzf', archivePath, 'package/package.json'], { encoding: 'utf8' }),
  ) as { name: string; version: string };
  const { version } = manifest;
  const reviewed = JSON.parse(readFileSync('package.json', 'utf8')) as { version: string };
  if (manifest.name !== name || version !== reviewed.version) {
    throw new Error('The archive must match the reviewed n8n node name and version.');
  }
  const sha256 = createHash('sha256').update(archive).digest('hex');
  const sbom = createHash('sha256').update(readFileSync(sbomPath)).digest('hex');
  if (command === 'candidate') {
    output('version', version);
    output('channel', releaseChannel(version));
    output('sha256', sha256);
    output('sbom', sbom);
  } else {
    if (sha256 !== process.env['EXPECTED_SHA256'] || sbom !== process.env['EXPECTED_SBOM']) {
      throw new Error('The downloaded archive or SBOM differs from the tested candidate.');
    }
    if (command === 'check') {
      output('published', String(await isPublished(version, archive)));
    } else if (command === 'verify') {
      await verifyPublished(version, archive);
    } else {
      throw new Error('Expected candidate, check or verify.');
    }
  }
}
