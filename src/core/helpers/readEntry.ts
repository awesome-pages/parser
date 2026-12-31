import { toHtml } from 'hast-util-to-html';
import type { Nodes, PhrasingContent } from 'mdast';
import { toHast } from 'mdast-util-to-hast';
import extractInlineTags from '@/core/helpers/extractInlineTags';
import { baseUrlOf, resolveUrl } from '@/core/helpers/resolveUrl';
import type { ItemLinkV1 } from '@/schemas/v1/domain.v1';

export interface ReadContext {
	baseUrl?: string;
	/** Addresses of reference-style links, by identifier */
	definitions: Map<string, string>;
	/** Symbols that count as markers. Empty means any symbol at the edges */
	markers: string[];
}

export interface Entry {
	title: string;
	url?: string;
	description: string | null;
	descriptionHtml: string | null;
	tags: string[];
	links: ItemLinkV1[];
	markers: string[];
}

// A colon may also open a shortcode, such as :star:
const SEPARATORS = /^(?:[\s\-–—−：|·,，]|:(?![a-z][a-z0-9_+-]*:))+/;
// A flag is two letters, or a black flag followed by invisible tags
const EMOJI =
	'(?:\\p{Regional_Indicator}{2}|\\u{1F3F4}[\\u{E0020}-\\u{E007F}]+|[\\p{Emoji_Presentation}\\p{Extended_Pictographic}][\\u{1F3FB}-\\u{1F3FF}\\uFE0F]*(?:\\u200D\\p{Extended_Pictographic}\\uFE0F?)*|:[a-z][a-z0-9_+-]*:)';
const LEADING_EMOJI = new RegExp(`^\\s*(${EMOJI})`, 'u');
const TRAILING_EMOJI = new RegExp(`(${EMOJI})\\s*$`, 'u');
/** Link texts that say nothing about the item: its name is written beside them */
const GENERIC_TITLE =
	/^(?:link|url|web ?site|site|home ?page|here|github|source|code|repo(?:sitory)?|demo|docs?|paper|pdf|video|youtube|twitter|→|↗|🔗)$/i;

export function textOf(node: Nodes): string {
	if (node.type === 'html' || node.type === 'image') return '';
	if (node.type === 'break') return ' ';
	if ('value' in node) return node.value;
	if ('children' in node) {
		return (node.children as Nodes[]).map(textOf).join('');
	}
	return '';
}

const clean = (text: string) => text.replace(/\s+/g, ' ').trim();

export function hrefOf(node: Nodes, context: ReadContext): string | undefined {
	if (node.type === 'link') return node.url;
	if (node.type === 'linkReference') {
		return context.definitions.get(node.identifier);
	}
	return undefined;
}

function altOf(node: Nodes): string {
	if (node.type === 'image' || node.type === 'imageReference') {
		return node.alt ?? '';
	}
	return 'children' in node
		? (node.children as Nodes[]).map(altOf).join(' ')
		: '';
}

const isWrapper = (node: Nodes) =>
	node.type === 'strong' || node.type === 'emphasis' || node.type === 'delete';

/** Brings links inside bold, italic or strikethrough to the surface. */
function surface(nodes: PhrasingContent[]): PhrasingContent[] {
	return nodes.flatMap((node) =>
		isWrapper(node) && 'children' in node && containsLink(node)
			? surface(node.children as PhrasingContent[])
			: [node],
	);
}

function containsLink(node: Nodes): boolean {
	if (node.type === 'link' || node.type === 'linkReference') return true;
	return 'children' in node && (node.children as Nodes[]).some(containsLink);
}

/** Copies the nodes keeping only what is safe to publish. */
function sanitize(
	nodes: PhrasingContent[],
	context: ReadContext,
): PhrasingContent[] {
	return nodes.flatMap((node): PhrasingContent[] => {
		if (
			node.type === 'html' ||
			node.type === 'image' ||
			node.type === 'imageReference' ||
			node.type === 'footnoteReference'
		) {
			return [];
		}
		if (node.type === 'break') return [{ type: 'text', value: ' ' }];
		if (!('children' in node)) return [{ ...node }];

		const children = sanitize(node.children as PhrasingContent[], context);
		if (children.length === 0) return [];

		if (node.type === 'link' || node.type === 'linkReference') {
			const url = resolveUrl(hrefOf(node, context) ?? '', context.baseUrl);
			return url
				? [{ type: 'link', url, children } as PhrasingContent]
				: children;
		}
		return [{ ...node, children } as PhrasingContent];
	});
}

/** HTML of a run of inline content, without unsafe links or raw HTML. */
export function inlineToHtml(
	nodes: PhrasingContent[],
	source = '',
): string | null {
	const children = sanitize(nodes, {
		baseUrl: baseUrlOf(source),
		definitions: new Map(),
		markers: [],
	});
	const hast = toHast({ type: 'paragraph', children });
	return hast ? toHtml(hast) : null;
}

