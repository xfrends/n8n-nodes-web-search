export type ProviderName = 'tavily' | 'brave' | 'serper' | 'searxng';
export type SearchType = 'web' | 'news';
export type TimeRange = 'any' | 'day' | 'week' | 'month' | 'year';

export interface SearchInput {
	query: string;
	searchType: SearchType;
	timeRange: TimeRange;
	maxResults: number;
	/** Two-letter ISO 3166-1 code in upper case, or an empty string. */
	country: string;
	/** Two-letter ISO 639-1 code in lower case, or an empty string. */
	language: string;
	includeDomains: string[];
	excludeDomains: string[];
	includeAnswer: boolean;
	maxCharacters: number;
}

export interface SearchResult {
	position: number;
	title: string;
	url: string;
	snippet: string;
	source: string;
	publishedDate?: string;
}

export interface ParsedResponse {
	answer?: string;
	results: Array<Omit<SearchResult, 'position' | 'source'>>;
}

export interface ProviderRequest {
	method: 'GET' | 'POST';
	url: string;
	qs?: Record<string, string | number | boolean>;
	body?: Record<string, unknown>;
}

export interface Provider {
	label: string;
	credential: string;
	/** `baseUrl` is only used by self-hosted providers. */
	buildRequest(input: SearchInput, baseUrl: string): ProviderRequest;
	parseResponse(response: unknown, input: SearchInput): ParsedResponse;
}
