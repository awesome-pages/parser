import { describe, expect, it } from 'vitest';
import { parseMarkdown } from '@/core/parseMarkdown';
import type { ReadConfigV1Input } from '@/schemas/v1/config.v1';

const SOURCE = 'github:owner/awesome-things@main:README.md';

const parse = (markdown: string, read?: ReadConfigV1Input, source = SOURCE) =>
	parseMarkdown(markdown, { source, read });

const summary = async (markdown: string, read?: ReadConfigV1Input) =>
	(await parse(markdown, read)).items.map(({ title, url, description }) => [
		title,
		url,
		description,
	]);

describe('parseMarkdown', () => {
	describe('tables of contents', () => {
		it('should skip links to the page itself', async () => {
			const { sections, items } = await parse(`# List

## Contents
- [Tools](#tools)
  - [Editors](#editors)

## Tools
- [One](https://one.dev) - First`);

			expect(sections.map(({ title }) => title)).toEqual(['Tools']);
			expect(items.map(({ title }) => title)).toEqual(['One']);
		});

		it('should keep a list written entirely under "Contents"', async () => {
			const { sections } = await parse(`# List
## Contents
- [Tools](#tools)
### Tools
- [One](https://one.dev)`);

			expect(sections).toMatchObject([
				{ title: 'Tools', depth: 0, parentId: null },
			]);
		});
	});

	describe('list items', () => {
		it.each([
			['- [A](https://a.dev) - Text', 'Text'],
			['- [A](https://a.dev) – Text', 'Text'],
			['- [A](https://a.dev) — Text', 'Text'],
			['- [A](https://a.dev): Text', 'Text'],
			['- [A](https://a.dev) Text', 'Text'],
			['- **[A](https://a.dev)** - Text', 'Text'],
			['- [A](https://a.dev)', null],
			['- [A](https://a.dev)\n  - Text', 'Text'],
			['- [A](https://a.dev)\n\n  Text', 'Text'],
			['- [A][ref]: Text\n\n[ref]: https://a.dev', 'Text'],
		])('should read %j', async (item, description) => {
			expect(await summary(`## Tools\n${item}`)).toEqual([
				['A', 'https://a.dev', description],
			]);
		});

		it('should keep every word of the description', async () => {
			const { items } = await parse(
				'## T\n- [A](https://a.dev) - Runs **fast** on [Node](https://node.dev) with `npm`!',
			);

			expect(items[0]).toMatchObject({
				description: 'Runs fast on Node with npm!',
				descriptionHtml:
					'<p>Runs <strong>fast</strong> on <a href="https://node.dev">Node</a> with <code>npm</code>!</p>',
				links: [{ title: 'Node', url: 'https://node.dev' }],
				format: 'list',
			});
		});

		it('should use the name beside a link that says nothing', async () => {
			expect(await summary('## T\n- **Tool**: [link](https://a.dev)')).toEqual([
				['Tool', 'https://a.dev', null],
			]);
		});

		it('should clean the name and the start of the description', async () => {
			expect(
				await summary(
					'## T\n- [[One]](https://one.dev). Text\n- [Two](https://two.dev) - .NET tool',
				),
			).toEqual([
				['One', 'https://one.dev', 'Text'],
				['Two', 'https://two.dev', '.NET tool'],
			]);
		});

		it('should keep the links of badges', async () => {
			const { items } = await parse(
				'## T\n- [![Open source](oss.svg)](https://code.dev) [One](https://one.dev) - Text',
			);
			expect(items[0]).toMatchObject({
				title: 'One',
				links: [{ title: 'Open source', url: 'https://code.dev' }],
			});
		});

		it('should read numbered ideas', async () => {
			expect(
				await summary('## T\n- [#12](https://a.dev/12) - Name - What it does'),
			).toEqual([['Name', 'https://a.dev/12', 'What it does']]);
		});

		it('should turn labels of nested lists into subsections', async () => {
			const { sections, items } = await parse(`## Tools
- Editors:
  - [One](https://one.dev)
- [Two](https://two.dev)`);

			expect(sections).toMatchObject([
				{ title: 'Tools', depth: 0 },
				{ title: 'Editors', depth: 1, parentId: 'tools' },
			]);
			expect(items.map(({ title, sectionId }) => [title, sectionId])).toEqual([
				['Two', 'tools'],
				['One', 'editors'],
			]);
		});
	});

	describe('other formats', () => {
		it('should read tables', async () => {
			const { items } = await parse(`## APIs
| API | Description | Auth |
| --- | --- | --- |
| [Cats](https://cats.dev) | Facts about cats | No |
| No link | Skipped | No |`);

			expect(items).toMatchObject([
				{
					title: 'Cats',
					url: 'https://cats.dev',
					description: 'Facts about cats',
					format: 'table',
				},
			]);
		});

		it('should read tables whose names are not links', async () => {
			expect(
				await summary(
					'## T\n| Name | Site |\n| --- | --- |\n| Cats | [open](https://cats.dev) |',
				),
			).toEqual([['Cats', 'https://cats.dev', null]]);
		});

		it('should read paragraphs that start with a link', async () => {
			expect(
				await summary(`## Tools
Some words with [a link](https://no.dev).

[One](https://one.dev) - First
[Two](https://two.dev) - Second

[Site](https://a.dev) | [Docs](https://b.dev) | [Blog](https://c.dev)`),
			).toEqual([
				['One', 'https://one.dev', 'First'],
				['Two', 'https://two.dev', 'Second'],
			]);
		});

		it('should read headings that are links', async () => {
			const { sections, items } = await parse(`# List
## Tools
### [One](https://one.dev)
First tool.
### [Two](https://two.dev)
Second tool.
## [Linked section](https://section.dev)
- [Three](https://three.dev)`);

			expect(sections.map(({ title }) => title)).toEqual([
				'Tools',
				'Linked section',
			]);
			expect(items).toMatchObject([
				{ title: 'One', description: 'First tool.', format: 'heading' },
				{ title: 'Two', description: 'Second tool.', sectionId: 'tools' },
				{ title: 'Three', sectionId: 'linked-section' },
			]);
		});
	});

	describe('structure', () => {
		it('should accept sections of any level', async () => {
			const h3 = await parse('# L\n### A\n- [One](https://one.dev)');
			const h1 = await parse(
				'# A\n- [One](https://one.dev)\n# B\n- [Two](https://two.dev)',
			);

			expect(h3.sections).toMatchObject([{ title: 'A', depth: 0 }]);
			expect(h1.sections).toMatchObject([
				{ title: 'A', depth: 0 },
				{ title: 'B', depth: 0 },
			]);
		});

		it('should keep items written before any section', async () => {
			const { sections, items } = await parse('# L\n- [One](https://one.dev)');

			expect(sections).toMatchObject([{ title: 'L', id: 'l' }]);
			expect(items).toMatchObject([{ sectionId: 'l' }]);
		});

		it('should not mix sections with the same name', async () => {
			const { sections, items } = await parse(`## A
### Tools
- [One](https://one.dev)
## B
### Tools
- [One](https://uno.dev)`);

			expect(sections.map(({ id }) => id)).toEqual([
				'a',
				'tools',
				'b',
				'tools-2',
			]);
			expect(items.map(({ id, sectionId }) => [id, sectionId])).toEqual([
				['one', 'tools'],
				['one-2', 'tools-2'],
			]);
		});

		it('should return the same ids every time', async () => {
			const markdown = '## A\n- [One](https://one.dev)\n- [One](https://1.dev)';
			const ids = async () => (await parse(markdown)).items.map(({ id }) => id);

			expect(await ids()).toEqual(await ids());
		});

		it('should name sections written in other scripts', async () => {
			const { sections } = await parse('## 工具\n- [One](https://one.dev)');
			expect(sections[0].id).toBe('工具');
		});
	});

	describe('addresses', () => {
		it('should resolve links relative to the repository', async () => {
			expect(await summary('## T\n- [Guide](docs/guide.md)')).toEqual([
				[
					'Guide',
					'https://github.com/owner/awesome-things/blob/main/docs/guide.md',
					null,
				],
			]);
		});

		it('should keep the item without an address when it is unknown', async () => {
			const { items } = await parse(
				'## T\n- [Guide](docs/guide.md)',
				undefined,
				'local:/tmp/README.md',
			);
			expect(items[0]).toMatchObject({ title: 'Guide' });
			expect(items[0].url).toBeUndefined();
		});

		it('should never publish scripts', async () => {
			const domain = await parse(`# L

Read [this](javascript:alert(1)) <b onclick="x()">now</b>.

## T
- [Bad](javascript:alert(1)) - See [more](javascript:alert(2)) <img src=x onerror=alert(3)>
- [Good](https://good.dev) - See [more](data:text/html,x)`);

			expect(JSON.stringify(domain)).not.toMatch(
				/javascript:|data:|onclick|onerror/,
			);
		});
	});

	describe('markers', () => {
		it('should collect symbols from the edges of an item', async () => {
			const { items } = await parse(`## T
- 🔥 [One](https://one.dev) - Rocket 🚀 science. 🔓 💵
- [Two](https://two.dev) - Server. \`MIT\` \`Go\`
- [Three](https://three.dev) :star:`);

			expect(items).toMatchObject([
				{ description: 'Rocket 🚀 science.', markers: ['🔥', '🔓', '💵'] },
				{ description: 'Server.', markers: ['MIT', 'Go'] },
				{ description: null, markers: [':star:'] },
			]);
		});

		it('should read a flag as a single symbol', async () => {
			const { items } = await parse(`## T
- 🇬🇧 [One](https://one.dev) - Text. 🇧🇷 🇵🇹
- [Two](https://two.dev) - Text. 🇧🇷🇬🇧
- 🏴󠁧󠁢󠁥󠁮󠁧󠁿 [Three](https://three.dev) - Text.`);

			expect(items).toMatchObject([
				{ description: 'Text.', markers: ['🇬🇧', '🇧🇷', '🇵🇹'] },
				{ description: 'Text.', markers: ['🇧🇷', '🇬🇧'] },
				{ description: 'Text.', markers: ['🏴󠁧󠁢󠁥󠁮󠁧󠁿'] },
			]);
		});

		it('should only treat the configured symbols as markers', async () => {
			const markers = { '🔓': 'Open source', '💰': 'Paid' };
			const { items, meta } = await parse(
				'## T\n- [One](https://one.dev) - Fun 🎉 🔓',
				{ markers },
			);

			expect(items[0]).toMatchObject({
				description: 'Fun 🎉',
				markers: ['🔓'],
			});
			expect(meta.markers).toEqual(markers);
		});
	});

	it('should hide sections with everything inside them', async () => {
		const { sections, items } = await parse(
			`## 📚 Articles!
### Old
- [One](https://one.dev)
## Tools
- [Two](https://two.dev)`,
			{ hide: ['articles'] },
		);

		expect(sections.map(({ title }) => title)).toEqual(['Tools']);
		expect(items.map(({ title }) => title)).toEqual(['Two']);
	});

	it('should find the introduction after badges and inside quotes', async () => {
		const { meta } = await parse(`![logo](logo.png)

[Site](https://a.dev) | [Docs](https://b.dev)

> A curated list of things

## Tools`);

		expect(meta).toMatchObject({
			title: 'awesome-things',
			description: 'A curated list of things',
		});
	});
});
