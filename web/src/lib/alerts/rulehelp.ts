/**
 * The help of the alert rules for the active alerts (V1-29): what an alert means, its causes and
 * what to do – from the rules of the organization (ListAlertRules), with the metric the rule
 * watches, whose own help explains the metric.
 */
import type { LocalizedText } from '#lib/api/gen/sermon/web/v1/alert_rule_pb.js';
import type { AlertRuleEntry } from '#lib/api/gen/sermon/web/v1/alert_rule_service_pb.js';

export interface RuleHelp {
	help: { de: string; en: string };
	/** The metric of the rule (catalog name), if it watches one. */
	metric: string | undefined;
}

/**
 * The metric of the rule's spec: an indented `metric:` with a name of the catalog's form only. The
 * YAML of an organization's own rule is its admins' text; nothing else of it becomes a help topic.
 */
const METRIC = /^[ \t]+metric:[ \t]*([a-z][a-z0-9_]{0,99})[ \t]*(?:#.*)?$/m;

const text = (t: LocalizedText | undefined) => ({ de: t?.de ?? '', en: t?.en ?? '' });

/** The help per rule ID; rules without help are left out. */
export function ruleHelp(entries: AlertRuleEntry[]): Map<string, RuleHelp> {
	const out = new Map<string, RuleHelp>();
	for (const e of entries) {
		const help = text(e.help);
		if (!help.de && !help.en) continue;
		out.set(e.id, { help, metric: METRIC.exec(e.yaml)?.[1] });
	}
	return out;
}
