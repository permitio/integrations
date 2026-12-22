import type { IExecuteFunctions } from 'n8n-workflow';
import { expect, it } from 'vitest';
import { Permit } from '#nodes/Permit/Permit.node';

function check(response: unknown, continueOnFail = true) {
  const context = {
    getNode: () => ({ name: 'Permit', type: 'permit', parameters: { operation: 'check' } }),
    getInputData: () => [{ json: {} }],
    getNodeParameter: (name: string, _index: number, fallback: unknown) =>
      name === 'operation' ? 'check' : fallback,
    getCredentials: () => ({ pdpUrl: 'https://pdp.example.test' }),
    continueOnFail: () => continueOnFail,
    helpers: { httpRequestWithAuthentication: () => response },
  };
  return new Permit().execute.call(context as unknown as IExecuteFunctions);
}

it.each([
  '{"status":"private"}',
  '{"allow":null}',
  '{"allow":"true"}',
  '{"allow":1}',
  '[{"allow":true}]',
  '[]',
  '"private"',
  'null',
])('fails a check that got %s instead of a decision', async (response) => {
  const error =
    'The PDP URL returned an unexpected response. Check that it is the address of a Permit PDP.';
  await expect(check(JSON.parse(response))).resolves.toEqual([
    [{ json: { allow: false, error }, pairedItem: { item: 0 } }],
  ]);
  await expect(check(JSON.parse(response), false)).rejects.toMatchObject({
    name: 'NodeOperationError',
    message: error,
  });
});

it.each([true, false])('returns the whole answer for a decision of %j', async (allow) => {
  const answer = { allow, result: allow, query: { user: 'alice' } };
  await expect(check(answer)).resolves.toEqual([[{ json: answer, pairedItem: { item: 0 } }]]);
});
