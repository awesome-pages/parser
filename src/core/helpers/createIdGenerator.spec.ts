import { describe, expect, it } from 'vitest';
import { createIdGenerator } from '@/core/helpers/createIdGenerator';

describe('createIdGenerator', () => {
	it('should generate a simple slug from title', () => {
		expect(createIdGenerator('item')('ChatGPT')).toBe('chatgpt');
	});

	it('should add numeric suffixes to repeated titles', () => {
		const createId = createIdGenerator('item');
		expect(['ChatGPT', 'ChatGPT', 'Chat GPT', 'ChatGPT'].map(createId)).toEqual(
			['chatgpt', 'chatgpt-2', 'chat-gpt', 'chatgpt-3'],
		);
	});

	it('should start over for each document', () => {
		expect(createIdGenerator('item')('ChatGPT')).toBe('chatgpt');
		expect(createIdGenerator('item')('ChatGPT')).toBe('chatgpt');
	});

	it('should normalize special characters and accents', () => {
		expect(createIdGenerator('item')('Café com Açúcar!')).toBe(
			'cafe-com-acucar',
		);
	});

	it('should keep other scripts and fall back when nothing is left', () => {
		const createId = createIdGenerator('item');
		expect(createId('工具')).toBe('工具');
		expect(createId('🎉')).toBe('item');
	});
});
