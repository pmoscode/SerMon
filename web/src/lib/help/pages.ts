/** The help topic of each page (route id), opened by the help button and the "?" key. */
export const pageHelp: Record<string, string> = {
	'/(app)/fleet': 'pages/fleet',
	'/(app)/alerts': 'pages/alerts',
	'/(app)/logs': 'pages/logs',
	'/(app)/security': 'pages/security_events',
	'/(app)/updates': 'pages/updates',
	'/(app)/anomalies': 'pages/anomalies',
	'/(app)/capacity': 'pages/capacity',
	'/(app)/heatmap': 'pages/heatmap',
	'/(app)/compare': 'pages/compare',
	'/(app)/dashboards': 'pages/dashboards',
	'/(app)/dashboards/[id]': 'pages/dashboard',
	'/(app)/notifications': 'pages/notifications',
	'/(app)/settings/security': 'pages/security',
	'/(app)/settings/account': 'pages/account',
	'/(app)/nodes/[id]': 'pages/node',
	'/(app)/nodes/add': 'pages/add_node',
	'/(app)/admin': 'pages/admin',
	'/(app)/groups/[id]': 'pages/group',
	'/(app)/organizations': 'pages/organizations',
	'/(app)/agent-ca': 'pages/agent_ca'
};
