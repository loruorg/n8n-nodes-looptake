import type {
	IAuthenticateGeneric,
	Icon,
	ICredentialTestRequest,
	ICredentialType,
	INodeProperties,
} from 'n8n-workflow';

export class LooptakeApi implements ICredentialType {
	name = 'looptakeApi';

	displayName = 'Looptake API';

	icon: Icon = { light: 'file:../icons/looptake.svg', dark: 'file:../icons/looptake.dark.svg' };

	documentationUrl = 'https://looptake.com/integrations/n8n';

	properties: INodeProperties[] = [
		{
			displayName: 'API Key',
			name: 'apiKey',
			type: 'string',
			typeOptions: { password: true },
			default: '',
			required: true,
			placeholder: 'lt_live_...',
			description:
				'In Looptake, open Settings, then Developers, and create a key. Give it generations:read, generations:write and assets:write. The trigger also needs webhooks:write.',
		},
		{
			displayName: 'API URL',
			name: 'baseUrl',
			type: 'string',
			default: 'https://looptake.com/api/v1',
			required: true,
			description:
				'Keep it for Looptake Cloud. For your own server, enter its address and /api/v1, such as https://studio.example.com/api/v1.',
		},
	];

	authenticate: IAuthenticateGeneric = {
		type: 'generic',
		properties: { headers: { Authorization: '=Bearer {{$credentials.apiKey}}' } },
	};

	test: ICredentialTestRequest = {
		request: { baseURL: '={{$credentials.baseUrl.replace(/\\/+$/, "")}}', url: '/me' },
	};
}
