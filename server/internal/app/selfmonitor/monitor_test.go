package selfmonitor_test

import (
	"context"
	"errors"
	"strings"
	"testing"
	"time"

	"github.com/pmoscode/SerMon/server/internal/app/selfmonitor"
)

var t0 = time.Date(2026, 11, 22, 12, 0, 0, 0, time.UTC)

type fakeSources struct {
	lag     time.Duration
	dropped uint64
	events  uint64
	size    int64
	sizeErr error
	noLogs  bool
}

func (f *fakeSources) IngestLag() time.Duration  { return f.lag }
func (f *fakeSources) DroppedSamples() uint64    { return f.dropped }
func (f *fakeSources) DroppedRareEvents() uint64 { return f.events }
func (f *fakeSources) LogsUnavailable() bool     { return f.noLogs }
func (f *fakeSources) DatabaseSize(context.Context) (int64, error) {
	return f.size, f.sizeErr
}

type mail struct{ to, subject, text string }

type fakeMail struct {
	admins []string
	sent   []mail
}

func (f *fakeMail) Superadmins(context.Context) ([]string, error) { return f.admins, nil }
func (f *fakeMail) SendText(_ context.Context, to, subject, text string) error {
	f.sent = append(f.sent, mail{to, subject, text})
	return nil
}

func monitor(src *fakeSources, mailer *fakeMail, now *time.Time, limit int64) *selfmonitor.Monitor {
	return selfmonitor.New(selfmonitor.Deps{
		Sources: src, Admins: mailer, Mailer: mailer, DatabaseLimit: limit,
		Now: func() time.Time { return *now },
	})
}

func levels(m *selfmonitor.Monitor) map[selfmonitor.Check]selfmonitor.Level {
	out := map[selfmonitor.Check]selfmonitor.Level{}
	for _, p := range m.Problems() {
		out[p.Check] = p.Level
	}
	return out
}

// Each check moves between ok, warning and critical; superadmins get one mail per change, also
// when it ends. Nothing is sent while all stays the same.
func TestMonitor_MailsSuperadminsOnEveryChange(t *testing.T) {
	now := t0
	src := &fakeSources{lag: 5 * time.Second, size: 10 << 30}
	mailer := &fakeMail{admins: []string{"alice@example.org", "bob@example.org"}}
	m := monitor(src, mailer, &now, 100<<30)
	ctx := context.Background()

	m.Check(ctx)
	if len(m.Problems()) != 0 || len(mailer.sent) != 0 {
		t.Fatalf("healthy: problems %v, mails %v", m.Problems(), mailer.sent)
	}

	src.lag, src.size = 2*time.Minute, 85<<30
	now = now.Add(time.Minute)
	m.Check(ctx)
	got := levels(m)
	if got[selfmonitor.IngestLag] != selfmonitor.Warning || got[selfmonitor.DatabaseSize] != selfmonitor.Warning {
		t.Fatalf("problems = %v", m.Problems())
	}
	if len(mailer.sent) != 4 || mailer.sent[0].to != "alice@example.org" || !strings.Contains(mailer.sent[0].subject, "SerMon") {
		t.Fatalf("mails = %v, want two problems to two superadmins", mailer.sent)
	}
	now = now.Add(time.Minute)
	m.Check(ctx)
	if len(mailer.sent) != 4 {
		t.Errorf("unchanged state mailed again: %d", len(mailer.sent))
	}

	src.lag, src.size = 15*time.Minute, 95<<30
	now = now.Add(time.Minute)
	m.Check(ctx)
	if got := levels(m); got[selfmonitor.IngestLag] != selfmonitor.Critical || got[selfmonitor.DatabaseSize] != selfmonitor.Critical {
		t.Errorf("problems = %v", m.Problems())
	}

	src.lag, src.size = time.Second, 10<<30
	now = now.Add(time.Minute)
	sent := len(mailer.sent)
	m.Check(ctx)
	if len(m.Problems()) != 0 || len(mailer.sent) != sent+4 || !strings.Contains(mailer.sent[len(mailer.sent)-1].subject, "resolved") {
		t.Errorf("recovery: problems %v, mails %v", m.Problems(), mailer.sent[sent:])
	}
}

