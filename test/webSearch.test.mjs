import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { describe, it } from 'node:test';

const require = createRequire(import.meta.url);
const { WebSearch } = require('../dist/nodes/WebSearch/WebSearch.node.js');
const { cleanText, truncate, parseDomains } = require('../dist/nodes/WebSearch/helpers.js');

const node = {
	id: '1',
	name: 'Web Search',
	type: 'webSearch',
	typeVersion: 1,
	position: [0, 0],
	parameters: {},
};

/** Runs the node with fake HTTP: `reply` is the response body, or an Error to throw. */
async function run(params, reply, { continueOnFail = false } = {}) {
	const requests = [];
	const all = {
		provider: 'tavily',
		query: 'n8n',
		searchType: 'web',
		timeRange: 'any',
		maxResults: 5,
		options: {},
		...params,
	};
	const context = {
		getInputData: () => [{ json: {} }],
		getNode: () => node,
		getNodeParameter: (name) => all[name],
		getCredentials: async () => ({ baseUrl: 'https://search.example.com/' }),
		continueOnFail: () => continueOnFail,
		helpers: {
			async httpRequestWithAuthentication(credential, options) {
				requests.push({ credential, ...options });
				if (reply instanceof Error) throw reply;
				return reply;
			},
		},
	};
	const [items] = await new WebSearch().execute.call(context);
	return { json: items[0].json, request: requests[0], items };
}

const failure = (httpCode) => Object.assign(new Error('failed'), { httpCode: String(httpCode) });

describe('Tavily', () => {
	it('sends every filter and returns the shared format', async () => {
		const { json, request } = await run(
			{
				searchType: 'web',
				timeRange: 'week',
				maxResults: 3,
				options: {
					country: 'id',
					language: 'ID',
					includeDomains: 'https://www.n8n.io/blog, github.com',
					includeAnswer: true,
				},
			},
			{
				answer: 'An answer',
				results: [
					{
						title: 'A',
						url: 'https://docs.n8n.io/a',
						content: 'text',
						published_date: '2026-12-01',
					},
				],
			},
		);
		assert.equal(request.credential, 'webSearchTavilyApi');
		assert.deepEqual(request.body, {
			query: 'n8n',
			topic: 'general',
			max_results: 3,
			include_answer: true,
			include_published_date: true,
			time_range: 'week',
			country: 'indonesia',
			language: 'id',
			include_domains: ['n8n.io', 'github.com'],
		});
		assert.deepEqual(json, {
			query: 'n8n',
			provider: 'tavily',
			resultCount: 1,
			answer: 'An answer',
			results: [
				{
					position: 1,
					title: 'A',
					url: 'https://docs.n8n.io/a',
					snippet: 'text',
					source: 'docs.n8n.io',
					publishedDate: '2026-12-01',
				},
			],
		});
	});

	it('leaves the country out of news searches, which Tavily rejects', async () => {
		const { request } = await run(
			{ searchType: 'news', options: { country: 'ID' } },
			{ results: [] },
		);
		assert.equal(request.body.topic, 'news');
		assert.equal('country' in request.body, false);
	});
});

describe('Brave Search', () => {
	it('uses site operators, skips Indonesian and cleans markup', async () => {
		const { json, request } = await run(
			{
				provider: 'brave',
				timeRange: 'month',
				options: { language: 'id', includeDomains: 'a.com,b.com', excludeDomains: 'x.a.com' },
			},
			{
				web: {
					results: [
						{
							title: '<strong>A</strong> &amp; B',
							url: 'https://a.com/1',
							description: 'one',
							extra_snippets: ['two'],
							page_age: '2026-12-01T00:00:00',
						},
						{ title: 'Excluded', url: 'https://x.a.com/1', description: '' },
						{ title: 'Elsewhere', url: 'https://nota.com/1', description: '' },
					],
				},
			},
		);
		assert.equal(request.url, 'https://api.search.brave.com/res/v1/web/search');
		assert.equal(request.qs.q, 'n8n (site:a.com OR site:b.com) -site:x.a.com');
		assert.equal(request.qs.freshness, 'pm');
		assert.equal(request.qs.country, 'ALL');
		assert.equal('search_lang' in request.qs, false);
		assert.deepEqual(
			json.results.map((r) => [r.title, r.snippet]),
			[['A & B', 'one two']],
		);
	});

	it('reads news results from the top level', async () => {
		const { json, request } = await run(
			{ provider: 'brave', searchType: 'news', options: { language: 'ja' } },
			{ results: [{ title: 'N', url: 'https://n.com', description: 'd', age: '2 hours ago' }] },
		);
		assert.equal(request.url, 'https://api.search.brave.com/res/v1/news/search');
		assert.equal(request.qs.search_lang, 'jp');
		assert.equal(json.results[0].publishedDate, '2 hours ago');
	});
});

