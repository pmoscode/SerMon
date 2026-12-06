#!/bin/sh
# Upgrade test (V1-06): the previous release installed and in use, then the current state over it
# as an operator does it (docker compose up with the new compose), with the previous agents kept.
#
# 1. The demo of the previous release from its tag (scripts/e2e-demo.sh of that tag, KEEP=1): its
#    agent and server built from that source, setup, agents on every host, alerts, modules,
#    dashboards, a kiosk display – an instance in use.
# 2. The server stopped, the rows counted; the compose of this checkout over the same volumes and
#    secrets: the server image of this checkout, "docker compose up" of the server's services
#    (the database first, its health check updates TimescaleDB, then "migrate", then the rest).
#    The agent hosts are left alone: agents N-1 against server N (KONZEPT §5).
# 3. Checked: the same rows in every table after the migrations, every migration of this checkout
#    applied, FORCE ROW LEVEL SECURITY everywhere; the admin signs in, a kiosk token made before
#    works; every node that was live sends new metrics to the new server without an update; the
#    modules with credentials work after their agent restarted (the secrets open after the upgrade).
# 4. Rollback as the release notes promise it: the previous server image against the migrated
#    database starts, the admin signs in and the nodes report.
#
#   scripts/e2e-upgrade.sh             against the newest release before HEAD, then tear down
#   PREV=v1.0.0-rc.6 …                 against this release
#   SKIP_PREV=1 …                      the previous demo left running by an earlier run (KEEP=1)
#   KEEP=1 …                           leave the upgraded environment running
#
# Needs the release tags (CI: checkout with fetch-depth 0) and what scripts/e2e-demo.sh needs.
set -eu

root=$(cd "$(dirname "$0")/.." && pwd)
e2e="$root/deploy/e2e"
build="$e2e/.build"
work="$e2e/.upgrade"
prev="$work/prev"
port=${SERMON_E2E_PORT:-18443}
export COMPOSE_FILE="$root/deploy/compose/compose.yaml:$root/deploy/compose/source.yaml:$e2e/compose.yaml"
export COMPOSE_ENV_FILES="$e2e/e2e.env"
compose() { docker compose "$@"; }
sql() { compose exec -T postgres psql -v ON_ERROR_STOP=1 -qtA -U postgres -d sermon "$@"; }
fail() {
	echo "e2e-upgrade: $*" >&2
	exit 1
}
ready() {
	for _ in $(seq 1 120); do
		curl -fsSk "https://localhost:$port/readyz" >/dev/null 2>&1 && return 0
		sleep 1
	done
	return 1
}

if [ -z "${PREV:-}" ]; then
	head=$(git -C "$root" rev-parse HEAD)
	for tag in $(git -C "$root" -c versionsort.suffix=- tag --list 'v*' --merged HEAD --sort=-v:refname); do
		if [ "$(git -C "$root" rev-parse "$tag^{commit}")" != "$head" ]; then
			PREV=$tag
			break
		fi
	done
fi
[ -n "${PREV:-}" ] || fail "no release before HEAD (fetch the tags: git fetch --tags)"

cleanup() {
	status=$?
	if [ "$status" -ne 0 ]; then compose logs --no-color server >"$work/server-upgrade.log" 2>&1 || true; fi
	if [ "${KEEP:-}" = 1 ]; then
		echo "▸ environment left running: https://localhost:$port (stop: COMPOSE_FILE=$COMPOSE_FILE docker compose down -v)"
	else
		compose down -v --remove-orphans >/dev/null 2>&1 || true
		git -C "$root" worktree remove --force "$prev" >/dev/null 2>&1 || true
		docker image rm sermon-server:upgrade-prev >/dev/null 2>&1 || true
		# The build of the previous release must not pass for this checkout's (SKIP_BUILD=1).
		[ "$status" -ne 0 ] || rm -rf "$build"
	fi
	exit "$status"
}
trap cleanup EXIT INT TERM

if [ "${SKIP_PREV:-}" != 1 ]; then
	echo "▸ the previous release: $PREV"
	mkdir -p "$work"
	git -C "$root" worktree remove --force "$prev" >/dev/null 2>&1 || true
	git -C "$root" worktree add --detach "$prev" "$PREV" >/dev/null 2>&1 || fail "no worktree of $PREV"
	# Its agent builds into this checkout's target directory: the dependencies are mostly the same.
	mkdir -p "$root/agent/target"
	ln -s "$root/agent/target" "$prev/agent/target"
	(cd "$prev/web" && pnpm install --frozen-lockfile --silent >/dev/null)
	if [ -n "${CI:-}" ]; then (cd "$prev/web" && ../scripts/ci-playwright-install.sh >/dev/null); fi
	echo "▸ its demo (scripts/e2e-demo.sh of $PREV)"
	KEEP=1 "$prev/scripts/e2e-demo.sh"
