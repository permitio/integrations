import type { IDataObject, IExecuteFunctions, IHttpRequestOptions } from 'n8n-workflow';
import { describe, expect, it, vi } from 'vitest';
import { Permit } from '#nodes/Permit/Permit.node';

const check = { operation: 'check', user: 'alice', action: 'read', resource: 'invoice' };
const authorized = {
  operation: 'getAuthorizedUsers',
  authorizedUsersAction: 'read',
  authorizedUsersResourceType: 'invoice',
};

function workflow(
  parameters: IDataObject[],
  options: {
    inputs?: IDataObject[];
    pdpUrl?: string;
    continueOnFail?: boolean;
  } = {},
) {
  const request = vi
    .fn<(credential: string, options: IHttpRequestOptions) => Promise<unknown>>()
    .mockResolvedValue({ allow: true });
  const credentials = vi.fn().mockResolvedValue({
    pdpUrl: options.pdpUrl ?? ' https://pdp.example.test/api ',
  });
  const context = {
    getNode: () => ({ name: 'Permit', type: 'permit', parameters: {} }),
    getInputData: () =>
      parameters.map((_parameters, index) => ({ json: options.inputs?.[index] ?? {} })),
    getNodeParameter: (key: string, index: number, fallback: unknown) =>
      parameters[index]?.[key] ?? fallback,
    getCredentials: credentials,
    continueOnFail: () => options.continueOnFail ?? false,
    helpers: { httpRequestWithAuthentication: request },
  };
  return {
    context,
    request,
    credentials,
    execute: () => new Permit().execute.call(context as unknown as IExecuteFunctions),
  };
}

