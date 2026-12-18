package authz_test

import (
	"testing"

	"github.com/google/uuid"

	"github.com/pmoscode/SerMon/server/internal/app/authz"
	"github.com/pmoscode/SerMon/server/internal/domain/role"
	"github.com/pmoscode/SerMon/server/internal/domain/tenant"
)

var (
	orgA   = tenant.OrgID(uuid.MustParse("0193f5a0-0000-7000-8000-00000000000a"))
	orgB   = tenant.OrgID(uuid.MustParse("0193f5a0-0000-7000-8000-00000000000b"))
	groupX = tenant.GroupID(uuid.MustParse("0193f5a0-0000-7000-8000-0000000000aa"))
	groupY = tenant.GroupID(uuid.MustParse("0193f5a0-0000-7000-8000-0000000000bb"))
	userID = authz.UserID(uuid.MustParse("0193f5a0-0000-7000-8000-000000000001"))
)

func member(bindings ...authz.Binding) authz.Principal {
	return authz.Principal{User: userID, Org: orgA, Bindings: bindings}
}

// The role matrix from KONZEPT §7: which role (on the target group or "*") allows which action.
// "-" means no role is sufficient on a single group (org-wide actions need Admin on "*").
var matrix = []struct {
	action  authz.Action
	minimum role.Role // minimum role; 0 = never via a single group binding
	orgWide bool
}{
	{authz.ViewNodes, role.Viewer, false},
	{authz.ViewLogs, role.Viewer, false},
	{authz.ViewSecurityEvents, role.Viewer, false},
	{authz.UseLiveView, role.Viewer, false},
	{authz.AcknowledgeAlerts, role.Operator, false},
	{authz.SilenceAlerts, role.Operator, false},
	{authz.RunUpdates, role.Operator, false},
	{authz.RebootNodes, role.Operator, false},
	{authz.CreateEnrollmentTokens, role.Operator, false},
	{authz.RotateNodeKeys, role.Operator, false},
	{authz.UnlockNode, role.Operator, false},
	{authz.AllowNodeTakeover, role.Operator, false},
	{authz.TagNodes, role.Admin, false},
	{authz.ManageNodeLifecycle, role.Admin, false},
	{authz.MoveNodes, role.Admin, false},
	{authz.ScheduleNodes, role.Admin, false},
	{authz.ManageAlertRules, role.Admin, true},
	{authz.ManageChannels, role.Admin, true},
	{authz.ManagePolicies, role.Admin, true},
	{authz.ManageModules, role.Admin, true},
	{authz.ManageMembers, role.Admin, true},
	{authz.ManageGroups, role.Admin, true},
	{authz.ViewAuditLog, role.Admin, true},
	{authz.ManageLogSettings, role.Admin, true},
	{authz.ManageRetention, role.Admin, true},
	{authz.UseDashboards, role.Viewer, false},
	{authz.ManageDashboards, role.Admin, true},
	{authz.ManageKioskTokens, role.Admin, true},
}

func TestPolicy_RoleMatrix(t *testing.T) {
	policy := authz.NewPolicy()
	for _, row := range matrix {
		for _, held := range []role.Role{role.Viewer, role.Operator, role.Admin} {
			target := authz.InGroup(orgA, groupX)
			if row.orgWide {
				target = authz.InOrg(orgA)
			}

			allGroups := member(authz.Binding{AllGroups: true, Role: held})
			wantAll := held.AtLeast(row.minimum)
			if got := policy.Allowed(allGroups, row.action, target); got != wantAll {
				t.Errorf("%s with %s on *: Allowed = %v, want %v", row.action, held, got, wantAll)
			}

			oneGroup := member(authz.Binding{Group: groupX, Role: held})
			wantGroup := !row.orgWide && held.AtLeast(row.minimum)
			if got := policy.Allowed(oneGroup, row.action, target); got != wantGroup {
				t.Errorf("%s with %s on group X: Allowed = %v, want %v", row.action, held, got, wantGroup)
			}
		}
	}
}

func TestPolicy_EveryActionIsInTheMatrix(t *testing.T) {
	covered := map[authz.Action]bool{}
	for _, row := range matrix {
		covered[row.action] = true
	}
	for _, action := range authz.AllActions() {
		if !covered[action] {
			t.Errorf("action %s is not covered by the role matrix test", action)
		}
	}
}

func TestPolicy_BindingOnAnotherGroupGrantsNothing(t *testing.T) {
	p := member(authz.Binding{Group: groupY, Role: role.Admin})

	if authz.NewPolicy().Allowed(p, authz.ViewNodes, authz.InGroup(orgA, groupX)) {
		t.Error("admin of group Y must not see nodes of group X")
	}
}

