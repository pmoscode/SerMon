import { describe, expect, it } from 'vitest';
import { seriesNames } from './names.js';

const docker = (container: string, name: string) => ({
	labels: { container, name, runtime: 'docker' }
});

describe('seriesNames', () => {
	it('names containers by name, with the id only where names repeat', () => {
		expect(
			seriesNames(
				[
					docker('196eb2906c13', 'apache2'),
					docker('2a722d5d3af3', 'opencloud'),
					docker('8e0546b3f572', 'opencloud')
				],
				'Processes'
			)
		).toEqual(['apache2', 'opencloud (2a722d5d3af3)', 'opencloud (8e0546b3f572)']);
	});

	it('leaves out labels that are the same for every series', () => {
		expect(
			seriesNames(
				[
					{ prefix: 'read', labels: { device: 'sda' } },
					{ prefix: 'write', labels: { device: 'sda' } }
				],
				'Throughput'
			)
		).toEqual(['read', 'write']);
		expect(
			seriesNames(
				[{ labels: { device: 'sda', state: 'a' } }, { labels: { device: 'sdb', state: 'a' } }],
				'Disks'
			)
		).toEqual(['sda', 'sdb']);
	});

	it('keeps the labels of a single series, the id only without a name', () => {
		expect(seriesNames([{ labels: { device: 'sda' } }], 'Disk')).toEqual(['sda']);
		expect(seriesNames([docker('196eb2906c13', 'apache2')], 'Processes')).toEqual([
			'apache2 docker'
		]);
		expect(seriesNames([{ labels: { container: '196eb2906c13' } }], 'Processes')).toEqual([
			'196eb2906c13'
		]);
	});

	it('falls back to the prefix, then to the name of the chart', () => {
		expect(seriesNames([{ prefix: 'used', labels: {} }], 'Memory')).toEqual(['used']);
		expect(seriesNames([{ labels: {} }], 'Memory')).toEqual(['Memory']);
		expect(seriesNames([], 'Memory')).toEqual([]);
	});
});
