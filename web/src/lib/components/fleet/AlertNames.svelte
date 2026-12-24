<script lang="ts">
	import Bell from '@lucide/svelte/icons/bell';
	import { byRule, ruleName } from '#lib/alerts/view.js';
	import type { Alert } from '#lib/api/gen/sermon/web/v1/alert_pb.js';
	import { localeState } from '#lib/i18n/locale.svelte.js';
	import { m } from '#lib/paraglide/messages.js';

	/** The open alerts of a node by name, each rule once (V1.1-16): why it needs attention. */
	let { alerts, class: className = '' }: { alerts: Alert[]; class?: string } = $props();
</script>

{#if alerts.length > 0}
	<ul class="flex flex-wrap gap-1 text-xs {className}" aria-label={m.fleet_attention_alerts()}>
		{#each byRule(alerts) as rule (rule.ruleId)}
			<li class="inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5">
				<Bell class="size-3 shrink-0" aria-hidden="true" />
				{ruleName(rule.alerts[0], localeState.current)}
				{#if rule.alerts.length > 1}<span class="text-muted-foreground">
						×{rule.alerts.length}
					</span>{/if}
			</li>
		{/each}
	</ul>
{/if}
