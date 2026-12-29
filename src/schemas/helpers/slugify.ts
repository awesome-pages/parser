const toSlug = (input: string, separators: RegExp) =>
	input
		.trim()
		.toLowerCase()
		.normalize('NFD')
		.replace(/\p{Diacritic}/gu, '')
		.replace(separators, '-')
		.replace(/^-+|-+$/g, '');

/** Titles without any Latin letter or number, such as "工具", keep their own script. */
const slugify = (input: string) =>
	toSlug(input, /[^a-z0-9]+/g) ||
	toSlug(input, /[^\p{L}\p{N}]+/gu).normalize('NFC');

export default slugify;
