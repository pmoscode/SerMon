//go:build integration

package webapi_test

import (
	"context"
	"testing"

	"connectrpc.com/connect"
	"github.com/google/uuid"

	webv1 "github.com/pmoscode/SerMon/server/internal/gen/sermon/web/v1"
)

// V1-26: an admin of both groups moves a node with a fresh step-up; afterwards only the members
// of the new group see it, the viewer of the old one no longer; viewers may not move, the session
// names the groups, the move is in the audit log; a node scheduled for deletion stays.
func TestNodeAPI_MoveNode(t *testing.T) {
	s := newStack(t, 1000)
	seedAccessFixtures(t)
	const zoeID = "0193f5a0-0000-7000-8000-0000000001a3" // viewer of the new group only
	target := uuid.NewString()
	seedLogin(t, zoeID, "zoe@example.org", orgAlpha)
	ownerSQL(t,
		"SELECT set_config('sermon.org_id', '"+orgAlpha+"', false)",
		"INSERT INTO node_groups (id, org_id, name) VALUES ('"+target+"', '"+orgAlpha+"', 'alpha-db-"+target[:8]+"')",
		"DELETE FROM role_bindings WHERE user_id = '"+zoeID+"'",
		"INSERT INTO role_bindings (id, org_id, user_id, group_id, role) VALUES (gen_random_uuid(), '"+orgAlpha+"', '"+zoeID+"', '"+target+"', 'viewer')",
	)
	ann := login(t, s, "ann@example.org")
	mia := login(t, s, "mia@example.org") // viewer of the old group
	zoe := login(t, s, "zoe@example.org")
	ctx := context.Background()
	node := seedLifecycleNode(t, "alpha-move")
	sees := func(who loggedIn) bool {
		t.Helper()
		_, err := who.node.GetNode(ctx, connect.NewRequest(&webv1.GetNodeRequest{NodeId: node}))
		if err != nil && connect.CodeOf(err) != connect.CodeNotFound {
			t.Fatal(err)
		}
		return err == nil
	}
	for who, want := range map[*loggedIn][]string{&ann: {"*"}, &mia: nil} {
		session, err := who.auth.GetSession(ctx, connect.NewRequest(&webv1.GetSessionRequest{}))
		if err != nil || len(session.Msg.GetSession().GetMoveGroupIds()) != len(want) {
			t.Errorf("move groups = %v, %v; want %v", session.Msg.GetSession().GetMoveGroupIds(), err, want)
		}
	}
	if !sees(mia) || sees(zoe) {
		t.Fatal("before the move: the old group's viewer must see the node, the new group's not")
	}
	move := func(who loggedIn, group string) error {
		_, err := who.node.MoveNode(ctx, connect.NewRequest(&webv1.MoveNodeRequest{NodeId: node, GroupId: group}))
		return err
	}
	if err := move(mia, target); connect.CodeOf(err) != connect.CodePermissionDenied {
		t.Errorf("viewer moves: %v, want PERMISSION_DENIED", err)
	}
	if err := move(ann, uuid.NewString()); connect.CodeOf(err) != connect.CodeNotFound {
		t.Errorf("into an unknown group: %v, want NOT_FOUND", err)
	}
	if err := move(ann, target); err != nil {
		t.Fatal(err)
	}
	if sees(mia) || !sees(zoe) {
		t.Error("after the move: only the new group's members may see the node")
	}
	res, err := ann.node.GetNode(ctx, connect.NewRequest(&webv1.GetNodeRequest{NodeId: node}))
	if err != nil || res.Msg.GetNode().GetGroupId() != target {
		t.Errorf("group = %v, %v", res.Msg.GetNode().GetGroupId(), err)
	}
	audit, err := ann.access.ListAuditLog(ctx, connect.NewRequest(&webv1.ListAuditLogRequest{}))
	if err != nil {
		t.Fatal(err)
	}
	moved := false
	for _, e := range audit.Msg.GetEntries() {
		moved = moved || e.GetTarget() == "node:"+node && e.GetAction() == "node.move"
	}
	if !moved {
		t.Error("the move is not in the audit log")
	}
	// Scheduled for deletion, it stays where it is.
	if _, err := ann.node.DeleteNode(ctx, connect.NewRequest(&webv1.DeleteNodeRequest{NodeId: node, ConfirmHostname: "alpha-move"})); err != nil {
		t.Fatal(err)
	}
	if err := move(ann, groupAl); connect.CodeOf(err) != connect.CodeFailedPrecondition {
		t.Errorf("move of a node scheduled for deletion: %v, want FAILED_PRECONDITION", err)
	}
}
