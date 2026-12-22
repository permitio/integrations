import { expect, it } from 'vitest';
import { Permit } from '#nodes/Permit/Permit.node';
import { PermitApi } from '#credentials/PermitApi.credentials';

it('keeps the operations, fields and defaults that workflows saved with 0.2.3 use', () => {
  const { name, version, properties } = new Permit().description;
  expect({ name, version }).toEqual({ name: 'permit', version: 1 });
  expect(properties[0]?.options).toMatchObject([
    { value: 'check' },
    { value: 'getUserPermissions' },
    { value: 'getAuthorizedUsers' },
  ]);
  expect(
    properties.map((field) => [
      field.displayOptions?.show?.['operation']?.[0],
      field.name,
      field.type,
      field.default,
    ]),
  ).toEqual([
    [undefined, 'operation', 'options', 'check'],
    ['check', 'user', 'string', ''],
    ['check', 'action', 'string', ''],
    ['check', 'tenant', 'string', 'default'],
    ['check', 'resource', 'string', ''],
    ['check', 'enableAbacCheck', 'boolean', false],
    ['check', 'resourceKey', 'string', ''],
    ['getUserPermissions', 'userPermissionsUser', 'string', ''],
    ['getUserPermissions', 'resourceTypes', 'string', ''],
    ['getUserPermissions', 'enableAbac', 'boolean', false],
    ['getAuthorizedUsers', 'authorizedUsersAction', 'string', ''],
    ['getAuthorizedUsers', 'authorizedUsersResourceType', 'string', ''],
    ['getAuthorizedUsers', 'authorizedUsersTenant', 'string', 'default'],
    ['getAuthorizedUsers', 'resourceAttributes', 'json', '{}'],
    ['getAuthorizedUsers', 'enableAbacUsers', 'boolean', false],
  ]);
});

it('keeps saved credential fields and validates through an authenticated PDP request', () => {
  const credential = new PermitApi();
  expect(credential.name).toBe('permitApi');
  expect(credential.properties).toMatchObject([
    { name: 'apiKey', typeOptions: { password: true }, required: true },
    { name: 'pdpUrl', default: 'https://cloudpdp.api.permit.io', required: true },
  ]);
  expect(credential.authenticate).toEqual({
    type: 'generic',
    properties: { headers: { Authorization: '=Bearer {{$credentials.apiKey}}' } },
  });
  expect(credential.test.request).toMatchObject({
    baseURL: '={{$credentials.pdpUrl}}',
    url: '/allowed',
    method: 'POST',
    disableFollowRedirect: true,
    body: { user: { key: 'test-user' }, action: 'read', resource: { type: 'test-resource' } },
  });
});
