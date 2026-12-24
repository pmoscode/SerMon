package webapi_test

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	"connectrpc.com/connect"
	"github.com/google/uuid"
	"google.golang.org/protobuf/types/known/durationpb"
	"google.golang.org/protobuf/types/known/timestamppb"

	webv1 "github.com/pmoscode/SerMon/server/internal/gen/sermon/web/v1"
	"github.com/pmoscode/SerMon/server/internal/gen/sermon/web/v1/webv1connect"
)

// isolationEnv is the setup of the cross-tenant integration test: the clients act as an admin
// of Org B (freshly logged in, so step-up is fresh); the IDs belong to Org A.
type isolationEnv struct {
	auth                            webv1connect.AuthServiceClient
	access                          webv1connect.AccessServiceClient
	invitation                      webv1connect.InvitationServiceClient
	organization                    webv1connect.OrganizationServiceClient
	enrollment                      webv1connect.EnrollmentTokenServiceClient
	node                            webv1connect.NodeServiceClient
	agentCA                         webv1connect.AgentCAServiceClient
	metrics                         webv1connect.MetricsServiceClient
	fleet                           webv1connect.FleetServiceClient
	events                          webv1connect.SecurityEventServiceClient
	updates                         webv1connect.UpdateServiceClient
	anomalies                       webv1connect.AnomalyServiceClient
	capacity                        webv1connect.CapacityServiceClient
	heatmap                         webv1connect.HeatmapServiceClient
	updatePolicies                  webv1connect.UpdatePolicyServiceClient
	channels                        webv1connect.NotificationChannelServiceClient
	policies                        webv1connect.NotificationPolicyServiceClient
	silences                        webv1connect.AlertSilenceServiceClient
	alerts                          webv1connect.AlertServiceClient
	rules                           webv1connect.AlertRuleServiceClient
	windows                         webv1connect.MaintenanceWindowServiceClient
	logSettings                     webv1connect.LogSettingsServiceClient
	modules                         webv1connect.ModuleServiceClient
	logs                            webv1connect.LogServiceClient
	liveView                        webv1connect.LiveViewServiceClient
	oidcMappings                    webv1connect.OidcMappingServiceClient
	dashboards                      webv1connect.DashboardServiceClient
	kioskTokens                     webv1connect.KioskTokenServiceClient
	orgA, groupA, memberA, bindingA string
	invitationA, inviteTokenA       string // an open invitation of Org A for another address
	enrollmentTokenA                string // an open enrollment token of Org A
	nodeA                           string // a node of Org A
	runA                            string // an update run of nodeA (M4-15)
	channelA                        string // a notification channel of Org A, with a delivery
	policyA                         string // a notification policy of Org A to channelA
	silenceA, windowA               string // a silence and a maintenance window of Org A's group
	mappingA                        string // an OIDC group mapping of Org A on its group
	dashboardA                      string // a shared dashboard of Org A with a chart of nodeA
	kioskTokenA                     string // an open kiosk token of dashboardA
}

// isolationCase calls one procedure with Org A's objects. Mutating calls must fail with
// NOT_FOUND or PERMISSION_DENIED; list calls must succeed without returning Org A's data
// (they return errLeak otherwise).
type isolationCase struct {
	list bool
	// tokenBound cases may also fail with UNAUTHENTICATED (invalid link for the caller).
	tokenBound bool
	run        func(ctx context.Context, e isolationEnv) error
}

var errLeak = errors.New("response contains data of another organization")

// chartSpecOf is a dashboard with a chart of the node.
func chartSpecOf(node string) *webv1.DashboardSpec {
	return &webv1.DashboardSpec{Version: 1, Title: "x", Widgets: []*webv1.Widget{{
		Id: "cpu", Kind: webv1.WidgetKind_WIDGET_KIND_TIMESERIES, Title: "CPU", Position: &webv1.WidgetPosition{W: 6, H: 4},
		Query: &webv1.WidgetQuery{Metric: "sermon_cpu_utilization_ratio", Target: &webv1.WidgetTarget{NodeIds: []string{node}}},
	}}}
}

// alertSpec is a dashboard with an alert list only (no IDs).
func alertSpec() *webv1.DashboardSpec {
	return &webv1.DashboardSpec{Version: 1, Title: "x", Widgets: []*webv1.Widget{{
		Id: "alerts", Kind: webv1.WidgetKind_WIDGET_KIND_ALERT_LIST, Title: "Alerts", Position: &webv1.WidgetPosition{W: 4, H: 3},
		Query: &webv1.WidgetQuery{},
	}}}
}

// logFilterOf asks for the last hour of Org A's node and group.
func logFilterOf(e isolationEnv) *webv1.LogFilter {
	group := e.groupA
	return &webv1.LogFilter{
		From: timestamppb.New(time.Now().Add(-time.Hour)), To: timestamppb.New(time.Now().Add(time.Minute)),
		NodeIds: []string{e.nodeA}, GroupId: &group,
	}
}

func leaks(e isolationEnv, s string) bool {
	return strings.Contains(s, e.groupA) || strings.Contains(s, e.memberA) || strings.Contains(s, e.bindingA) ||
		strings.Contains(s, e.orgA) || strings.Contains(s, e.invitationA) || strings.Contains(s, e.enrollmentTokenA)
}

var errForeignAccepted = errors.New("a foreign ID was accepted")

func selectorA(e isolationEnv) *webv1.MetricSelector {
	return &webv1.MetricSelector{Metric: "sermon_load_average", NodeIds: []string{e.nodeA}}
}

func leaksChannel(e isolationEnv, s string) bool {
	return strings.Contains(s, e.channelA) || strings.Contains(s, "alpha-hook") || strings.Contains(s, "alpha.example") ||
		strings.Contains(s, "alpha-error") || strings.Contains(s, "alpha-01")
}

func policySpec(channel string) *webv1.PolicySpec {
	return &webv1.PolicySpec{Name: "pwned", Enabled: true, ChannelIds: []string{channel}, Grouping: webv1.PolicyGrouping_POLICY_GROUPING_NODE}
}

// alertKeyA is the brute-force alert of Org A's node.
func alertKeyA(e isolationEnv) *webv1.AlertKey {
	return &webv1.AlertKey{RuleId: "security.ssh.bruteforce", NodeId: e.nodeA, Dimension: "ip=192.0.2.7"}
}

func windowSpec(group string) *webv1.MaintenanceWindowSpec {
	s := &webv1.MaintenanceWindowSpec{
		Name: "pwned", Enabled: true, Days: []webv1.Weekday{webv1.Weekday_WEEKDAY_SUNDAY}, StartMinute: 0, DurationMinutes: 1440, TimeZone: "UTC",
	}
	if group != "" {
		s.GroupIds = []string{group}
	}
	return s
}

