/**
 * @awesome-pages/parser/core
 *
 * The part of the parser that depends on nothing from Node.js, so that a
 * website can preview a list exactly as it will be published.
 */
export type { ParseMarkdownOptions } from './core/parseMarkdown.js';
export { parseMarkdown } from './core/parseMarkdown.js';
export type {
	ReadConfigV1,
	ReadConfigV1Input,
	SiteConfigV1,
	SiteConfigV1Input,
} from './schemas/v1/config.v1.js';
export {
	REPOSITORY_SECTIONS,
	ReadConfigV1Schema,
	SiteConfigV1Schema,
} from './schemas/v1/config.v1.js';
export type {
	DomainV1,
	ItemFormatV1,
	ItemLinkV1,
	ItemV1,
	SectionV1,
} from './schemas/v1/domain.v1.js';
