import { mdastToDomain } from '@/core/mdastToDomain';
import { markdownToAst } from '@/core/parser';
import type { ReadConfigV1Input } from '@/schemas/v1/config.v1';
import type { DomainV1 } from '@/schemas/v1/domain.v1';

export interface ParseMarkdownOptions {
	/**
	 * Where the text came from, such as "github:owner/repo@main:README.md".
	 * It is also what relative links are resolved against.
	 */
	source: string;
	read?: ReadConfigV1Input;
	generatedAt?: string;
	strict?: boolean;
}

/** Turns the text of an awesome list into data. Touches no file and no network. */
export async function parseMarkdown(
	markdown: string,
	options: ParseMarkdownOptions,
): Promise<DomainV1> {
	const {
		tree,
		hasExplicitBlocks: _,
		...metadata
	} = await markdownToAst(markdown, options.source);
	return mdastToDomain(tree, { ...metadata, ...options });
}