fi
[ -d "$prev/deploy/e2e/.build" ] || fail "no environment of $PREV (run without SKIP_PREV=1)"

# The running instance's secrets, keys and files as this checkout's build: the operator keeps them.
# A secret a newer version needs is created like on a real installation (deploy/compose/secrets.sh).
rm -rf "$build"
cp -Rp "$prev/deploy/e2e/.build" "$build"
"$root/deploy/compose/secrets.sh" "$build/secrets" >/dev/null
SERMON_RELEASE_KEY=$(cat "$build/release.pub")
export SERMON_RELEASE_KEY
# The previous server image under its own name, for the rollback: this checkout builds the same tag.
docker tag "$(compose images -q server | head -n 1)" sermon-server:upgrade-prev

# The admin of the demo (web/tests/demo/stack.ts); a fixture of a throwaway installation.
admin_password="correct horse battery staple" # betterleaks:allow
login() { printf '{"email":"ann@example.org","password":"%s"}' "$1"; }
api() { # METHOD BODY [HEADER]
	curl -sk -o "$work/api.json" -w '%{http_code}' -X POST "https://localhost:$port/sermon.web.v1.$1" \
		-H "Origin: https://localhost:$port" -H 'Content-Type: application/json' ${3:+-H "$3"} -d "$2"
}

# A kiosk token of the previous release on a shared dashboard of the demo, stored as the UI does.
kiosk="smk_$(openssl rand -base64 32 | tr '+/' '-_' | tr -d '=\n')"
[ "$(sql -c "INSERT INTO kiosk_tokens (org_id, id, dashboard_id, name, token_hash, created_by, created_at, expires_at)
	SELECT org_id, gen_random_uuid(), id, 'upgrade check', sha256(convert_to('$kiosk', 'UTF8')), owner_id, now(), now() + interval '1 day'
	FROM dashboards WHERE shared ORDER BY created_at LIMIT 1 RETURNING 1")" = 1 ] || fail "no shared dashboard for a kiosk token"

# What has to be there and work after the upgrade: the nodes that report, the modules with
# credentials that work, the rows of every table of the instance.
sql -c "SELECT id FROM nodes WHERE deactivated_at IS NULL AND last_seen_at > now() - interval '3 minutes' ORDER BY id" >"$work/nodes.txt"
sql -c "SELECT DISTINCT h.node_id || ' ' || h.module_id FROM module_health h JOIN nodes n ON n.id = h.node_id
	JOIN module_secrets s ON s.org_id = h.org_id AND s.group_id = n.group_id AND s.module_id = h.module_id
	WHERE h.state = 1 ORDER BY 1" >"$work/modules.txt"
