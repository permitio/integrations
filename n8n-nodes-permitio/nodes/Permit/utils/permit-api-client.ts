import type { IDataObject, IExecuteFunctions, IHttpRequestOptions } from 'n8n-workflow';

export class PermitInputError extends Error {
  override name = 'PermitInputError';
}

function isObject(value: unknown): value is IDataObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function attributes(value: unknown): IDataObject {
  if (value === undefined) return {};
  if (isObject(value)) return value;
  if (typeof value === 'string') {
    try {
      const parsed: unknown = JSON.parse(value);
      if (isObject(parsed)) return parsed;
    } catch {
      // JSON parser messages may include user data.
      throw new PermitInputError('Resource attributes must be valid JSON.');
    }
  }
  throw new PermitInputError('Resource attributes must be a JSON object.');
}

export function validatePdpUrl(value: unknown): string {
  const message =
    'Set the Permit PDP URL to an HTTP or HTTPS address without embedded credentials.';
  if (typeof value !== 'string' || !URL.canParse(value)) throw new PermitInputError(message);
  const url = new URL(value);
  if (
    !['http:', 'https:'].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  ) {
    throw new PermitInputError(message);
  }
  return value.trim();
}

export function requestForItem(
  context: IExecuteFunctions,
  index: number,
  input: IDataObject,
): Pick<IHttpRequestOptions, 'url' | 'body'> {
  function text(name: string): string {
    const value = context.getNodeParameter(name, index, '');
    if (typeof value !== 'string') throw new PermitInputError('Expected a text parameter.');
    return value;
  }
  const operation = text('operation');
  switch (operation) {
    case 'check': {
      const key = text('resourceKey');
      const values = context.getNodeParameter('enableAbacCheck', index, false)
        ? attributes(input['body'])
        : {};
      return {
        url: '/allowed',
        body: {
          user: { key: text('user') },
          action: text('action'),
          resource: {
            type: text('resource'),
            tenant: text('tenant') || 'default',
            ...(key && { key }),
            ...(Object.keys(values).length > 0 && { attributes: values }),
          },
        },
      };
    }
    case 'getUserPermissions': {
      const types = text('resourceTypes')
        .split(',')
        .map((type) => type.trim())
        .filter(Boolean);
      const abac = context.getNodeParameter('enableAbac', index, false);
      return {
        url: '/user-permissions',
        body: {
          user: { key: text('userPermissionsUser') },
          ...(types.length > 0 && { resource_types: types }),
          ...(abac && { context: { enable_abac_user_permissions: true } }),
        },
      };
    }
    case 'getAuthorizedUsers': {
      const values = attributes(context.getNodeParameter('resourceAttributes', index, '{}'));
      const abac = context.getNodeParameter('enableAbacUsers', index, false);
      return {
        url: '/authorized_users',
        body: {
          action: text('authorizedUsersAction'),
          resource: {
            type: text('authorizedUsersResourceType'),
            tenant: text('authorizedUsersTenant') || 'default',
            attributes: values,
          },
          ...(abac && { context: { enable_abac_authorized_users: true } }),
        },
      };
    }
    default: {
      throw new PermitInputError('Choose a supported Permit operation.');
    }
  }
}

export function responseItems(value: unknown): IDataObject[] {
  const rows: unknown[] = Array.isArray(value) ? value : [value];
  if (!rows.every((row) => isObject(row))) {
    throw new PermitInputError('The Permit PDP returned an unexpected response format.');
  }
  return rows;
}