// Dropped samples count within 15 minutes: an increase warns, the warning ends once no more
// were dropped for 15 minutes.
func TestMonitor_DroppedSamplesWarnWhileTheyIncrease(t *testing.T) {
	now := t0
	src := &fakeSources{dropped: 100}
	mailer := &fakeMail{admins: []string{"alice@example.org"}}
	m := monitor(src, mailer, &now, 0)
	ctx := context.Background()
	m.Check(ctx)
	if len(m.Problems()) != 0 {
		t.Fatalf("a counter that was already high is no problem: %v", m.Problems())
	}
	src.dropped = 130
	now = now.Add(time.Minute)
	m.Check(ctx)
	p := m.Problems()
	if len(p) != 1 || p[0].Check != selfmonitor.DroppedSamples || p[0].Level != selfmonitor.Warning || p[0].Value != 30 {
		t.Fatalf("problems = %+v", p)
	}
	for range 15 {
		now = now.Add(time.Minute)
		m.Check(ctx)
	}
	if len(m.Problems()) != 0 {
		t.Errorf("15 quiet minutes: %v", m.Problems())
	}
}

// Dropped rare security events (a successful login, sudo, an account) hide what matters: they
// warn like dropped samples, on their own (M2-37). Dropped failed logins don't – an attack.
func TestMonitor_DroppedRareEventsWarn(t *testing.T) {
	now := t0
	src := &fakeSources{events: 5}
	mailer := &fakeMail{admins: []string{"alice@example.org"}}
	m := monitor(src, mailer, &now, 0)
	ctx := context.Background()
	m.Check(ctx)
	src.events = 7
	now = now.Add(time.Minute)
	m.Check(ctx)
	p := m.Problems()
	if len(p) != 1 || p[0].Check != selfmonitor.DroppedSecurityEvents || p[0].Level != selfmonitor.Warning || p[0].Value != 2 {
		t.Fatalf("problems = %+v", p)
	}
	if len(mailer.sent) != 1 || !strings.Contains(mailer.sent[0].text, "2 security events") {
		t.Errorf("mails = %+v", mailer.sent)
	}
	for range 15 {
		now = now.Add(time.Minute)
		m.Check(ctx)
	}
	if len(m.Problems()) != 0 {
		t.Errorf("15 quiet minutes: %v", m.Problems())
	}
}

// Without a limit the database size is not checked; a failed size query is no alert storm.
func TestMonitor_DatabaseSizeOnlyWithALimit(t *testing.T) {
	now := t0
	src := &fakeSources{size: 1 << 40}
	mailer := &fakeMail{admins: []string{"alice@example.org"}}
	m := monitor(src, mailer, &now, 0)
	m.Check(context.Background())
	if len(m.Problems()) != 0 {
		t.Errorf("no limit: %v", m.Problems())
	}
	src.sizeErr = errors.New("connection refused")
	m = monitor(src, mailer, &now, 100)
	m.Check(context.Background())
	if len(m.Problems()) != 0 || len(mailer.sent) != 0 {
		t.Errorf("failed size query: %v, %v", m.Problems(), mailer.sent)
	}
}

// Without SMTP the problems still show in the UI.
func TestMonitor_WorksWithoutMail(t *testing.T) {
	now := t0
	m := selfmonitor.New(selfmonitor.Deps{Sources: &fakeSources{lag: time.Hour}, Now: func() time.Time { return now }})
	m.Check(context.Background())
	if len(m.Problems()) != 1 {
		t.Errorf("problems = %v", m.Problems())
	}
}

