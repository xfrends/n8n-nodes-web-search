import type {
	IDataObject,
	IExecuteFunctions,
	IHttpRequestOptions,
	INodeExecutionData,
	INodeType,
	INodeTypeDescription,
	JsonObject,
} from 'n8n-workflow';
import { NodeApiError, NodeConnectionTypes, NodeOperationError } from 'n8n-workflow';

import {
	asObject,
	asText,
	clampResults,
	finalizeResults,
	isObject,
	parseCode,
	parseDomains,
	parseSearchType,
	parseTimeRange,
} from './helpers';
import { providers } from './providers';
import type { ProviderName, SearchInput } from './types';

function readInput(context: IExecuteFunctions, itemIndex: number): SearchInput {
	const options = context.getNodeParameter('options', itemIndex, {}) as IDataObject;
	const query = asText(context.getNodeParameter('query', itemIndex)).trim();
	if (query === '') {
		throw new NodeOperationError(context.getNode(), 'The search query is empty', { itemIndex });
	}

	return {
		query,
		searchType: parseSearchType(context.getNodeParameter('searchType', itemIndex)),
		timeRange: parseTimeRange(context.getNodeParameter('timeRange', itemIndex)),
		maxResults: clampResults(context.getNodeParameter('maxResults', itemIndex)),
		country: parseCode(options.country, 'Country').toUpperCase(),
		language: parseCode(options.language, 'Language').toLowerCase(),
		includeDomains: parseDomains(options.includeDomains),
		excludeDomains: parseDomains(options.excludeDomains),
		includeAnswer: options.includeAnswer === true,
		maxCharacters: Number(options.maxCharacters ?? 1000) || 0,
	};
}

function explainFailure(error: unknown, provider: ProviderName) {
	const details = asObject(error);
	const status = Number(
		details.httpCode ?? details.statusCode ?? asObject(details.response).status ?? 0,
	);
	const { label } = providers[provider];

	if (provider === 'searxng' && status === 403) {
		return {
			message: 'SearXNG refused the request',
			description: 'Add "json" to search.formats in settings.yml, then restart SearXNG.',
		};
	}
	if (status === 401 || status === 403 || (provider === 'brave' && status === 422)) {
		return {
			message: `${label} rejected the request`,
			description: 'Check that the API key in the credential is correct and active.',
		};
	}
	if (status === 429 || status === 432 || status === 433) {
		return {
			message: `${label} usage limit reached`,
			description: 'Wait before searching again, or check the quota of your plan.',
		};
	}
	return { message: `${label} search failed` };
}

