import {
  type IDataObject,
  type IExecuteFunctions,
  type IHttpRequestOptions,
  NodeOperationError,
} from 'n8n-workflow';

type PermitRequest = Pick<IHttpRequestOptions, 'url' | 'body'>;

function isObject(value: unknown): value is IDataObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function attributes(context: IExecuteFunctions, index: number, value: unknown): IDataObject {
  if (value === undefined) return {};
  if (isObject(value)) return value;
  if (typeof value === 'string') {
    try {
      const parsed: unknown = JSON.parse(value);
      if (isObject(parsed)) return parsed;
    } catch {
      // JSON parser messages may include user data.
      throw new NodeOperationError(context.getNode(), 'Resource attributes must be valid JSON.', {
        itemIndex: index,
      });
    }
  }
  throw new NodeOperationError(context.getNode(), 'Resource attributes must be a JSON object.', {
    itemIndex: index,
  });
}

export function validatePdpUrl(context: IExecuteFunctions, value: unknown): string {
  const message =
    'Set the Permit PDP URL to an HTTP or HTTPS address without embedded credentials.';
  if (typeof value !== 'string' || !URL.canParse(value)) {
    throw new NodeOperationError(context.getNode(), message);
  }
  const url = new URL(value);
  if (
    !['http:', 'https:'].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  ) {
    throw new NodeOperationError(context.getNode(), message);
  }
  return value.trim();
}

/**
 * The output for a failed item. A failed check also says `allow: false`, so that a condition which only
 * looks for `false` can't take it for allowed. A lookup has no `allow` field.
 */
export function failedItem(context: IExecuteFunctions, error: string): IDataObject {
  // N8n moves an item to the error output only if it has no fields besides the error.
  const { onError, parameters } = context.getNode();
  const lookup = ['getUserPermissions', 'getAuthorizedUsers'].includes(
    String(parameters['operation']),
  );
  return lookup || onError === 'continueErrorOutput' ? { error } : { allow: false, error };
}

/** Whether an AI Agent runs the node. The input item then holds arguments that the model wrote. */
function isTool(context: IExecuteFunctions): boolean {
  return context.getNode().type.endsWith('.permitTool');
}

export function requestForItem(
  context: IExecuteFunctions,
  index: number,
  input: IDataObject,
): PermitRequest {
  function field(name: string, fallback: string | boolean): unknown {
    try {
      return context.getNodeParameter(name, index, fallback);
    } catch {
      // Expression errors may quote data from the item.
      throw new NodeOperationError(
        context.getNode(),
        `Could not read the field "${name}". Check its expression.`,
        { itemIndex: index },
      );
    }
  }
  function text(name: string): string {
    const value = field(name, '');
    // An expression such as {{ $json.id }} can resolve to a number. The PDP expects text.
    if (typeof value === 'number') return String(value);
    if (typeof value === 'string') return value;
    throw new NodeOperationError(context.getNode(), 'Expected a text parameter.', {
      itemIndex: index,
    });
  }
  const operation = text('operation');
  switch (operation) {
    case 'check': {
      const key = text('resourceKey');
      const abac = Boolean(field('enableAbacCheck', false));
      if (abac && isTool(context)) {
        throw new NodeOperationError(
          context.getNode(),
          'Turn off Enable ABAC. An AI Agent tool has no verified input item to read attributes from.',
          { itemIndex: index },
        );
      }
      const values = abac ? attributes(context, index, input['body']) : {};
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
      const abac = Boolean(field('enableAbac', false));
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
      const values = attributes(context, index, field('resourceAttributes', '{}'));
      const abac = Boolean(field('enableAbacUsers', false));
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
      throw new NodeOperationError(context.getNode(), 'Choose a supported Permit operation.', {
        itemIndex: index,
      });
    }
  }
}

/** The HTTP status n8n recorded for a failed request, if the server sent one. */
function httpStatus(error: unknown): string | undefined {
  // It also holds codes such as ECONNREFUSED.
  const code = isObject(error) ? String(error['httpCode']) : '';
  return /^[1-5]\d{2}$/u.test(code) ? code : undefined;
}

/** Send one request with the credential's API key. */
export async function sendRequest(
  context: IExecuteFunctions,
  index: number,
  request: PermitRequest & Pick<IHttpRequestOptions, 'baseURL'>,
): Promise<unknown> {
  try {
    return await context.helpers.httpRequestWithAuthentication.call(context, 'permitApi', {
      ...request,
      method: 'POST',
      json: true,
      disableFollowRedirect: true,
    });
  } catch (error) {
    // Upstream exceptions may contain the Authorization header or a request body.
    const status = httpStatus(error);
    throw new NodeOperationError(
      context.getNode(),
      status === undefined
        ? 'Permit PDP request failed without an HTTP status. Check the PDP URL and network connection.'
        : `Permit PDP request failed with status ${status}. Check the PDP URL and API key.`,
      { itemIndex: index },
    );
  }
}

/** The output items of a response. A check needs a decision, and a lookup may return a list. */
export function responseItems(
  context: IExecuteFunctions,
  index: number,
  url: PermitRequest['url'],
  value: unknown,
): IDataObject[] {
  const check = url === '/allowed';
  const rows: unknown[] = Array.isArray(value) && !check ? value : [value];
  const decided = isObject(value) && typeof value['allow'] === 'boolean';
  if ((check && !decided) || !rows.every((row) => isObject(row))) {
    throw new NodeOperationError(
      context.getNode(),
      'The PDP URL returned an unexpected response. Check that it is the address of a Permit PDP.',
      { itemIndex: index },
    );
  }
  return rows;
}
