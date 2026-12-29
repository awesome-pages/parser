import type { Paragraph, Root, RootContent, Yaml } from 'mdast';
import remarkFrontmatter from 'remark-frontmatter';
import remarkGfm from 'remark-gfm';
import remarkParse from 'remark-parse';
import { unified } from 'unified';
import {
	detectLanguage,
	normalizeBcp47,
} from '@/core/helpers/detectLanguage.js';
import { escapeHtml } from '@/core/helpers/escapeHtml';
import { inlineToHtml } from '@/core/helpers/readEntry';
import remarkAwesomePagesMarkers from '@/plugins/awesomePagesMarkers.js';

interface AwesomePagesData {
	awesomePages?: {
		hasExplicitBlocks?: boolean;
	};
}

export interface ParsedAst {
	tree: Root;
	title: string | null;
	description: string | null;
	descriptionHtml: string | null;
	frontmatter: Record<string, unknown> | null;
	language: string;
	hasExplicitBlocks: boolean;
}

function extractText(node: RootContent): string {
	if (node.type === 'html') {
		return '';
	}

	if (node.type === 'image') {
		return '';
	}

	if (
		'value' in node &&
		typeof (node as { value?: unknown }).value === 'string'
	) {
		return (node as { value: string }).value;
	}

	if (
		'children' in node &&
		Array.isArray((node as { children?: unknown }).children)
	) {
		return (node as { children: RootContent[] }).children
			.map((child) => extractText(child))
			.filter((text) => text.length > 0)
			.join('');
	}

	return '';
}

/** Name of the repository on GitHub, or of the file anywhere else. */
function nameFromSource(sourceId: string): string {
	const repository = sourceId.match(/^github:(?:\/\/)?[^/]+\/([^@]+)@/);
	return repository?.[1] ?? sourceId.split(/[\\/]/).pop() ?? sourceId;
}

function parseFrontmatter(yamlContent: string): Record<string, unknown> | null {
	try {
		const lines = yamlContent.split('\n');
		const result: Record<string, unknown> = {};

		for (const line of lines) {
			const match = line.match(/^(\w+):\s*(.+)$/);
			if (match) {
				const [, key, value] = match;
				result[key] = value.replace(/^["']|["']$/g, '').trim();
			}
		}

		return Object.keys(result).length > 0 ? result : null;
	} catch {
		return null;
	}
}

const collapse = (text: string) => text.replace(/\s+/g, ' ').trim();

/**
 * First paragraph with prose before the next heading. It is often a quote, and
 * often comes after a line of badges or a menu of links.
 */
function findIntroduction(nodes: RootContent[]): Paragraph | null {
	for (const node of nodes) {
		if (node.type === 'heading') return null;
		const paragraph = node.type === 'blockquote' ? node.children[0] : node;
		if (paragraph?.type !== 'paragraph') continue;

		const prose = paragraph.children.filter((child) => child.type !== 'link');
		if (/[\p{L}\p{N}]/u.test(prose.map(extractText).join(''))) return paragraph;
	}
	return null;
}

function extractMetadata(
	tree: Root,
	sourceId?: string,
): {
	title: string | null;
	description: string | null;
	descriptionHtml: string | null;
	frontmatter: Record<string, unknown> | null;
	language: string | null;
} {
	let frontmatter: Record<string, unknown> | null = null;
	let title: string | null = null;
	let description: string | null = null;
	let descriptionHtml: string | null = null;
	let language: string | null = null;

	for (const node of tree.children) {
		if (node.type === 'yaml') {
			const yamlNode = node as Yaml;
			frontmatter = parseFrontmatter(yamlNode.value);
			break;
		}
	}

	if (frontmatter?.title && typeof frontmatter.title === 'string') {
		title = frontmatter.title;
	}

	if (frontmatter?.language && typeof frontmatter.language === 'string') {
		language = normalizeBcp47(frontmatter.language);
	}

	if (frontmatter?.description && typeof frontmatter.description === 'string') {
		description = frontmatter.description;

		descriptionHtml = `<p>${escapeHtml(description)}</p>`;
	}

	const h1 = tree.children.findIndex(
		(node) => node.type === 'heading' && node.depth === 1,
	);
	if (!title && h1 !== -1) {
		title = collapse(extractText(tree.children[h1])) || null;
	}

	if (!description) {
		const introduction = findIntroduction(tree.children.slice(h1 + 1));
		if (introduction) {
			description = extractText(introduction).trim();
			descriptionHtml = inlineToHtml(introduction.children, sourceId);
		}
	}

	if (!title && sourceId) {
		title = nameFromSource(sourceId);
	}

	return { title, description, descriptionHtml, frontmatter, language };
}

export async function markdownToAst(
	markdown: string,
	sourceId?: string,
): Promise<ParsedAst> {
	let hasExplicitBlocks = false;
	const processor = unified()
		.use(remarkParse)
		.use(remarkGfm)
		.use(remarkFrontmatter, ['yaml'])
		.use(remarkAwesomePagesMarkers)
		.use(() => (_tree, file) => {
			const { awesomePages } = file.data as AwesomePagesData;
			hasExplicitBlocks = awesomePages?.hasExplicitBlocks === true;
		});

	const fullTree = processor.parse(markdown) as Root;

	const {
		title,
		description,
		descriptionHtml,
		frontmatter,
		language: frontmatterLanguage,
	} = extractMetadata(fullTree, sourceId);

	// Detect language if not specified in frontmatter
	const language =
		frontmatterLanguage ||
		detectLanguage(
			[title, description]
				.filter((text): text is string => text !== null)
				.join(' ') || markdown,
		);

	const transformedTree = await processor.run(fullTree);

	return {
		tree: transformedTree,
		title,
		description,
		descriptionHtml,
		frontmatter,
		language,
		hasExplicitBlocks,
	};
}
