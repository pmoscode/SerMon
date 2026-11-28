//go:build integration

package agentapi_test

import (
	"context"
	"crypto/tls"
	"log/slog"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"google.golang.org/protobuf/types/known/timestamppb"

	"github.com/pmoscode/SerMon/server/internal/adapters/postgres"
	"github.com/pmoscode/SerMon/server/internal/adapters/postgres/pgtest"
	"github.com/pmoscode/SerMon/server/internal/app/access"
	"github.com/pmoscode/SerMon/server/internal/app/authz"
	"github.com/pmoscode/SerMon/server/internal/app/ingest"
	"github.com/pmoscode/SerMon/server/internal/app/metrics"
	"github.com/pmoscode/SerMon/server/internal/app/metrics/memstore"
	"github.com/pmoscode/SerMon/server/internal/app/nodemove"
	"github.com/pmoscode/SerMon/server/internal/domain/identity"
	"github.com/pmoscode/SerMon/server/internal/domain/role"
	"github.com/pmoscode/SerMon/server/internal/domain/tenant"
	agentv1 "github.com/pmoscode/SerMon/server/internal/gen/sermon/agent/v1"
	"github.com/pmoscode/SerMon/server/internal/transport/agentapi"
)

func ownerExec(t *testing.T, dsn string, sql string, args ...any) {
	t.Helper()
	ctx := context.Background()
	conn, err := pgx.Connect(ctx, dsn)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = conn.Close(ctx) }()
	if _, err := conn.Exec(ctx, sql, args...); err != nil {
		t.Fatalf("%s: %v", sql, err)
	}
}

