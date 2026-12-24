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

const credentials = { apiKey: 'test-only', pdpUrl: 'https://pdp.example.test' };

// The parts of n8n's execution context that the node uses.
function execution(request, options = {}) {
  const parameters = { operation: 'check', user: 'alice', action: 'read', resource: 'invoice' };
  return {
    getInputData: () => [{ json: { body: { note: 'private' } } }],
    getNode: () => ({ name: 'Permit', type: `${packageName}.permit`, parameters: {} }),
    getNodeParameter: (name, _index, fallback) => parameters[name] ?? fallback,
    getCredentials: () => credentials,
    continueOnFail: () => true,
    helpers: { httpRequestWithAuthentication: request },
    ...options,
  };
}

function verifyCredential(credential, Workflow) {
  const workflow = new Workflow({ nodes: [], connections: {}, active: false, nodeTypes: {} });
  const node = { name: 'Permit', parameters: {} };
  // N8n resolves the credential's request fields with the same call.
  function evaluate(value) {
    const keys = { $credentials: credentials };
    return workflow.expression.getSimpleParameterValue(node, value, 'internal', keys);
  }
  const { Authorization } = credential.authenticate.properties.headers;
  assert.equal(evaluate(Authorization), 'Bearer test-only');
  assert.equal(evaluate(credential.test.request.baseURL), credentials.pdpUrl);
}

async function verifyDecision(node, credentialName) {
  function request(name, options) {
    assert.equal(name, credentialName);
    assert.equal(options.baseURL, credentials.pdpUrl);
    assert.equal(options.url, '/allowed');
    assert.equal(options.body.user.key, 'alice');
    return { allow: true };
  }
  const result = await node.execute.call(
    execution(request, {
      getCredentials: (name) => {
        assert.equal(name, credentialName);
        return credentials;
      },
    }),
  );
  assert.deepEqual(result, [[{ json: { allow: true }, pairedItem: { item: 0 } }]]);
}

function rejected(httpCode) {
  return () => {
    throw Object.assign(new Error('private'), { httpCode });
  };
}

async function verifyFailures(node, NodeOperationError) {
  const tool = {
    getNode: () => ({ name: 'Permit', type: `${packageName}.permitTool`, parameters: {} }),
    getNodeParameter: (name) => (name === 'enableAbacCheck' ? true : 'check'),
  };
  const cases = [
    [/failed with status 401\./u, rejected('401')],
    [/failed without an HTTP status\./u, rejected('ECONNREFUSED')],
    [/unexpected response\./u, () => ({ status: 'private' })],
    [/Could not read the field "operation"/u, undefined, { getNodeParameter: rejected() }],
    [/Turn off Enable ABAC/u, undefined, tool],
  ];
  for (const [message, request, options] of cases) {
    const [[{ json }]] = await node.execute.call(execution(request, options));
    assert.deepEqual(Object.keys(json), ['allow', 'error']);
    assert.equal(json.allow, false);
    assert.match(json.error, message);
    assert.doesNotMatch(json.error, /private/u);
    await assert.rejects(
      node.execute.call(execution(request, { ...options, continueOnFail: () => false })),
      (error) => {
        assert.ok(error instanceof NodeOperationError);
        assert.match(error.message, message);
        assert.equal(error.context.itemIndex, 0);
        assert.doesNotMatch(JSON.stringify(error), /private/u);
        return true;
      },
    );
  }
}

async function verifyErrorOnly(node) {
  const cases = [
    { parameters: { operation: 'check' }, onError: 'continueErrorOutput' },
    { parameters: { operation: 'getUserPermissions' } },
    { parameters: { operation: 'getAuthorizedUsers' } },
  ];
  for (const settings of cases) {
    const context = execution(rejected('401'), {
      getNode: () => ({ name: 'Permit', type: `${packageName}.permit`, ...settings }),
      getNodeParameter: (name, _index, fallback) => settings.parameters[name] ?? fallback,
    });
    const [[{ json }]] = await node.execute.call(context);
    assert.deepEqual(Object.keys(json), ['error']);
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

  const workflowApi = load('n8n-workflow');
  // Some n8n versions register the evaluator when they start. It is a dependency of n8n-workflow.
  if (workflowApi.Expression.registerLegacyEvaluator) {
    const { Tournament } = createRequire(load.resolve('n8n-workflow'))('@n8n/tournament');
    workflowApi.Expression.registerLegacyEvaluator(Tournament);
  }
  verifyCredential(credential, workflowApi.Workflow);
  await verifyDecision(node, credential.name);
  await verifyFailures(node, workflowApi.NodeOperationError);
  await verifyErrorOnly(node);
}

// The fixture resolves the installed workflow peer but always reads the packed node.
const fixture = mkdtempSync(resolve('node_modules/.consumer-'));
try {
  unpack(fixture);
  await verifyPackage(fixture);
} finally {
  rmSync(fixture, { recursive: true, force: true });
}
