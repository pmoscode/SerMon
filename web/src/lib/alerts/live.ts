/**
 * What the shell, the fleet and the node page load after their first paint (V1-27): the open
 * alerts, how they raise a node's status and their names. One module, one chunk.
 */
export { openAlerts } from './open.svelte.js';
export { raise } from './attention.js';
export { ruleName } from './view.js';