[ -s "$work/nodes.txt" ] || fail "no live nodes before the upgrade"
[ -s "$work/modules.txt" ] || fail "no module with a credential works before the upgrade"
echo "  $(wc -l <"$work/nodes.txt" | tr -d ' ') live nodes, $(wc -l <"$work/modules.txt" | tr -d ' ') modules with credentials"
# Every table but the metrics, logs counts and what changes by itself while nothing runs, counted
# in one query (a loop of psql calls would read the list it loops over).
counts() {
	query=$(sql -c "SELECT string_agg(format('SELECT %L || '' '' || count(*) FROM %I', c.relname, c.relname), ' UNION ALL ')
		FROM pg_class c WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r', 'p') AND NOT c.relispartition
		AND c.relname <> 'goose_db_version' AND c.relname !~ '^(metrics_|log_counts_|anomaly_points)'")
	sql -c "$query" | LC_ALL=C sort
}

echo "▸ the previous server stopped"
compose stop server >/dev/null 2>&1
counts >"$work/before.txt"
[ "$(wc -l <"$work/before.txt")" -ge 20 ] || fail "only $(wc -l <"$work/before.txt" | tr -d ' ') tables counted"

echo "▸ the server image of this checkout (deploy/compose/server.Dockerfile)"
compose build --quiet server
services=$(docker compose -f "$root/deploy/compose/compose.yaml" --env-file "$e2e/e2e.env" config --services)
upgraded_at=$(sql -c "SELECT now()")
echo "▸ docker compose up: $(echo "$services" | tr '\n' ' ')"
# The database first (a new image: its health check updates TimescaleDB), then the migrations, which
# are counted before the server starts: from then on its alert engine changes the instances.
compose up -d --wait postgres >/dev/null 2>&1 || fail "the database does not become healthy"
compose run --rm -T migrate >"$work/migrate.log" 2>&1 || {
	cat "$work/migrate.log" >&2
	fail "the migrations failed"
}
counts >"$work/after.txt"
# shellcheck disable=SC2086 # the services are words
compose up -d --quiet-pull $services >/dev/null 2>&1
ready || fail "the upgraded server is not ready"

echo "▸ checks"
# Rows the new version adds in tables of its own count as new tables, not as changed ones.
LC_ALL=C join -a 1 "$work/before.txt" "$work/after.txt" | awk 'NF != 3 || $2 != $3 { print "  " $1 ": " $2 " before, " ($3 == "" ? "gone" : $3) " after" }' >"$work/rows.txt"
[ ! -s "$work/rows.txt" ] || fail "other rows after the migrations:
$(cat "$work/rows.txt")"
newest=$(for f in "$root"/server/migrations/[0-9]*_*.sql; do basename "$f"; done | sed 's/_.*//' | sort -n | tail -n 1)
[ "$(sql -c "SELECT max(version_id) FROM goose_db_version WHERE is_applied")" = "$(echo "$newest" | sed 's/^0*//')" ] ||
	fail "migration $newest is not applied: $(cat "$work/migrate.log")"
unforced=$(sql -c "SELECT string_agg(relname, ',') FROM pg_class WHERE relnamespace = 'public'::regnamespace AND relrowsecurity AND NOT relforcerowsecurity")
[ -z "$unforced" ] || fail "without FORCE ROW LEVEL SECURITY: $unforced"
[ "$(api AuthService/Login "$(login "$admin_password")")" = 200 ] || fail "the admin's password is refused: $(cat "$work/api.json")"
[ "$(api AuthService/Login "$(login "wrong $admin_password")")" = 401 ] || fail "a wrong password is accepted"
[ "$(api KioskService/GetKioskDashboard '{}' "Authorization: Kiosk $kiosk")" = 200 ] || fail "the kiosk token is refused: $(cat "$work/api.json")"

# The agents of the previous release, not updated, reconnect and send metrics to the new server.
# web-01's agent starts anew: its modules' credentials come from the upgraded server (memory only).
compose exec -T agent-debian-12 systemctl restart sermon-agent
reported() { # SINCE: the nodes and modules missing since SINCE
	nodes=$(sql -c "SELECT DISTINCT s.node_id FROM metrics_raw m JOIN series s ON s.id = m.series_id WHERE m.ts > '$1' ORDER BY 1")
	modules=$(sql -c "SELECT node_id || ' ' || module_id FROM module_health WHERE state = 1 AND received_at > '$1' ORDER BY 1")
	missing_nodes=$(printf '%s\n' "$nodes" | comm -23 "$work/nodes.txt" -)
	missing_modules=$(printf '%s\n' "$modules" | comm -23 "$work/modules.txt" -)
	[ -z "$missing_nodes" ] && [ -z "$missing_modules" ]
}
deadline=$(($(date +%s) + 300))
until reported "$upgraded_at"; do
	[ "$(date +%s)" -lt "$deadline" ] || fail "after the upgrade: no metrics of ${missing_nodes:-none}; modules not working: ${missing_modules:-none}"
	sleep 5
done
if compose logs --no-color server | grep -q "a credential of a module does not open"; then fail "a module credential does not open"; fi
echo "  same rows, migrations up to $newest, the admin signs in, the kiosk token works, $(wc -l <"$work/nodes.txt" | tr -d ' ') agents of $PREV send, the modules' credentials open"

echo "▸ rollback: the server of $PREV against the migrated database"
printf 'services:\n  server:\n    image: sermon-server:upgrade-prev\n    pull_policy: never\n' >"$work/rollback.yaml"
rolled_back=$(sql -c "SELECT now()")
COMPOSE_FILE="$COMPOSE_FILE:$work/rollback.yaml" docker compose up -d --no-deps --no-build server >/dev/null 2>&1
ready || fail "the server of $PREV does not start against the migrated database"
compose exec -T agent-debian-12 systemctl restart sermon-agent
[ "$(api AuthService/Login "$(login "$admin_password")")" = 200 ] || fail "after the rollback the admin's password is refused: $(cat "$work/api.json")"
deadline=$(($(date +%s) + 300))
until reported "$rolled_back"; do
	[ "$(date +%s)" -lt "$deadline" ] || fail "after the rollback: no metrics of ${missing_nodes:-none}; modules not working: ${missing_modules:-none}"
	sleep 5
done
echo "✓ upgrade from $PREV: same rows, migrations applied, agents of $PREV keep working; rollback to $PREV works"
