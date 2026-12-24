import type { Icon, ICredentialTestRequest, ICredentialType, INodeProperties } from 'n8n-workflow';

export class WebSearchSearxngApi implements ICredentialType {
	name = 'webSearchSearxngApi';

	displayName = 'Web Search: SearXNG API';

	icon: Icon = { light: 'file:../icons/webSearch.svg', dark: 'file:../icons/webSearch.dark.svg' };

	documentationUrl = 'https://github.com/xfrends/n8n-nodes-web-search#credentials';

	properties: INodeProperties[] = [
		{
			displayName: 'Base URL',
			name: 'baseUrl',
			type: 'string',
			required: true,
			default: '',
			placeholder: 'https://searxng.example.com',
			description: 'Address of your SearXNG server. Its JSON format must be enabled.',
		},
	];

	test: ICredentialTestRequest = {
		request: {
			baseURL: '={{$credentials.baseUrl}}',
			url: '/search',
			qs: { q: 'n8n', format: 'json' },
		},
	};
}