// V1-26 over the database: an agent connected while its node moves gets at once the new group's
// credentials – none of the old group's – before the configuration of the new version with the
// new group's modules; its live values are filed under the new group.
func TestSession_AMovedNodeGetsTheNewGroupsConfigurationAndCredentialsOnly(t *testing.T) {
	pg := pgtest.Shared(t)
	if err := postgres.Migrate(context.Background(), pg.OwnerDSN); err != nil {
		t.Fatal(err)
	}
	db, err := postgres.Open(context.Background(), pgtest.EnableAppRole(t, pg))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(db.Close)
	box := testBox(t)
	org, oldG, newG := tenant.OrgID(uuid.New()), tenant.GroupID(uuid.New()), tenant.GroupID(uuid.New())
	node, admin := identity.NodeID(uuid.New()), identity.UserID(uuid.New())
	const oldValue, newValue = "old-group-token-value", "new-group-token-value" // betterleaks:allow
	dsn := pg.OwnerDSN
	ownerExec(t, dsn, "INSERT INTO organizations (id, name) VALUES ($1, $2)", uuid.UUID(org), "Move "+org.String())
	ownerExec(t, dsn, "INSERT INTO users (id, email, display_name) VALUES ($1, $2, 'Alice')", uuid.UUID(admin), admin.String()+"@example.org")
	ownerExec(t, dsn, "INSERT INTO node_groups (id, org_id, name) VALUES ($1, $3, 'old'), ($2, $3, 'new')", uuid.UUID(oldG), uuid.UUID(newG), uuid.UUID(org))
	ownerExec(t, dsn, `INSERT INTO nodes (id, org_id, group_id, hostname, machine_id, os_id, os_version, kernel_release, architecture, cpu_count, memory_bytes)
		VALUES ($1, $2, $3, 'web-01', $4, 'debian', '13', '6.12.0', 'amd64', 2, 1073741824)`,
		uuid.UUID(node), uuid.UUID(org), uuid.UUID(oldG), strings.ReplaceAll(uuid.UUID(node).String(), "-", ""))
	for g, value := range map[tenant.GroupID]string{oldG: oldValue, newG: newValue} {
		ownerExec(t, dsn, "INSERT INTO module_settings (org_id, group_id, module_id, enabled, config) VALUES ($1, $2, 'simulate', true, $3)",
			uuid.UUID(org), uuid.UUID(g), `{"value": "`+g.String()+`"}`)
		s := sealed(t, box, org, g, "simulate", "token", value)
		ownerExec(t, dsn, "INSERT INTO module_secrets (org_id, group_id, module_id, field, sealed) VALUES ($1, $2, 'simulate', 'token', $3)",
			uuid.UUID(org), uuid.UUID(g), s.Sealed)
	}

	store := memstore.New()
	store.AddNode(org, oldG, node)
	ring := metrics.NewRing()
	feed := ingest.NewService(store, ring, postgres.NewIngestNodeStore(db), ingest.DefaultConfig(), time.Now, slog.New(slog.DiscardHandler))
	s := startServerFull(t, newTestCA(t), 0, nil, []agentapi.HandlerOption{
		agentapi.WithAgentConfig(postgres.NewLogSettingsStore(db)), agentapi.WithModuleSecrets(box), agentapi.WithIngest(feed),
	})
	cert, _ := s.ca.agentCert(t, org, node)
	stream := s.client(t, &cert, tls.VersionTLS13).Session(within(t))
	hello := helloMsg()
	hello.GetHello().Modules = []string{"simulate"}
	if err := stream.Send(hello); err != nil {
		t.Fatal(err)
	}
	secretsOf := func(res *agentv1.SessionResponse) []string {
		var out []string
		for _, s := range res.GetModuleSecrets().GetSecrets() {
			out = append(out, s.GetValue())
		}
		return out
	}
	first, err := receive(stream)
	if err != nil || len(secretsOf(first)) != 1 || secretsOf(first)[0] != oldValue {
		t.Fatalf("first = %v, %v; want the old group's credential", first, err)
	}
	config, err := stream.Receive()
	if err != nil || config.GetConfigUpdate() == nil {
		t.Fatalf("Receive() = %v, %v; want the configuration", config, err)
	}
	version := config.GetConfigUpdate().GetVersion()
	if err := stream.Send(&agentv1.SessionRequest{Payload: &agentv1.SessionRequest_Batch{Batch: &agentv1.Batch{
		Seq:     1,
		Content: &agentv1.Batch_Metrics{Metrics: &agentv1.MetricBatch{CollectedAt: timestamppb.Now(), Samples: []*agentv1.Sample{intSample("sermon_load_average", map[string]string{"period": "1m"})}}},
	}}}); err != nil {
		t.Fatal(err)
	}
	q := metrics.Query{Metric: "sermon_load_average", Nodes: []identity.NodeID{node}, From: time.Now().Add(-time.Minute), To: time.Now().Add(time.Minute), Step: time.Second}
	scopeOf := func(g tenant.GroupID) tenant.Scope {
		sc, err := tenant.ForGroups(org, g)
		if err != nil {
			t.Fatal(err)
		}
		return sc
	}
	waitFor(t, func() bool { return len(ring.Query(scopeOf(oldG), q)) == 1 })

	mover := nodemove.NewService(postgres.NewNodeMoveStore(db), authz.NewPolicy(), time.Now, s.sessions)
	caller := access.Caller{
		Principal: authz.Principal{User: admin, Org: org, Bindings: []authz.Binding{{AllGroups: true, Role: role.Admin}}},
		StepUpAt:  time.Now(),
	}
	if err := mover.Move(context.Background(), caller, node, newG); err != nil {
		t.Fatal(err)
	}
	next, err := stream.Receive()
	if err != nil || next.GetModuleSecrets() == nil {
		t.Fatalf("Receive() = %v, %v; want the credentials first", next, err)
	}
	if got := secretsOf(next); len(got) != 1 || got[0] != newValue {
		t.Errorf("credentials after the move = %d values, want only the new group's", len(got))
	}
	update, err := stream.Receive()
	if err != nil || update.GetConfigUpdate().GetVersion() != version+1 {
		t.Fatalf("Receive() = %v, %v; want version %d", update, err, version+1)
	}
	modules := update.GetConfigUpdate().GetConfig().GetModules()
	if len(modules) != 1 || !strings.Contains(modules[0].GetConfigJson(), newG.String()) {
		t.Errorf("modules = %v, want the new group's", modules)
	}
	for _, msg := range []*agentv1.SessionResponse{next, update} {
		if strings.Contains(msg.String(), oldValue) || strings.Contains(msg.String(), oldG.String()) {
			t.Error("something of the old group reached the agent after the move")
		}
	}
	if got := ring.Query(scopeOf(oldG), q); len(got) != 0 {
		t.Errorf("the old group still sees the live values: %v", got)
	}
	if got := ring.Query(scopeOf(newG), q); len(got) != 1 {
		t.Errorf("the new group sees %v, want the node's live values", got)
	}
	_ = stream.CloseRequest()
}
