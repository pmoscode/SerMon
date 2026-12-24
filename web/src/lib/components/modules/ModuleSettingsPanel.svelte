<script lang="ts">
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import { modulesApi } from '#lib/api/modules.js';
	import type {
		GetModuleSettingsResponse,
		GroupModuleSettings,
		Module,
		ModuleSetting
	} from '#lib/api/gen/sermon/web/v1/module_pb.js';
	import HelpTip from '#lib/components/help/HelpTip.svelte';
	import { Button } from '#lib/components/ui/button/index.js';
	import { moduleLabel } from '#lib/modules/labels.js';
	import type { Saved } from '#lib/modules/schema.js';
	import { modulesError } from '#lib/modules/text.js';
	import { m } from '#lib/paraglide/messages.js';
	import { needsStepUp, withStepUp } from '#lib/stores/stepup.svelte.js';
	import ModuleForm from './ModuleForm.svelte';

	/**
	 * The modules of a node group (ADR 0039, M5-07): which run and how. A group offers the modules
	 * its nodes' agents have built in; those it doesn't run are folded (V1.1-17). Every change asks
	 * for a recent re-authentication.
	 */
	let {
		group: groupId,
		opening
	}: {
		group: string;
		/** A module to open at once, e.g. from "nginx detected – enable the module?". */
		opening?: { module: string; suggestion?: string };
	} = $props();

	let data = $state.raw<GetModuleSettingsResponse | undefined>(undefined);
	let catalog = $state.raw<Module[]>([]);
	let status = $state<'loading' | 'ready' | 'error'>('loading');
	let failure = $state('');
	// svelte-ignore state_referenced_locally
	let editing = $state<{ module: string; suggestion?: string } | undefined>(opening);
	let more = $state(false);
	let busy = $state(false);

	async function load() {
		try {
			const [settings, list] = await Promise.all([
				modulesApi.modules.getModuleSettings({}),
				modulesApi.modules.listModules({})
			]);
			data = settings;
			catalog = list.modules;
			status = 'ready';
		} catch (error) {
			failure = modulesError(error);
			status = 'error';
		}
	}

	$effect(() => {
		void load();
	});

	async function change(run: () => Promise<unknown>): Promise<string> {
		try {
			await withStepUp(run);
			await load();
			return '';
		} catch (error) {
			if (needsStepUp(error)) return '';
			return modulesError(error);
		}
	}

	async function save(module: string, saved: Saved) {
		const message = await change(() =>
			modulesApi.modules.setGroupModule({
				groupId,
				setting: {
					moduleId: module,
					enabled: saved.enabled,
					configJson: saved.configJson,
					interval:
						saved.intervalSeconds === undefined
							? undefined
							: { seconds: BigInt(saved.intervalSeconds) }
				},
				secrets: saved.secrets,
				clearSecrets: saved.clearSecrets
			})
		);
		if (message === '') editing = undefined;
		return message;
	}

	async function showAgain(module: string) {
		busy = true;
		failure = await change(() =>
			modulesApi.modules.setModuleHintDismissed({
				groupId,
				moduleId: module,
				dismissed: false
			})
		);
		busy = false;
	}

	async function remove(module: string) {
		busy = true;
		failure = await change(() =>
			modulesApi.modules.removeGroupModule({ groupId, moduleId: module })
		);
		busy = false;
	}

	/** The modules a group offers: those set up and those its agents have built in. */
	function offered(g: GroupModuleSettings): string[] {
		const known = new Set(catalog.map((c) => c.id));
		const ids = new Set([...g.modules.map((s) => s.moduleId), ...g.available]);
		return [...ids].filter((id) => known.has(id)).sort();
	}

	const group = $derived(data?.groups.find((g) => g.groupId === groupId));
	const settingOf = (id: string) => group?.modules.find((s) => s.moduleId === id);
	const ids = $derived(group ? offered(group) : []);
	// Where it stands is decided by what the group runs, not by the open form: nothing jumps.
	const listed = (id: string) => settingOf(id) !== undefined || id === opening?.module;
	const running = $derived(ids.filter(listed));
	const others = $derived(ids.filter((id) => !listed(id)));

	const schemaOf = (id: string) => catalog.find((c) => c.id === id);

	function summary(setting: ModuleSetting | undefined): string {
		if (!setting) return m.modules_not_set();
		const parts = [setting.enabled ? m.modules_on() : m.modules_off()];
		if (setting.interval)
			parts.push(m.modules_interval_value({ seconds: Number(setting.interval.seconds) }));
		return parts.join(' · ');
	}
