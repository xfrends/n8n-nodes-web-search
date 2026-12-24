import type {
	IAuthenticateGeneric,
	Icon,
	ICredentialTestRequest,
	ICredentialType,
	INodeProperties,
} from 'n8n-workflow';

export class WebSearchBraveApi implements ICredentialType {
	name = 'webSearchBraveApi';

	displayName = 'Web Search: Brave Search API';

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
			description: 'Create one at api-dashboard.search.brave.com',
		},
	];

	authenticate: IAuthenticateGeneric = {
		type: 'generic',
		properties: {
			headers: {
				'X-Subscription-Token': '={{$credentials.apiKey}}',
			},
		},
	};

	test: ICredentialTestRequest = {
		request: {
			url: 'https://api.search.brave.com/res/v1/web/search',
			qs: { q: 'n8n', count: 1 },
		},
	};
}
