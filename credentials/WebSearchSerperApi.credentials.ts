import type {
	IAuthenticateGeneric,
	Icon,
	ICredentialTestRequest,
	ICredentialType,
	INodeProperties,
} from 'n8n-workflow';

export class WebSearchSerperApi implements ICredentialType {
	name = 'webSearchSerperApi';

	displayName = 'Web Search: Serper API';

	icon: Icon = { light: 'file:../icons/webSearch.svg', dark: 'file:../icons/webSearch.dark.svg' };

	documentationUrl = 'https://github.com/xfrends/n8n-nodes-web-search#credentials';

	properties: INodeProperties[] = [
		{
			displayName: 'API Key',
			name: 'apiKey',
			type: 'string',
			typeOptions: { password: true },
			required: true,
			default: '',
			description: 'Create one at serper.dev',
		},
	];

	authenticate: IAuthenticateGeneric = {
		type: 'generic',
		properties: {
			headers: {
				'X-API-KEY': '={{$credentials.apiKey}}',
			},
		},
	};

	test: ICredentialTestRequest = {
		request: { url: 'https://google.serper.dev/account' },
	};
}
