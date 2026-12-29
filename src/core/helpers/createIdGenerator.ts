import slugify from '@/schemas/helpers/slugify';

/**
 * Creates a generator of ids based on slugified titles.
 * - Unique within the generator (suffix -2, -3, ...).
 * - Deterministic: each document uses its own generator, so the same document
 *   always gets the same ids.
 */
export function createIdGenerator(fallback: string) {
	const taken = new Set<string>();

	return (title: string): string => {
		const base = slugify(title) || fallback;
		let candidate = base;
		for (let n = 2; taken.has(candidate); n++) candidate = `${base}-${n}`;
		taken.add(candidate);
		return candidate;
	};
}
