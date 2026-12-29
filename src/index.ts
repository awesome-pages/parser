/**
 * @awesome-pages/parser
 *
 * A powerful parser for Awesome Lists that converts markdown to structured domain objects
 * and generates various artifacts like bookmarks, search indices, sitemaps, and RSS feeds.
 */

// Artifact generators
export { generateBookmarksHtml } from './api/artifacts/generateBookmarksHtml.js';
export { generateCsv } from './api/artifacts/generateCsv.js';
export { generateJsonFeed } from './api/artifacts/generateJsonFeed.js';
export { generateRssXml } from './api/artifacts/generateRssXml.js';
export { generateSitemap } from './api/artifacts/generateSitemap.js';
export type {
	Artifact,
	OutputTarget,
	ParseOptions,
	ParseResultFile,
	SourceSpec,
} from './api/index.js';
// Main parsing API
export { parse } from './api/index.js';
export type { SearchIndex } from './core/helpers/buildIndex.js';
export { buildIndex } from './core/helpers/buildIndex.js';
// Everything that also runs in the browser
export * from './core.js';
// Schema generation
export {
	generateDomainV1JsonSchema,
	generateSiteConfigV1JsonSchema,
} from './schemas/v1/jsonSchema.js';
