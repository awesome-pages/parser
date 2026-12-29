import { describe, expect, it } from 'vitest';
import { SiteConfigV1Schema } from '@/schemas/v1/config.v1';

describe('SiteConfigV1Schema', () => {
	it('should work without any configuration', () => {
		expect(SiteConfigV1Schema.parse({})).toMatchObject({
			version: 1,
			source: 'README.md',
			read: { markers: {} },
			theme: { name: 'classic' },
		});
		expect(SiteConfigV1Schema.parse({}).read.hide).toContain('License');
	});

	it('should leave the settings of a theme untouched', () => {
		const theme = { name: 'classic', color: '#3B82F6', groupBy: 'section' };
		expect(SiteConfigV1Schema.parse({ theme }).theme).toEqual(theme);
	});

	it('should point out misspelled options', () => {
		expect(() => SiteConfigV1Schema.parse({ tittle: 'X' })).toThrow('tittle');
		expect(() => SiteConfigV1Schema.parse({ read: { hid: [] } })).toThrow(
			'hid',
		);
	});
});
