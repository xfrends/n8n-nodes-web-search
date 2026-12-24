import type {
	IAuthenticateGeneric,
	Icon,
	ICredentialTestRequest,
	ICredentialType,
	INodeProperties,
} from 'n8n-workflow';

export class WebSearchTavilyApi implements ICredentialType {
	name = 'webSearchTavilyApi';

	displayName = 'Web Search: Tavily API';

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
			description: 'Create one at app.tavily.com',
		},
	];

	authenticate: IAuthenticateGeneric = {
		type: 'generic',
		properties: {
			headers: {
				Authorization: '=Bearer {{$credentials.apiKey}}',
			},
		},
	};

	test: ICredentialTestRequest = {
		request: { url: 'https://api.tavily.com/usage' },
	};
}