// tenantIsolationCases maps every tenant RPC to its cross-tenant case (isolation_integration_test.go).
var tenantIsolationCases = map[string]isolationCase{
	"/sermon.web.v1.NotificationChannelService/ListChannels": {list: true, run: func(ctx context.Context, e isolationEnv) error {
		res, err := e.channels.ListChannels(ctx, connect.NewRequest(&webv1.ListChannelsRequest{}))
		if err == nil && leaksChannel(e, res.Msg.String()) {
			return errLeak
		}
		return err
	}},
	"/sermon.web.v1.NotificationChannelService/CreateChannel": {list: true, run: func(ctx context.Context, e isolationEnv) error {
		// Creating acts in the caller's organization (Alpha's channels are checked afterwards).
		_, err := e.channels.CreateChannel(ctx, connect.NewRequest(&webv1.CreateChannelRequest{
			Type: "hook", Name: "created-by-b", Language: "en", Settings: map[string]string{"url": "https://beta.example/hook"},
			Secrets: map[string]string{"token": "beta-token"},
		}))
		return err
	}},
	"/sermon.web.v1.NotificationChannelService/UpdateChannel": {run: func(ctx context.Context, e isolationEnv) error {
		name := "pwned"
		_, err := e.channels.UpdateChannel(ctx, connect.NewRequest(&webv1.UpdateChannelRequest{
			ChannelId: e.channelA, Name: &name, ReplaceSettings: true, Settings: map[string]string{"url": "https://evil.example/"},
		}))
		return err
	}},
	"/sermon.web.v1.NotificationChannelService/DeleteChannel": {run: func(ctx context.Context, e isolationEnv) error {
		_, err := e.channels.DeleteChannel(ctx, connect.NewRequest(&webv1.DeleteChannelRequest{ChannelId: e.channelA}))
		return err
	}},
	"/sermon.web.v1.NotificationChannelService/TestChannel": {run: func(ctx context.Context, e isolationEnv) error {
		_, err := e.channels.TestChannel(ctx, connect.NewRequest(&webv1.TestChannelRequest{ChannelId: e.channelA}))
		return err
	}},
	"/sermon.web.v1.NotificationChannelService/ListDeliveries": {list: true, run: func(ctx context.Context, e isolationEnv) error {
		for _, channel := range []string{e.channelA, ""} {
			res, err := e.channels.ListDeliveries(ctx, connect.NewRequest(&webv1.ListDeliveriesRequest{ChannelId: channel}))
			if err != nil {
				return err
			}
			if leaksChannel(e, res.Msg.String()) {
				return errLeak
			}
		}
		return nil
	}},
	"/sermon.web.v1.NotificationPolicyService/ListPolicies": {list: true, run: func(ctx context.Context, e isolationEnv) error {
		res, err := e.policies.ListPolicies(ctx, connect.NewRequest(&webv1.ListPoliciesRequest{}))
		if err == nil && (strings.Contains(res.Msg.String(), e.policyA) || leaksChannel(e, res.Msg.String())) {
			return errLeak
		}
		return err
	}},
	"/sermon.web.v1.NotificationPolicyService/CreatePolicy": {list: true, run: func(ctx context.Context, e isolationEnv) error {
		// Creating acts in the caller's organization; a channel of Org A is unknown there.
		_, err := e.policies.CreatePolicy(ctx, connect.NewRequest(&webv1.CreatePolicyRequest{Spec: policySpec(e.channelA)}))
		if connect.CodeOf(err) == connect.CodeInvalidArgument {
			return nil
		}
		return errors.Join(errForeignAccepted, err)
	}},
	"/sermon.web.v1.NotificationPolicyService/UpdatePolicy": {run: func(ctx context.Context, e isolationEnv) error {
		_, err := e.policies.UpdatePolicy(ctx, connect.NewRequest(&webv1.UpdatePolicyRequest{PolicyId: e.policyA, Spec: policySpec(e.channelA)}))
		return err
	}},
	"/sermon.web.v1.NotificationPolicyService/DeletePolicy": {run: func(ctx context.Context, e isolationEnv) error {
		_, err := e.policies.DeletePolicy(ctx, connect.NewRequest(&webv1.DeletePolicyRequest{PolicyId: e.policyA}))
		return err
	}},
	// Rule IDs are the same in every organization: the calls act in the caller's own one, and Org A
	// keeps its switched-off swap rule (checked afterwards).
	"/sermon.web.v1.AlertRuleService/ListAlertRules": {list: true, run: func(ctx context.Context, e isolationEnv) error {
		res, err := e.rules.ListAlertRules(ctx, connect.NewRequest(&webv1.ListAlertRulesRequest{}))
		if err != nil {
			return err
		}
		for _, r := range res.Msg.GetRules() {
			if r.GetId() == "system.swap.usage_high" && !r.GetEnabled() {
				return errLeak
			}
		}
		return nil
	}},
	"/sermon.web.v1.AlertRuleService/ImportAlertRules": {list: true, run: func(ctx context.Context, e isolationEnv) error {
		_, err := e.rules.ImportAlertRules(ctx, connect.NewRequest(&webv1.ImportAlertRulesRequest{Yaml: "apiVersion: sermon/v1\n", DryRun: true}))
		return err
	}},
	"/sermon.web.v1.AlertRuleService/SetAlertRuleEnabled": {list: true, run: func(ctx context.Context, e isolationEnv) error {
		_, err := e.rules.SetAlertRuleEnabled(ctx, connect.NewRequest(&webv1.SetAlertRuleEnabledRequest{RuleId: "system.swap.usage_high", Enabled: true}))
		return err
	}},
	"/sermon.web.v1.AlertRuleService/ResetAlertRule": {list: true, run: func(ctx context.Context, e isolationEnv) error {
		_, err := e.rules.ResetAlertRule(ctx, connect.NewRequest(&webv1.ResetAlertRuleRequest{RuleId: "system.swap.usage_high"}))
		if connect.CodeOf(err) == connect.CodeNotFound {
			return nil // Org B has nothing to reset
		}
		return err
	}},
	"/sermon.web.v1.AlertRuleService/ExportAlertRules": {list: true, run: func(ctx context.Context, e isolationEnv) error {
		_, err := e.rules.ExportAlertRules(ctx, connect.NewRequest(&webv1.ExportAlertRulesRequest{}))
		return err
	}},
	"/sermon.web.v1.AlertService/ListAlerts": {list: true, run: func(ctx context.Context, e isolationEnv) error {
		res, err := e.alerts.ListAlerts(ctx, connect.NewRequest(&webv1.ListAlertsRequest{}))
		if err == nil && (strings.Contains(res.Msg.String(), e.nodeA) || strings.Contains(res.Msg.String(), "alpha-user") || leaks(e, res.Msg.String())) {
			return errLeak
		}
		return err
	}},
	"/sermon.web.v1.AlertService/GetAlertHistory": {run: func(ctx context.Context, e isolationEnv) error {
		_, err := e.alerts.GetAlertHistory(ctx, connect.NewRequest(&webv1.GetAlertHistoryRequest{Key: alertKeyA(e)}))
		return err
	}},
	"/sermon.web.v1.AlertService/AcknowledgeAlert": {run: func(ctx context.Context, e isolationEnv) error {
		_, err := e.alerts.AcknowledgeAlert(ctx, connect.NewRequest(&webv1.AcknowledgeAlertRequest{Key: alertKeyA(e)}))
		return err
	}},
	"/sermon.web.v1.AlertService/AcknowledgeAlerts": {run: func(ctx context.Context, e isolationEnv) error {
		_, err := e.alerts.AcknowledgeAlerts(ctx, connect.NewRequest(&webv1.AcknowledgeAlertsRequest{Keys: []*webv1.AlertKey{alertKeyA(e)}}))
		return err
	}},
	"/sermon.web.v1.DashboardService/ListDashboards": {list: true, run: func(ctx context.Context, e isolationEnv) error {
		res, err := e.dashboards.ListDashboards(ctx, connect.NewRequest(&webv1.ListDashboardsRequest{}))
		if err == nil && (strings.Contains(res.Msg.String(), e.dashboardA) || strings.Contains(res.Msg.String(), "alpha-board") || leaks(e, res.Msg.String())) {
			return errLeak
		}
		return err
	}},
	"/sermon.web.v1.DashboardService/GetDashboard": {run: func(ctx context.Context, e isolationEnv) error {
		_, err := e.dashboards.GetDashboard(ctx, connect.NewRequest(&webv1.GetDashboardRequest{DashboardId: e.dashboardA}))
		return err
	}},
	// A document with Org A's node is rejected like one with a node of nobody.
	"/sermon.web.v1.DashboardService/CreateDashboard": {run: func(ctx context.Context, e isolationEnv) error {
		_, err := e.dashboards.CreateDashboard(ctx, connect.NewRequest(&webv1.CreateDashboardRequest{Spec: chartSpecOf(e.nodeA)}))
		return err
	}},
	"/sermon.web.v1.DashboardService/UpdateDashboard": {run: func(ctx context.Context, e isolationEnv) error {
		_, err := e.dashboards.UpdateDashboard(ctx, connect.NewRequest(&webv1.UpdateDashboardRequest{
			DashboardId: e.dashboardA, Revision: 1, Spec: alertSpec(),
		}))
		return err
	}},
	"/sermon.web.v1.DashboardService/SetDashboardShared": {run: func(ctx context.Context, e isolationEnv) error {
		_, err := e.dashboards.SetDashboardShared(ctx, connect.NewRequest(&webv1.SetDashboardSharedRequest{DashboardId: e.dashboardA}))
		return err
	}},
	"/sermon.web.v1.DashboardService/DeleteDashboard": {run: func(ctx context.Context, e isolationEnv) error {
		_, err := e.dashboards.DeleteDashboard(ctx, connect.NewRequest(&webv1.DeleteDashboardRequest{DashboardId: e.dashboardA}))
		return err
	}},
	"/sermon.web.v1.DashboardService/ImportDashboard": {run: func(ctx context.Context, e isolationEnv) error {
		_, err := e.dashboards.ImportDashboard(ctx, connect.NewRequest(&webv1.ImportDashboardRequest{Json: `{"version":1,"title":"x","widgets":[{"id":"cpu","kind":"WIDGET_KIND_TIMESERIES","title":"CPU","position":{"w":6,"h":4},"query":{"metric":"sermon_cpu_utilization_ratio","target":{"nodeIds":["` + e.nodeA + `"]}}}]}`}))
		return err
	}},
	"/sermon.web.v1.KioskTokenService/ListKioskTokens": {run: func(ctx context.Context, e isolationEnv) error {
		_, err := e.kioskTokens.ListKioskTokens(ctx, connect.NewRequest(&webv1.ListKioskTokensRequest{DashboardId: e.dashboardA}))
		return err
	}},
	"/sermon.web.v1.KioskTokenService/CreateKioskToken": {run: func(ctx context.Context, e isolationEnv) error {
		_, err := e.kioskTokens.CreateKioskToken(ctx, connect.NewRequest(&webv1.CreateKioskTokenRequest{
			DashboardId: e.dashboardA, Name: "Hall", ValidFor: durationpb.New(24 * time.Hour),
		}))
		return err
	}},
	"/sermon.web.v1.KioskTokenService/RevokeKioskToken": {run: func(ctx context.Context, e isolationEnv) error {
		_, err := e.kioskTokens.RevokeKioskToken(ctx, connect.NewRequest(&webv1.RevokeKioskTokenRequest{TokenId: e.kioskTokenA}))
		return err
	}},
	"/sermon.web.v1.DashboardService/ExportDashboard": {run: func(ctx context.Context, e isolationEnv) error {
		_, err := e.dashboards.ExportDashboard(ctx, connect.NewRequest(&webv1.ExportDashboardRequest{DashboardId: e.dashboardA}))
		return err
	}},
	"/sermon.web.v1.OidcMappingService/ListOidcMappings": {list: true, run: func(ctx context.Context, e isolationEnv) error {
		res, err := e.oidcMappings.ListOidcMappings(ctx, connect.NewRequest(&webv1.ListOidcMappingsRequest{}))
		if err == nil && (strings.Contains(res.Msg.String(), e.mappingA) || strings.Contains(res.Msg.String(), "alpha-staff") || leaks(e, res.Msg.String())) {
			return errLeak
		}
		return err
	}},
	"/sermon.web.v1.OidcMappingService/CreateOidcMapping": {run: func(ctx context.Context, e isolationEnv) error {
		_, err := e.oidcMappings.CreateOidcMapping(ctx, connect.NewRequest(&webv1.CreateOidcMappingRequest{
			OidcGroup: "pwned", GroupId: e.groupA, Role: webv1.Role_ROLE_ADMIN,
		}))
		return err
	}},
	"/sermon.web.v1.OidcMappingService/DeleteOidcMapping": {run: func(ctx context.Context, e isolationEnv) error {
		_, err := e.oidcMappings.DeleteOidcMapping(ctx, connect.NewRequest(&webv1.DeleteOidcMappingRequest{Id: e.mappingA}))
		return err
	}},
	"/sermon.web.v1.AlertService/GetAlertStatistics": {list: true, run: func(ctx context.Context, e isolationEnv) error {
		res, err := e.alerts.GetAlertStatistics(ctx, connect.NewRequest(&webv1.GetAlertStatisticsRequest{Days: 30}))
		if err != nil {
			return err
		}
		for _, r := range res.Msg.GetRules() {
			if r.GetRuleId() == alertKeyA(e).GetRuleId() {
				return errLeak
			}
		}
		if leaks(e, res.Msg.String()) || strings.Contains(res.Msg.String(), e.nodeA) {
			return errLeak
		}
		return nil
	}},
	"/sermon.web.v1.AlertSilenceService/ListSilences": {list: true, run: func(ctx context.Context, e isolationEnv) error {
		res, err := e.silences.ListSilences(ctx, connect.NewRequest(&webv1.ListSilencesRequest{}))
		if err == nil && (strings.Contains(res.Msg.String(), e.silenceA) || strings.Contains(res.Msg.String(), "alpha-silence") || leaks(e, res.Msg.String())) {
			return errLeak
		}
		return err
	}},
	"/sermon.web.v1.AlertSilenceService/CreateSilence": {list: true, run: func(ctx context.Context, e isolationEnv) error {
		// Creating acts in the caller's organization; a group of Org A is unknown there.
		_, err := e.silences.CreateSilence(ctx, connect.NewRequest(&webv1.CreateSilenceRequest{Spec: &webv1.SilenceSpec{
			Matchers: &webv1.PolicyMatchers{GroupIds: []string{e.groupA}}, NodeIds: []string{e.nodeA},
			EndTime: timestamppb.New(time.Now().Add(time.Hour)), Comment: "pwned",
		}}))
		if connect.CodeOf(err) == connect.CodeInvalidArgument {
			return nil
		}
		return errors.Join(errForeignAccepted, err)
	}},
	"/sermon.web.v1.AlertSilenceService/ExpireSilence": {run: func(ctx context.Context, e isolationEnv) error {
		_, err := e.silences.ExpireSilence(ctx, connect.NewRequest(&webv1.ExpireSilenceRequest{SilenceId: e.silenceA}))
		return err
	}},
	"/sermon.web.v1.MaintenanceWindowService/ListMaintenanceWindows": {list: true, run: func(ctx context.Context, e isolationEnv) error {
		res, err := e.windows.ListMaintenanceWindows(ctx, connect.NewRequest(&webv1.ListMaintenanceWindowsRequest{}))
		if err == nil && (strings.Contains(res.Msg.String(), e.windowA) || strings.Contains(res.Msg.String(), "alpha-window") || leaks(e, res.Msg.String())) {
			return errLeak
		}
		return err
	}},
	"/sermon.web.v1.MaintenanceWindowService/CreateMaintenanceWindow": {list: true, run: func(ctx context.Context, e isolationEnv) error {
		_, err := e.windows.CreateMaintenanceWindow(ctx, connect.NewRequest(&webv1.CreateMaintenanceWindowRequest{Spec: windowSpec(e.groupA)}))
		if connect.CodeOf(err) == connect.CodeInvalidArgument {
			return nil
		}
		return errors.Join(errForeignAccepted, err)
	}},
	"/sermon.web.v1.MaintenanceWindowService/UpdateMaintenanceWindow": {run: func(ctx context.Context, e isolationEnv) error {
		_, err := e.windows.UpdateMaintenanceWindow(ctx, connect.NewRequest(&webv1.UpdateMaintenanceWindowRequest{WindowId: e.windowA, Spec: windowSpec("")}))
		return err
	}},
	"/sermon.web.v1.MaintenanceWindowService/DeleteMaintenanceWindow": {run: func(ctx context.Context, e isolationEnv) error {
		_, err := e.windows.DeleteMaintenanceWindow(ctx, connect.NewRequest(&webv1.DeleteMaintenanceWindowRequest{WindowId: e.windowA}))
		return err
	}},
	"/sermon.web.v1.SecurityEventService/ListSecurityEvents": {list: true, run: func(ctx context.Context, e isolationEnv) error {
		res, err := e.events.ListSecurityEvents(ctx, connect.NewRequest(&webv1.ListSecurityEventsRequest{
			From: timestamppb.New(time.Now().Add(-24 * time.Hour)), To: timestamppb.New(time.Now().Add(time.Hour)), NodeIds: []string{e.nodeA},
		}))
		if err != nil {
			return err
		}
		if len(res.Msg.GetEvents()) > 0 || strings.Contains(res.Msg.String(), e.nodeA) || strings.Contains(res.Msg.String(), "alpha-user") {
			return errLeak
		}
		return nil
	}},
	"/sermon.web.v1.SecurityEventService/GetSecurityOverview": {list: true, run: func(ctx context.Context, e isolationEnv) error {
		res, err := e.events.GetSecurityOverview(ctx, connect.NewRequest(&webv1.GetSecurityOverviewRequest{
			From: timestamppb.New(time.Now().Add(-24 * time.Hour)), To: timestamppb.New(time.Now().Add(time.Hour)), NodeIds: []string{e.nodeA},
		}))
		if err != nil {
			return err
		}
		m := res.Msg
		if len(m.GetFailedLogins())+len(m.GetTopIps())+len(m.GetTopUsers()) > 0 || m.GetTotals().GetFailedLogins() > 0 ||
			strings.Contains(m.String(), e.nodeA) || strings.Contains(m.String(), "alpha-user") {
			return errLeak
		}
		return nil
	}},
	"/sermon.web.v1.SecurityEventService/ExportSecurityEvents": {list: true, run: func(ctx context.Context, e isolationEnv) error {
		res, err := e.events.ExportSecurityEvents(ctx, connect.NewRequest(&webv1.ExportSecurityEventsRequest{Filter: &webv1.SecurityEventFilter{
			From: timestamppb.New(time.Now().Add(-24 * time.Hour)), To: timestamppb.New(time.Now().Add(time.Hour)), NodeIds: []string{e.nodeA},
		}}))
		if err != nil {
			return err
		}
		if content := string(res.Msg.GetContent()); res.Msg.GetRows() > 0 || strings.Contains(content, e.nodeA) || strings.Contains(content, "alpha-user") {
			return errLeak
		}
		return nil
	}},
	"/sermon.web.v1.UpdateService/GetNodeUpdates": {run: func(ctx context.Context, e isolationEnv) error {
		_, err := e.updates.GetNodeUpdates(ctx, connect.NewRequest(&webv1.GetNodeUpdatesRequest{NodeId: e.nodeA}))
		return err
	}},
	"/sermon.web.v1.UpdateService/RefreshUpdateInfo": {run: func(ctx context.Context, e isolationEnv) error {
		_, err := e.updates.RefreshUpdateInfo(ctx, connect.NewRequest(&webv1.RefreshUpdateInfoRequest{NodeId: e.nodeA}))
		return err
	}},
	"/sermon.web.v1.UpdateService/StartUpdates": {run: func(ctx context.Context, e isolationEnv) error {
		_, err := e.updates.StartUpdates(ctx, connect.NewRequest(&webv1.StartUpdatesRequest{
			NodeIds: []string{e.nodeA}, Scope: webv1.UpdateScope_UPDATE_SCOPE_ALL,
		}))
		return err
	}},
	"/sermon.web.v1.UpdateService/RebootNodes": {run: func(ctx context.Context, e isolationEnv) error {
		_, err := e.updates.RebootNodes(ctx, connect.NewRequest(&webv1.RebootNodesRequest{NodeIds: []string{e.nodeA}, Reason: "test"}))
		return err
	}},
	"/sermon.web.v1.UpdateService/ListUpdateRuns": {run: func(ctx context.Context, e isolationEnv) error {
		_, err := e.updates.ListUpdateRuns(ctx, connect.NewRequest(&webv1.ListUpdateRunsRequest{NodeId: e.nodeA}))
		return err
	}},
	"/sermon.web.v1.UpdateService/GetUpdateRun": {run: func(ctx context.Context, e isolationEnv) error {
		_, err := e.updates.GetUpdateRun(ctx, connect.NewRequest(&webv1.GetUpdateRunRequest{RunId: e.runA}))
		return err
	}},
	"/sermon.web.v1.UpdateService/CancelRollout": {run: func(ctx context.Context, e isolationEnv) error {
		_, err := e.updates.CancelRollout(ctx, connect.NewRequest(&webv1.CancelRolloutRequest{RolloutId: e.runA}))
		return err
	}},
	"/sermon.web.v1.UpdateService/CancelRun": {run: func(ctx context.Context, e isolationEnv) error {
		_, err := e.updates.CancelRun(ctx, connect.NewRequest(&webv1.CancelRunRequest{RunId: e.runA}))
		return err
	}},
	"/sermon.web.v1.UpdateService/UpdateAgents": {run: func(ctx context.Context, e isolationEnv) error {
		_, err := e.updates.UpdateAgents(ctx, connect.NewRequest(&webv1.UpdateAgentsRequest{NodeIds: []string{e.nodeA}}))
		return err
	}},
	"/sermon.web.v1.AnomalyService/GetNodeAnomalies": {run: func(ctx context.Context, e isolationEnv) error {
		_, err := e.anomalies.GetNodeAnomalies(ctx, connect.NewRequest(&webv1.GetNodeAnomaliesRequest{
			NodeId: e.nodeA, From: timestamppb.New(time.Now().Add(-time.Hour)), To: timestamppb.Now(),
		}))
		return err
	}},
	"/sermon.web.v1.AnomalyService/ListUnusual": {list: true, run: func(ctx context.Context, e isolationEnv) error {
		res, err := e.anomalies.ListUnusual(ctx, connect.NewRequest(&webv1.ListUnusualRequest{
			From: timestamppb.New(time.Now().Add(-time.Hour)), To: timestamppb.Now(),
		}))
		if err == nil && len(res.Msg.GetSeries()) > 0 {
			return errLeak
		}
		if err == nil {
			_, err = e.anomalies.ListUnusual(ctx, connect.NewRequest(&webv1.ListUnusualRequest{
				NodeId: e.nodeA, From: timestamppb.New(time.Now().Add(-time.Hour)), To: timestamppb.Now(),
			}))
			if connect.CodeOf(err) == connect.CodeNotFound {
				err = nil
			} else if err == nil {
				err = errLeak
			}
		}
		return err
	}},
	"/sermon.web.v1.UpdateService/ListAgentReleases": {list: true, run: func(ctx context.Context, e isolationEnv) error {
		_, err := e.updates.ListAgentReleases(ctx, connect.NewRequest(&webv1.ListAgentReleasesRequest{}))
		return err
	}},
	"/sermon.web.v1.UpdateService/ListRollouts": {list: true, run: func(ctx context.Context, e isolationEnv) error {
		res, err := e.updates.ListRollouts(ctx, connect.NewRequest(&webv1.ListRolloutsRequest{}))
		if err != nil {
			return err
		}
		if strings.Contains(res.Msg.String(), e.groupA) || strings.Contains(res.Msg.String(), e.nodeA) {
			return errLeak
		}
		return nil
	}},
	"/sermon.web.v1.UpdateService/ListFleetUpdates": {list: true, run: func(ctx context.Context, e isolationEnv) error {
		res, err := e.updates.ListFleetUpdates(ctx, connect.NewRequest(&webv1.ListFleetUpdatesRequest{}))
		if err != nil {
			return err
		}
		if m := res.Msg; strings.Contains(m.String(), e.nodeA) || m.GetWithSecurity() > 0 || m.GetRebootRequired() > 0 {
			return errLeak
		}
		return nil
	}},
	"/sermon.web.v1.UpdatePolicyService/GetUpdatePolicy": {run: func(ctx context.Context, e isolationEnv) error {
		_, err := e.updatePolicies.GetUpdatePolicy(ctx, connect.NewRequest(&webv1.GetUpdatePolicyRequest{GroupId: e.groupA}))
		return err
	}},
	"/sermon.web.v1.UpdatePolicyService/ExportUpdatePolicy": {run: func(ctx context.Context, e isolationEnv) error {
		_, err := e.updatePolicies.ExportUpdatePolicy(ctx, connect.NewRequest(&webv1.ExportUpdatePolicyRequest{GroupId: e.groupA}))
		return err
	}},
	"/sermon.web.v1.UpdatePolicyService/ListUpdatePolicies": {list: true, run: func(ctx context.Context, e isolationEnv) error {
		res, err := e.updatePolicies.ListUpdatePolicies(ctx, connect.NewRequest(&webv1.ListUpdatePoliciesRequest{}))
		if err != nil {
			return err
		}
		if strings.Contains(res.Msg.String(), e.groupA) {
			return errLeak
		}
		return nil
	}},
	"/sermon.web.v1.UpdatePolicyService/SetUpdatePolicy": {run: func(ctx context.Context, e isolationEnv) error {
		_, err := e.updatePolicies.SetUpdatePolicy(ctx, connect.NewRequest(&webv1.SetUpdatePolicyRequest{GroupId: e.groupA, Spec: &webv1.UpdatePolicySpec{
			Mode: webv1.UpdateMode_UPDATE_MODE_REPORT, MaxParallel: 1, HealthCheckMinutes: 10,
		}}))
		return err
	}},
	"/sermon.web.v1.UpdatePolicyService/ImportUpdatePolicy": {run: func(ctx context.Context, e isolationEnv) error {
		_, err := e.updatePolicies.ImportUpdatePolicy(ctx, connect.NewRequest(&webv1.ImportUpdatePolicyRequest{
			GroupId: e.groupA, Yaml: "kind: UpdatePolicy\nspec:\n  mode: report\n",
		}))
		return err
	}},
	"/sermon.web.v1.UpdatePolicyService/ResetUpdatePolicy": {run: func(ctx context.Context, e isolationEnv) error {
		_, err := e.updatePolicies.ResetUpdatePolicy(ctx, connect.NewRequest(&webv1.ResetUpdatePolicyRequest{GroupId: e.groupA}))
		return err
	}},
	"/sermon.web.v1.MetricsService/QueryMetrics": {run: func(ctx context.Context, e isolationEnv) error {
		now := time.Now()
		_, err := e.metrics.QueryMetrics(ctx, connect.NewRequest(&webv1.QueryMetricsRequest{
			Selector: selectorA(e), From: timestamppb.New(now.Add(-time.Hour)), To: timestamppb.New(now),
		}))
		return err
	}},
	"/sermon.web.v1.MetricsService/WatchMetrics": {run: func(ctx context.Context, e isolationEnv) error {
		stream, err := e.metrics.WatchMetrics(ctx, connect.NewRequest(&webv1.WatchMetricsRequest{Selector: selectorA(e)}))
		if err != nil {
			return err
		}
		defer func() { _ = stream.Close() }()
		if stream.Receive() {
			return errLeak
		}
		return stream.Err()
	}},
	"/sermon.web.v1.HeatmapService/GetHeatmap": {list: true, run: func(ctx context.Context, e isolationEnv) error {
		res, err := e.heatmap.GetHeatmap(ctx, connect.NewRequest(&webv1.GetHeatmapRequest{
			Kind: webv1.HeatmapKind_HEATMAP_KIND_CPU, From: timestamppb.New(time.Now().Add(-time.Hour)), To: timestamppb.Now(),
		}))
		if err == nil && (leaks(e, res.Msg.String()) || strings.Contains(res.Msg.String(), e.nodeA) || strings.Contains(res.Msg.String(), "alpha-01")) {
			return errLeak
		}
		return err
	}},
	"/sermon.web.v1.CapacityService/GetCapacity": {list: true, run: func(ctx context.Context, e isolationEnv) error {
		res, err := e.capacity.GetCapacity(ctx, connect.NewRequest(&webv1.GetCapacityRequest{}))
		if err == nil && (leaks(e, res.Msg.String()) || strings.Contains(res.Msg.String(), e.nodeA) || strings.Contains(res.Msg.String(), "alpha-01")) {
			return errLeak
		}
		return err
	}},
	"/sermon.web.v1.FleetService/GetFleetSummary": {list: true, run: func(ctx context.Context, e isolationEnv) error {
		_, err := e.fleet.GetFleetSummary(ctx, connect.NewRequest(&webv1.GetFleetSummaryRequest{GroupId: e.groupA}))
		if connect.CodeOf(err) != connect.CodeNotFound {
			return fmt.Errorf("%w: group filter: %w", errForeignAccepted, err)
		}
		res, err := e.fleet.GetFleetSummary(ctx, connect.NewRequest(&webv1.GetFleetSummaryRequest{}))
		if err == nil && (leaks(e, res.Msg.String()) || strings.Contains(res.Msg.String(), e.nodeA)) {
			return errLeak
		}
		return err
	}},
	"/sermon.web.v1.NodeService/GetNode": {run: func(ctx context.Context, e isolationEnv) error {
		_, err := e.node.GetNode(ctx, connect.NewRequest(&webv1.GetNodeRequest{NodeId: e.nodeA}))
		return err
	}},
	"/sermon.web.v1.NodeService/ListFilesystems": {run: func(ctx context.Context, e isolationEnv) error {
		_, err := e.node.ListFilesystems(ctx, connect.NewRequest(&webv1.ListFilesystemsRequest{NodeId: e.nodeA}))
		return err
	}},
	"/sermon.web.v1.AuthService/SwitchOrganization": {run: func(ctx context.Context, e isolationEnv) error {
		_, err := e.auth.SwitchOrganization(ctx, connect.NewRequest(&webv1.SwitchOrganizationRequest{OrganizationId: e.orgA}))
		return err
	}},
	"/sermon.web.v1.LogService/QueryLogs": {list: true, run: func(ctx context.Context, e isolationEnv) error {
		res, err := e.logs.QueryLogs(ctx, connect.NewRequest(&webv1.QueryLogsRequest{Filter: logFilterOf(e)}))
		if err == nil && (len(res.Msg.GetLines()) > 0 || leaks(e, res.Msg.String()) || strings.Contains(res.Msg.String(), e.nodeA)) {
			return errLeak
		}
		return err
	}},
	"/sermon.web.v1.LogService/GetLogHistogram": {list: true, run: func(ctx context.Context, e isolationEnv) error {
		res, err := e.logs.GetLogHistogram(ctx, connect.NewRequest(&webv1.GetLogHistogramRequest{Filter: logFilterOf(e)}))
		if err == nil && len(res.Msg.GetSeries()) > 0 {
			return errLeak
		}
		return err
	}},
	"/sermon.web.v1.LogService/GetLogContext": {run: func(ctx context.Context, e isolationEnv) error {
		_, err := e.logs.GetLogContext(ctx, connect.NewRequest(&webv1.GetLogContextRequest{
			NodeId: e.nodeA, At: timestamppb.Now(), Source: webv1.LogSource_LOG_SOURCE_JOURNAL,
		}))
		return err
	}},
	// The tail starts before Alpha's line: a leaking tail would send it at once.
	"/sermon.web.v1.LogService/TailLogs": {list: true, run: func(ctx context.Context, e isolationEnv) error {
		group := e.groupA
		stream, err := e.logs.TailLogs(ctx, connect.NewRequest(&webv1.TailLogsRequest{
			NodeIds: []string{e.nodeA}, GroupId: &group, Since: timestamppb.New(time.Now().Add(-4 * time.Minute)),
		}))
		if err != nil {
			return err
		}
		defer func() { _ = stream.Close() }()
		if !stream.Receive() {
			return stream.Err()
		}
		if len(stream.Msg().GetLines()) > 0 || strings.Contains(stream.Msg().String(), e.nodeA) {
			return errLeak
		}
		return nil
	}},
	// A leaking live view would answer with a first frame (offline or a snapshot).
	"/sermon.web.v1.LiveViewService/WatchProcesses": {run: func(ctx context.Context, e isolationEnv) error {
		stream, err := e.liveView.WatchProcesses(ctx, connect.NewRequest(&webv1.WatchProcessesRequest{NodeId: e.nodeA}))
		if err != nil {
			return err
		}
		defer func() { _ = stream.Close() }()
		if stream.Receive() {
			return errLeak
		}
		return stream.Err()
	}},
	"/sermon.web.v1.LogSettingsService/SetGroupLogSettings": {run: func(ctx context.Context, e isolationEnv) error {
		_, err := e.logSettings.SetGroupLogSettings(ctx, connect.NewRequest(&webv1.SetGroupLogSettingsRequest{GroupId: e.groupA, Settings: &webv1.LogSettings{}}))
		return err
	}},
	"/sermon.web.v1.LogSettingsService/ResetGroupLogSettings": {run: func(ctx context.Context, e isolationEnv) error {
		_, err := e.logSettings.ResetGroupLogSettings(ctx, connect.NewRequest(&webv1.ResetGroupLogSettingsRequest{GroupId: e.groupA}))
		return err
	}},
	"/sermon.web.v1.ModuleService/SetGroupModule": {run: func(ctx context.Context, e isolationEnv) error {
		_, err := e.modules.SetGroupModule(ctx, connect.NewRequest(&webv1.SetGroupModuleRequest{GroupId: e.groupA, Setting: &webv1.ModuleSetting{
			ModuleId: "simulate", Enabled: true, ConfigJson: `{"value":9}`,
		}, Secrets: map[string]string{"token": "beta-token"}}))
		return err
	}},
	"/sermon.web.v1.ModuleService/RemoveGroupModule": {run: func(ctx context.Context, e isolationEnv) error {
		_, err := e.modules.RemoveGroupModule(ctx, connect.NewRequest(&webv1.RemoveGroupModuleRequest{GroupId: e.groupA, ModuleId: "simulate"}))
		return err
	}},
	"/sermon.web.v1.ModuleService/SetModuleHintDismissed": {run: func(ctx context.Context, e isolationEnv) error {
		// Hiding Alpha's open suggestion and showing its dismissed one: neither may reach Alpha.
		_, err := e.modules.SetModuleHintDismissed(ctx, connect.NewRequest(&webv1.SetModuleHintDismissedRequest{GroupId: e.groupA, ModuleId: "nginx", Dismissed: true}))
		if connect.CodeOf(err) != connect.CodeNotFound {
			return err
		}
		_, err = e.modules.SetModuleHintDismissed(ctx, connect.NewRequest(&webv1.SetModuleHintDismissedRequest{GroupId: e.groupA, ModuleId: "redis"}))
		return err
	}},
	"/sermon.web.v1.ModuleService/GetNodeModules": {run: func(ctx context.Context, e isolationEnv) error {
		_, err := e.modules.GetNodeModules(ctx, connect.NewRequest(&webv1.GetNodeModulesRequest{NodeId: e.nodeA}))
		return err
	}},
	"/sermon.web.v1.ModuleService/ListModuleHints": {list: true, run: func(ctx context.Context, e isolationEnv) error {
		res, err := e.modules.ListModuleHints(ctx, connect.NewRequest(&webv1.ListModuleHintsRequest{}))
		if err == nil && (leaks(e, res.Msg.String()) || strings.Contains(res.Msg.String(), e.nodeA) || strings.Contains(res.Msg.String(), "alpha-nginx")) {
			return errLeak
		}
		return err
	}},
	"/sermon.web.v1.ModuleService/GetModuleSettings": {list: true, run: func(ctx context.Context, e isolationEnv) error {
		res, err := e.modules.GetModuleSettings(ctx, connect.NewRequest(&webv1.GetModuleSettingsRequest{}))
		if err == nil && (leaks(e, res.Msg.String()) || strings.Contains(res.Msg.String(), `"value":3`) || strings.Contains(res.Msg.String(), "redis")) {
			return errLeak
		}
		return err
	}},
	"/sermon.web.v1.AccessService/ListNodeGroups": {list: true, run: func(ctx context.Context, e isolationEnv) error {
		res, err := e.access.ListNodeGroups(ctx, connect.NewRequest(&webv1.ListNodeGroupsRequest{}))
		if err == nil && leaks(e, res.Msg.String()) {
			return errLeak
		}
		return err
	}},
	"/sermon.web.v1.AccessService/CreateNodeGroup": {list: true, run: func(ctx context.Context, e isolationEnv) error {
		// Creating always acts in the caller's organization: the new group must not appear in Org A
		// (checked by the integration test after all cases).
		_, err := e.access.CreateNodeGroup(ctx, connect.NewRequest(&webv1.CreateNodeGroupRequest{Name: "created-by-b-" + uuid.NewString()[:8]}))
		return err
	}},
	"/sermon.web.v1.AccessService/RenameNodeGroup": {run: func(ctx context.Context, e isolationEnv) error {
		_, err := e.access.RenameNodeGroup(ctx, connect.NewRequest(&webv1.RenameNodeGroupRequest{GroupId: e.groupA, Name: "pwned"}))
		return err
	}},
	"/sermon.web.v1.AccessService/DeleteNodeGroup": {run: func(ctx context.Context, e isolationEnv) error {
		_, err := e.access.DeleteNodeGroup(ctx, connect.NewRequest(&webv1.DeleteNodeGroupRequest{GroupId: e.groupA}))
		return err
	}},
	"/sermon.web.v1.AccessService/ListMembers": {list: true, run: func(ctx context.Context, e isolationEnv) error {
		res, err := e.access.ListMembers(ctx, connect.NewRequest(&webv1.ListMembersRequest{}))
		if err == nil && leaks(e, res.Msg.String()) {
			return errLeak
		}
		return err
	}},
	"/sermon.web.v1.AccessService/GrantRole": {run: func(ctx context.Context, e isolationEnv) error {
		_, err := e.access.GrantRole(ctx, connect.NewRequest(&webv1.GrantRoleRequest{UserId: e.memberA, Role: webv1.Role_ROLE_ADMIN}))
		return err
	}},
	"/sermon.web.v1.AccessService/RevokeRole": {run: func(ctx context.Context, e isolationEnv) error {
		_, err := e.access.RevokeRole(ctx, connect.NewRequest(&webv1.RevokeRoleRequest{BindingId: e.bindingA}))
		return err
	}},
	"/sermon.web.v1.AccessService/RemoveMember": {run: func(ctx context.Context, e isolationEnv) error {
		_, err := e.access.RemoveMember(ctx, connect.NewRequest(&webv1.RemoveMemberRequest{UserId: e.memberA}))
		return err
	}},
	"/sermon.web.v1.AccessService/InviteMember": {run: func(ctx context.Context, e isolationEnv) error {
		_, err := e.access.InviteMember(ctx, connect.NewRequest(&webv1.InviteMemberRequest{
			Email: "x-" + uuid.NewString()[:8] + "@example.org", GroupId: e.groupA, Role: webv1.Role_ROLE_ADMIN,
		}))
		return err
	}},
	"/sermon.web.v1.AccessService/ListInvitations": {list: true, run: func(ctx context.Context, e isolationEnv) error {
		res, err := e.access.ListInvitations(ctx, connect.NewRequest(&webv1.ListInvitationsRequest{}))
		if err == nil && (leaks(e, res.Msg.String()) || strings.Contains(res.Msg.String(), "invited-a@")) {
			return errLeak
		}
		return err
	}},
	"/sermon.web.v1.AccessService/RevokeInvitation": {run: func(ctx context.Context, e isolationEnv) error {
		_, err := e.access.RevokeInvitation(ctx, connect.NewRequest(&webv1.RevokeInvitationRequest{InvitationId: e.invitationA}))
		return err
	}},
	"/sermon.web.v1.InvitationService/JoinOrganization": {tokenBound: true, run: func(ctx context.Context, e isolationEnv) error {
		_, err := e.invitation.JoinOrganization(ctx, connect.NewRequest(&webv1.JoinOrganizationRequest{Token: e.inviteTokenA}))
		return err
	}},
	// Instance-level RPCs: an org admin is not a superadmin.
	"/sermon.web.v1.AgentCAService/GetAgentCAStatus": {run: func(ctx context.Context, e isolationEnv) error {
		_, err := e.agentCA.GetAgentCAStatus(ctx, connect.NewRequest(&webv1.GetAgentCAStatusRequest{}))
		return err
	}},
	"/sermon.web.v1.AgentCAService/StartAgentCARollover": {run: func(ctx context.Context, e isolationEnv) error {
		_, err := e.agentCA.StartAgentCARollover(ctx, connect.NewRequest(&webv1.StartAgentCARolloverRequest{}))
		return err
	}},
	"/sermon.web.v1.AgentCAService/RetireAgentCA": {run: func(ctx context.Context, e isolationEnv) error {
		_, err := e.agentCA.RetireAgentCA(ctx, connect.NewRequest(&webv1.RetireAgentCARequest{Id: 1}))
		return err
	}},
	"/sermon.web.v1.OrganizationService/ListOrganizations": {run: func(ctx context.Context, e isolationEnv) error {
		_, err := e.organization.ListOrganizations(ctx, connect.NewRequest(&webv1.ListOrganizationsRequest{}))
		return err
	}},
	"/sermon.web.v1.OrganizationService/CreateOrganization": {run: func(ctx context.Context, e isolationEnv) error {
		_, err := e.organization.CreateOrganization(ctx, connect.NewRequest(&webv1.CreateOrganizationRequest{Name: "rogue", AdminEmail: "rogue@example.org"}))
		return err
	}},
	"/sermon.web.v1.OrganizationService/RenameOrganization": {run: func(ctx context.Context, e isolationEnv) error {
		_, err := e.organization.RenameOrganization(ctx, connect.NewRequest(&webv1.RenameOrganizationRequest{OrganizationId: e.orgA, Name: "pwned"}))
		return err
	}},
	// M2-32: only superadmins change organizations; an org admin of B gets PERMISSION_DENIED.
	"/sermon.web.v1.OrganizationService/UpdateOrganization": {run: func(ctx context.Context, e isolationEnv) error {
		_, err := e.organization.UpdateOrganization(ctx, connect.NewRequest(&webv1.UpdateOrganizationRequest{
			OrganizationId: e.orgA, Name: "pwned", Quotas: &webv1.OrganizationQuotas{},
		}))
		return err
	}},
	// M2-33: only superadmins lock and delete organizations; an org admin of B gets PERMISSION_DENIED.
	"/sermon.web.v1.OrganizationService/LockOrganization": {run: func(ctx context.Context, e isolationEnv) error {
		_, err := e.organization.LockOrganization(ctx, connect.NewRequest(&webv1.LockOrganizationRequest{OrganizationId: e.orgA, ConfirmName: "Alpha"}))
		return err
	}},
	"/sermon.web.v1.OrganizationService/ScheduleOrganizationDeletion": {run: func(ctx context.Context, e isolationEnv) error {
		_, err := e.organization.ScheduleOrganizationDeletion(ctx, connect.NewRequest(&webv1.ScheduleOrganizationDeletionRequest{OrganizationId: e.orgA, ConfirmName: "Alpha"}))
		return err
	}},
	"/sermon.web.v1.OrganizationService/UnlockOrganization": {run: func(ctx context.Context, e isolationEnv) error {
		_, err := e.organization.UnlockOrganization(ctx, connect.NewRequest(&webv1.UnlockOrganizationRequest{OrganizationId: e.orgA, ConfirmName: "Alpha"}))
		return err
	}},
	"/sermon.web.v1.OrganizationService/DeleteOrganization": {run: func(ctx context.Context, e isolationEnv) error {
		_, err := e.organization.DeleteOrganization(ctx, connect.NewRequest(&webv1.DeleteOrganizationRequest{OrganizationId: e.orgA, ConfirmName: "Alpha"}))
		return err
	}},
	"/sermon.web.v1.OrganizationService/ExportOrganizationAudit": {run: func(ctx context.Context, e isolationEnv) error {
		_, err := e.organization.ExportOrganizationAudit(ctx, connect.NewRequest(&webv1.ExportOrganizationAuditRequest{OrganizationId: e.orgA}))
		return err
	}},
	"/sermon.web.v1.EnrollmentTokenService/CreateEnrollmentToken": {run: func(ctx context.Context, e isolationEnv) error {
		_, err := e.enrollment.CreateEnrollmentToken(ctx, connect.NewRequest(&webv1.CreateEnrollmentTokenRequest{GroupId: e.groupA, MaxUses: 1000}))
		return err
	}},
	"/sermon.web.v1.EnrollmentTokenService/ListEnrollmentTokens": {list: true, run: func(ctx context.Context, e isolationEnv) error {
		res, err := e.enrollment.ListEnrollmentTokens(ctx, connect.NewRequest(&webv1.ListEnrollmentTokensRequest{}))
		if err == nil && leaks(e, res.Msg.String()) {
			return errLeak
		}
		return err
	}},
	"/sermon.web.v1.EnrollmentTokenService/RevokeEnrollmentToken": {run: func(ctx context.Context, e isolationEnv) error {
		_, err := e.enrollment.RevokeEnrollmentToken(ctx, connect.NewRequest(&webv1.RevokeEnrollmentTokenRequest{TokenId: e.enrollmentTokenA}))
		return err
	}},
	"/sermon.web.v1.NodeService/RotateNodeKeys": {run: func(ctx context.Context, e isolationEnv) error {
		_, err := e.node.RotateNodeKeys(ctx, connect.NewRequest(&webv1.RotateNodeKeysRequest{
			Target: &webv1.RotateNodeKeysRequest_Nodes{Nodes: &webv1.NodeIDs{Ids: []string{e.nodeA}}},
		}))
		return err
	}},
	// M2-23: a node of another organization is NOT_FOUND, its lock and window untouched.
	"/sermon.web.v1.NodeService/UnlockNode": {run: func(ctx context.Context, e isolationEnv) error {
		_, err := e.node.UnlockNode(ctx, connect.NewRequest(&webv1.UnlockNodeRequest{NodeId: e.nodeA}))
		return err
	}},
	"/sermon.web.v1.NodeService/AllowNodeTakeover": {run: func(ctx context.Context, e isolationEnv) error {
		_, err := e.node.AllowNodeTakeover(ctx, connect.NewRequest(&webv1.AllowNodeTakeoverRequest{NodeId: e.nodeA}))
		return err
	}},
	// M2-29: tags of a node of another organization are NOT_FOUND and stay as they are.
	"/sermon.web.v1.NodeService/SetNodeTags": {run: func(ctx context.Context, e isolationEnv) error {
		_, err := e.node.SetNodeTags(ctx, connect.NewRequest(&webv1.SetNodeTagsRequest{NodeId: e.nodeA, Tags: map[string]string{"env": "prod"}}))
		return err
	}},
	// V1.1-02: online windows of a node of another organization are NOT_FOUND and stay as they are.
	"/sermon.web.v1.NodeService/SetNodeOnlineWindows": {run: func(ctx context.Context, e isolationEnv) error {
		_, err := e.node.SetNodeOnlineWindows(ctx, connect.NewRequest(&webv1.SetNodeOnlineWindowsRequest{NodeId: e.nodeA, Windows: []*webv1.OnlineWindow{
			{Days: []webv1.Weekday{webv1.Weekday_WEEKDAY_MONDAY}, StartMinute: 60, DurationMinutes: 240, TimeZone: "UTC"},
		}}))
		return err
	}},
	// M5-29: a node of another organization is NOT_FOUND, it stays active and is not deleted.
	"/sermon.web.v1.NodeService/DeactivateNode": {run: func(ctx context.Context, e isolationEnv) error {
		_, err := e.node.DeactivateNode(ctx, connect.NewRequest(&webv1.DeactivateNodeRequest{NodeId: e.nodeA}))
		return err
	}},
	"/sermon.web.v1.NodeService/DeleteNode": {run: func(ctx context.Context, e isolationEnv) error {
		_, err := e.node.DeleteNode(ctx, connect.NewRequest(&webv1.DeleteNodeRequest{NodeId: e.nodeA, ConfirmHostname: "alpha-01"}))
		return err
	}},
	"/sermon.web.v1.NodeService/CancelNodeDeletion": {run: func(ctx context.Context, e isolationEnv) error {
		_, err := e.node.CancelNodeDeletion(ctx, connect.NewRequest(&webv1.CancelNodeDeletionRequest{NodeId: e.nodeA}))
		return err
	}},
	// V1-26: a node of another organization is NOT_FOUND, into its group as into one of the
	// caller's own; it stays in its group.
	"/sermon.web.v1.NodeService/MoveNode": {run: func(ctx context.Context, e isolationEnv) error {
		_, err := e.node.MoveNode(ctx, connect.NewRequest(&webv1.MoveNodeRequest{NodeId: e.nodeA, GroupId: e.groupA}))
		if code := connect.CodeOf(err); code != connect.CodeNotFound && code != connect.CodePermissionDenied {
			return err
		}
		own, err := e.access.CreateNodeGroup(ctx, connect.NewRequest(&webv1.CreateNodeGroupRequest{Name: "move-" + uuid.NewString()[:8]}))
		if err != nil {
			return fmt.Errorf("own group: %w", err)
		}
		_, err = e.node.MoveNode(ctx, connect.NewRequest(&webv1.MoveNodeRequest{NodeId: e.nodeA, GroupId: own.Msg.GetGroup().GetId()}))
		return err
	}},
	// M2-32: the quotas and counts of the caller's own organization only.
	"/sermon.web.v1.AccessService/GetOrganizationQuotas": {list: true, run: func(ctx context.Context, e isolationEnv) error {
		res, err := e.access.GetOrganizationQuotas(ctx, connect.NewRequest(&webv1.GetOrganizationQuotasRequest{}))
		if err == nil && leaks(e, res.Msg.String()) {
			return errLeak
		}
		return err
	}},
	// M5-30: the retention of the caller's own organization only (Org A keeps its events 77 days).
	"/sermon.web.v1.AccessService/GetRetention": {list: true, run: func(ctx context.Context, e isolationEnv) error {
		res, err := e.access.GetRetention(ctx, connect.NewRequest(&webv1.GetRetentionRequest{}))
		if err == nil && (leaks(e, res.Msg.String()) || res.Msg.GetEventRetentionDays() == 77) {
			return errLeak
		}
		return err
	}},
	"/sermon.web.v1.AccessService/ListAuditLog": {list: true, run: func(ctx context.Context, e isolationEnv) error {
		res, err := e.access.ListAuditLog(ctx, connect.NewRequest(&webv1.ListAuditLogRequest{}))
		if err == nil && (leaks(e, res.Msg.String()) || strings.Contains(res.Msg.String(), "by-a")) {
			return errLeak
		}
		return err
	}},
}
