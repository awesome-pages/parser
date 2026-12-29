import { runParse } from '@/api/parseRunner';
import { parseAndNormalizeOptions } from '@/api/schema';
import type { ReadConfigV1Input } from '@/schemas/v1/config.v1';

export type Artifact =
	| 'domain'
	| 'index'
	| 'bookmarks'
	| 'sitemap'
	| 'rss-json'
	| 'rss-xml'
	| 'csv';

export type OutputTarget = {
	/** One or more artifacts to emit for this source */
	artifact: Artifact | Artifact[];
	/** Output path template with placeholders like {artifact}, {name}, {dir}, {ext}, {owner}, {repo}, {ref}, {path} */
	to: string;
};

export type SourceSpec = {
	from: string | string[];
	outputs: OutputTarget[];
	strict?: boolean;
	/** How to read the list: sections to hide and what its symbols mean */
	read?: ReadConfigV1Input;
};

export type ParseOptions = {
	strict?: boolean;
	concurrency?: number;
	githubToken?: string;
	rootDir?: string;
	cache?: boolean;
	cachePath?: string;
	sources: SourceSpec[];
};

export type ParseResultFile = {
	file: string;
	artifact: Artifact;
	sourceId: string;
	bytes: number;
};

/**
 * High-level API: parse multiple markdown sources and emit one or more artifacts per source.
 */
export async function parse(opts: ParseOptions): Promise<ParseResultFile[]> {
	const normalized = parseAndNormalizeOptions(opts);
	return runParse(normalized);
}