// Loki down (M3-07): log entries are dropped while metrics and alerts go on – a warning with a
// mail, and the all-clear once logs are stored again.
func TestMonitor_UnavailableLogsWarn(t *testing.T) {
	now := t0
	src := &fakeSources{noLogs: true}
	mailer := &fakeMail{admins: []string{"alice@example.org"}}
	m := monitor(src, mailer, &now, 0)
	ctx := context.Background()
	m.Check(ctx)
	p := m.Problems()
	if len(p) != 1 || p[0].Check != selfmonitor.LogsUnavailable || p[0].Level != selfmonitor.Warning {
		t.Fatalf("problems = %+v", p)
	}
	if len(mailer.sent) != 1 || !strings.Contains(mailer.sent[0].text, "Loki") || !strings.Contains(mailer.sent[0].subject, "log entries") {
		t.Errorf("mails = %+v", mailer.sent)
	}
	src.noLogs = false
	now = now.Add(time.Minute)
	m.Check(ctx)
	if len(m.Problems()) != 0 || len(mailer.sent) != 2 || !strings.Contains(mailer.sent[1].subject, "resolved") {
		t.Errorf("after the recovery: %v, mails %+v", m.Problems(), mailer.sent)
	}
}

type fakeCA struct{ expires time.Time }

func (f *fakeCA) AgentCAExpiry() time.Time { return f.expires }

// V1-19: the agent CA (its intermediate, two years after init) warns superadmins from 90 days
// before it expires and turns critical 30 days before – exactly at each threshold, one mail per
// change, and the all-clear once a rollover has retired it.
func TestMonitor_AgentCAExpiryWarnsFrom90Days(t *testing.T) {
	now := t0
	ca := &fakeCA{expires: t0.Add(selfmonitor.CAWarning + time.Second)}
	mailer := &fakeMail{admins: []string{"alice@example.org"}}
	m := selfmonitor.New(selfmonitor.Deps{
		Sources: &fakeSources{}, AgentCA: ca, Admins: mailer, Mailer: mailer, Now: func() time.Time { return now },
	})
	ctx := context.Background()
	m.Check(ctx)
	if len(m.Problems()) != 0 {
		t.Fatalf("a second before the threshold: %v", m.Problems())
	}
	now = now.Add(time.Second) // exactly 90 days left
	m.Check(ctx)
	p := m.Problems()
	if len(p) != 1 || p[0].Check != selfmonitor.AgentCAExpiry || p[0].Level != selfmonitor.Warning || p[0].Value != 90 {
		t.Fatalf("at 90 days: %+v", p)
	}
	if len(mailer.sent) != 1 || !strings.Contains(mailer.sent[0].subject, "agent CA") ||
		!strings.Contains(mailer.sent[0].text, "2027-02-20") || !strings.Contains(mailer.sent[0].text, "Agent CA") {
		t.Fatalf("mail = %+v", mailer.sent)
	}
	for range 3 { // the days count down, the level stays: no more mail
		now = now.Add(24 * time.Hour)
		m.Check(ctx)
	}
	if len(mailer.sent) != 1 || m.Problems()[0].Value != 87 {
		t.Fatalf("while it stays a warning: %d mails, %+v", len(mailer.sent), m.Problems())
	}
	now = ca.expires.Add(-selfmonitor.CACritical - time.Second)
	m.Check(ctx)
	if levels(m)[selfmonitor.AgentCAExpiry] != selfmonitor.Warning {
		t.Fatalf("a second before 30 days: %v", m.Problems())
	}
	now = ca.expires.Add(-selfmonitor.CACritical)
	m.Check(ctx)
	if levels(m)[selfmonitor.AgentCAExpiry] != selfmonitor.Critical || len(mailer.sent) != 2 {
		t.Fatalf("at 30 days: %v, %d mails", m.Problems(), len(mailer.sent))
	}
	now = ca.expires.Add(time.Hour)
	m.Check(ctx)
	if p := m.Problems(); len(p) != 1 || p[0].Level != selfmonitor.Critical || p[0].Value != 0 || len(mailer.sent) != 2 {
		t.Fatalf("expired: %+v, %d mails", p, len(mailer.sent))
	}
	ca.expires = now.Add(2 * 365 * 24 * time.Hour) // the old CA is retired, the new one lasts
	m.Check(ctx)
	if len(m.Problems()) != 0 || len(mailer.sent) != 3 || !strings.Contains(mailer.sent[2].subject, "resolved") {
		t.Errorf("after the rollover: %v, %+v", m.Problems(), mailer.sent)
	}
}

