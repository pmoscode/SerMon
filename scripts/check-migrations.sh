#!/bin/sh
# Released migrations stay as they are (V1-06): every migration of the newest release before HEAD
# is still there byte for byte, and new ones come after it, each number once. An installation runs
# what it lacks in order (goose); an edited, renumbered or removed migration would never run again
# there, or twice.
#
#   scripts/check-migrations.sh [REF]   against REF, else the newest release tag before HEAD
#
# Needs the tags (CI: checkout with fetch-depth 0).
set -eu

dir=server/migrations
head=$(git rev-parse HEAD)
base=${1:-}
if [ -z "$base" ]; then
	for tag in $(git -c versionsort.suffix=- tag --list 'v*' --merged HEAD --sort=-v:refname); do
		if [ "$(git rev-parse "$tag^{commit}")" != "$head" ]; then
			base=$tag
			break
		fi
	done
fi
if [ -z "$base" ]; then
	echo "✓ migrations: no release before HEAD to compare against"
	exit 0
fi

# NAME<TAB>BLOB of the migrations of a revision.
list() { git ls-tree "$1" "$dir/" | awk -F '\t' '{ n = $2; sub(/.*\//, "", n); split($1, m, " ") } n ~ /^[0-9]+_.*\.sql$/ { print n "\t" m[3] }' | sort; }
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
list "$base" >"$work/base"
list HEAD >"$work/head"

problems=$(awk -F '\t' '
	FNR == NR { base[$1] = $2; n = $1; sub(/_.*/, "", n); if (n > last) last = n; next }
	{ head[$1] = $2; n = $1; sub(/_.*/, "", n); count[n]++
	  if (!($1 in base) && n <= last) print $1 " is not after " last " (the newest of the release)" }
	END {
		for (name in base) {
			if (!(name in head)) print name " is gone (released: renumbered or removed)"
			else if (head[name] != base[name]) print name " changed since the release"
		}
		for (n in count) if (count[n] > 1) print n " twice"
	}' "$work/base" "$work/head" | sort)

if [ -n "$problems" ]; then
	echo "✗ migrations against $base:" >&2
	printf '%s\n' "$problems" | sed 's/^/  /' >&2
	echo "  Released migrations stay as they are; a change goes into a new one after them (V1-06)." >&2
	exit 1
fi
echo "✓ migrations against $base: released ones unchanged, $(($(wc -l <"$work/head") - $(wc -l <"$work/base"))) new after them"
