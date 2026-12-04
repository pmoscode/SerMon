#!/bin/sh
# Health check of the PostgreSQL container (V1-34, ADR 0046): healthy once PostgreSQL answers over
# TCP and the TimescaleDB extension of every database is at the version of the image.
#
# A newer image brings a newer TimescaleDB library, but each database keeps loading the version of
# its extension until "ALTER EXTENSION timescaledb UPDATE". On PostgreSQL 17.12 every job of
# TimescaleDB 2.32.0 fails (timescale/timescaledb#11038): no aggregates, compression or retention.
# The update runs here, as the superuser over the local socket, so that it never leaves the
# database container; migrate and the server wait for "healthy" and start on current extensions.
# Each update is the first command of a session of its own (-X: no psqlrc), as TimescaleDB requires.
set -eu

# Over TCP: during the first initialization a temporary server answers on the socket only.
superuser=${POSTGRES_USER:-postgres}
pg_isready -q -h 127.0.0.1 -U "$superuser" -d "${POSTGRES_DB:-sermon}" || exit 1

sql() { psql -X -q -t -A -v ON_ERROR_STOP=1 -U "$superuser" -d "$1" -c "$2"; }
outdated() {
	sql "$1" "SELECT e.extversion || ' -> ' || a.default_version FROM pg_extension e JOIN pg_available_extensions a ON a.name = e.extname WHERE e.extname = 'timescaledb' AND e.extversion <> a.default_version"
}

status=0
for db in $(sql postgres "SELECT datname FROM pg_database WHERE datallowconn ORDER BY datname"); do
	versions=$(outdated "$db")
	[ -n "$versions" ] || continue
	if ! sql "$db" "ALTER EXTENSION timescaledb UPDATE" >/dev/null; then
		echo "TimescaleDB in $db: update from $versions failed" >&2
		status=1
		continue
	fi
	versions_after=$(outdated "$db")
	if [ -n "$versions_after" ]; then
		echo "TimescaleDB in $db: still $versions_after after the update" >&2
		status=1
		continue
	fi
	echo "updated TimescaleDB in $db: $versions"
	# The scheduler started with PostgreSQL, before this check, on the old library: every job that ran
	# then failed. Run them again now instead of at their next schedule (a day for the retention).
	sql "$db" "SELECT alter_job(job_id, next_start => now()) FROM timescaledb_information.job_stats WHERE last_run_status = 'Failed'" >/dev/null ||
		echo "TimescaleDB in $db: the failed jobs keep their next schedule" >&2
done
exit "$status"
