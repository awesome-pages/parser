import type {
	Heading,
	List,
	ListItem,
	Nodes,
	PhrasingContent,
	Root,
	RootContent,
	Table,
} from 'mdast';
import { visit } from 'unist-util-visit';
import { createIdGenerator } from '@/core/helpers/createIdGenerator';
import {
	type Entry,
	hrefOf,
	type ReadContext,
	readEntry,
	textOf,
} from '@/core/helpers/readEntry';
import { baseUrlOf, resolveUrl } from '@/core/helpers/resolveUrl';
import {
	type ReadConfigV1Input,
	ReadConfigV1Schema,
} from '@/schemas/v1/config.v1';
import {
	DomainV1Schema,
	type ItemFormatV1,
	type ItemV1,
	type SectionV1,
	SectionV1Schema,
} from '@/schemas/v1/domain.v1.js';

interface Options {
	title?: string | null;
	description?: string | null;
	descriptionHtml?: string | null;
	frontmatter?: Record<string, unknown> | null;
	language?: string;
	generatedAt?: string;
	source: string;
	strict?: boolean;
	read?: ReadConfigV1Input;
}

type FoundEntry = Entry & { format: ItemFormatV1 };

/** A heading and everything written under it, up to the next heading */
interface Block {
	heading: Heading | null;
	nodes: RootContent[];
}

/** A section while it is being read, before it gets an id */
interface Draft {
	title: string;
	level: number;
	entries: FoundEntry[];
	children: Draft[];
	/** Had only links to other parts of the page: it is a table of contents */
	isContents: boolean;
}

const collapse = (text: string) => text.replace(/\s+/g, ' ').trim();

/** Compares titles ignoring case, emojis and punctuation. */
const comparable = (title: string) =>
	title
		.toLowerCase()
		.replace(/:[a-z0-9_+-]+:/g, ' ')
		.replace(/[^\p{L}\p{N}]+/gu, ' ')
		.trim();

function toBlocks(tree: Root): Block[] {
	const blocks: Block[] = [{ heading: null, nodes: [] }];
	const add = (nodes: RootContent[]) => {
		for (const node of nodes) {
			if (node.type === 'heading') blocks.push({ heading: node, nodes: [] });
			else if (node.type === 'blockquote') add(node.children);
			else blocks[blocks.length - 1].nodes.push(node);
		}
	};
	add(tree.children);
	return blocks;
}

