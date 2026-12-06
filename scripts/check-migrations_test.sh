#!/bin/sh
# Tests of scripts/check-migrations.sh (V1-06) in a throwaway repository.
set -eu

dir=$(cd "$(dirname "$0")" && pwd)
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
fail() {
	echo "FAIL: $*" >&2
	exit 1
}
check() { (cd "$work/repo" && sh "$dir/check-migrations.sh" "$@") >"$work/out" 2>&1; }

git init -q "$work/repo"
cd "$work/repo"
git config user.email test@example.org
git config user.name test
git config commit.gpgsign false
git config tag.gpgsign false
mkdir -p server/migrations
printf 'CREATE TABLE a ();\n' >server/migrations/00001_a.sql
printf 'CREATE TABLE b ();\n' >server/migrations/00002_b.sql
printf 'package migrations\n' >server/migrations/embed.go
git add -A
git commit -qm base
git tag -a v1.0.0-rc.1 -m rc.1
base=$(git rev-parse HEAD)

# Nothing new: fine, against the newest release before HEAD as well as against a named one.
check v1.0.0-rc.1 || fail "unchanged: $(cat "$work/out")"
printf 'CREATE TABLE c ();\n' >server/migrations/00003_c.sql
printf '// changed\n' >>server/migrations/embed.go
git add -A
git commit -qm next
check || fail "a new migration after the release: $(cat "$work/out")"
grep -q "v1.0.0-rc.1" "$work/out" || fail "the release compared against is not named: $(cat "$work/out")"

# A release at HEAD is not the one compared against: the one before it is.
git tag -a v1.0.0-rc.2 -m rc.2
printf 'CREATE TABLE d ();\n' >server/migrations/00004_d.sql
git add -A
git commit -qm "after rc.2"
git tag -a v1.0.0-rc.3 -m rc.3
check || fail "at the tag of the release itself: $(cat "$work/out")"
grep -q "v1.0.0-rc.2" "$work/out" || fail "at a release's tag, not compared against the one before: $(cat "$work/out")"
git tag -d v1.0.0-rc.3 >/dev/null

refused() { # NAME MESSAGE: the change in the working tree is committed and must fail with MESSAGE
	git add -A
	git commit -qm "$1"
	if check v1.0.0-rc.2; then fail "$1 passed"; fi
	grep -q "$2" "$work/out" || fail "$1: no \"$2\" in: $(cat "$work/out")"
	git reset -q --hard HEAD^
}

printf -- '-- edited\n' >>server/migrations/00002_b.sql
refused "a released migration edited" "00002_b.sql changed"
git mv server/migrations/00003_c.sql server/migrations/00005_c.sql
refused "a released migration renumbered" "00003_c.sql is gone"
git rm -q server/migrations/00001_a.sql
refused "a released migration removed" "00001_a.sql is gone"
printf 'CREATE TABLE x ();\n' >server/migrations/00002_x.sql
refused "a new migration below the released ones" "00002_x.sql is not after 00003"
printf 'CREATE TABLE y ();\n' >server/migrations/00004_y.sql
refused "two migrations with one number" "00004 twice"

# Without any release (a fork without tags) there is nothing to compare against.
git tag -d v1.0.0-rc.1 v1.0.0-rc.2 >/dev/null
check || fail "without a release: $(cat "$work/out")"
grep -q "no release" "$work/out" || fail "without a release, not said: $(cat "$work/out")"
[ "$(git rev-parse HEAD)" != "$base" ] || fail "the test did not move on"

echo "✓ check-migrations"
