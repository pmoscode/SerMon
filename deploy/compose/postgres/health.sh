#!/bin/sh
# Health check of the PostgreSQL container (V1-34, V1.1-01, ADR 0046): healthy once PostgreSQL
# answers over TCP, the TimescaleDB extension of every database is at the version of the image and
# no job of a superuser is left in a database owned by a normal role.
#
# A newer image brings a newer TimescaleDB library, but each database keeps loading the version of
# its extension until "ALTER EXTENSION timescaledb UPDATE". On PostgreSQL 17.12 every job of
# TimescaleDB 2.32.0 fails (timescale/timescaledb#11038): no aggregates, compression or retention.
# The update runs here, as the superuser over the local socket, so that it never leaves the
# database container; migrate and the server wait for "healthy" and start on current extensions.
# Each update is the first command of a session of its own (-X: no psqlrc), as TimescaleDB requires.
#
# From 2.32.2 on, TimescaleDB runs no job of a superuser in a database owned by a normal role
# (timescale/timescaledb#11213), as the database of SerMon (sermon_owner): the extension's own jobs
# ("Job History Log Retention Policy", "Telemetry Reporter") would fail for good. They go to the
# owner of the database, with the rights the retention of the job history needs, and the scheduler
# reloads them (V1.1-09): it would start them as the superuser it loaded until then.
set -eu

# Over TCP: during the first initialization a temporary server answers on the socket only.
superuser=${POSTGRES_USER:-postgres}
pg_isready -q -h 127.0.0.1 -U "$superuser" -d "${POSTGRES_DB:-sermon}" || exit 1

sql() { psql -X -q -t -A -v ON_ERROR_STOP=1 -U "$superuser" -d "$1" -c "$2"; }
outdated() {
	sql "$1" "SELECT e.extversion || ' -> ' || a.default_version FROM pg_extension e JOIN pg_available_extensions a ON a.name = e.extname WHERE e.extname = 'timescaledb' AND e.extversion <> a.default_version"
}

# Reports each change as a NOTICE; nothing happens (and nothing is written) when all is in place.
# Fixed SQL only: the name of the owner comes from the catalog and is quoted by format(%I).
handover=$(
	cat <<'SQL'
DO $$
DECLARE
	db_owner oid;
	moved int[];
BEGIN
	SELECT d.datdba INTO db_owner FROM pg_database d JOIN pg_roles r ON r.oid = d.datdba
	WHERE d.datname = current_database() AND NOT r.rolsuper;
	IF db_owner IS NULL OR NOT EXISTS (SELECT FROM pg_extension WHERE extname = 'timescaledb') THEN
		RETURN;
	END IF;
	WITH m AS (
		UPDATE _timescaledb_config.bgw_job SET owner = db_owner
		WHERE owner IN (SELECT oid FROM pg_roles WHERE rolsuper) RETURNING id
	)
	SELECT array_agg(id ORDER BY id) INTO moved FROM m;
	IF moved IS NOT NULL THEN
		-- The scheduler keeps the jobs it loaded, with their owner, and the UPDATE above does not tell
		-- it: it would start them as the superuser again until something else touched them (V1.1-09).
		-- alter_job without changes keeps the schedule and makes it reload them at the commit.
		PERFORM alter_job(id) FROM unnest(moved) id;
		RAISE NOTICE 'handed the TimescaleDB jobs % in % to %', array_to_string(moved, ', '), current_database(), pg_get_userbyid(db_owner);
	END IF;
	IF to_regclass('_timescaledb_internal.bgw_job_stat_history') IS NOT NULL AND NOT (
		has_table_privilege(db_owner, '_timescaledb_internal.bgw_job_stat_history', 'SELECT')
		AND has_table_privilege(db_owner, '_timescaledb_internal.bgw_job_stat_history', 'DELETE')
	) THEN
		EXECUTE format('GRANT SELECT, DELETE ON _timescaledb_internal.bgw_job_stat_history TO %I', pg_get_userbyid(db_owner));
		RAISE NOTICE 'granted SELECT, DELETE on the TimescaleDB job history in % to %', current_database(), pg_get_userbyid(db_owner);
	END IF;
END
$$
SQL
)

status=0
for db in $(sql postgres "SELECT datname FROM pg_database WHERE datallowconn ORDER BY datname"); do
	changed=
	versions=$(outdated "$db")
	if [ -n "$versions" ]; then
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
		changed=1
	fi
	# After the update, in a session of its own: the update may bring jobs of its own.
	if ! notices=$(sql "$db" "$handover" 2>&1); then
		echo "TimescaleDB in $db: handing the jobs of superusers to the owner failed: $notices" >&2
		status=1
		continue
	fi
	if [ -n "$notices" ]; then
		echo "$notices" | sed 's/^NOTICE: *//'
		changed=1
	fi
	[ -n "$changed" ] || continue
	# The scheduler started with PostgreSQL, before this check, on the old library or as the
	# superuser: every job that ran then failed. Run them again now instead of at their next
	# schedule (a day for the retention).
	sql "$db" "SELECT alter_job(job_id, next_start => now()) FROM timescaledb_information.job_stats WHERE last_run_status = 'Failed'" >/dev/null ||
		echo "TimescaleDB in $db: the failed jobs keep their next schedule" >&2
done
exit "$status"