function createReader(context: ReadContext) {
	const isAnchor = (node: Nodes) => hrefOf(node, context)?.startsWith('#');

	function hasAnchor(node: Nodes): boolean {
		return (
			isAnchor(node) ||
			('children' in node && (node.children as Nodes[]).some(hasAnchor))
		);
	}

	function hasWebLink(node: Nodes): boolean {
		const href = hrefOf(node, context);
		return (
			(href !== undefined &&
				!href.startsWith('#') &&
				resolveUrl(href, context.baseUrl) !== undefined) ||
			('children' in node && (node.children as Nodes[]).some(hasWebLink))
		);
	}

	/** Reads one item and, when it only labels a nested list, a subsection. */
	function readListItem(item: ListItem, section: Draft) {
		const nested = item.children.filter((node) => node.type === 'list');
		const paragraphs = item.children.filter(
			(node) => node.type === 'paragraph',
		);
		const [first, second] = paragraphs;

		if (first && !hasWebLink(first)) {
			if (hasAnchor(first)) {
				section.isContents = true;
				for (const list of nested) readList(list, section);
				return;
			}
			if (nested.some(hasWebLink)) {
				const label = collapse(textOf(first)).replace(/\s*[:：]$/, '');
				const group = createDraft(label, section.level + 1);
				for (const list of nested) readList(list, group);
				section.children.push(group);
				return;
			}
			// A label for entries of a table of contents
			if (nested.some(hasAnchor)) {
				section.isContents = true;
				return;
			}
		}

		const entry = first && readEntry(first.children, context);
		if (entry) {
			const details =
				second?.children ??
				(entry.url && !nested.some(hasWebLink) && nested[0]
					? detailsOf(nested[0])
					: undefined);
			section.entries.push({
				...entry,
				...(!entry.description && details && describeWith(details, entry)),
				format: 'list',
			});
		}

		for (const list of nested) {
			// Notes under a link belong to it; they are not items of the list
			if (entry?.url && !hasWebLink(list)) continue;
			readList(list, section);
		}
	}

	function detailsOf(list: List): PhrasingContent[] {
		return list.children.flatMap((item, index) => {
			const paragraph = item.children.find((node) => node.type === 'paragraph');
			if (!paragraph) return [];
			return index === 0
				? paragraph.children
				: [{ type: 'text', value: ' · ' } as const, ...paragraph.children];
		});
	}

	/** Uses text found elsewhere as the description of an entry. */
	function describeWith(content: PhrasingContent[], entry: Entry) {
		const placeholder: PhrasingContent = {
			type: 'link',
			url: entry.url ?? 'https://placeholder.invalid',
			children: [{ type: 'text', value: entry.title }],
		};
		const read = readEntry(
			[placeholder, { type: 'text', value: ' ' }, ...content],
			context,
		);
		if (!read) return {};
		return {
			description: read.description,
			descriptionHtml: read.descriptionHtml,
			tags: [...new Set([...entry.tags, ...read.tags])],
			links: [...entry.links, ...read.links],
			markers: [...new Set([...entry.markers, ...read.markers])],
		};
	}

	function readList(list: List, section: Draft) {
		for (const item of list.children) readListItem(item, section);
	}

	function readTable(table: Table, section: Draft) {
		const [header, ...rows] = table.children;
		const titles = header.children.map((cell) => collapse(textOf(cell)));
		const descriptionColumn = titles.findIndex((title) =>
			/desc|about|summary|what|notes?$|说明|描述|简介|介绍/i.test(title),
		);

		for (const row of rows) {
			const column = row.children.findIndex(hasWebLink);
			if (column === -1) continue;

			const cell = row.children[column];
			const name = row.children[0];
			const linkText = collapse(textOf(cell));
			// "| Name | [link](url) |": the name is in a column of its own
			const isNamedElsewhere =
				column > 0 && collapse(textOf(name)) !== '' && !hasAnchor(name);

			const own = [...cell.children];
			const others = row.children.filter(
				(_, index) =>
					index !== column &&
					!(isNamedElsewhere && index === 0) &&
					(descriptionColumn === -1 ||
						descriptionColumn === column ||
						index === descriptionColumn),
			);
			const rest = others.flatMap((other): PhrasingContent[] =>
				collapse(textOf(other)) === ''
					? []
					: [{ type: 'text', value: ' · ' }, ...other.children],
			);
			const entry = readEntry([...own, ...rest], context);
			if (!entry) continue;
			if (isNamedElsewhere && linkText !== '') {
				entry.title = collapse(textOf(name));
			}
			section.entries.push({ ...entry, format: 'table' });
		}
	}

	/** Lines that start with a link: "[Name](url) - description" without "-" */
	function readParagraph(content: PhrasingContent[]): FoundEntry[] {
		const lines: PhrasingContent[][] = [[]];
		for (const node of content) {
			if (node.type === 'break') {
				lines.push([]);
			} else if (node.type === 'text') {
				const parts = node.value.split('\n');
				for (const [index, value] of parts.entries()) {
					if (index > 0) lines.push([]);
					if (value) lines[lines.length - 1].push({ type: 'text', value });
				}
			} else {
				lines[lines.length - 1].push(node);
			}
		}

		const entries: FoundEntry[] = [];
		for (const line of lines) {
			const lead = line.find(
				(node) => node.type !== 'image' && textOf(node).trim() !== '',
			);
			if (lead && hasWebLink(lead)) {
				const entry = readEntry(line, context);
				const isMenu =
					entry !== null &&
					entry.links.length > 1 &&
					line.every(
						(node) => hasWebLink(node) || !/[\p{L}\p{N}]/u.test(textOf(node)),
					);
				if (entry && !isMenu) entries.push({ ...entry, format: 'paragraph' });
			} else {
				// The description goes on in the next line
				const last = entries.at(-1);
				if (last && !last.description) {
					Object.assign(last, describeWith(line, last));
				}
			}
		}
		return entries;
	}

	return { hasWebLink, readList, readTable, readParagraph, describeWith };
}

function createDraft(title: string, level: number): Draft {
	return { title, level, entries: [], children: [], isContents: false };
}

/** The first H1 names the list, unless the file uses H1 for every section. */
function findTitleBlock(
	blocks: Block[],
	hasEntries: (block: Block) => boolean,
) {
	const main = blocks.filter(({ heading }) => heading?.depth === 1);
	if (main.length === 0) return undefined;
	return main.length === 1 || !hasEntries(main[0]) ? main[0] : undefined;
}

