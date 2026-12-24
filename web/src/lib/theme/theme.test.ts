import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/*
 * The colour rules of the UI (V1.1-14): colours come from the tokens of layout.css, and what is
 * read on them has enough contrast in both themes (WCAG 2.2, 1.4.3 and 1.4.11).
 */
const css = readFileSync('src/routes/layout.css', 'utf8');

type Rgb = [number, number, number];

/** The tokens of one theme as sRGB, `--name: oklch(L C h)`; those with an alpha are left out. */
function tokens(selector: ':root' | '.dark'): Map<string, Rgb> {
	const start = css.indexOf(`\n${selector} {`);
	const block = css.slice(start, css.indexOf('\n}', start));
	const found = block.matchAll(/--([\w-]+): oklch\(([\d.]+) ([\d.]+) ([\d.]+)\);/g);
	return new Map([...found].map(([, name, l, c, h]) => [name, srgb(+l, +c, +h)]));
}

function srgb(lightness: number, chroma: number, hue: number): Rgb {
	const a = chroma * Math.cos((hue * Math.PI) / 180);
	const b = chroma * Math.sin((hue * Math.PI) / 180);
	const l = (lightness + 0.3963377774 * a + 0.2158037573 * b) ** 3;
	const m = (lightness - 0.1055613458 * a - 0.0638541728 * b) ** 3;
	const s = (lightness - 0.0894841775 * a - 1.291485548 * b) ** 3;
	const linear = [
		4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
		-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
		-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s
	];
	return linear.map((v) => {
		const x = Math.min(1, Math.max(0, v));
		return x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055;
	}) as Rgb;
}

const mix = (top: Rgb, alpha: number, under: Rgb): Rgb =>
	top.map((v, i) => v * alpha + under[i] * (1 - alpha)) as Rgb;

function contrast(a: Rgb, b: Rgb): number {
	const luminance = (c: Rgb) =>
		c
			.map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
			.reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
	const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y);
	return (high + 0.05) / (low + 0.05);
}

describe.each([':root', '.dark'] as const)('theme %s', (selector) => {
	const token = tokens(selector);
	const color = (name: string): Rgb => {
		const value = token.get(name);
		if (!value) throw new Error(`no token --${name} in ${selector}`);
		return value;
	};

	it.each([
		['primary-foreground', 'primary'],
		['accent-foreground', 'accent'],
		['muted-foreground', 'background'],
		['muted-foreground', 'card'],
		['muted-foreground', 'muted'],
		['muted-foreground', 'accent'],
		...['primary', 'destructive', 'critical', 'warning', 'ok', 'info'].flatMap((text) => [
			[text, 'background'],
			[text, 'card'],
			[text, 'muted']
		]),
		// The number of firing alerts in the navigation.
		['background', 'critical-solid']
	])('reads %s on %s', (text, under) => {
		expect(contrast(color(text), color(under))).toBeGreaterThanOrEqual(4.5);
	});

	it.each(['critical', 'warning'])('reads %s on its own tint, as notices use it', (name) => {
		const tint = mix(color(`${name}-solid`), 0.1, color('background'));
		expect(contrast(color(name), tint)).toBeGreaterThanOrEqual(4.5);
	});

	it('reads a delete button, also under the pointer', () => {
		const [rest, hover] = selector === ':root' ? [0.1, 0.15] : [0.15, 0.2];
		for (const alpha of [rest, hover]) {
			const under = mix(color('destructive'), alpha, color('card'));
			expect(contrast(color('destructive'), under)).toBeGreaterThanOrEqual(4.5);
		}
	});

	it('shows the focus ring', () => {
		expect(contrast(color('ring'), color('background'))).toBeGreaterThanOrEqual(3);
	});

	it('has a primary colour that is neither grey nor a status', () => {
		const spread = (c: Rgb) => Math.max(...c) - Math.min(...c);
		expect(spread(color('primary'))).toBeGreaterThan(0.4);
		expect(color('primary')).not.toEqual(color('info'));
	});
});

describe('colours in the components', () => {
	const files = readdirSync('src', { recursive: true, encoding: 'utf8' })
		.filter((f) => /\.(svelte|ts)$/.test(f) && !/\.(test|spec)\.ts$|paraglide|api\/gen/.test(f))
		.map((f) => join('src', f));

	it('come from the tokens, never straight from the palette', () => {
		const palette =
			/\b(?:text|bg|border(?:-[xytrblse])?|ring|fill|stroke|decoration|outline|divide|shadow|accent|caret|from|via|to)-(?:red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|slate|gray|zinc|neutral|stone)-\d{2,3}\b/g;
		const used = files.flatMap((f) =>
			[...readFileSync(f, 'utf8').matchAll(palette)].map(([name]) => `${f}: ${name}`)
		);
		expect(files.length).toBeGreaterThan(200);
		expect(used).toEqual([]);
	});
});
