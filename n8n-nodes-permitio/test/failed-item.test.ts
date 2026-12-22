import type { IExecuteFunctions } from 'n8n-workflow';
import { expect, it } from 'vitest';
import { failedItem } from '#nodes/Permit/utils/permit-api-client';

function failure(operation: string | undefined, onError?: string) {
  const context = { getNode: () => ({ parameters: { operation }, onError }) };
  return failedItem(context as unknown as IExecuteFunctions, 'reason');
}

it.each(['check', undefined, '={{ $json.operation }}'])('denies a failed %j', (operation) => {
  expect(failure(operation, 'continueRegularOutput')).toEqual({ allow: false, error: 'reason' });
  expect(failure(operation)).toEqual({ allow: false, error: 'reason' });
});

it.each(['getUserPermissions', 'getAuthorizedUsers'])('adds no decision to %s', (operation) => {
  expect(failure(operation, 'continueRegularOutput')).toEqual({ error: 'reason' });
});

it("returns only the error for n8n's error output", () => {
  expect(failure('check', 'continueErrorOutput')).toEqual({ error: 'reason' });
});
