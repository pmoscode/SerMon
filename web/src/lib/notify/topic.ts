/**
 * Random topics for ntfy (V1.1-08): on a public server the topic is the password, so the form
 * offers a long random one. Drawn in the browser, never sent anywhere but in the channel's
 * secrets.
 */

/** The characters drawn: letters and digits, all within the server's rule `[-_A-Za-z0-9]`. */
export const TOPIC_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
/** 24 characters of 62: about 143 bits. */
const LENGTH = 24;
/** Bytes from here on would favour the first characters (256 = 4 × 62 + 8). */
const LIMIT = 256 - (256 % TOPIC_ALPHABET.length);

type Fill = <T extends ArrayBufferView>(array: T) => T;

/** `sermon-` and 24 random letters and digits, each equally likely (rejection sampling). */
export function randomTopic(fill: Fill = (a) => crypto.getRandomValues(a as never)): string {
	let out = '';
	const bytes = new Uint8Array(LENGTH * 2);
	while (out.length < LENGTH) {
		fill(bytes);
		for (const b of bytes) {
			if (b < LIMIT && out.length < LENGTH) out += TOPIC_ALPHABET[b % TOPIC_ALPHABET.length];
		}
	}
	return `sermon-${out}`;
}