describe('Serper', () => {
	it('maps country, language and time range for Google', async () => {
		const { json, request } = await run(
			{
				provider: 'serper',
				timeRange: 'day',
				options: { country: 'ID', language: 'id', includeAnswer: true },
			},
			{
				answerBox: { snippet: 'Short' },
				organic: [{ title: 'T', link: 'https://t.com', snippet: 's' }],
			},
		);
		assert.deepEqual(request.body, { q: 'n8n', num: 5, gl: 'id', hl: 'id', tbs: 'qdr:d' });
		assert.equal(json.answer, 'Short');
		assert.equal(json.results[0].url, 'https://t.com');
	});

	it('uses the news endpoint', async () => {
		const { json, request } = await run(
			{ provider: 'serper', searchType: 'news' },
			{ news: [{ title: 'T', link: 'https://t.com', date: '1 day ago' }] },
		);
		assert.equal(request.url, 'https://google.serper.dev/news');
		assert.equal(json.resultCount, 1);
	});
});

describe('SearXNG', () => {
	it('uses the server address, limits results and drops those older than a week', async () => {
		const recent = new Date(Date.now() - 86400000).toISOString();
		const { json, request } = await run(
			{
				provider: 'searxng',
				timeRange: 'week',
				maxResults: 2,
				options: { language: 'id', country: 'id', includeAnswer: true },
			},
			{
				answers: [{ answer: '42' }],
				results: [
					{ title: 'Old', url: 'https://old.com', publishedDate: '2020-01-01' },
					{ title: 'New', url: 'https://new.com', publishedDate: recent },
					{ title: 'Undated', url: 'https://undated.com', publishedDate: null },
					{ title: 'Extra', url: 'https://extra.com' },
				],
			},
		);
		assert.equal(request.url, 'https://search.example.com/search');
		assert.deepEqual(request.qs, {
			q: 'n8n',
			format: 'json',
			categories: 'general',
			language: 'id-ID',
			time_range: 'month',
		});
		assert.deepEqual(
			json.results.map((r) => r.title),
			['New', 'Undated'],
		);
		assert.equal(json.answer, '42');
	});

	it('explains how to enable JSON', async () => {
		await assert.rejects(run({ provider: 'searxng' }, failure(403)), (error) =>
			/search\.formats/.test(error.description),
		);
	});

	it('rejects an HTML page instead of reporting zero results', async () => {
		await assert.rejects(
			run({ provider: 'searxng' }, '<html></html>'),
			/did not return a JSON response/,
		);
	});
});

describe('AI agent input', () => {
	it('accepts loosely written values', async () => {
		const { request } = await run(
			{ searchType: 'NEWS', timeRange: 'past week', maxResults: '50' },
			{ results: [] },
		);
		assert.equal(request.body.topic, 'news');
		assert.equal(request.body.time_range, 'week');
		assert.equal(request.body.max_results, 20);
	});

	it('tells the agent when nothing was found', async () => {
		const { json } = await run({}, { results: [] });
		assert.equal(json.resultCount, 0);
		assert.match(json.message, /No results found/);
	});

	it('rejects an empty query and invalid codes or domains without calling the provider', async () => {
		await assert.rejects(run({ query: '  ' }, {}), /query is empty/);
		await assert.rejects(run({ options: { country: 'Indonesia' } }, {}), /two-letter code/);
		await assert.rejects(
			run({ options: { includeDomains: 'not a domain' } }, {}),
			/not a valid domain/,
		);
	});
});

describe('Failures', () => {
	it('explains key and quota problems', async () => {
		await assert.rejects(run({}, failure(401)), /Tavily rejected the request/);
		await assert.rejects(run({}, failure(432)), /usage limit/);
		await assert.rejects(run({ provider: 'serper' }, failure(500)), /Serper search failed/);
	});

	it('returns the error as an item when the node may continue', async () => {
		const { items } = await run({}, failure(429), { continueOnFail: true });
		assert.match(items[0].json.error, /usage limit/);
		assert.deepEqual(items[0].pairedItem, { item: 0 });
	});
});

describe('Text helpers', () => {
	it('decodes entities once and keeps comparisons', () => {
		assert.equal(cleanText('&amp;lt; 1 < 2 &#39;x&#x27; <b>b</b>'), "&lt; 1 < 2 'x' b");
	});
	it('never cuts an emoji in half', () => {
		assert.equal(truncate('😀😀😀', 2), '😀😀…');
		assert.equal(truncate('abc', 0), 'abc');
	});
	it('normalises domains', () => {
		assert.deepEqual(parseDomains('https://www.A.com/x?y, a.com b.co.id:80'), ['a.com', 'b.co.id']);
	});
});