describe('Permit node', () => {
  it('checks each input with n8n authentication and returns the original decisions', async () => {
    const { execute, credentials, request } = workflow(
      [check, { ...check, user: 'bob', resourceKey: '42', tenant: 'acme', enableAbacCheck: true }],
      { inputs: [{ body: { ignore: true } }, { body: { amount: 12 } }] },
    );
    request.mockResolvedValueOnce({ allow: false });
    await expect(execute()).resolves.toEqual([
      [
        { json: { allow: false }, pairedItem: { item: 0 } },
        { json: { allow: true }, pairedItem: { item: 1 } },
      ],
    ]);
    expect(credentials).toHaveBeenCalledWith('permitApi');
    expect(request).toHaveBeenNthCalledWith(1, 'permitApi', {
      method: 'POST',
      baseURL: 'https://pdp.example.test/api',
      url: '/allowed',
      json: true,
      disableFollowRedirect: true,
      body: {
        user: { key: 'alice' },
        action: 'read',
        resource: { type: 'invoice', tenant: 'default' },
      },
    });
    expect(request.mock.calls[1]?.[1].body).toEqual({
      user: { key: 'bob' },
      action: 'read',
      resource: { type: 'invoice', key: '42', tenant: 'acme', attributes: { amount: 12 } },
    });
  });

  it('omits missing or empty ABAC attributes without inventing a resource key', async () => {
    const abac = { ...check, enableAbacCheck: true };
    const { execute, request } = workflow([abac, abac], { inputs: [{}, { body: {} }] });
    await execute();
    for (const [, { body }] of request.mock.calls) {
      expect(body).toMatchObject({ resource: { tenant: 'default', type: 'invoice' } });
      expect(body).not.toHaveProperty('resource.attributes');
      expect(body).not.toHaveProperty('resource.key');
    }
  });

  it('trims resource filters and only enables user ABAC when requested', async () => {
    const permissions = { operation: 'getUserPermissions', userPermissionsUser: 'alice' };
    const { execute, request } = workflow([
      { ...permissions, resourceTypes: ' invoice, , note,', enableAbac: true },
      { ...permissions, resourceTypes: ' , ' },
    ]);
    await execute();
    expect(request.mock.calls[0]?.[1]).toMatchObject({
      url: '/user-permissions',
      body: {
        user: { key: 'alice' },
        resource_types: ['invoice', 'note'],
        context: { enable_abac_user_permissions: true },
      },
    });
    expect(request.mock.calls[1]?.[1].body).toEqual({ user: { key: 'alice' } });
  });

  it('normalizes authorized user results and preserves item links for lists', async () => {
    const { execute, request } = workflow([
      authorized,
      {
        ...authorized,
        resourceAttributes: '{"amount":123}',
        enableAbacUsers: true,
        authorizedUsersTenant: 'acme',
      },
      { ...authorized, resourceAttributes: { category: 'meals' } },
    ]);
    request
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ id: 'alice' }, { id: 'bob' }])
      .mockResolvedValueOnce({ users: {} });
    await expect(execute()).resolves.toEqual([
      [
        { json: { id: 'alice' }, pairedItem: { item: 1 } },
        { json: { id: 'bob' }, pairedItem: { item: 1 } },
        { json: { users: {} }, pairedItem: { item: 2 } },
      ],
    ]);
    expect(request.mock.calls[0]?.[1].body).toEqual({
      action: 'read',
      resource: { type: 'invoice', tenant: 'default', attributes: {} },
    });
    expect(request.mock.calls[1]?.[1]).toMatchObject({
      url: '/authorized_users',
      body: {
        action: 'read',
        resource: { type: 'invoice', tenant: 'acme', attributes: { amount: 123 } },
        context: { enable_abac_authorized_users: true },
      },
    });
    expect(request.mock.calls[2]?.[1].body).toMatchObject({
      resource: { attributes: { category: 'meals' } },
    });
  });

  it.each(['not JSON', '[]', 'null', 123, []])('rejects invalid attributes %j', async (value) => {
    const { execute, request } = workflow([{ ...authorized, resourceAttributes: value }]);
    await expect(execute()).rejects.toMatchObject({
      name: 'NodeOperationError',
      message: expect.stringContaining('Resource attributes'),
    });
    expect(request).not.toHaveBeenCalled();
  });

  it.each([
    '',
    'ftp://pdp.example',
    'https://user:password@pdp.example',
    'https://pdp.example?key=test',
    'https://pdp.example#fragment',
  ])('rejects invalid or ambiguous PDP URLs before sending credentials', async (pdpUrl) => {
    const { execute, request } = workflow([check], { pdpUrl });
    await expect(execute()).rejects.toThrow('Set the Permit PDP URL');
    expect(request).not.toHaveBeenCalled();
  });

  it('reports unsupported operations or invalid parameters without an HTTP request', async () => {
    const { execute, request } = workflow(
      [{ operation: 'missing' }, { ...check, user: ['alice'] }],
      {
        continueOnFail: true,
      },
    );
    await expect(execute()).resolves.toEqual([
      [
        {
          json: { allow: false, error: 'Choose a supported Permit operation.' },
          pairedItem: { item: 0 },
        },
        { json: { allow: false, error: 'Expected a text parameter.' }, pairedItem: { item: 1 } },
      ],
    ]);
    expect(request).not.toHaveBeenCalled();
  });

  it('refuses ABAC attributes from an AI Agent, because the model writes the input item', async () => {
    const { context, execute, request } = workflow([{ ...check, enableAbacCheck: true }, check], {
      inputs: [{ body: { approved: true } }, { body: { approved: true } }],
      continueOnFail: true,
    });
    context.getNode = () => ({
      name: 'Permit',
      type: '@permitio/n8n-nodes-permitio.permitTool',
      parameters: {},
    });
    await expect(execute()).resolves.toEqual([
      [
        {
          json: { allow: false, error: expect.stringContaining('Turn off Enable ABAC') },
          pairedItem: { item: 0 },
        },
        { json: { allow: true }, pairedItem: { item: 1 } },
      ],
    ]);
    expect(request).toHaveBeenCalledTimes(1);
    expect(request.mock.calls[0]?.[1].body).not.toHaveProperty('resource.attributes');
  });

  it('sends a number from an expression as text', async () => {
    const { execute, request } = workflow([{ ...check, user: 42, resourceKey: 0 }]);
    await execute();
    expect(request.mock.calls[0]?.[1].body).toMatchObject({
      user: { key: '42' },
      resource: { key: '0' },
    });
  });

  it.each([true, false])('names only the field of a failed expression (%j)', async (goesOn) => {
    const { context, execute, request } = workflow([check], { continueOnFail: goesOn });
    context.getNodeParameter = () => {
      throw new Error('Unexpected token in "private item data"');
    };
    const message = 'Could not read the field "operation". Check its expression.';
    await (goesOn
      ? expect(execute()).resolves.toEqual([
          [{ json: { allow: false, error: message }, pairedItem: { item: 0 } }],
        ])
      : expect(execute()).rejects.toMatchObject({
          name: 'NodeOperationError',
          message,
          context: { itemIndex: 0 },
        }));
    expect(request).not.toHaveBeenCalled();
  });

  it('continues after upstream failures without leaking request details', async () => {
    const { execute, request } = workflow([check, check, check], { continueOnFail: true });
    request
      .mockRejectedValueOnce(new Error('private request details'))
      .mockResolvedValueOnce([{ ok: true }, 'invalid']);
    const result = await execute();
    expect(result).toEqual([
      [
        {
          json: { allow: false, error: expect.stringContaining('PDP request failed') },
          pairedItem: { item: 0 },
        },
        {
          json: { allow: false, error: expect.stringContaining('unexpected response') },
          pairedItem: { item: 1 },
        },
        { json: { allow: true }, pairedItem: { item: 2 } },
      ],
    ]);
    expect(JSON.stringify(result)).not.toContain('private request details');
  });

  it.each([
    ['401', 'with status 401.'],
    [502, 'with status 502.'],
    ['302', 'with status 302.'],
    ['ECONNREFUSED', 'without an HTTP status.'],
    ['401 private', 'without an HTTP status.'],
    [undefined, 'without an HTTP status.'],
  ])('reports only the HTTP status for a failure with code %j', async (httpCode, text) => {
    const { execute, request } = workflow([check], { continueOnFail: true });
    request.mockRejectedValueOnce(
      Object.assign(new Error('private request details'), { httpCode, description: 'private' }),
    );
    const [[item] = []] = await execute();
    expect(item?.json).toEqual({
      allow: false,
      error: expect.stringContaining(`Permit PDP request failed ${text}`),
    });
    expect(JSON.stringify(item)).not.toContain('private');
  });

  it('stops on network errors and exposes only an actionable n8n error', async () => {
    const { execute, request } = workflow([check, check]);
    request.mockRejectedValueOnce(new Error('private request details'));
    await expect(execute()).rejects.toMatchObject({
      name: 'NodeOperationError',
      message: expect.stringMatching(/^Permit PDP request failed without an HTTP status\./u),
      context: { itemIndex: 0 },
    });
    expect(request).toHaveBeenCalledTimes(1);
  });

  it('does not send requests when no items are supplied', async () => {
    const { execute, request } = workflow([]);
    await expect(execute()).resolves.toEqual([[]]);
    expect(request).not.toHaveBeenCalled();
  });
});
