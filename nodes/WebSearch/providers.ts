import { asList, asObject, asText, cleanText, queryWithDomains } from './helpers';
import type { Provider, ProviderName, SearchInput } from './types';

/** Tavily expects a country name such as `indonesia` instead of a code. */
function countryName(code: string): string {
	try {
		return (new Intl.DisplayNames(['en'], { type: 'region' }).of(code) ?? '').toLowerCase();
	} catch {
		return '';
	}
}

const tavily: Provider = {
	label: 'Tavily',
	credential: 'webSearchTavilyApi',
	buildRequest: (input) => ({
		method: 'POST',
		url: 'https://api.tavily.com/search',
		body: {
			query: input.query,
			topic: input.searchType === 'news' ? 'news' : 'general',
			max_results: input.maxResults,
			include_answer: input.includeAnswer,
			include_published_date: true,
			...(input.timeRange !== 'any' ? { time_range: input.timeRange } : {}),
			// Tavily only accepts a country for general searches.
			...(input.country && input.searchType === 'web'
				? { country: countryName(input.country) }
				: {}),
			...(input.language ? { language: input.language } : {}),
			...(input.includeDomains.length ? { include_domains: input.includeDomains } : {}),
			...(input.excludeDomains.length ? { exclude_domains: input.excludeDomains } : {}),
		},
	}),
	parseResponse: (response) => {
		const data = asObject(response);
		return {
			answer: asText(data.answer),
			results: asList(data.results).map((result) => ({
				title: asText(result.title),
				url: asText(result.url),
				snippet: asText(result.content),
				publishedDate: asText(result.published_date),
			})),
		};
	},
};

// Brave rejects languages outside this list, Indonesian among them, so those are left out.
const BRAVE_LANGUAGES = new Set(
	(
		'ar eu bn bg ca hr cs da nl en et fi fr gl de el gu he hi hu is it kn ko lv lt ms ml mr nb ' +
		'pl pa ro ru sr sk sl es sv ta te th tr uk vi'
	).split(' '),
);
const BRAVE_ALIASES: Record<string, string> = {
	ja: 'jp',
	no: 'nb',
	pt: 'pt-br',
	zh: 'zh-hans',
};

function braveLanguage(language: string): string {
	return BRAVE_ALIASES[language] ?? (BRAVE_LANGUAGES.has(language) ? language : '');
}

const brave: Provider = {
	label: 'Brave Search',
	credential: 'webSearchBraveApi',
	buildRequest: (input) => {
		const freshness = { any: '', day: 'pd', week: 'pw', month: 'pm', year: 'py' }[input.timeRange];
		const language = braveLanguage(input.language);
		return {
			method: 'GET',
			url: `https://api.search.brave.com/res/v1/${input.searchType}/search`,
			qs: {
				q: queryWithDomains(input),
				count: input.maxResults,
				// Without a country Brave falls back to the United States.
				country: input.country || 'ALL',
				...(input.searchType === 'web' ? { text_decorations: false, result_filter: 'web' } : {}),
				...(freshness ? { freshness } : {}),
				...(language ? { search_lang: language } : {}),
			},
		};
	},
	parseResponse: (response, input) => {
		const data = asObject(response);
		const results = input.searchType === 'news' ? data.results : asObject(data.web).results;
		return {
			results: asList(results).map((result) => ({
				title: asText(result.title),
				url: asText(result.url),
				snippet: [
					asText(result.description),
					...(Array.isArray(result.extra_snippets) ? result.extra_snippets.map(asText) : []),
				].join(' '),
				publishedDate: asText(result.page_age) || asText(result.age),
			})),
		};
	},
};

const serper: Provider = {
	label: 'Serper',
	credential: 'webSearchSerperApi',
	buildRequest: (input) => ({
		method: 'POST',
		url: `https://google.serper.dev/${input.searchType === 'news' ? 'news' : 'search'}`,
		body: {
			q: queryWithDomains(input),
			num: input.maxResults,
			...(input.country ? { gl: input.country.toLowerCase() } : {}),
			...(input.language ? { hl: input.language } : {}),
			...(input.timeRange !== 'any' ? { tbs: `qdr:${input.timeRange[0]}` } : {}),
		},
	}),
	parseResponse: (response, input) => {
		const data = asObject(response);
		const box = asObject(data.answerBox);
		return {
			answer: input.includeAnswer ? cleanText(box.answer) || cleanText(box.snippet) : '',
			results: asList(input.searchType === 'news' ? data.news : data.organic).map((result) => ({
				title: asText(result.title),
				url: asText(result.link),
				snippet: asText(result.snippet),
				publishedDate: asText(result.date),
			})),
		};
	},
};

const WEEK_IN_MS = 7 * 24 * 60 * 60 * 1000;

/** SearXNG documents no weekly range, so a month is requested and older results are dropped. */
function isTooOld(publishedDate: string, input: SearchInput): boolean {
	if (input.timeRange !== 'week') return false;
	const published = Date.parse(publishedDate);
	return !Number.isNaN(published) && Date.now() - published > WEEK_IN_MS;
}

const searxng: Provider = {
	label: 'SearXNG',
	credential: 'webSearchSearxngApi',
	buildRequest: (input, baseUrl) => ({
		method: 'GET',
		url: `${baseUrl.trim().replace(/\/+$/, '')}/search`,
		qs: {
			q: queryWithDomains(input),
			format: 'json',
			categories: input.searchType === 'news' ? 'news' : 'general',
			...(input.language
				? { language: input.country ? `${input.language}-${input.country}` : input.language }
				: {}),
			...(input.timeRange !== 'any'
				? { time_range: input.timeRange === 'week' ? 'month' : input.timeRange }
				: {}),
		},
	}),
	parseResponse: (response, input) => {
		const data = asObject(response);
		const first = Array.isArray(data.answers) ? data.answers[0] : undefined;
		return {
			// Older versions return plain strings, newer ones return objects.
			answer: input.includeAnswer ? cleanText(asObject(first).answer ?? first) : '',
			results: asList(data.results)
				.map((result) => ({
					title: asText(result.title),
					url: asText(result.url),
					snippet: asText(result.content),
					publishedDate: asText(result.publishedDate),
				}))
				.filter((result) => !isTooOld(result.publishedDate, input)),
		};
	},
};

export const providers: Record<ProviderName, Provider> = { tavily, brave, serper, searxng };