/** Removes markers from the text and returns them in the order they appear. */
function takeMarkers(nodes: PhrasingContent[], known: string[]): string[] {
	const found: string[] = [];

	if (known.length > 0) {
		// Longest first, so that a symbol is never read as part of another
		const symbols = [...known].sort((a, b) => b.length - a.length);
		const visit = (node: Nodes) => {
			if (node.type === 'text' || node.type === 'inlineCode') {
				for (const symbol of symbols) {
					if (node.type === 'inlineCode' && node.value !== symbol) continue;
					if (!node.value.includes(symbol)) continue;
					node.value = node.value.split(symbol).join('');
					found.push(symbol);
				}
			} else if ('children' in node) {
				for (const child of node.children as Nodes[]) visit(child);
			}
		};
		for (const node of nodes) visit(node);
		return known.filter((symbol) => found.includes(symbol));
	}

	const first = nodes[0];
	if (first?.type === 'text') {
		first.value = first.value.replace(SEPARATORS, '');
		for (;;) {
			const match = first.value.match(LEADING_EMOJI);
			if (!match) break;
			found.push(match[1]);
			first.value = first.value.slice(match[0].length);
		}
	}

	const trailing: string[] = [];
	for (let last = nodes.at(-1); last; last = nodes.at(-1)) {
		if (last.type === 'inlineCode' && nodes.length > 1) {
			trailing.unshift(last.value);
			nodes.pop();
			continue;
		}
		if (last.type !== 'text') break;
		const match = last.value.match(TRAILING_EMOJI);
		if (match) {
			trailing.unshift(match[1]);
			last.value = last.value.slice(0, match.index);
		} else if (!last.value.trim() && nodes.length > 1) {
			nodes.pop();
		} else break;
	}

	return [...new Set([...found, ...trailing])].filter((symbol) =>
		symbol.trim(),
	);
}

function trimEdges(nodes: PhrasingContent[]): PhrasingContent[] {
	const result = [...nodes];
	for (let first = result[0]; first?.type === 'text'; first = result[0]) {
		first.value = first.value
			.replace(SEPARATORS, '')
			.replace(/^[.;]\s+|^[.;]$/, '');
		if (first.value) break;
		result.shift();
	}
	for (let last = result.at(-1); last?.type === 'text'; last = result.at(-1)) {
		last.value = last.value.replace(/[\s\-–—|·]+$/, '');
		if (last.value) break;
		result.pop();
	}
	return result;
}

function toDescription(nodes: PhrasingContent[]) {
	const { clean: text, tags } = extractInlineTags(
		clean(nodes.map(textOf).join('')),
	);
	if (!text) return { description: null, descriptionHtml: null, tags };

	const hast = toHast({ type: 'paragraph', children: nodes });
	return {
		description: text,
		descriptionHtml: hast ? toHtml(hast) : null,
		tags,
	};
}

/**
 * Reads one item of the list out of a run of inline content.
 * Returns null when there is nothing to show, not even a title.
 */
export function readEntry(
	content: PhrasingContent[],
	context: ReadContext,
): Entry | null {
	const nodes = surface(content);
	const candidates = nodes.filter(
		(node) => node.type === 'link' || node.type === 'linkReference',
	);
	const web = candidates.filter((node) =>
		resolveUrl(hrefOf(node, context) ?? '', context.baseUrl),
	);
	const main =
		web.find((node) => clean(textOf(node))) ?? web[0] ?? candidates[0];

	if (!main) {
		const own = sanitize(nodes, context);
		const markers = takeMarkers(own, context.markers);
		const { clean: title, tags } = extractInlineTags(
			clean(own.map(textOf).join('')),
		);
		return title
			? {
					title,
					description: null,
					descriptionHtml: null,
					tags,
					links: [],
					markers,
				}
			: null;
	}

	const url = resolveUrl(hrefOf(main, context) ?? '', context.baseUrl);
	// Some lists write "[[Name]](url)"
	let title = clean(textOf(main)).replace(/^\[([^[\]]+)\]$/, '$1');
	const index = nodes.indexOf(main);
	let before = sanitize(nodes.slice(0, index), context);
	const after = sanitize(nodes.slice(index + 1), context);

	const markers = [
		...takeMarkers(before, context.markers),
		...takeMarkers(after, context.markers),
	];
	const nameBeside = clean(before.map(textOf).join('')).replace(
		/[\s\-–—:：|[(]+$/,
		'',
	);
	if (nameBeside && (!title || GENERIC_TITLE.test(title))) {
		title = nameBeside;
		before = [];
	}
	title ||= clean(altOf(main));

	let rest = trimEdges([...before, ...after]);

	// "[#12](url) - Name - Description": the number is an address, not a name
	const lead = rest[0];
	if (/^#?\d+$/.test(title) && lead?.type === 'text') {
		const match = lead.value.match(/^(.+?)\s+[-–—]\s+/);
		title = clean(match ? match[1] : rest.map(textOf).join('')) || title;
		if (match) lead.value = lead.value.slice(match[0].length);
		else rest = [];
	}

	if (!title && url) title = new URL(url).hostname.replace(/^www\./, '');
	if (!title) return null;

	const links = web.flatMap((node): ItemLinkV1[] => {
		const href = resolveUrl(hrefOf(node, context) ?? '', context.baseUrl);
		// A badge that is a link says what it is in the alternative text
		const label = clean(textOf(node)) || clean(altOf(node));
		return node !== main && href && label ? [{ title: label, url: href }] : [];
	});

	return {
		title,
		...(url && { url }),
		...toDescription(rest),
		links,
		markers: [...new Set(markers)],
	};
}
