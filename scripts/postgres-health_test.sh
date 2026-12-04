#!/bin/sh
# Tests for deploy/compose/postgres/health.sh (V1-34, ADR 0046): the health check of the
# PostgreSQL container updates the TimescaleDB extension of every database to the version of the
# image – each in a session of its own, as its first command – and is healthy only once all are
# current. pg_isready and psql are fakes; the real image is tested by
# server/internal/adapters/postgres/extension_update_integration_test.go.
# Run: sh scripts/postgres-health_test.sh
set -eu

dir=$(cd "$(dirname "$0")" && pwd)
script=$dir/../deploy/compose/postgres/health.sh
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
fail() {
	echo "FAIL: $*"
	exit 1
}

mkdir "$work/bin"
cat >"$work/bin/pg_isready" <<'EOF'
#!/bin/sh
echo "pg_isready $*" >>"$FAKE/calls"
[ -f "$FAKE/ready" ]
EOF
# psql: the databases in $FAKE/databases; a database is outdated while $FAKE/outdated.<db> exists;
# ALTER removes it unless $FAKE/broken.<db> exists (then it fails).
cat >"$work/bin/psql" <<'EOF'
#!/bin/sh
echo "psql $*" >>"$FAKE/calls"
db= sql=
while [ $# -gt 0 ]; do
	case $1 in
	-d) db=$2; shift ;;
	-c) sql=$2; shift ;;
	esac
	shift
done
case $sql in
*pg_database*) cat "$FAKE/databases" ;;
*"ALTER EXTENSION timescaledb UPDATE"*)
	if [ -f "$FAKE/broken.$db" ]; then echo "ERROR: cannot update" >&2; exit 3; fi
	if [ -f "$FAKE/stuck.$db" ]; then exit 0; fi
	rm -f "$FAKE/outdated.$db" ;;
*pg_available_extensions*) if [ -f "$FAKE/outdated.$db" ]; then echo "2.32.0 2.32.1"; fi ;;
*alter_job*) [ ! -f "$FAKE/outdated.$db" ] || { echo "rescheduled before the update" >&2; exit 8; } ;;
*) echo "unexpected SQL: $sql" >&2; exit 9 ;;
esac
EOF
chmod 0755 "$work/bin/pg_isready" "$work/bin/psql"

run() {
	FAKE=$work/case && export FAKE
	status=0
	PATH="$work/bin:$PATH" POSTGRES_DB=sermon sh "$script" >"$work/out" 2>&1 || status=$?
}
fresh() {
	rm -rf "$work/case" && mkdir "$work/case"
	printf 'postgres\nsermon\ntemplate1\n' >"$work/case/databases"
	: >"$work/case/calls"
}

# Not ready (also the temporary server of the first initialization, socket only): unhealthy, no SQL.
fresh
run
[ "$status" -ne 0 ] || fail "healthy before PostgreSQL is ready"
grep -q '^psql' "$work/case/calls" && fail "SQL before PostgreSQL is ready: $(cat "$work/case/calls")"
grep -q 'pg_isready .*-h 127.0.0.1' "$work/case/calls" || fail "readiness not checked over TCP: $(cat "$work/case/calls")"

# Ready and current: healthy, nothing updated.
fresh
: >"$work/case/ready"
run
[ "$status" = 0 ] || fail "current extensions unhealthy: $(cat "$work/out")"
grep -q ALTER "$work/case/calls" && fail "updated without need: $(cat "$work/case/calls")"

# An image with a newer TimescaleDB: every outdated database is updated, each in a session of its
# own with -X (no psqlrc: ALTER EXTENSION must be the first command, TimescaleDB loads its library
# for the session), then healthy.
fresh
: >"$work/case/ready"
: >"$work/case/outdated.sermon"
: >"$work/case/outdated.template1"
run
[ "$status" = 0 ] || fail "updated extensions unhealthy: $(cat "$work/out")"
alters=$(grep ALTER "$work/case/calls")
[ "$(echo "$alters" | wc -l | tr -d ' ')" = 2 ] || fail "ALTERs: $alters"
for db in sermon template1; do
	echo "$alters" | grep -q -- "-d $db " || fail "$db not updated: $alters"
done
echo "$alters" | grep -qv -- '-X' && fail "ALTER without -X: $alters"
echo "$alters" | grep -q -- '-d postgres ' && fail "the current database updated: $alters"
grep -q "updated TimescaleDB in sermon" "$work/out" || fail "no message about the update: $(cat "$work/out")"
# The jobs that failed at the start, on the old library, run again at once – not at their next
# schedule (a day for the retention) – in the updated databases only, in a session of their own.
reschedules=$(grep alter_job "$work/case/calls" || true)
for db in sermon template1; do
	echo "$reschedules" | grep -q -- "-d $db " || fail "failed jobs in $db not rescheduled: $reschedules"
done
echo "$reschedules" | grep -q -- '-d postgres ' && fail "jobs rescheduled in a current database: $reschedules"
echo "$reschedules" | grep -q "last_run_status = 'Failed'" || fail "not only the failed jobs: $reschedules"

# The update fails: unhealthy, migrate and the server don't start on a database whose jobs fail.
fresh
: >"$work/case/ready"
: >"$work/case/outdated.sermon"
: >"$work/case/broken.sermon"
run
[ "$status" -ne 0 ] || fail "a failed update is healthy"
grep -q "cannot update" "$work/out" || fail "the error of the update is not shown: $(cat "$work/out")"

# Still outdated after the update (e.g. an older image than the extension): unhealthy.
fresh
: >"$work/case/ready"
: >"$work/case/outdated.sermon"
: >"$work/case/stuck.sermon"
run
[ "$status" -ne 0 ] || fail "an extension still outdated is healthy"
grep -q "sermon" "$work/out" || fail "the outdated database is not named: $(cat "$work/out")"

# The superuser of the image (POSTGRES_USER, "sermon" in the development environment).
fresh
: >"$work/case/ready"
: >"$work/case/outdated.sermon"
FAKE=$work/case PATH="$work/bin:$PATH" POSTGRES_DB=sermon POSTGRES_USER=sermon sh "$script" >"$work/out" 2>&1 || fail "POSTGRES_USER: $(cat "$work/out")"
grep -E '^(psql|pg_isready) ' "$work/case/calls" | grep -v -- '-U sermon' | grep -q . && fail "not as POSTGRES_USER: $(cat "$work/case/calls")"

echo "postgres-health: ok"