export class WebSearch implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Web Search',
		name: 'webSearch',
		icon: { light: 'file:webSearch.svg', dark: 'file:webSearch.dark.svg' },
		group: ['input'],
		version: [1],
		subtitle: '={{ $parameter["provider"] + ": " + $parameter["searchType"] }}',
		description:
			'Search the internet for current information and news. Returns the title, URL, snippet and date of each result.',
		defaults: {
			name: 'Web Search',
		},
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		usableAsTool: true,
		credentials: [
			{
				name: 'webSearchTavilyApi',
				required: true,
				displayOptions: { show: { provider: ['tavily'] } },
			},
			{
				name: 'webSearchBraveApi',
				required: true,
				displayOptions: { show: { provider: ['brave'] } },
			},
			{
				name: 'webSearchSerperApi',
				required: true,
				displayOptions: { show: { provider: ['serper'] } },
			},
			{
				name: 'webSearchSearxngApi',
				required: true,
				displayOptions: { show: { provider: ['searxng'] } },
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
						name: 'Search',
						value: 'search',
						description: 'Search web pages or news articles',
						action: 'Search the web or news',
					},
				],
				default: 'search',
			},
			{
				displayName: 'Provider',
				name: 'provider',
				type: 'options',
				required: true,
				noDataExpression: true,
				options: [
					{
						name: 'Brave Search',
						value: 'brave',
						description: 'Independent search index',
					},
					{
						name: 'SearXNG',
						value: 'searxng',
						description: 'Your own SearXNG server, without an API key',
					},
					{
						name: 'Serper',
						value: 'serper',
						description: 'Google Search results',
					},
					{
						name: 'Tavily',
						value: 'tavily',
						description: 'Built for AI agents, with longer extracts from each page',
					},
				],
				default: 'tavily',
			},
			{
				displayName: 'Query',
				name: 'query',
				type: 'string',
				required: true,
				default: '',
				placeholder: 'e.g. latest n8n release',
				description:
					'What to search for. Use a few specific keywords, as you would in a search engine.',
			},
			{
				displayName: 'Search Type',
				name: 'searchType',
				type: 'options',
				required: true,
				options: [
					{ name: 'News', value: 'news' },
					{ name: 'Web', value: 'web' },
				],
				default: 'web',
				description: 'Whether to search web pages or news articles',
			},
			{
				displayName: 'Time Range',
				name: 'timeRange',
				type: 'options',
				required: true,
				options: [
					{ name: 'Any Time', value: 'any' },
					{ name: 'Past Day', value: 'day' },
					{ name: 'Past Month', value: 'month' },
					{ name: 'Past Week', value: 'week' },
					{ name: 'Past Year', value: 'year' },
				],
				default: 'any',
				description: 'How recent the results must be',
			},
			{
				displayName: 'Max Results',
				name: 'maxResults',
				type: 'number',
				required: true,
				typeOptions: { minValue: 1, maxValue: 20 },
				default: 5,
				description: 'Maximum number of results to return, from 1 to 20',
			},
			{
				displayName: 'Options',
				name: 'options',
				type: 'collection',
				placeholder: 'Add option',
				default: {},
				options: [
					{
						displayName: 'Country',
						name: 'country',
						type: 'string',
						default: '',
						placeholder: 'e.g. ID',
						description:
							'Two-letter country code to prefer results from. SearXNG only uses it together with Language, and Tavily only for web searches.',
					},
					{
						displayName: 'Exclude Domains',
						name: 'excludeDomains',
						type: 'string',
						default: '',
						placeholder: 'e.g. pinterest.com, facebook.com',
						description: 'Comma-separated domains to leave out of the results',
					},
					{
						displayName: 'Include Answer',
						name: 'includeAnswer',
						type: 'boolean',
						default: false,
						description:
							'Whether to add a short direct answer when the provider has one. Not available for Brave Search.',
					},
					{
						displayName: 'Include Domains',
						name: 'includeDomains',
						type: 'string',
						default: '',
						placeholder: 'e.g. n8n.io, github.com',
						description: 'Comma-separated domains. Only results from these are returned.',
					},
					{
						displayName: 'Language',
						name: 'language',
						type: 'string',
						default: '',
						placeholder: 'e.g. en',
						description:
							'Two-letter language code to prefer. Brave Search ignores languages it does not support, such as Indonesian.',
					},
					{
						displayName: 'Max Characters per Result',
						name: 'maxCharacters',
						type: 'number',
						typeOptions: { minValue: 0 },
						default: 1000,
						description:
							'Longer snippets are cut to this length to save AI tokens. Use 0 for no limit.',
					},
				],
			},
		],
	};

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const items = this.getInputData();
		const returnData: INodeExecutionData[] = [];

		for (let itemIndex = 0; itemIndex < items.length; itemIndex++) {
			try {
				const name = this.getNodeParameter('provider', itemIndex) as ProviderName;
				const provider = providers[name];

				let input: SearchInput;
				try {
					input = readInput(this, itemIndex);
				} catch (error) {
					throw new NodeOperationError(this.getNode(), error as Error, { itemIndex });
				}

				let baseUrl = '';
				if (name === 'searxng') {
					const credentials = await this.getCredentials(provider.credential, itemIndex);
					baseUrl = asText(credentials.baseUrl);
				}

				let response: unknown;
				try {
					response = await this.helpers.httpRequestWithAuthentication.call(
						this,
						provider.credential,
						{
							...provider.buildRequest(input, baseUrl),
							json: true,
							timeout: 30000,
						} as IHttpRequestOptions,
					);
				} catch (error) {
					throw new NodeApiError(this.getNode(), error as JsonObject, {
						itemIndex,
						...explainFailure(error, name),
					});
				}
				if (!isObject(response)) {
					throw new NodeOperationError(
						this.getNode(),
						`${provider.label} did not return a JSON response`,
						{ itemIndex },
					);
				}

				const parsed = provider.parseResponse(response, input);
				const results = finalizeResults(parsed, input);
				returnData.push({
					json: {
						query: input.query,
						provider: name,
						resultCount: results.length,
						...(parsed.answer ? { answer: parsed.answer } : {}),
						...(results.length === 0
							? { message: 'No results found. Try fewer or different keywords.' }
							: {}),
						results: results as unknown as IDataObject[],
					},
					pairedItem: { item: itemIndex },
				});
			} catch (error) {
				if (!this.continueOnFail()) {
					// Both constructors return an error of their own type unchanged.
					if (error instanceof NodeApiError) {
						throw new NodeApiError(this.getNode(), error as unknown as JsonObject, { itemIndex });
					}
					throw new NodeOperationError(this.getNode(), error as Error, { itemIndex });
				}
				returnData.push({
					json: { error: (error as Error).message },
					pairedItem: { item: itemIndex },
				});
			}
		}

		return [returnData];
	}
}
