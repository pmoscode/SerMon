#!/bin/sh
# Pins the server image of a release in .env after checking its signature (V1-04, ADR 0043):
# cosign verifies that ghcr.io/pmoscode/sermon-server:VERSION is signed by the release workflow
# of SerMon on the tag vVERSION (Sigstore, keyless) and names the digest it checked; only that
# digest goes into .env as SERMON_IMAGE_DIGEST. Install and upgrade alike:
#
#   ./use-release.sh VERSION [ENV_FILE]       (default ./.env next to this script)
#   docker compose pull && docker compose up -d
#
# cosign proves the workflow only, which a tag of any commit runs. So the release also names the
# digest in sermon-server-VERSION.digest, signed with the release key after the approval of the
# release (V1-15): checked against release.pub next to this script (the key of SerMon, minisign
# format, as install.sh checks), it must name exactly the digest cosign checked.
#
# cosign 3 or later comes from the PATH or, without it, runs as the container COSIGN_IMAGE (pinned
# by digest); openssl checks the signature. The previous digest stays in ENV_FILE as a comment
# (rollback: put it back).
set -eu

COSIGN_IMAGE=ghcr.io/sigstore/cosign/cosign:v3.1.4@sha256:0f06154836d2de34f887a5c273506d52ca43edaa1d9e53e6510fa78a48f69c2d
IMAGE=ghcr.io/pmoscode/sermon-server
WORKFLOW=https://github.com/pmoscode/SerMon/.github/workflows/release.yml
ISSUER=https://token.actions.githubusercontent.com
RELEASES_URL=${SERMON_RELEASES_URL:-https://github.com/pmoscode/SerMon/releases/download}
here=$(cd "$(dirname "$0")" && pwd)

die() {
	echo "use-release: $*" >&2
	exit 1
}

if [ $# -lt 1 ] || [ $# -gt 2 ]; then die "usage: $0 VERSION [ENV_FILE]"; fi
version=$1
env_file=${2:-$(cd "$(dirname "$0")" && pwd)/.env}
echo "$version" | grep -Eq '^[0-9]+\.[0-9]+\.[0-9]+(-rc\.[0-9]+)?$' || die "not a release version: $version (X.Y.Z or X.Y.Z-rc.N)"
[ -f "$env_file" ] || die "no $env_file – cp env.example .env first"

# A cosign before v3 can't read the release's signatures and reports none at all.
cosign_ok() {
	major=$(cosign version 2>/dev/null | sed -n 's/^GitVersion: *v\{0,1\}\([0-9][0-9]*\)\..*/\1/p' | head -1)
	[ -n "$major" ] && [ "$major" -ge 3 ]
}
# Chosen here, not in run_cosign: a refusal there would end only the command substitution.
if command -v cosign >/dev/null 2>&1 && cosign_ok; then
	cosign_cmd=cosign
elif command -v docker >/dev/null 2>&1; then
	if command -v cosign >/dev/null 2>&1; then
		old=$(cosign version 2>/dev/null | sed -n 's/^GitVersion: *//p' | head -1)
		echo "▸ cosign ${old:-of unknown version} on the PATH is older than v3: using the container"
	fi
	cosign_cmd=container
else
	old=$(cosign version 2>/dev/null | sed -n 's/^GitVersion: *//p' | head -1 || true)
	die "cosign 3 or later is needed${old:+ (found cosign $old)}, or docker for the container $COSIGN_IMAGE"
fi
run_cosign() {
	if [ "$cosign_cmd" = cosign ]; then
		cosign "$@"
	else
		docker run --rm "$COSIGN_IMAGE" "$@"
	fi
}

# --- the digest signed with the release key (as install.sh checks minisign signatures) ---
b64decode() {
	if base64 -d </dev/null >/dev/null 2>&1; then base64 -d; else openssl base64 -d -A; fi
}
hex() { od -An -v -tx1 | tr -d ' \n'; }
# minisign_ok KEYLINE FILE SIG: the file signature and the global one over the trusted comment.
minisign_ok() {
	m=$work/minisign
	rm -rf "$m" && mkdir "$m"
	printf '%s' "$1" | b64decode >"$m/key" 2>/dev/null || return 1
	sed -n 2p "$3" | b64decode >"$m/sig" 2>/dev/null || return 1
	sed -n 4p "$3" | b64decode >"$m/global" 2>/dev/null || return 1
	[ "$(wc -c <"$m/key" | tr -d ' ')" = 42 ] || return 1
	[ "$(wc -c <"$m/sig" | tr -d ' ')" = 74 ] || return 1
	[ "$(wc -c <"$m/global" | tr -d ' ')" = 64 ] || return 1
	# Algorithm "Ed" (not pre-hashed) and the key ID of this key.
	[ "$(dd if="$m/sig" bs=1 count=2 2>/dev/null | hex)" = 4564 ] || return 1
	[ "$(dd if="$m/sig" bs=1 skip=2 count=8 2>/dev/null | hex)" = "$(dd if="$m/key" bs=1 skip=2 count=8 2>/dev/null | hex)" ] || return 1
	dd if="$m/sig" of="$m/sig.raw" bs=1 skip=10 count=64 2>/dev/null
	printf '\060\052\060\005\006\003\053\145\160\003\041\000' >"$m/key.der"
	dd if="$m/key" bs=1 skip=10 count=32 2>/dev/null >>"$m/key.der"
	openssl pkeyutl -verify -pubin -keyform DER -inkey "$m/key.der" -rawin -in "$2" -sigfile "$m/sig.raw" >/dev/null 2>&1 || return 1
	{
		cat "$m/sig.raw"
		sed -n '3s/^trusted comment: //p' "$3" | tr -d '\n'
	} >"$m/global.in"
	openssl pkeyutl -verify -pubin -keyform DER -inkey "$m/key.der" -rawin -in "$m/global.in" -sigfile "$m/global" >/dev/null 2>&1
}

echo "▸ checking $IMAGE:$version (signed by $WORKFLOW@refs/tags/v$version)"
out=$(run_cosign verify --certificate-identity "$WORKFLOW@refs/tags/v$version" --certificate-oidc-issuer "$ISSUER" \
	"$IMAGE:$version" 2>/dev/null) || die "$IMAGE:$version is not signed by the release workflow of v$version – not using it"
digests=$(printf '%s\n' "$out" | grep -o '"docker-manifest-digest" *: *"[^"]*"' | sed 's/.*"\([^"]*\)"$/\1/' | sort -u)
[ -n "$digests" ] || die "cosign named no digest"
[ "$(printf '%s\n' "$digests" | wc -l | tr -d ' ')" = 1 ] || die "the signatures name more than one image: $digests"
digest=$digests
echo "$digest" | grep -Eqx 'sha256:[0-9a-f]{64}' || die "cosign named no image digest: $digest"

command -v curl >/dev/null 2>&1 || die "curl is needed to fetch the release's signed digest"
command -v openssl >/dev/null 2>&1 || die "openssl is needed to check the release's signature"
# LibreSSL (macOS) has no Ed25519: it would fail every signature, as if the release were forged.
openssl genpkey -algorithm ed25519 >/dev/null 2>&1 ||
	die "$(openssl version 2>/dev/null) can't check Ed25519 signatures – OpenSSL 3 or later is needed"
[ -s "$here/release.pub" ] || die "no release key $here/release.pub – copy it with the compose files of the tag"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
name=sermon-server-$version.digest
echo "▸ checking $name (signed with the release key)"
for f in "$name" "$name.minisig"; do
	curl -fsSL --proto '=https,file' -o "$work/$f" "$RELEASES_URL/v$version/$f" 2>/dev/null ||
		die "the release v$version has no signed digest ($f) – not using it"
done
good=false
for key in "$here/release.pub" "$here/release-next.pub"; do
	[ -s "$key" ] || continue
	if minisign_ok "$(head -1 "$key")" "$work/$name" "$work/$name.minisig"; then good=true && break; fi
done
[ "$good" = true ] || die "$name is not signed with the release key – not using it"
comment=$(sed -n '3s/^trusted comment: //p' "$work/$name.minisig" | tr '\t' '\n')
[ "$(printf '%s\n' "$comment" | sed -n 's/^file://p')" = "$name" ] || die "the signature of $name belongs to another file"
signed_version=$(printf '%s\n' "$comment" | sed -n 's/^version://p')
[ "$signed_version" = "$version" ] || die "$name is signed for version ${signed_version:-unknown}, not $version"
named=$(cat "$work/$name")
[ "$named" = "$IMAGE@$digest" ] || die "the release names $named, cosign checked $IMAGE@$digest – not using it"
rm -rf "$work"
trap - EXIT

previous=$(sed -n 's/^SERMON_IMAGE_DIGEST=//p' "$env_file" | tail -1)
tmp=$(mktemp "$env_file.XXXXXX")
trap 'rm -f "$tmp"' EXIT
grep -v -e '^SERMON_IMAGE_DIGEST=' -e '^# use-release.sh: ' "$env_file" >"$tmp" || true
{
	echo "# use-release.sh: release $version, checked $(date -u +%Y-%m-%dT%H:%MZ)${previous:+, before: $previous}"
	echo "SERMON_IMAGE_DIGEST=$digest"
} >>"$tmp"
chmod "$(stat -c %a "$env_file" 2>/dev/null || stat -f %Lp "$env_file")" "$tmp"
mv "$tmp" "$env_file"
trap - EXIT
echo "✓ $IMAGE@$digest (release $version) in $env_file"
echo "  next: a backup (docs/admin/backup.md), then docker compose pull && docker compose up -d"
