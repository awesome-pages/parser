/** Address that relative links start from, when the source allows knowing it. */
export function baseUrlOf(source: string): string | undefined {
	const github = source.match(/^github:(?:\/\/)?([^@]+)@([^:]+):(.+)$/);
	if (github) {
		const [, repository, ref, path] = github;
		return `https://github.com/${repository}/blob/${ref}/${path}`;
	}

	const address = source.replace(/^http:(?=https?:)/, '');
	const raw = address.match(
		/^https:\/\/raw\.githubusercontent\.com\/([^/]+\/[^/]+)\/(.+)$/,
	);
	if (raw) return `https://github.com/${raw[1]}/blob/${raw[2]}`;

	return /^https?:\/\//.test(address) ? address : undefined;
}

/**
 * Returns the absolute address, or undefined for anything that is not a web
 * page. Lists are written by third parties: "javascript:" must never get out.
 */
export function resolveUrl(url: string, base?: string): string | undefined {
	try {
		const { protocol, href } = new URL(url, base);
		if (protocol !== 'http:' && protocol !== 'https:') return undefined;
		// Keep the address as written whenever it was already absolute
		return /^https?:\/\//i.test(url) ? url : href;
	} catch {
		return undefined;
	}
}
