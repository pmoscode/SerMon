//go:build integration

package postgres_test

import (
	"context"
	"fmt"
	"io"
	"path/filepath"
	"runtime"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/testcontainers/testcontainers-go"
	tcexec "github.com/testcontainers/testcontainers-go/exec"
	"github.com/testcontainers/testcontainers-go/wait"

	"github.com/pmoscode/SerMon/server/internal/adapters/postgres/pgtest"
)

// The superuser's password of the throwaway containers.
const extensionTestPassword = "sermon-test" // betterleaks:allow

// The image before the one of deploy/dev/compose.yaml: TimescaleDB 2.32.1 on PostgreSQL 17.12.
const previousImage = "timescale/timescaledb:2.32.1-pg17@sha256:2f5e6969faa5cd7f4b075d65f124e30dc50d456b7b807e5c1acd9d51ba7df51c"

// V1-34: a newer image does not update the TimescaleDB extension of the databases; each keeps
// loading its old library. On PostgreSQL 17.12 every job of TimescaleDB 2.32.0 fails
// (timescale/timescaledb#11038) – as in the test operation, where aggregates, compression and
// retention stopped after an image update. The health check of the PostgreSQL container
// (deploy/compose/postgres/health.sh) updates every database before migrate and the server start.
//
// V1.1-01: from TimescaleDB 2.32.2 on, no job of a superuser runs in a database owned by a normal
// role (timescale/timescaledb#11213), as in deploy/compose (sermon_owner): the extension's own jobs
// failed for good. The health check hands them to the owner of the database.
func TestHealthCheck_UpdatesTimescaleDBAfterANewImage(t *testing.T) {
	current, err := pgtest.Image()
	if err != nil {
		t.Fatal(err)
	}
	if current == previousImage {
		t.Skip("deploy/dev/compose.yaml pins the previous image itself")
	}
	ctx := context.Background()
	volume := fmt.Sprintf("sermon-extension-update-%d", time.Now().UnixNano())
	_, file, _, _ := runtime.Caller(0)
	health := filepath.Join(filepath.Dir(file), "..", "..", "..", "..", "deploy", "compose", "postgres", "health.sh")

	run := func(image string, readyLogs int) testcontainers.Container {
		t.Helper()
		c, err := testcontainers.GenericContainer(ctx, testcontainers.GenericContainerRequest{
			ContainerRequest: testcontainers.ContainerRequest{
				Image:        image,
				Env:          map[string]string{"POSTGRES_PASSWORD": extensionTestPassword, "POSTGRES_DB": "sermon", "TIMESCALEDB_TELEMETRY": "off"},
				Mounts:       testcontainers.ContainerMounts{testcontainers.VolumeMount(volume, "/var/lib/postgresql/data")},
				Files:        []testcontainers.ContainerFile{{HostFilePath: filepath.Clean(health), ContainerFilePath: "/usr/local/bin/sermon-health", FileMode: 0o555}},
				ExposedPorts: []string{"5432/tcp"},
				WaitingFor: wait.ForLog("database system is ready to accept connections").
					WithOccurrence(readyLogs).WithStartupTimeout(3 * time.Minute),
			},
			Started: true,
		})
		if err != nil {
			t.Fatalf("start %s: %v", image, err)
		}
		return c
	}
	connect := func(c testcontainers.Container, db string) *pgx.Conn {
		t.Helper()
		host, err := c.Host(ctx)
		if err != nil {
			t.Fatal(err)
		}
		port, err := c.MappedPort(ctx, "5432/tcp")
		if err != nil {
			t.Fatal(err)
		}
		conn, err := pgx.Connect(ctx, fmt.Sprintf("postgres://postgres:%s@%s:%s/%s?sslmode=disable", extensionTestPassword, host, port.Port(), db))
		if err != nil {
			t.Fatal(err)
		}
		t.Cleanup(func() { _ = conn.Close(ctx) })
		return conn
	}
	type stats struct {
		status   string
		failures int
		runs     int
	}
	job := func(conn *pgx.Conn) stats {
		t.Helper()
		var s stats
		err := conn.QueryRow(ctx, `SELECT coalesce(last_run_status, ''), total_failures, total_runs
			FROM timescaledb_information.job_stats WHERE job_id = (SELECT job_id FROM timescaledb_information.jobs WHERE proc_name = 'probe' AND schedule_interval = '1 second')`).
			Scan(&s.status, &s.failures, &s.runs)
		if err != nil {
			t.Fatal(err)
		}
		return s
	}
	waitFor := func(what string, ok func() bool) {
		t.Helper()
		deadline := time.Now().Add(time.Minute)
		for !ok() {
			if time.Now().After(deadline) {
				t.Fatalf("timed out waiting for %s", what)
			}
			time.Sleep(500 * time.Millisecond)
		}
	}

	// The installation on the previous image, like deploy/compose: the database belongs to a normal
	// role (initdb/010-roles.sh), which owns the jobs of SerMon – here a job every second.
	old := run(previousImage, 2)
	conn := connect(old, "sermon")
	for _, sql := range []string{
		"CREATE ROLE sermon_owner LOGIN NOSUPERUSER",
		"ALTER DATABASE sermon OWNER TO sermon_owner",
		"SET ROLE sermon_owner",
		"CREATE PROCEDURE probe(job_id int, config jsonb) LANGUAGE plpgsql AS $$ BEGIN PERFORM 1; END $$",
		"SELECT add_job('probe', '1 second')",
		// Like the retention policies: once a day.
		"SELECT add_job('probe', '1 day', initial_start => now() + interval '1 day')",
	} {
		if _, err := conn.Exec(ctx, sql); err != nil {
			t.Fatalf("%s: %v", sql, err)
		}
	}
	waitFor("the job on the previous image", func() bool { return job(conn).status == "Success" })
	// The extension's own jobs belong to the superuser that created it.
	superJobs := func(conn *pgx.Conn) int {
		t.Helper()
		var n int
		if err := conn.QueryRow(ctx, `SELECT count(*) FROM _timescaledb_config.bgw_job j
			JOIN pg_roles r ON r.oid = j.owner WHERE r.rolsuper`).Scan(&n); err != nil {
			t.Fatal(err)
		}
		return n
	}
	if _, err := conn.Exec(ctx, "RESET ROLE"); err != nil {
		t.Fatal(err)
	}
	if superJobs(conn) == 0 {
		t.Fatal("no job of the superuser on the previous image")
	}
	_ = conn.Close(ctx)
	if err := old.Terminate(ctx); err != nil {
		t.Fatal(err)
	}

	// The current image on the same data: the extension is still the old one. Jobs that come due
	// before the health check – as after a restart in the night – are stuck on the old library: on
	// some images all of them fail (2.32.0 on PostgreSQL 17.12, timescale/timescaledb#11038), on
	// others they hardly run (2.32.1 on the image of 2.32.3); the next try of a daily job would be a
	// day away.
	upgraded := run(current, 1)
	testcontainers.CleanupContainer(t, upgraded, testcontainers.RemoveVolumes(volume))
	conn = connect(upgraded, "sermon")
	// The daily job of SerMon and the extension's own "Job History Log Retention Policy".
	const ownJob = `(SELECT j.id FROM _timescaledb_config.bgw_job j WHERE j.application_name LIKE 'Job History Log Retention%')`
	const dueJobs = `(SELECT job_id FROM timescaledb_information.jobs WHERE proc_name = 'probe' AND schedule_interval = '1 day')`
	runNow := func(conn *pgx.Conn, jobs string) time.Time {
		t.Helper()
		var at time.Time
		var n int
		if err := conn.QueryRow(ctx, "SELECT now(), count(*) FROM (SELECT alter_job(job_id, next_start => now()) FROM timescaledb_information.jobs WHERE job_id IN "+jobs+") a").Scan(&at, &n); err != nil {
			t.Fatal(err)
		}
		if n == 0 {
			t.Fatalf("no job in %s", jobs)
		}
		return at
	}
	ranSince := func(conn *pgx.Conn, jobs string, at time.Time) func() bool {
		return func() bool {
			t.Helper()
			var waiting int
			if err := conn.QueryRow(ctx, `SELECT count(*) FROM timescaledb_information.job_stats WHERE job_id IN `+jobs+`
				AND (last_run_started_at IS NULL OR last_run_started_at < $1 OR job_status = 'Running' OR last_run_status IS NULL)`, at).Scan(&waiting); err != nil {
				t.Fatal(err)
			}
			return waiting == 0
		}
	}
	runNow(conn, dueJobs)
	// V1.1-09: the extension's own job has not failed (it last ran before the update, as in the test
	// operation) and comes due a little after the health check, by its own schedule. The scheduler
	// holds the jobs it loaded, with their owner: unless the hand-over makes it reload them, it starts
	// the job as the superuser again, and the job fails until something else touches it.
	const ownDelay = 30 * time.Second
	var ownDue time.Time
	if err := conn.QueryRow(ctx, "SELECT next_start FROM alter_job("+ownJob+", next_start => now() + make_interval(secs => $1))",
		ownDelay.Seconds()).Scan(&ownDue); err != nil {
		t.Fatal(err)
	}

	code, out, err := upgraded.Exec(ctx, []string{"sh", "/usr/local/bin/sermon-health"}, tcexec.Multiplexed())
	if err != nil {
		t.Fatal(err)
	}
	output, _ := io.ReadAll(out)
	if code != 0 {
		t.Fatalf("health check: exit %d: %s", code, output)
	}
	if time.Until(ownDue) < 5*time.Second {
		t.Fatalf("the health check took too long: the extension's own job is due at %s", ownDue)
	}

	for _, db := range []string{"sermon", "postgres", "template1"} {
		var installed, available string
		err := connect(upgraded, db).QueryRow(ctx, `SELECT e.extversion, a.default_version FROM pg_extension e
			JOIN pg_available_extensions a ON a.name = e.extname WHERE e.extname = 'timescaledb'`).Scan(&installed, &available)
		if err != nil {
			t.Fatalf("%s: %v", db, err)
		}
		if installed != available {
			t.Errorf("%s: TimescaleDB %s after the health check, the image has %s", db, installed, available)
		}
	}
	// A session from before the update has loaded the old library; TimescaleDB refuses it now
	// ("already loaded with a different version"). The server connects only after "healthy".
	_ = conn.Close(ctx)
	conn = connect(upgraded, "sermon")
	// No job of a superuser left in the database of SerMon; in the databases of the superuser
	// (postgres, template1) its jobs stay its own and run.
	if n := superJobs(conn); n != 0 {
		t.Errorf("%d jobs of a superuser in sermon after the health check", n)
	}
	if n := superJobs(connect(upgraded, "postgres")); n == 0 {
		t.Error("the jobs in the database postgres were handed over as well")
	}
	if !strings.Contains(string(output), "handed the TimescaleDB jobs") {
		t.Errorf("the health check does not report the hand-over: %s", output)
	}
	before := job(conn)
	waitFor("the job to succeed again", func() bool {
		s := job(conn)
		return s.status == "Success" && s.runs > before.runs
	})
	if s := job(conn); s.failures != before.failures {
		t.Errorf("the job failed after the update: %d failures, %d before", s.failures, before.failures)
	}
	// The extension's own job runs at its time, untouched since the health check, as the owner of the
	// database and with the rights it needs.
	waitFor("the extension's own job", ranSince(conn, ownJob, ownDue))
	var own string
	if err := conn.QueryRow(ctx, "SELECT last_run_status FROM timescaledb_information.job_stats WHERE job_id IN "+ownJob).Scan(&own); err != nil {
		t.Fatal(err)
	}
	if own != "Success" {
		var cause string
		_ = conn.QueryRow(ctx, "SELECT coalesce(max(err_message), '') FROM timescaledb_information.job_errors WHERE job_id IN "+ownJob+" AND start_time >= $1", ownDue).Scan(&cause)
		t.Errorf("the extension's own job after the health check: %s %s", own, cause)
	}
	// The jobs that failed on the old library at the start, also the daily ones: the health check
	// runs them again at once instead of at their next schedule.
	waitFor("no job left failed", func() bool {
		var failed int
		if err := conn.QueryRow(ctx, "SELECT count(*) FROM timescaledb_information.job_stats WHERE last_run_status = 'Failed'").Scan(&failed); err != nil {
			t.Fatal(err)
		}
		return failed == 0
	})

	// Current extensions: healthy again, nothing to update.
	code, out, err = upgraded.Exec(ctx, []string{"sh", "/usr/local/bin/sermon-health"}, tcexec.Multiplexed())
	if err != nil {
		t.Fatal(err)
	}
	if output, _ := io.ReadAll(out); code != 0 || len(output) != 0 {
		t.Errorf("second health check: exit %d, output %q", code, output)
	}
}