export function mdastToDomain(tree: Root, opts: Options) {
	const read = ReadConfigV1Schema.parse(opts.read ?? {});
	const definitions = new Map<string, string>();
	visit(tree, 'definition', (node) => {
		definitions.set(node.identifier, node.url);
	});

	const context: ReadContext = {
		baseUrl: baseUrlOf(opts.source),
		definitions,
		markers: Object.keys(read.markers),
	};
	const { hasWebLink, readList, readTable, readParagraph, describeWith } =
		createReader(context);

	const isStructured = (node: RootContent) =>
		(node.type === 'list' || node.type === 'table') && hasWebLink(node);

	const blocks = toBlocks(tree);
	const titleBlock = findTitleBlock(blocks, ({ nodes }) =>
		nodes.some(isStructured),
	);
	const topLevel = Math.min(
		...blocks.flatMap((block) =>
			block.heading && block !== titleBlock ? [block.heading.depth] : [],
		),
	);

	const root = createDraft('', -1);
	const ancestors: Draft[] = [root];

	for (const [index, block] of blocks.entries()) {
		const { heading, nodes } = block;
		const isNamed = heading !== null && block !== titleBlock;
		const level = isNamed ? heading.depth - topLevel : -1;
		if (isNamed) {
			while (ancestors[ancestors.length - 1].level >= level) ancestors.pop();
		}
		const parent = ancestors[ancestors.length - 1];
		const structured = nodes.some(isStructured);
		const next = blocks[index + 1]?.heading;

		// "### [Name](url)" followed by text is an item, not a section
		if (
			isNamed &&
			hasWebLink(heading) &&
			!structured &&
			!(next && next.depth > heading.depth)
		) {
			const entry = readEntry(heading.children, context);
			const text = nodes.find(
				(node) => node.type === 'paragraph' && textOf(node).trim() !== '',
			);
			if (entry) {
				const details =
					!entry.description && text?.type === 'paragraph'
						? describeWith(text.children, entry)
						: {};
				parent.entries.push({ ...entry, ...details, format: 'heading' });
				continue;
			}
		}

		let section = parent;
		if (isNamed) {
			const title = collapse(textOf(heading));
			if (title) {
				section = createDraft(title, level);
				parent.children.push(section);
				ancestors.push(section);
			}
		}

		for (const node of nodes) {
			if (node.type === 'list') {
				// Before any section, only links are worth keeping
				if (section !== root || hasWebLink(node)) readList(node, section);
			} else if (node.type === 'table') {
				readTable(node, section);
			} else if (node.type === 'paragraph' && section !== root && !structured) {
				section.entries.push(...readParagraph(node.children));
			}
		}
	}

	const { sections, items } = toOutput(root, opts.title ?? 'Links', read.hide);

	return DomainV1Schema.parse({
		$schema: 'https://awesome-pages.github.io/schemas/domain/v1.json',
		schemaVersion: 1 as const,
		meta: {
			title: opts.title ?? undefined,
			description: opts.description ?? undefined,
			descriptionHtml: opts.descriptionHtml ?? undefined,
			generatedAt: opts.generatedAt ?? new Date().toISOString(),
			source: opts.source,
			language: opts.language ?? undefined,
			frontmatter: opts.frontmatter ?? undefined,
			markers: context.markers.length > 0 ? read.markers : undefined,
		},
		sections,
		items,
	});
}

/** Gives ids to the sections and items and lays them out as flat lists. */
function toOutput(root: Draft, listTitle: string, hide: string[]) {
	const sections: SectionV1[] = [];
	const items: ItemV1[] = [];
	const sectionId = createIdGenerator('section');
	const itemId = createIdGenerator('item');
	const hidden = new Set(hide.map(comparable));

	function addEntries(entries: FoundEntry[], id: string) {
		for (const [order, entry] of entries.entries()) {
			items.push({ ...entry, id: itemId(entry.title), sectionId: id, order });
		}
	}

	function addSection(draft: Draft, parentId: string | null, depth: number) {
		if (hidden.has(comparable(draft.title))) return;

		// Some lists live entirely under "Contents": keep the list, drop the label
		if (draft.isContents && draft.entries.length === 0) {
			for (const child of draft.children) addSection(child, parentId, depth);
			return;
		}

		const section = SectionV1Schema.parse({
			id: sectionId(draft.title),
			title: draft.title,
			parentId,
			depth,
			order: sections.length,
			descriptionHtml: null,
		});
		sections.push(section);
		addEntries(draft.entries, section.id);
		for (const child of draft.children) {
			addSection(child, section.id, depth + 1);
		}
	}

	if (root.entries.length > 0) {
		addSection({ ...root, title: listTitle, children: [] }, null, 0);
	}
	for (const child of root.children) addSection(child, null, 0);

	return { sections, items };
}
