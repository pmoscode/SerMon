import { describe, expect, it } from 'vitest';
import { randomTopic, TOPIC_ALPHABET } from './topic.js';

/** The server's rule for ntfy topics (adapters/notify/ntfy). */
const serverRule = /^[-_A-Za-z0-9]{1,64}$/;

describe('randomTopic', () => {
	it('is a long name the server takes', () => {
		const topic = randomTopic();
		expect(topic).toMatch(/^sermon-[A-Za-z0-9]{24}$/);
		expect(topic).toMatch(serverRule);
	});

	it('differs each time', () => {
		const seen = new Set(Array.from({ length: 100 }, () => randomTopic()));
		expect(seen.size).toBe(100);
	});

	it('takes every character equally: bytes beyond the last full round are drawn again', () => {
		// 62 characters: 248 = 4 × 62, bytes 248 to 255 would favour the first eight.
		const bytes = [255, 248, ...Array.from({ length: 24 }, (_, i) => 247 - i * 10)];
		let at = 0;
		const fill = <T extends ArrayBufferView>(array: T): T => {
			const view = array as unknown as Uint8Array;
			for (let i = 0; i < view.length; i++) view[i] = bytes[at++ % bytes.length];
			return array;
		};
		const topic = randomTopic(fill);
		expect(topic.slice('sermon-'.length)).toBe(
			Array.from({ length: 24 }, (_, i) => TOPIC_ALPHABET[(247 - i * 10) % 62]).join('')
		);
	});
});