// Without the agent CA (no database) or before it is loaded, nothing is checked.
func TestMonitor_AgentCAExpiryUnknownIsNoProblem(t *testing.T) {
	now := t0
	m := selfmonitor.New(selfmonitor.Deps{Sources: &fakeSources{}, AgentCA: &fakeCA{}, Now: func() time.Time { return now }})
	m.Check(context.Background())
	if len(m.Problems()) != 0 {
		t.Errorf("zero expiry: %v", m.Problems())
	}
}

type fakeDatabase struct {
	jobs                 []selfmonitor.FailedJob
	jobsErr              error
	installed, available string
	versionsErr          error
}

func (f *fakeDatabase) FailedJobs(context.Context) ([]selfmonitor.FailedJob, error) {
	return f.jobs, f.jobsErr
}

func (f *fakeDatabase) TimescaleDB(context.Context) (string, string, error) {
	return f.installed, f.available, f.versionsErr
}

func databaseMonitor(db *fakeDatabase, mailer *fakeMail, now *time.Time) *selfmonitor.Monitor {
	return selfmonitor.New(selfmonitor.Deps{
		Sources: &fakeSources{}, Database: db, Admins: mailer, Mailer: mailer,
		Now: func() time.Time { return *now },
	})
}

// V1-35: jobs of TimescaleDB whose last run failed – in the test operation all of them for hours,
// unnoticed. A failed run shortly after a success (a restart) is no problem; an hour without
// success is a warning, a day critical.
func TestMonitor_FailingDatabaseJobs(t *testing.T) {
	now := t0
	db := &fakeDatabase{installed: "2.32.1", available: "2.32.1"}
	mailer := &fakeMail{admins: []string{"alice@example.org"}}
	m := databaseMonitor(db, mailer, &now)
	ctx := context.Background()

	db.jobs = []selfmonitor.FailedJob{{ID: 1002, Name: "policy_refresh_continuous_aggregate (metrics_1m)", LastSuccess: now.Add(-10 * time.Minute)}}
	m.Check(ctx)
	if len(m.Problems()) != 0 {
		t.Fatalf("a job failing for 10 minutes: %v", m.Problems())
	}

	db.jobs = append(db.jobs,
		selfmonitor.FailedJob{ID: 1000, Name: "policy_compression (metrics_raw)", LastSuccess: now.Add(-2 * time.Hour)},
		selfmonitor.FailedJob{ID: 1001, Name: "policy_retention (metrics_raw)", LastSuccess: now.Add(-3 * time.Hour)})
	m.Check(ctx)
	p := m.Problems()
	if len(p) != 1 || p[0].Check != selfmonitor.DatabaseJobs || p[0].Level != selfmonitor.Warning || p[0].Value != 2 {
		t.Fatalf("two jobs without success for hours: %+v", p)
	}
	if len(mailer.sent) != 1 || !strings.Contains(mailer.sent[0].subject, "Database jobs fail") {
		t.Fatalf("mails = %+v", mailer.sent)
	}
	text := mailer.sent[0].text
	for _, want := range []string{
		"policy_compression (metrics_raw)", "policy_retention (metrics_raw)", "job_errors", "ALTER EXTENSION timescaledb UPDATE",
		// TimescaleDB 2.32.2 and later (V1.1-01): jobs of a superuser in a database of sermon_owner.
		"permission denied to run background job as superuser",
	} {
		if !strings.Contains(text, want) {
			t.Errorf("mail without %q:\n%s", want, text)
		}
	}
	if strings.Contains(text, "metrics_1m") {
		t.Errorf("the mail names a job failing for minutes only:\n%s", text)
	}

	db.jobs[1].LastSuccess = now.Add(-25 * time.Hour)
	m.Check(ctx)
	if got := levels(m)[selfmonitor.DatabaseJobs]; got != selfmonitor.Critical {
		t.Fatalf("a job without success for a day: %v", got)
	}

	// Unknown (the database didn't answer): no change, no flapping.
	db.jobsErr = errors.New("connection refused")
	m.Check(ctx)
	if got := levels(m)[selfmonitor.DatabaseJobs]; got != selfmonitor.Critical {
		t.Fatalf("unknown jobs changed the state: %v", got)
	}

	db.jobs, db.jobsErr = nil, nil
	m.Check(ctx)
	if len(m.Problems()) != 0 || !strings.Contains(mailer.sent[len(mailer.sent)-1].subject, "resolved") {
		t.Fatalf("after the jobs ran: %v, last mail %+v", m.Problems(), mailer.sent[len(mailer.sent)-1])
	}
}