</script>

{#if status === 'loading'}
	<p role="status" class="text-muted-foreground">{m.loading()}</p>
{:else if status === 'error' || !data}
	<div class="flex flex-col items-start gap-2">
		<p role="alert" class="text-sm text-destructive">{failure}</p>
		<Button
			variant="outline"
			size="sm"
			onclick={() => {
				status = 'loading';
				void load();
			}}
		>
			{m.retry()}
		</Button>
	</div>
{:else}
	{#snippet entry(id: string)}
		{@const setting = settingOf(id)}
		{@const module = schemaOf(id)}
		<li class="flex flex-col gap-2 p-3">
			<div class="flex flex-wrap items-center justify-between gap-2">
				<div class="flex flex-col">
					<span class="flex items-center gap-1 font-medium">
						{moduleLabel(id)}<HelpTip topic={`modules/${id}`} />
					</span>
					<span class="text-sm text-muted-foreground">{summary(setting)}</span>
				</div>
				<div class="flex flex-wrap gap-2">
					<Button
						variant="outline"
						size="sm"
						aria-label="{m.modules_edit()}: {moduleLabel(id)}"
						onclick={() => (editing = { module: id })}
					>
						{m.modules_edit()}
					</Button>
					{#if setting}
						<Button
							variant="ghost-destructive"
							size="sm"
							disabled={busy}
							aria-label="{m.modules_remove()}: {moduleLabel(id)}"
							onclick={() => remove(id)}
						>
							{m.modules_remove()}
						</Button>
					{/if}
				</div>
			</div>
			{#if module && editing?.module === id}
				<ModuleForm
					moduleId={id}
					schemaJson={module.schemaJson}
					{setting}
					secretsSet={setting?.secretsSet ?? []}
					suggestion={editing.suggestion}
					onSave={(saved) => save(id, saved)}
					onCancel={() => (editing = undefined)}
				/>
			{/if}
		</li>
	{/snippet}
	<div class="flex max-w-4xl flex-col gap-6">
		<div class="flex items-center gap-2">
			<p class="text-sm text-muted-foreground">{m.modules_intro()}</p>
			<HelpTip topic="concepts/modules" />
		</div>
		{#if failure}
			<p role="alert" class="rounded-md border border-destructive/50 p-3 text-sm text-destructive">
				{failure}
			</p>
		{/if}
		{#if ids.length === 0}
			<p class="text-sm text-muted-foreground">{m.modules_group_none()}</p>
		{:else}
			{#if running.length > 0}
				<ul class="flex flex-col divide-y rounded-md border">
					{#each running as id (id)}{@render entry(id)}{/each}
				</ul>
			{:else}
				<p class="text-sm text-muted-foreground">{m.modules_none_set()}</p>
			{/if}
			{#if others.length > 0}
				<div class="flex flex-col gap-2">
					<Button
						variant="outline"
						size="sm"
						class="self-start"
						aria-expanded={more}
						aria-controls="more-modules"
						onclick={() => (more = !more)}
					>
						{m.modules_more({ count: others.length })}
						<ChevronDown
							class={['transition-transform', more && 'rotate-180']}
							aria-hidden="true"
						/>
					</Button>
					<div id="more-modules">
						{#if more}
							<ul class="flex flex-col divide-y rounded-md border">
								{#each others as id (id)}{@render entry(id)}{/each}
							</ul>
						{/if}
					</div>
				</div>
			{/if}
		{/if}
		{#if group && group.dismissedHints.length > 0}
			<div class="flex flex-col gap-1" data-testid="dismissed-hints">
				<h2 class="text-sm font-medium">{m.modules_dismissed_title()}</h2>
				<p class="text-sm text-muted-foreground">{m.modules_dismissed_help()}</p>
				<ul class="flex flex-col gap-1">
					{#each group.dismissedHints as id (id)}
						<li class="flex flex-wrap items-center gap-2 text-sm">
							<span>{moduleLabel(id)}</span>
							<Button
								variant="outline"
								size="sm"
								disabled={busy}
								aria-label="{m.modules_dismissed_show()}: {moduleLabel(id)}"
								onclick={() => showAgain(id)}
							>
								{m.modules_dismissed_show()}
							</Button>
						</li>
					{/each}
				</ul>
			</div>
		{/if}
	</div>
{/if}
