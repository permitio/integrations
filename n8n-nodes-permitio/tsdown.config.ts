import { writeFileSync } from 'node:fs';
import type { UserConfig } from 'tsdown';

const config: UserConfig = {
  entry: {
    'credentials/PermitApi.credentials': 'credentials/PermitApi.credentials.ts',
    'nodes/Permit/Permit.node': 'nodes/Permit/Permit.node.ts',
  },
  platform: 'node',
  target: 'node20',
  format: 'cjs',
  dts: true,
  // The n8n loader discovers CommonJS classes by the .node.js and .credentials.js suffixes.
  outExtensions: () => ({ js: '.js', dts: '.d.ts' }),
  copy: [{ from: 'nodes/Permit/permit.svg', to: 'dist/nodes/Permit' }],
  onSuccess() {
    writeFileSync('dist/package.json', '{"type":"commonjs"}\n');
  },
};

export default config;
