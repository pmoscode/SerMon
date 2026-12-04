//go:build integration

package postgres_test

import (
	"context"
	"fmt"
	"io"
	"path/filepath"
	"runtime"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/testcontainers/testcontainers-go"
	tcexec "github.com/testcontainers/testcontainers-go/exec"
	"github.com/testcontainers/testcontainers-go/wait"

	"github.com/pmoscode/SerMon/server/internal/adapters/postgres/pgtest"
)

// The image before the one of deploy/dev/compose.yaml: TimescaleDB 2.32.0 on PostgreSQL 17.11.
// The superuser's password of the throwaway containers.
const extensionTestPassword = "sermon-test" // betterleaks:allow

const previousImage = "timescale/timescaledb:2.32.0-pg17@sha256:6a6b7d7a346d7c6be03a310c240706f3bbc6d7adbdf3fbc07823570b34337f5e"

// V1-34: a newer image does not update the TimescaleDB extension of the databases; each keeps
// loading its old library. On PostgreSQL 17.12 every job of TimescaleDB 2.32.0 fails
// (timescale/timescaledb#11038) – as in the test operation, where aggregates, compression and
// retention stopped after an image update. The health check of the PostgreSQL container
// (deploy/compose/postgres/health.sh) updates every database before migrate and the server start.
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
		t.Cleanup(func() { _ = conn.Close(context.Background()) })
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

	// The installation on the previous image, with a job every second.
	old := run(previousImage, 2)
	conn := connect(old, "sermon")
	for _, sql := range []string{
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
	_ = conn.Close(ctx)
	if err := old.Terminate(ctx); err != nil {
		t.Fatal(err)
	}

	// The current image on the same data: the extension is still the old one, the job fails.
	upgraded := run(current, 1)
	testcontainers.CleanupContainer(t, upgraded, testcontainers.RemoveVolumes(volume))
	conn = connect(upgraded, "sermon")
	waitFor("the job to fail on the old extension", func() bool { return job(conn).failures > 0 })
	// The daily job comes due before the health check, as after a restart in the night: it fails
	// on the old library, and its next try would be minutes or a day away.
	failedDaily := func() int {
		t.Helper()
		var n int
		if err := conn.QueryRow(ctx, `SELECT total_failures FROM timescaledb_information.job_stats
			WHERE job_id = (SELECT min(job_id) FROM timescaledb_information.jobs WHERE proc_name = 'probe' AND schedule_interval = '1 day')`).Scan(&n); err != nil {
			t.Fatal(err)
		}
		return n
	}
	if _, err := conn.Exec(ctx, "SELECT alter_job(job_id, next_start => now()) FROM timescaledb_information.jobs WHERE proc_name = 'probe' AND schedule_interval = '1 day'"); err != nil {
		t.Fatal(err)
	}
	waitFor("the daily job to fail on the old extension", func() bool { return failedDaily() > 0 })

	code, out, err := upgraded.Exec(ctx, []string{"sh", "/usr/local/bin/sermon-health"}, tcexec.Multiplexed())
	if err != nil {
		t.Fatal(err)
	}
	output, _ := io.ReadAll(out)
	if code != 0 {
		t.Fatalf("health check: exit %d: %s", code, output)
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
	before := job(conn)
	waitFor("the job to succeed again", func() bool {
		s := job(conn)
		return s.status == "Success" && s.runs > before.runs
	})
	if s := job(conn); s.failures != before.failures {
		t.Errorf("the job failed after the update: %d failures, %d before", s.failures, before.failures)
	}
	// Every job ran on the old library at the start and failed, also the daily ones of TimescaleDB:
	// the health check runs them again at once instead of at their next schedule.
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
