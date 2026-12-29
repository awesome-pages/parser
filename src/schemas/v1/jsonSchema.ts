import { zodToJsonSchema } from 'zod-to-json-schema';
import { SiteConfigV1Schema } from './config.v1';
import { DomainV1Base } from './domain.v1';

/**
 * Gera o JSON Schema para DomainV1
 * Usa o schema base (sem transforms) que representa a estrutura final
 */
export function generateDomainV1JsonSchema() {
	return zodToJsonSchema(DomainV1Base, {
		name: 'awesome-pages-domain.v1',
		$refStrategy: 'none',
	});
}

/**
 * JSON Schema of the configuration file, used by editors to validate and
 * complete awesome-to-site.yml
 */
export function generateSiteConfigV1JsonSchema() {
	return zodToJsonSchema(SiteConfigV1Schema, {
		name: 'awesome-to-site-config.v1',
		$refStrategy: 'none',
	});
}
