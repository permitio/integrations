import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, posix, resolve } from 'node:path';

const packageName = '@permitio/n8n-nodes-permitio';
const expectedFiles = [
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

function unpack(fixture) {
  const archive = process.env.PERMIT_N8N_ARCHIVE
    ? resolve(process.env.PERMIT_N8N_ARCHIVE)
    : join(fixture, 'node.tgz');
  if (!process.env.PERMIT_N8N_ARCHIVE) {
    execFileSync('pnpm', ['pack', '--ignore-scripts', '--out', archive], { stdio: 'inherit' });
  }
  const entries = execFileSync('tar', ['-tzf', archive], { encoding: 'utf8' }).trim().split('\n');
  assert.deepEqual(entries.toSorted(), expectedFiles.toSorted(), 'Unexpected package contents');
  for (const file of expectedFiles) {
    const path = join(fixture, 'node_modules', packageName, file.slice('package/'.length));
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, execFileSync('tar', ['-xOzf', archive, file]));
  }
}

// The n8n loader resolves an icon path from the file that names it.
function verifyIcon(file, icon) {
  for (const path of [icon.light, icon.dark]) {
    const target = posix.join('package', posix.dirname(file), path.replace('file:', ''));
    assert.ok(expectedFiles.includes(target), `Missing icon ${target}`);
  }
}

async function verifyPackage(fixture) {
  const load = createRequire(join(fixture, 'consumer.cjs'));
  const { n8n } = load(`${packageName}/package.json`);
  assert.equal(n8n.n8nNodesApiVersion, 1);
  assert.deepEqual(n8n.nodes, ['dist/nodes/Permit/Permit.node.js']);
  assert.deepEqual(n8n.credentials, ['dist/credentials/PermitApi.credentials.js']);

  // The n8n loader constructs each named class from the paths in the manifest.
  const { Permit } = load(`${packageName}/${n8n.nodes[0]}`);
  const { PermitApi } = load(`${packageName}/${n8n.credentials[0]}`);
  const node = new Permit();
  const credential = new PermitApi();
  assert.equal(load(packageName).Permit, Permit);
  assert.equal(node.description.name, 'permit');
  assert.equal(node.description.version, 1);
  assert.equal(node.description.credentials[0].name, credential.name);
  verifyIcon(n8n.nodes[0], node.description.icon);
  verifyIcon(n8n.credentials[0], credential.icon);
  assert.deepEqual([node.description.inputs, node.description.outputs], [['main'], ['main']]);

  const { Expression } = load('n8n-workflow');
  const expression = new Expression({});
  const credentials = { apiKey: 'test-only', pdpUrl: 'https://pdp.example.test' };
  function evaluate(value) {
    return expression.resolveSimpleParameterValue(value, { $credentials: credentials });
  }
  assert.equal(
    evaluate(credential.authenticate.properties.headers.Authorization),
    'Bearer test-only',
  );
  assert.equal(evaluate(credential.test.request.baseURL), credentials.pdpUrl);

  const parameters = { operation: 'check', user: 'alice', action: 'read', resource: 'invoice' };
  const result = await node.execute.call({
    getInputData: () => [{ json: {} }],
    getNodeParameter: (name, _index, fallback) => parameters[name] ?? fallback,
    getCredentials: (name) => {
      assert.equal(name, credential.name);
      return credentials;
    },
    helpers: {
      httpRequestWithAuthentication(name, options) {
        assert.equal(name, credential.name);
        assert.equal(options.baseURL, credentials.pdpUrl);
        assert.equal(options.url, '/allowed');
        assert.equal(options.body.user.key, 'alice');
        return { allow: true };
      },
    },
  });
  assert.deepEqual(result, [[{ json: { allow: true }, pairedItem: { item: 0 } }]]);
}

// The fixture resolves the installed workflow peer but always reads the packed node.
const fixture = mkdtempSync(resolve('node_modules/.consumer-'));
try {
  unpack(fixture);
  await verifyPackage(fixture);
} finally {
  rmSync(fixture, { recursive: true, force: true });
}