func TestPolicy_HighestBindingWins(t *testing.T) {
	p := member(authz.Binding{AllGroups: true, Role: role.Viewer}, authz.Binding{Group: groupX, Role: role.Operator})
	policy := authz.NewPolicy()

	if !policy.Allowed(p, authz.RunUpdates, authz.InGroup(orgA, groupX)) {
		t.Error("operator binding on group X must allow updates in X")
	}
	if policy.Allowed(p, authz.RunUpdates, authz.InGroup(orgA, groupY)) {
		t.Error("viewer on * must not allow updates in Y")
	}
}

func TestPolicy_OtherOrganizationIsAlwaysDenied(t *testing.T) {
	p := member(authz.Binding{AllGroups: true, Role: role.Admin})
	policy := authz.NewPolicy()

	for _, action := range authz.AllActions() {
		for _, target := range []authz.Target{authz.InOrg(orgB), authz.InGroup(orgB, groupX)} {
			if policy.Allowed(p, action, target) {
				t.Errorf("%s in another organization must be denied", action)
			}
		}
	}
}

func TestPolicy_SuperadminSeesNoTenantDataWithoutMembership(t *testing.T) {
	p := authz.Principal{User: userID, Superadmin: true}
	policy := authz.NewPolicy()

	for _, action := range authz.AllActions() {
		if policy.Allowed(p, action, authz.InOrg(orgA)) || policy.Allowed(p, action, authz.InGroup(orgA, groupX)) {
			t.Errorf("superadmin without membership must not be allowed %s", action)
		}
	}
	for _, action := range []authz.Action{authz.ManageOrganizations, authz.ManageAgentCA, authz.ViewInstanceAudit, authz.ManageAccounts} {
		if !policy.AllowedInstance(p, action) {
			t.Errorf("superadmin must be allowed %s", action)
		}
		if policy.AllowedInstance(member(authz.Binding{AllGroups: true, Role: role.Admin}), action) {
			t.Errorf("an org admin must not be allowed %s", action)
		}
	}
}

func TestPolicy_ViewersCanBeDeniedLogs(t *testing.T) {
	viewer := member(authz.Binding{AllGroups: true, Role: role.Viewer})
	operator := member(authz.Binding{AllGroups: true, Role: role.Operator})
	policy := authz.NewPolicy(authz.WithViewerLogsDisabled(orgA))
	target := authz.InGroup(orgA, groupX)

	for _, action := range []authz.Action{authz.ViewLogs, authz.ViewSecurityEvents} {
		if policy.Allowed(viewer, action, target) {
			t.Errorf("viewer must not be allowed %s when the org disables logs for viewers", action)
		}
		if !policy.Allowed(operator, action, target) {
			t.Errorf("operator must still be allowed %s", action)
		}
	}
	if !policy.Allowed(viewer, authz.ViewNodes, target) {
		t.Error("the setting only affects logs and security events")
	}
}

// The switch of the organization comes with the principal, loaded on every request (M3-12).
func TestPolicy_TheOrganizationsSwitchComesWithThePrincipal(t *testing.T) {
	viewer := member(authz.Binding{AllGroups: true, Role: role.Viewer})
	operator := member(authz.Binding{AllGroups: true, Role: role.Operator})
	viewer.ViewersWithoutLogs, operator.ViewersWithoutLogs = true, true
	policy := authz.NewPolicy()
	target := authz.InGroup(orgA, groupX)
	for _, action := range []authz.Action{authz.ViewLogs, authz.ViewSecurityEvents} {
		if policy.Allowed(viewer, action, target) || !policy.Allowed(operator, action, target) {
			t.Errorf("%s: viewer %v, operator %v", action, policy.Allowed(viewer, action, target), policy.Allowed(operator, action, target))
		}
	}
	viewer.ViewersWithoutLogs = false
	if !policy.Allowed(viewer, authz.ViewLogs, target) {
		t.Error("with the switch off viewers see logs")
	}
}

// Own dashboards (ADR 0040) need a role on any group of the organization, whichever is the target.
func TestPolicy_DashboardsNeedARoleOnAnyGroup(t *testing.T) {
	policy := authz.NewPolicy()
	onY := member(authz.Binding{Group: groupY, Role: role.Viewer})
	for _, target := range []authz.Target{authz.InOrg(orgA), authz.InGroup(orgA, groupX)} {
		if !policy.Allowed(onY, authz.UseDashboards, target) {
			t.Errorf("a viewer of group Y must use dashboards (target %+v)", target)
		}
	}
	if policy.Allowed(member(), authz.UseDashboards, authz.InOrg(orgA)) {
		t.Error("a member without any role must not use dashboards")
	}
	if policy.Allowed(member(authz.Binding{Group: groupY, Role: role.Role(0)}), authz.UseDashboards, authz.InOrg(orgA)) {
		t.Error("an invalid binding grants nothing")
	}
	if !policy.Allowed(member(authz.Binding{Group: groupY, Role: role.Viewer}, authz.Binding{Group: groupX, Role: role.Role(99)}), authz.UseDashboards, authz.InOrg(orgA)) {
		t.Error("an invalid binding must not hide a valid one")
	}
	if policy.Allowed(onY, authz.UseDashboards, authz.InOrg(orgB)) {
		t.Error("dashboards of another organization must be denied")
	}
}

