import type { ParsedResponse, SearchInput, SearchResult, SearchType, TimeRange } from './types';

type Json = Record<string, unknown>;

export const isObject = (value: unknown): value is Json =>
	typeof value === 'object' && value !== null && !Array.isArray(value);

export const asObject = (value: unknown): Json => (isObject(value) ? value : {});

export const asList = (value: unknown): Json[] =>
	Array.isArray(value) ? value.filter(isObject) : [];

export const asText = (value: unknown): string =>
	typeof value === 'string' ? value : typeof value === 'number' ? String(value) : '';

const ENTITIES: Record<string, string> = {
	amp: '&',
	lt: '<',
	gt: '>',
	quot: '"',
	apos: "'",
	nbsp: ' ',
};

const decodeCodePoint = (code: number, fallback: string): string =>
	code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : fallback;

/** Turns provider markup such as `<strong>` and `&amp;` into plain text. */
export function cleanText(value: unknown): string {
	return asText(value)
		.replace(/<\/?[a-z][^<>]*>/gi, '')
		.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, entity: string) => {
			const name = entity.toLowerCase();
			if (name.startsWith('#x')) return decodeCodePoint(parseInt(name.slice(2), 16), match);
			if (name.startsWith('#')) return decodeCodePoint(parseInt(name.slice(1), 10), match);
			return ENTITIES[name] ?? match;
		})
		.replace(/\s+/g, ' ')
		.trim();
}

export function truncate(text: string, maxCharacters: number): string {
	if (maxCharacters <= 0 || text.length <= maxCharacters) return text;
	const characters = Array.from(text);
	if (characters.length <= maxCharacters) return text;
	return `${characters.slice(0, maxCharacters).join('').trimEnd()}…`;
}

/** Accepts `example.com`, `https://www.example.com/path` and comma-separated lists of them. */
export function parseDomains(value: unknown): string[] {
	const entries = (Array.isArray(value) ? value : [value]).flatMap((entry) =>
		asText(entry).split(/[\s,]+/),
	);
	const domains = entries
		.map((entry) =>
			entry
				.toLowerCase()
				.replace(/^[a-z]+:\/\//, '')
				.replace(/^www\./, '')
				.replace(/[/?#:].*$/, ''),
		)
		.filter((entry) => entry !== '');
	const invalid = domains.find((domain) => !/^[\p{L}\p{N}-]+(\.[\p{L}\p{N}-]+)+$/u.test(domain));
	if (invalid !== undefined) throw new Error(`"${invalid}" is not a valid domain`);
	return [...new Set(domains)];
}

/** An AI agent may write `None`, `Past Week` or `NEWS`, so matching is deliberately lenient. */
export function parseTimeRange(value: unknown): TimeRange {
	const text = asText(value).toLowerCase();
	for (const range of ['day', 'week', 'month', 'year'] as const) {
		if (text.includes(range)) return range;
	}
	return 'any';
}

export const parseSearchType = (value: unknown): SearchType =>
	asText(value).toLowerCase().includes('news') ? 'news' : 'web';

export function parseCode(value: unknown, label: string): string {
	const text = asText(value).trim();
	if (text !== '' && !/^[a-z]{2}$/i.test(text)) {
		throw new Error(`${label} must be a two-letter code, but got "${text}"`);
	}
	return text;
}

export function clampResults(value: unknown): number {
	const number = Math.floor(Number(value));
	return Number.isFinite(number) ? Math.min(Math.max(number, 1), 20) : 5;
}

/** For providers without domain parameters, the filter becomes `site:` operators in the query. */
export function queryWithDomains(input: SearchInput): string {
	const include = input.includeDomains.map((domain) => `site:${domain}`).join(' OR ');
	const exclude = input.excludeDomains.map((domain) => `-site:${domain}`).join(' ');
	const included = input.includeDomains.length > 1 ? `(${include})` : include;
	return [input.query, included, exclude].filter((part) => part !== '').join(' ');
}

function hostname(url: string): string {
	const match = /^https?:\/\/(?:[^/?#@]*@)?([^/?#:]+)/i.exec(url);
	return match ? match[1].toLowerCase().replace(/^www\./, '') : '';
}

const belongsTo = (host: string, domains: string[]) =>
	domains.some((domain) => host === domain || host.endsWith(`.${domain}`));

/** Drops unusable, duplicate and out-of-scope results, then numbers what is left. */
export function finalizeResults(parsed: ParsedResponse, input: SearchInput): SearchResult[] {
	const seen = new Set<string>();
	const results: SearchResult[] = [];

	for (const result of parsed.results) {
		const source = hostname(result.url);
		if (source === '' || seen.has(result.url)) continue;
		if (input.includeDomains.length > 0 && !belongsTo(source, input.includeDomains)) continue;
		if (belongsTo(source, input.excludeDomains)) continue;
		seen.add(result.url);

		results.push({
			position: results.length + 1,
			title: cleanText(result.title) || result.url,
			url: result.url,
			snippet: truncate(cleanText(result.snippet), input.maxCharacters),
			source,
			...(result.publishedDate ? { publishedDate: result.publishedDate } : {}),
		});
		if (results.length === input.maxResults) break;
	}
	return results;
}
