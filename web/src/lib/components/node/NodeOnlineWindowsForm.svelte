<script lang="ts">
	import { create } from '@bufbuild/protobuf';
	import { api } from '#lib/api/client.js';
	import { OnlineWindowSchema, type OnlineWindow } from '#lib/api/gen/sermon/web/v1/fleet_pb.js';
	import type { Node } from '#lib/api/gen/sermon/web/v1/node_pb.js';
	import type { Weekday } from '#lib/api/gen/sermon/web/v1/silence_pb.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import { Label } from '#lib/components/ui/label/index.js';
	import { MAX_ONLINE_WINDOWS, newWindow, windowComplete } from '#lib/node/windows.js';
	import { minutesOfTime, timeOfMinutes, weekdays } from '#lib/notify/forms.js';
	import { notifyError } from '#lib/notify/notify.js';
	import { m } from '#lib/paraglide/messages.js';
	import { withStepUp } from '#lib/stores/stepup.svelte.js';

	/**
	 * Editing the node's online windows (V1.1-02, ADR 0048), loaded on demand so the node page stays
	 * within its budget. Saving needs a step-up; the server checks the windows and the rights again.
	 */
	let { node, ondone }: { node: Node; ondone: (saved: boolean) => void } = $props();

	const browserZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
	const zones = (() => {
		try {
			return Intl.supportedValuesOf('timeZone');
		} catch {
			return [browserZone, 'UTC'];
		}
	})();

	interface Row {
		days: Weekday[];
		start: string;
		duration: number;
		zone: string;
	}
	const rowOf = (w: OnlineWindow): Row => ({
		days: [...w.days],
		start: timeOfMinutes(w.startMinute),
		duration: w.durationMinutes,
		zone: w.timeZone
	});
	const windowOf = (r: Row): OnlineWindow =>
		create(OnlineWindowSchema, {
			days: r.days,
			startMinute: minutesOfTime(r.start) ?? -1,
			durationMinutes: Number(r.duration),
			timeZone: r.zone
		});

	// The form starts from the windows at opening; a reload afterwards replaces the component.
	// svelte-ignore state_referenced_locally
	let rows = $state<Row[]>(node.onlineWindows.map(rowOf));
	let busy = $state(false);
	let failure = $state('');
	const complete = $derived(rows.every((r) => windowComplete(windowOf(r))));

	function toggle(row: Row, day: Weekday, on: boolean) {
		row.days = on ? [...new Set([...row.days, day])] : row.days.filter((d) => d !== day);
	}

	async function save(event: SubmitEvent) {
		event.preventDefault();
		busy = true;
		failure = '';
		try {
			const windows = rows.map(windowOf);
			await withStepUp(() => api.node.setNodeOnlineWindows({ nodeId: node.id, windows }));
			ondone(true);
		} catch (error) {
			failure = notifyError(error);
		} finally {
			busy = false;
		}
	}
</script>

<form class="flex flex-col gap-3" onsubmit={save}>
	<p class="text-xs text-muted-foreground">{m.online_windows_hint()}</p>
	{#each rows as row, i (i)}
		<fieldset class="flex flex-col gap-3 rounded-md border p-3 text-sm">
			<legend class="px-1 font-medium">{m.online_windows_window({ n: i + 1 })}</legend>
			<div class="flex flex-wrap items-end gap-3">
				<div class="flex flex-col gap-1">
					<Label for="online-start-{i}">{m.window_start()}</Label>
					<Input id="online-start-{i}" type="time" class="w-32" bind:value={row.start} />
				</div>
				<div class="flex flex-col gap-1">
					<Label for="online-duration-{i}">{m.window_duration()}</Label>
					<Input
						id="online-duration-{i}"
						type="number"
						min="15"
						max="1440"
						class="w-32"
						bind:value={row.duration}
					/>
				</div>
				<div class="flex flex-col gap-1">
					<Label for="online-zone-{i}">{m.window_zone()}</Label>
					<select
						id="online-zone-{i}"
						class="h-9 w-56 rounded-md border border-input bg-background px-2 text-sm focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
						bind:value={row.zone}
					>
						{#each zones as z (z)}<option value={z}>{z}</option>{/each}
					</select>
				</div>
				<Button
					type="button"
					variant="ghost"
					size="sm"
					onclick={() => (rows = rows.filter((_, j) => j !== i))}
				>
					{m.online_windows_remove()}
				</Button>
			</div>
			<div class="flex flex-wrap gap-3" role="group" aria-label={m.window_days()}>
				{#each weekdays as d (d.day)}
					<label class="flex items-center gap-1">
						<input
							type="checkbox"
							class="size-4"
							checked={row.days.includes(d.day)}
							onchange={(e) => toggle(row, d.day, e.currentTarget.checked)}
						/>
						{d.name()}
					</label>
				{/each}
			</div>
		</fieldset>
	{/each}
	<div class="flex flex-wrap gap-2">
		<Button
			type="button"
			variant="outline"
			size="sm"
			disabled={rows.length >= MAX_ONLINE_WINDOWS}
			onclick={() => (rows = [...rows, rowOf(newWindow(browserZone))])}
		>
			{m.online_windows_add()}
		</Button>
		<Button type="submit" size="sm" {busy} disabled={busy || !complete}>
			{m.online_windows_save()}
		</Button>
		<Button type="button" variant="outline" size="sm" onclick={() => ondone(false)}>
			{m.online_windows_cancel()}
		</Button>
	</div>
</form>
{#if failure}
	<p role="alert" class="text-sm text-destructive">{failure}</p>
{/if}
