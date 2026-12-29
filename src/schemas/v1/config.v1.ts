import { z } from 'zod';

/**
 * How the list is read. This is the only part of the configuration file the
 * parser understands.
 */
export const ReadConfigV1Schema = z
	.object({
		hide: z
			.array(z.string().trim().min(1))
			.default([])
			.describe(
				'Titles of sections to leave out, with everything inside them. Case, emojis and punctuation do not matter.',
			),
		markers: z
			.record(z.string().trim().min(1))
			.default({})
			.describe(
				'What each symbol used in the list means, such as "🔓": "Open source". Without it, symbols at the start or end of an item are collected as they are.',
			),
	})
	.strict();
export type ReadConfigV1 = z.infer<typeof ReadConfigV1Schema>;
export type ReadConfigV1Input = z.input<typeof ReadConfigV1Schema>;

/** Sections about the repository itself, which make no sense on a website. */
export const REPOSITORY_SECTIONS = [
	'Contribute',
	'Contributing',
	'Contribution',
	'Contributions',
	'Contribution Guidelines',
	'Contributors',
	'License',
	'Licence',
];

/**
 * The whole configuration file (awesome-to-site.yml).
 *
 * `theme` is independent of the list: any theme shows any list. Its settings
 * (color, font, grouping...) are opaque here because each theme validates its
 * own, so a new theme never requires a new version of the parser.
 */
export const SiteConfigV1Schema = z
	.object({
		version: z.literal(1).default(1),
		source: z
			.string()
			.trim()
			.min(1)
			.default('README.md')
			.describe('The Markdown file with the list, relative to the repository.'),
		title: z.string().trim().min(1).optional(),
		description: z.string().trim().min(1).optional(),
		read: ReadConfigV1Schema.extend({
			hide: ReadConfigV1Schema.shape.hide.default(REPOSITORY_SECTIONS),
		}).default({}),
		theme: z
			.object({
				name: z.string().trim().min(1).default('classic'),
			})
			.passthrough()
			.default({}),
	})
	.strict();
export type SiteConfigV1 = z.infer<typeof SiteConfigV1Schema>;
export type SiteConfigV1Input = z.input<typeof SiteConfigV1Schema>;