// A job that never ran successfully and failed is a problem at once (a warning).
func TestMonitor_DatabaseJobWithoutAnySuccess(t *testing.T) {
	now := t0
	db := &fakeDatabase{jobs: []selfmonitor.FailedJob{{ID: 7, Name: "policy_compression (metrics_1h)"}}, installed: "2.32.1", available: "2.32.1"}
	m := databaseMonitor(db, &fakeMail{}, &now)
	m.Check(context.Background())
	if got := levels(m)[selfmonitor.DatabaseJobs]; got != selfmonitor.Warning {
		t.Fatalf("level = %v, want warning", got)
	}
}

// The extension of the database is older than the library of the image (without the health check
// of SerMon's compose, ADR 0046): its jobs may fail.
func TestMonitor_OutdatedTimescaleDB(t *testing.T) {
	now := t0
	db := &fakeDatabase{installed: "2.32.0", available: "2.32.1"}
	mailer := &fakeMail{admins: []string{"alice@example.org"}}
	m := databaseMonitor(db, mailer, &now)
	m.Check(context.Background())
	if got := levels(m)[selfmonitor.TimescaleDBOutdated]; got != selfmonitor.Warning {
		t.Fatalf("level = %v, want warning", got)
	}
	if len(mailer.sent) != 1 || !strings.Contains(mailer.sent[0].text, "2.32.0") || !strings.Contains(mailer.sent[0].text, "2.32.1") {
		t.Fatalf("mail without the versions: %+v", mailer.sent)
	}

	// Unknown is no change.
	db.versionsErr = errors.New("connection refused")
	m.Check(context.Background())
	if got := levels(m)[selfmonitor.TimescaleDBOutdated]; got != selfmonitor.Warning {
		t.Fatalf("an unknown version changed the state: %v", got)
	}

	db.installed, db.versionsErr = "2.32.1", nil
	m.Check(context.Background())
	if len(m.Problems()) != 0 {
		t.Fatalf("current: %v", m.Problems())
	}

	// No version (no extension found): nothing to compare.
	db.installed = ""
	m.Check(context.Background())
	if len(m.Problems()) != 0 {
		t.Fatalf("without a version: %v", m.Problems())
	}
}

// Without a database source (tests, the memory store) nothing about the database is checked.
func TestMonitor_WithoutDatabaseSource(t *testing.T) {
	now := t0
	m := monitor(&fakeSources{}, &fakeMail{}, &now, 0)
	m.Check(context.Background())
	if len(m.Problems()) != 0 {
		t.Fatalf("problems = %v", m.Problems())
	}
}
