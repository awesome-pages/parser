import { mkdirSync, writeFileSync } from 'node:fs';
import {
	generateDomainV1JsonSchema,
	generateSiteConfigV1JsonSchema,
} from './src/schemas/v1/jsonSchema';

const schemas = {
	domain: generateDomainV1JsonSchema(),
	config: generateSiteConfigV1JsonSchema(),
};

for (const [name, schema] of Object.entries(schemas)) {
	const $id = `https://awesome-pages.github.io/schemas/${name}/v1.json`;
	mkdirSync(`schemas/${name}`, { recursive: true });
	writeFileSync(
		`schemas/${name}/v1.json`,
		`${JSON.stringify({ $id, ...schema }, null, 2)}\n`,
	);
}
