<script lang="ts">
	import type { Filesystem } from '#lib/api/gen/sermon/web/v1/node_pb.js';
	import MetricChart from '#lib/charts/MetricChart.svelte';
	import { m } from '#lib/paraglide/messages.js';

	/**
	 * The charts of one resource area of a node (CPU, memory, disks, network). Loaded when its tab
	 * opens (V1-27): the overview is the first tab, and the page keeps its budget (KONZEPT §17).
	 */
	let {
		nodeId,
		area,
		filesystems,
		now
	}: {
		nodeId: string;
		area: 'cpu' | 'memory' | 'disk' | 'network';
		filesystems: Filesystem[];
		now: Date;
	} = $props();

	let bits = $state(false);
	const notIdle = (labels: Record<string, string>) => labels.mode === 'idle';
	const onlySome = { kind: 'some' };
</script>

{#if area === 'cpu'}
	<div class="grid gap-6 lg:grid-cols-2">
		<MetricChart
			{nodeId}
			title={m.chart_cpu_modes()}
			unit="ratio_ppm"
			queries={[{ metric: 'sermon_cpu_utilization_ratio', skip: notIdle }]}
		/>
		<MetricChart
			{nodeId}
			title={m.chart_load()}
			unit="load"
			queries={[{ metric: 'sermon_load_average_per_cpu' }]}
		/>
		<MetricChart
			{nodeId}
			title={m.chart_pressure()}
			unit="ratio_ppm"
			queries={[{ metric: 'sermon_pressure_stall_ratio', labels: onlySome }]}
		/>
		<MetricChart
			{nodeId}
			title={m.chart_processes()}
			unit="count"
			queries={[
				{ metric: 'sermon_processes_running', label: m.chart_running() },
				{ metric: 'sermon_processes_blocked', label: m.chart_blocked() }
			]}
		/>
	</div>
{:else if area === 'memory'}
	<div class="grid gap-6 lg:grid-cols-2">
		<MetricChart
			{nodeId}
			title={m.chart_memory()}
			unit="bytes"
			queries={[
				{ metric: 'sermon_memory_used_bytes', label: m.chart_used() },
				{ metric: 'sermon_memory_cached_bytes', label: m.chart_cached() },
				{ metric: 'sermon_memory_buffers_bytes', label: m.chart_buffers() },
				{ metric: 'sermon_memory_available_bytes', label: m.chart_available() }
			]}
		/>
		<MetricChart
			{nodeId}
			title={m.chart_swap()}
			unit="bytes"
			queries={[{ metric: 'sermon_swap_used_bytes', label: m.chart_used() }]}
		/>
		<MetricChart
			{nodeId}
			title={m.chart_faults()}
			unit="per_second"
			queries={[{ metric: 'sermon_memory_major_faults_per_second' }]}
		/>
		<MetricChart
			{nodeId}
			title={m.chart_oom()}
			unit="per_second"
			queries={[{ metric: 'sermon_memory_oom_kills_per_second' }]}
		/>
	</div>
{:else if area === 'disk'}
	<div class="flex flex-col gap-6">
		<section aria-labelledby="fs-title" class="flex flex-col gap-2">
			<h2 id="fs-title" class="text-lg font-medium">{m.node_filesystems()}</h2>
			{#if filesystems.length === 0}
				<p class="text-sm text-muted-foreground">{m.node_fs_none()}</p>
			{:else}
				<!-- Loaded on demand: the tab's table is not part of the page's first load (budget). -->
				{#await import('#lib/components/node/FilesystemTable.svelte')}
					<p role="status" class="text-sm text-muted-foreground">{m.loading()}</p>
				{:then { default: FilesystemTable }}
					<FilesystemTable {filesystems} {now} />
				{/await}
			{/if}
		</section>
		<div class="grid gap-6 lg:grid-cols-2">
			<MetricChart
				{nodeId}
				title={m.chart_disk_throughput()}
				unit="bytes_per_second"
				queries={[
					{ metric: 'sermon_disk_read_bytes_per_second', label: m.chart_read() },
					{ metric: 'sermon_disk_write_bytes_per_second', label: m.chart_write() }
				]}
			/>
			<MetricChart
				{nodeId}
				title={m.chart_disk_iops()}
				unit="per_second"
				queries={[
					{ metric: 'sermon_disk_reads_per_second', label: m.chart_read() },
					{ metric: 'sermon_disk_writes_per_second', label: m.chart_write() }
				]}
			/>
			<MetricChart
				{nodeId}
				title={m.chart_disk_latency()}
				unit="seconds"
				queries={[{ metric: 'sermon_disk_await_seconds' }]}
			/>
			<MetricChart
				{nodeId}
				title={m.chart_disk_busy()}
				unit="ratio_ppm"
				queries={[{ metric: 'sermon_disk_busy_ratio' }]}
			/>
		</div>
	</div>
{:else}
	<div class="flex flex-col gap-4">
		<label class="flex items-center gap-2 self-end text-sm">
			<input type="checkbox" bind:checked={bits} class="size-4 accent-primary" />
			{m.chart_bits()}
		</label>
		<div class="grid gap-6 lg:grid-cols-2">
			<MetricChart
				{nodeId}
				title={m.chart_network()}
				unit="bytes_per_second"
				{bits}
				queries={[
					{ metric: 'sermon_network_receive_bytes_per_second', label: '↓' },
					{ metric: 'sermon_network_transmit_bytes_per_second', label: '↑' }
				]}
			/>
			<MetricChart
				{nodeId}
				title={m.chart_packets()}
				unit="per_second"
				queries={[
					{ metric: 'sermon_network_receive_packets_per_second', label: '↓' },
					{ metric: 'sermon_network_transmit_packets_per_second', label: '↑' }
				]}
			/>
			<MetricChart
				{nodeId}
				title={m.chart_network_errors()}
				unit="per_second"
				queries={[
					{ metric: 'sermon_network_receive_errors_per_second', label: m.chart_errors_in() },
					{ metric: 'sermon_network_transmit_errors_per_second', label: m.chart_errors_out() },
					{ metric: 'sermon_network_receive_drops_per_second', label: m.chart_drops_in() },
					{ metric: 'sermon_network_transmit_drops_per_second', label: m.chart_drops_out() }
				]}
			/>
			<MetricChart
				{nodeId}
				title={m.chart_tcp()}
				unit="count"
				queries={[
					{ metric: 'sermon_tcp_established', label: 'ESTABLISHED' },
					{ metric: 'sermon_tcp_time_wait', label: 'TIME-WAIT' }
				]}
			/>
			<MetricChart
				{nodeId}
				title={m.chart_retransmits()}
				unit="per_second"
				queries={[{ metric: 'sermon_tcp_retransmits_per_second' }]}
			/>
			<MetricChart
				{nodeId}
				title={m.chart_conntrack()}
				unit="ratio_ppm"
				queries={[{ metric: 'sermon_conntrack_utilization_ratio' }]}
			/>
		</div>
	</div>
{/if}
