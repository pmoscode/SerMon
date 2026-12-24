<script lang="ts">
	import type { Node } from '#lib/api/gen/sermon/web/v1/node_pb.js';
	import NodeGroupMove from './NodeGroupMove.svelte';
	import NodeIdentity from './NodeIdentity.svelte';
	import NodeLifecycle from './NodeLifecycle.svelte';
	import NodeOnlineWindows from './NodeOnlineWindows.svelte';
	import NodeTags from './NodeTags.svelte';

	/**
	 * Everything set for a node (V1.1-17): from what is changed now and then (tags, online windows,
	 * group) to its identity and its end. Each part shows its actions to those who may.
	 */
	let { node, now, onchange }: { node: Node; now: Date; onchange: () => void } = $props();
</script>

<div class="flex flex-col gap-6">
	<div class="grid items-start gap-6 lg:grid-cols-2">
		<NodeTags {node} {onchange} />
		<NodeOnlineWindows {node} {onchange} />
	</div>
	<NodeGroupMove {node} {onchange} />
	<NodeIdentity {node} {now} {onchange} />
	<NodeLifecycle {node} {now} {onchange} />
</div>