func TestPolicy_DeniesInvalidInput(t *testing.T) {
	policy := authz.NewPolicy()
	admin := member(authz.Binding{AllGroups: true, Role: role.Admin})

	cases := map[string]bool{
		"zero principal":              policy.Allowed(authz.Principal{}, authz.ViewNodes, authz.InOrg(orgA)),
		"unknown action":              policy.Allowed(admin, authz.Action(9999), authz.InOrg(orgA)),
		"zero target":                 policy.Allowed(admin, authz.ViewNodes, authz.Target{}),
		"group action, org target":    policy.Allowed(admin, authz.ViewNodes, authz.InOrg(orgA)),
		"invalid role binding":        policy.Allowed(member(authz.Binding{AllGroups: true, Role: role.Role(0)}), authz.ViewNodes, authz.InGroup(orgA, groupX)),
		"unknown instance action":     policy.AllowedInstance(authz.Principal{User: userID, Superadmin: true}, authz.Action(9999)),
		"tenant action at instance":   policy.AllowedInstance(authz.Principal{User: userID, Superadmin: true}, authz.ViewNodes),
		"instance action via Allowed": policy.Allowed(admin, authz.ManageOrganizations, authz.InOrg(orgA)),
	}
	for name, allowed := range cases {
		if allowed {
			t.Errorf("%s: Allowed = true, want false (deny by default)", name)
		}
	}
}

func TestScopeFor_ContainsOnlyGroupsWithTheRequiredRole(t *testing.T) {
	p := member(authz.Binding{Group: groupX, Role: role.Operator}, authz.Binding{Group: groupY, Role: role.Viewer})

	scope, err := authz.ScopeFor(p, role.Operator)
	if err != nil {
		t.Fatalf("ScopeFor() error = %v", err)
	}
	if scope.OrgID() != orgA || !scope.AllowsGroup(groupX) || scope.AllowsGroup(groupY) || scope.AllGroups() {
		t.Errorf("scope = %+v, want org A with only group X", scope)
	}

	all, err := authz.ScopeFor(member(authz.Binding{AllGroups: true, Role: role.Viewer}), role.Viewer)
	if err != nil || !all.AllGroups() {
		t.Errorf("ScopeFor(viewer on *) = %+v, %v; want all groups", all, err)
	}
}

// A group-scoped action as a list scope: the groups where Allowed holds, including the
// organization's choice to keep logs and security events from viewers.
func TestScopeForAction_FollowsTheRuleOfTheAction(t *testing.T) {
	p := member(authz.Binding{Group: groupX, Role: role.Operator}, authz.Binding{Group: groupY, Role: role.Viewer})
	open := authz.NewPolicy()
	scope, err := open.ScopeForAction(p, authz.ViewSecurityEvents)
	if err != nil || !scope.AllowsGroup(groupX) || !scope.AllowsGroup(groupY) {
		t.Errorf("viewer logs allowed: %+v, %v", scope, err)
	}
	closed := authz.NewPolicy(authz.WithViewerLogsDisabled(orgA))
	scope, err = closed.ScopeForAction(p, authz.ViewSecurityEvents)
	if err != nil || !scope.AllowsGroup(groupX) || scope.AllowsGroup(groupY) {
		t.Errorf("viewer logs disabled: %+v, %v; want only the operator group", scope, err)
	}
	for _, g := range []tenant.GroupID{groupX, groupY} {
		if closed.Allowed(p, authz.ViewSecurityEvents, authz.InGroup(orgA, g)) != scope.AllowsGroup(g) {
			t.Errorf("group %v: Allowed and ScopeForAction disagree", g)
		}
	}
	if _, err := closed.ScopeForAction(p, authz.ManageMembers); err == nil {
		t.Error("an organization-wide action has no group scope")
	}
	if none, err := closed.ScopeForAction(member(authz.Binding{Group: groupY, Role: role.Viewer}), authz.ViewSecurityEvents); err != nil || none.AllGroups() || len(none.Groups()) != 0 {
		t.Errorf("a viewer without logs: %+v, %v; want a scope without groups", none, err)
	}
}

func TestScopeFor_RejectsPrincipalsWithoutOrganization(t *testing.T) {
	if _, err := authz.ScopeFor(authz.Principal{User: userID, Superadmin: true}, role.Viewer); err == nil {
		t.Error("a superadmin without organization must not get a tenant scope")
	}
}

func TestAction_String(t *testing.T) {
	if authz.ViewNodes.String() != "view_nodes" || authz.Action(9999).String() != "unknown" {
		t.Errorf("unexpected action names: %q, %q", authz.ViewNodes, authz.Action(9999))
	}
}
