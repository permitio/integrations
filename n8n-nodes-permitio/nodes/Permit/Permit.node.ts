import {
  type IExecuteFunctions,
  type INodeExecutionData,
  type INodeType,
  type INodeTypeDescription,
  NodeOperationError,
} from 'n8n-workflow';
import {
  PermitInputError,
  requestForItem,
  responseItems,
  validatePdpUrl,
} from '#nodes/Permit/utils/permit-api-client';

export class Permit implements INodeType {
  description: INodeTypeDescription = {
    displayName: 'Permit',
    name: 'permit',
    icon: { light: 'file:permit.svg', dark: 'file:permit.svg' },
    group: ['transform'],
    version: 1,
    subtitle: '={{$parameter["operation"]}}',
    description: 'Interact with Permit.io authorization service',
    defaults: {
      name: 'Permit',
    },
    inputs: ['main'],
    outputs: ['main'],
    credentials: [
      {
        name: 'permitApi',
        required: true,
      },
    ],
    properties: [
      {
        displayName: 'Operation',
        name: 'operation',
        type: 'options',
        noDataExpression: true,
        options: [
          {
            name: 'Check',
            value: 'check',
            description: 'Check if user has permission',
            action: 'Check permission',
          },
          {
            name: 'Get User Permissions',
            value: 'getUserPermissions',
            description: 'Get all permissions for a user',
            action: 'Get user permissions',
          },
          {
            name: 'Get Authorized Users',
            value: 'getAuthorizedUsers',
            description: 'Get users authorized for an action',
            action: 'Get authorized users',
          },
        ],
        default: 'check',
      },
      {
        displayName: 'User',
        name: 'user',
        type: 'string',
        displayOptions: {
          show: {
            operation: ['check'],
          },
        },
        default: '',
        description: 'User identifier',
        required: true,
      },
      {
        displayName: 'Action',
        name: 'action',
        type: 'string',
        displayOptions: {
          show: {
            operation: ['check'],
          },
        },
        default: '',
        description: 'Action to check',
        required: true,
      },
      {
        displayName: 'Tenant',
        name: 'tenant',
        type: 'string',
        displayOptions: {
          show: {
            operation: ['check'],
          },
        },
        default: 'default',
        description: 'The tenant (defaults to "default")',
      },
      {
        displayName: 'Resource',
        name: 'resource',
        type: 'string',
        displayOptions: {
          show: {
            operation: ['check'],
          },
        },
        default: '',
        description: 'Resource to check access to',
        required: true,
      },
      {
        displayName: 'Enable ABAC',
        name: 'enableAbacCheck',
        type: 'boolean',
        displayOptions: {
          show: {
            operation: ['check'],
          },
        },
        default: false,
        description: 'Whether to enable ABAC with auto-extracted attributes',
      },
      {
        displayName: 'Resource Key',
        name: 'resourceKey',
        type: 'string',
        displayOptions: {
          show: {
            operation: ['check'],
          },
        },
        default: '',
        description: 'Specific resource instance key (required for ReBAC)',
        placeholder: 'gpt4',
      },
      {
        displayName: 'User',
        name: 'userPermissionsUser',
        type: 'string',
        displayOptions: {
          show: {
            operation: ['getUserPermissions'],
          },
        },
        default: '',
        required: true,
        placeholder: 'user@example.com',
        description: 'The user key to get permissions for',
      },
      {
        displayName: 'Resource Types',
        name: 'resourceTypes',
        type: 'string',
        displayOptions: {
          show: {
            operation: ['getUserPermissions'],
          },
        },
        default: '',
        placeholder: 'document,__tenant',
        description: 'Comma-separated list of resource types to filter by (optional)',
      },
      {
        displayName: 'Enable ABAC',
        name: 'enableAbac',
        type: 'boolean',
        displayOptions: {
          show: {
            operation: ['getUserPermissions'],
          },
        },
        default: false,
        description: 'Whether to enable ABAC user permissions',
      },

      {
        displayName: 'Action',
        name: 'authorizedUsersAction',
        type: 'string',
        displayOptions: {
          show: {
            operation: ['getAuthorizedUsers'],
          },
        },
        default: '',
        required: true,
        placeholder: 'read',
        description: 'The action to check authorization for',
      },
      {
        displayName: 'Resource Type',
        name: 'authorizedUsersResourceType',
        type: 'string',
        displayOptions: {
          show: {
            operation: ['getAuthorizedUsers'],
          },
        },
        default: '',
        required: true,
        placeholder: 'document',
        description: 'The type of resource',
      },
      {
        displayName: 'Tenant',
        name: 'authorizedUsersTenant',
        type: 'string',
        displayOptions: {
          show: {
            operation: ['getAuthorizedUsers'],
          },
        },
        default: 'default',
        description: 'The tenant (defaults to "default")',
      },
      {
        displayName: 'Resource Attributes (JSON)',
        name: 'resourceAttributes',
        type: 'json',
        displayOptions: {
          show: {
            operation: ['getAuthorizedUsers'],
          },
        },
        default: '{}',
        required: true,
        description: 'Resource attributes as JSON object',
      },
      {
        displayName: 'Enable ABAC',
        name: 'enableAbacUsers',
        type: 'boolean',
        displayOptions: {
          show: {
            operation: ['getAuthorizedUsers'],
          },
        },
        default: false,
        description: 'Whether to enable ABAC user permissions',
      },
    ],
  };

  /** Run each input through the configured PDP and preserve its n8n item linkage. */
  async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
    const inputs = this.getInputData();
    const output: INodeExecutionData[] = [];
    const credentials = await this.getCredentials('permitApi');
    const baseURL = validatePdpUrl(credentials['pdpUrl']);

    for (const [index, item] of inputs.entries()) {
      try {
        const request = requestForItem(this, index, item.json);
        const result: unknown = await this.helpers.httpRequestWithAuthentication.call(
          this,
          'permitApi',
          { ...request, method: 'POST', baseURL, json: true, disableFollowRedirect: true },
        );
        for (const json of responseItems(result)) {
          output.push({ json, pairedItem: { item: index } });
        }
      } catch (error) {
        // Upstream exceptions may contain the Authorization header or a request body.
        const message =
          error instanceof PermitInputError
            ? error.message
            : 'Permit PDP request failed. Check the PDP URL, API key and network connection.';
        if (!this.continueOnFail()) {
          throw new NodeOperationError(this.getNode(), message, { itemIndex: index });
        }
        output.push({ json: { error: message }, pairedItem: { item: index } });
      }
    }
    return [output];
  }
}
