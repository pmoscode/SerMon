#!/usr/bin/env bats
# Tests of packaging/install.sh (M1-27); run with `just test-packaging` (Docker: bats, openssl, minisign).

setup() {
	TMP=$(mktemp -d)
	export SERMON_INSTALL_TEST=1 SERMON_INSTALL_ROOT="$TMP/root"
	mkdir -p "$SERMON_INSTALL_ROOT/etc"
	# The helper's configuration as the server renders it into the script (M4-04).
	sed -e "/@SERMON_HELPER_CONFIG@/{r $BATS_TEST_DIRNAME/../helper.toml" -e "d}" "$BATS_TEST_DIRNAME/../install.sh" >"$TMP/install.sh"
	# shellcheck source=../install.sh
	. "$TMP/install.sh"
	KEY="$TMP/key.pem"
	RELEASE_KEY=$("$BATS_TEST_DIRNAME/../../scripts/release-sign.sh" generate "$KEY")
	# The version the server expects (written into the script when the server is built).
	AGENT_VERSION=1.2.3
	printf 'agent binary\n' >"$TMP/sermon-agent-linux-amd64"
	sign "$KEY" "$TMP/sermon-agent-linux-amd64"
	BIN="$TMP/sermon-agent-linux-amd64"
}

teardown() { rm -rf "$TMP"; }

# sign KEY FILE… [VERSION] signs like a release of $AGENT_VERSION (or $SIGN_VERSION).
sign() {
	"$BATS_TEST_DIRNAME/../../scripts/release-sign.sh" sign "$1" --version "${SIGN_VERSION:-$AGENT_VERSION}" "$2"
}

# both runs a command with minisign and with the openssl fallback; both must fail with $1.
both_reject() {
	expected=$1
	shift
	run without_minisign "$@"
	[ "$status" -ne 0 ] || return 1
	[[ "$output" == *"$expected"* ]] || { echo "openssl: $output"; return 1; }
	command -v minisign >/dev/null
	run "$@"
	[ "$status" -ne 0 ] || return 1
	[[ "$output" == *"$expected"* ]] || { echo "minisign: $output"; return 1; }
}

# without_minisign runs a command with a PATH that has openssl but no minisign.
without_minisign() {
	mkdir -p "$TMP/bin"
	for tool in openssl od tr dd wc sed base64 dirname mkdir basename head cat; do
		ln -sf "$(command -v "$tool")" "$TMP/bin/$tool"
	done
	PATH="$TMP/bin" "$@"
}

@test "detects the architecture" {
	uname() { echo x86_64; }
	[ "$(detect_arch)" = amd64 ]
	uname() { echo aarch64; }
	[ "$(detect_arch)" = arm64 ]
	uname() { echo riscv64; }
	run detect_arch
	[ "$status" -ne 0 ]
	[[ "$output" == *"unsupported architecture riscv64"* ]]
}

@test "detects the distribution from os-release" {
	printf 'NAME="Debian GNU/Linux"\nID=debian\nVERSION_ID="13"\n' >"$SERMON_INSTALL_ROOT/etc/os-release"
	[ "$(detect_distro)" = debian ]
	printf 'ID="ubuntu"\nID_LIKE=debian\n' >"$SERMON_INSTALL_ROOT/etc/os-release"
	[ "$(detect_distro)" = ubuntu ]
	rm "$SERMON_INSTALL_ROOT/etc/os-release"
	run detect_distro
	[ "$status" -ne 0 ]
}

@test "detects systemd and OpenRC" {
	mkdir -p "$SERMON_INSTALL_ROOT/run/systemd/system"
	[ "$(detect_init)" = systemd ]
	rm -rf "$SERMON_INSTALL_ROOT/run"
	mkdir -p "$SERMON_INSTALL_ROOT/sbin"
	touch "$SERMON_INSTALL_ROOT/sbin/openrc-run" && chmod +x "$SERMON_INSTALL_ROOT/sbin/openrc-run"
	[ "$(detect_init)" = openrc ]
	rm "$SERMON_INSTALL_ROOT/sbin/openrc-run"
	run detect_init
	[ "$status" -ne 0 ]
}

@test "derives the agent API from the server URL" {
	[ "$(agent_url_for https://sermon.example.com)" = https://sermon.example.com:8443 ]
	[ "$(agent_url_for https://sermon.example.com:443/ui/)" = https://sermon.example.com:8443 ]
}

@test "accepts a valid signature with openssl" {
	without_minisign verify "$BIN" "$BIN.minisig"
}

@test "verify leaves the variables of the caller alone (POSIX sh has no locals)" {
	work=/caller/work binary=caller-binary
	without_minisign verify "$BIN" "$BIN.minisig"
	[ "$work" = /caller/work ]
	[ "$binary" = caller-binary ]
}

@test "accepts a valid signature with minisign" {
	command -v minisign
	verify "$BIN" "$BIN.minisig"
}

@test "rejects a modified binary" {
	printf 'malware\n' >>"$BIN"
	run without_minisign verify "$BIN" "$BIN.minisig"
	[ "$status" -ne 0 ]
	[[ "$output" == *"signature check failed"* ]]
	run verify "$BIN" "$BIN.minisig"
	[ "$status" -ne 0 ]
}

@test "rejects a signature of another key" {
	"$BATS_TEST_DIRNAME/../../scripts/release-sign.sh" generate "$TMP/other.pem" >/dev/null
	sign "$TMP/other.pem" "$BIN"
	run without_minisign verify "$BIN" "$BIN.minisig"
	[ "$status" -ne 0 ]
	[[ "$output" == *"unknown key"* ]]
}

@test "rejects broken signature files and servers without release key" {
	printf 'garbage\n' >"$BIN.minisig"
	run without_minisign verify "$BIN" "$BIN.minisig"
	[ "$status" -ne 0 ]
	RELEASE_KEY='@SERMON_RELEASE_KEY@'
	run verify "$BIN" "$BIN.minisig"
	[ "$status" -ne 0 ]
	[[ "$output" == *"without a release key"* ]]
}

@test "release-sign writes file name and version into the trusted comment" {
	[ "$(sed -n 3p "$BIN.minisig")" != "" ]
	comment=$(sed -n 's/^trusted comment: //p' "$BIN.minisig")
	[[ "$comment" == *"	file:sermon-agent-linux-amd64	"* ]]
	[[ "$comment" == *"	version:1.2.3" ]]
	run "$BATS_TEST_DIRNAME/../../scripts/release-sign.sh" sign "$KEY" "$BIN"
	[ "$status" -ne 0 ]
	[[ "$output" == *"--version"* ]]
	run "$BATS_TEST_DIRNAME/../../scripts/release-sign.sh" sign "$KEY" --version '1.2 3' "$BIN"
	[ "$status" -ne 0 ]
}

# Rollback and substitution: a valid signature of the release key is not enough, it must be the
# signature of exactly this file of exactly the version the server runs.
@test "rejects the signed binary of another version" {
	SIGN_VERSION=1.2.2 sign "$KEY" "$BIN"
	both_reject "version 1.2.2" verify "$BIN" "$BIN.minisig"
}

@test "rejects a signed file under another name" {
	printf 'other tool\n' >"$TMP/sermon-agent-linux-arm64"
	sign "$KEY" "$TMP/sermon-agent-linux-arm64"
	cp "$TMP/sermon-agent-linux-arm64" "$BIN"
	cp "$TMP/sermon-agent-linux-arm64.minisig" "$BIN.minisig"
	both_reject "sermon-agent-linux-arm64" verify "$BIN" "$BIN.minisig"
}

@test "rejects a forged trusted comment" {
	SIGN_VERSION=1.2.2 sign "$KEY" "$BIN"
	sed -i 's/version:1.2.2/version:1.2.3/' "$BIN.minisig"
	both_reject "signature check failed" verify "$BIN" "$BIN.minisig"
}

@test "refuses to install from a server that names no agent version" {
	AGENT_VERSION='@SERMON_AGENT_VERSION@'
	both_reject "no agent version" verify "$BIN" "$BIN.minisig"
}

@test "checks the arguments before anything happens" {
	run main
	[[ "$output" == *"--server is required"* ]]
	run main --server http://sermon.example.com --token sme_x
	[[ "$output" == *"must be an https:// URL"* ]]
	SERMON_ENROLLMENT_TOKEN='' run main --server https://sermon.example.com
	[[ "$output" == *"enrollment token is required"* ]]
	run main --server https://sermon.example.com --token sme_x --bogus
	[[ "$output" == *"unknown argument --bogus"* ]]
}

# Arguments are visible to every local user (ps): the token comes from the environment or a file.
@test "reads the token from a file and warns about --token" {
	printf 'sme_from_file\n' >"$TMP/token"
	SERMON_ENROLLMENT_TOKEN='' parse_args --server https://sermon.example.com --token-file "$TMP/token"
	[ "$TOKEN" = sme_from_file ]
	[ "$AGENT_URL" = https://sermon.example.com:8443 ]

	SERMON_ENROLLMENT_TOKEN='' run parse_args --server https://sermon.example.com --token-file "$TMP/missing"
	[ "$status" -ne 0 ]
	[[ "$output" == *"cannot read the token file"* ]]
	printf '\n' >"$TMP/empty"
	SERMON_ENROLLMENT_TOKEN='' run parse_args --server https://sermon.example.com --token-file "$TMP/empty"
	[[ "$output" == *"enrollment token is required"* ]]

	SERMON_ENROLLMENT_TOKEN='' run parse_args --server https://sermon.example.com --token sme_x
	[ "$status" -eq 0 ]
	[[ "$output" == *"visible in the process list"* ]]
	SERMON_ENROLLMENT_TOKEN=sme_env run parse_args --server https://sermon.example.com
	[ "$status" -eq 0 ]
	[[ "$output" != *"process list"* ]]
}

@test "writes the agent configuration once" {
	SERVER=https://sermon.example.com AGENT_URL=https://sermon.example.com:8443 CONFIG_DIR=/etc/sermon
	write_config
	grep -q '^url = "https://sermon.example.com"$' "$SERMON_INSTALL_ROOT/etc/sermon/agent.toml"
	grep -q '^agent_url = "https://sermon.example.com:8443"$' "$SERMON_INSTALL_ROOT/etc/sermon/agent.toml"
	# The same server again: kept as it is.
	write_config
	grep -q 'sermon.example.com' "$SERMON_INSTALL_ROOT/etc/sermon/agent.toml"
}

@test "never sends the token to the server of an old configuration" {
	SERVER=https://sermon.example.com AGENT_URL=https://sermon.example.com:8443 CONFIG_DIR=/etc/sermon FORCE=''
	write_config
	SERVER=https://other.example.com AGENT_URL=https://other.example.com:8443
	run write_config
	[ "$status" -ne 0 ]
	[[ "$output" == *"points to https://sermon.example.com"*"--force"* ]]
	grep -q '^url = "https://sermon.example.com"$' "$SERMON_INSTALL_ROOT/etc/sermon/agent.toml"
	# With --force the configuration follows the new server.
	FORCE=--force
	write_config
	grep -q '^url = "https://other.example.com"$' "$SERMON_INSTALL_ROOT/etc/sermon/agent.toml"
	grep -q '^agent_url = "https://other.example.com:8443"$' "$SERMON_INSTALL_ROOT/etc/sermon/agent.toml"
}

@test "uses an existing sermon user only if it is a system account" {
	STATE_DIR=/var/lib/sermon-agent
	id() { return 0; }
	usermod() { :; }
	getent() {
		case "$1 $2" in
		"passwd sermon") printf '%s\n' "$ACCOUNT" ;;
		*) return 2 ;;
		esac
	}
	ACCOUNT='sermon:x:998:998::/var/lib/sermon-agent:/usr/sbin/nologin'
	run create_user
	[ "$status" -eq 0 ]
	ACCOUNT='sermon:x:101:101:sermon:/var/lib/sermon-agent:/sbin/nologin'
	run create_user
	[ "$status" -eq 0 ]
	ACCOUNT='sermon:x:1001:1001:Sermon Person:/home/sermon:/bin/bash'
	run create_user
	[ "$status" -ne 0 ]
	[[ "$output" == *"not a system account"* ]]
	ACCOUNT='sermon:x:997:997::/var/lib/sermon-agent:/bin/sh'
	run create_user
	[ "$status" -ne 0 ]
}

@test "enrolls as the service user, never as root" {
	runuser() { printf '%s\n' "runuser $*" "token=${SERMON_ENROLLMENT_TOKEN:-}"; }
	TOKEN=sme_secret BIN_DIR=/opt/bin
	run as_service_user /opt/bin/sermon-agent enroll --config /etc/sermon/agent.toml
	[ "$status" -eq 0 ]
	[[ "$output" == *"runuser -u sermon -- /opt/bin/sermon-agent enroll --config /etc/sermon/agent.toml"* ]]
	[[ "$output" == *"token=sme_secret"* ]]
	# The token travels in the environment, not in the arguments (visible in ps).
	[[ "${lines[0]}" != *sme_secret* ]]
}

@test "release-sign refuses keys other than Ed25519" {
	openssl genpkey -algorithm EC -pkeyopt ec_paramgen_curve:P-256 -out "$TMP/ec.pem" 2>/dev/null
	run "$BATS_TEST_DIRNAME/../../scripts/release-sign.sh" pubkey "$TMP/ec.pem"
	[ "$status" -ne 0 ]
	[[ "$output" == *"not an Ed25519 key"* ]]
	run "$BATS_TEST_DIRNAME/../../scripts/release-sign.sh" sign "$TMP/ec.pem" "$BIN"
	[ "$status" -ne 0 ]
}

# Hosts without journald (M2-20, ADR 0025): busybox syslogd writes with group wheel; the flag lets it
# use the group sermon through start_pre, because its init script sets the group itself.
@test "grants the agent read access to busybox syslogd's files only when asked" {
	mkdir -p "$SERMON_INSTALL_ROOT/etc/init.d" "$SERMON_INSTALL_ROOT/etc/conf.d"
	printf '#!/sbin/openrc-run\ncommand="/sbin/syslogd"\nstart_stop_daemon_args="-g wheel -k 027"\n' >"$SERMON_INSTALL_ROOT/etc/init.d/syslog"
	printf 'SYSLOGD_OPTS="-t"\n' >"$SERMON_INSTALL_ROOT/etc/conf.d/syslog"
	SERMON_ENROLLMENT_TOKEN=sme_x parse_args --server https://sermon.example.com
	[ -z "$GRANT_LOG_ACCESS" ]
	SERMON_ENROLLMENT_TOKEN=sme_x parse_args --server https://sermon.example.com --grant-log-access
	[ "$GRANT_LOG_ACCESS" = 1 ]

	grant_log_access
	grant_log_access
	[ "$(grep -c 'start_stop_daemon_args="-g sermon -k 027"' "$SERMON_INSTALL_ROOT/etc/conf.d/syslog")" -eq 1 ]
	grep -q '^SYSLOGD_OPTS="-t"$' "$SERMON_INSTALL_ROOT/etc/conf.d/syslog"
	# The function runs in the init script's shell: it must parse.
	sh -n "$SERMON_INSTALL_ROOT/etc/conf.d/syslog"

	# An admin's own start_pre stays; so does another syslog daemon.
	printf 'start_pre() {\n\ttrue\n}\n' >"$SERMON_INSTALL_ROOT/etc/conf.d/syslog"
	run grant_log_access
	[ "$status" -ne 0 ]
	[[ "$output" == *"defines start_pre"* ]]
	printf '#!/sbin/openrc-run\ncommand="/usr/sbin/rsyslogd"\n' >"$SERMON_INSTALL_ROOT/etc/init.d/syslog"
	run grant_log_access
	[ "$status" -ne 0 ]
	[[ "$output" == *"busybox syslogd"* ]]
}

@test "tells how to give the agent its security events when it cannot read a log file" {
	mkdir -p "$SERMON_INSTALL_ROOT/var/log"
	can_read() { return 1; }
	run log_source_hint
	[[ "$output" == *"--grant-log-access"* ]]
	[[ "$output" == *"rsyslog"* ]]
	# With journald, or a readable file, nothing to say.
	mkdir -p "$SERMON_INSTALL_ROOT/run/systemd/journal"
	run log_source_hint
	[ -z "$output" ]
	rmdir "$SERMON_INSTALL_ROOT/run/systemd/journal"
	: >"$SERMON_INSTALL_ROOT/var/log/messages"
	can_read() { [ "$1" = "$SERMON_INSTALL_ROOT/var/log/messages" ]; }
	run log_source_hint
	[ -z "$output" ]
}

# Alpine has no machine-id without systemd or dbus; the agent needs one (M2-20).
@test "creates a machine-id only where there is none" {
	ensure_machine_id
	id=$(cat "$SERMON_INSTALL_ROOT/etc/machine-id")
	[[ "$id" =~ ^[0-9a-f]{32}$ ]]
	[ "$(stat -c %a "$SERMON_INSTALL_ROOT/etc/machine-id")" = 444 ]
	ensure_machine_id
	[ "$(cat "$SERMON_INSTALL_ROOT/etc/machine-id")" = "$id" ]

	rm "$SERMON_INSTALL_ROOT/etc/machine-id"
	mkdir -p "$SERMON_INSTALL_ROOT/var/lib/dbus"
	printf 'fedcba9876543210fedcba9876543210\n' >"$SERMON_INSTALL_ROOT/var/lib/dbus/machine-id"
	ensure_machine_id
	[ ! -e "$SERMON_INSTALL_ROOT/etc/machine-id" ]
}

# M4-04: the root helper's configuration is the host's veto (ADR 0035). Without flags an existing
# helper.toml stays as the admin wrote it; a flag changes its own value only.
@test "writes the helper's configuration and keeps the admin's values" {
	CONFIG_DIR=/etc/sermon
	conf="$SERMON_INSTALL_ROOT/etc/sermon/helper.toml"
	parse_args --server https://sermon.example.com --token-file <(echo sme_x) 2>/dev/null
	write_helper_config
	grep -q '^allow_remote_updates = true$' "$conf"
	grep -q '^allow_remote_reboot = false$' "$conf"
	grep -q '^allow_self_update = true$' "$conf"
	grep -q '^allow_prerelease = false$' "$conf"
	grep -q '^allow_smart = true$' "$conf"
	[ "$(stat -c %a "$conf")" = 644 ]
	[ "$(grep -c '^allow_' "$conf")" = 5 ]
	# The admin allows reboots; a second run without flags keeps that.
	sed -i 's/^allow_remote_reboot = false$/allow_remote_reboot = true/' "$conf"
	echo '# own note' >>"$conf"
	write_helper_config
	grep -q '^allow_remote_reboot = true$' "$conf"
	grep -q '^# own note$' "$conf"
	# A flag changes only its value.
	parse_args --server https://sermon.example.com --token-file <(echo sme_x) --no-remote-updates --no-self-update --no-smart 2>/dev/null
	write_helper_config
	grep -q '^allow_remote_updates = false$' "$conf"
	grep -q '^allow_self_update = false$' "$conf"
	grep -q '^allow_smart = false$' "$conf"
	grep -q '^allow_remote_reboot = true$' "$conf"
	grep -q '^# own note$' "$conf"
	[ "$(grep -c '^allow_remote_updates' "$conf")" = 1 ]
}

@test "keeps the agent's signature for the helper's self-update, root only" {
	keep_agent_signature "$BIN.minisig"
	kept="$SERMON_INSTALL_ROOT/var/lib/sermon-helper/agent.minisig"
	cmp "$BIN.minisig" "$kept"
	[ "$(stat -c %a "$kept")" = 600 ]
	[ "$(stat -c %a "$SERMON_INSTALL_ROOT/var/lib/sermon-helper")" = 700 ]
	grep -q 'version:1.2.3' "$kept"
}

@test "takes the helper's flags and --no-helper" {
	parse_args --server https://sermon.example.com --token-file <(echo sme_x) 2>/dev/null
	[ -z "$NO_HELPER" ] && [ -z "$HELPER_FLAGS" ]
	parse_args --server https://sermon.example.com --token-file <(echo sme_x) --allow-remote-reboot 2>/dev/null
	[ "$REMOTE_REBOOT" = true ] && [ -n "$HELPER_FLAGS" ]
	parse_args --server https://sermon.example.com --token-file <(echo sme_x) --no-helper 2>/dev/null
	[ -n "$NO_HELPER" ]
	run parse_args --server https://sermon.example.com --token-file <(echo sme_x) --no-helper --allow-remote-reboot
	[ "$status" -ne 0 ]
	[[ "$output" == *"--no-helper"* ]]
}

# The package's script enables the helper on the first installation only: an admin who switched
# it off keeps it off across upgrades (deb: configure OLD, rpm: 2).
@test "the helper package enables the helper only when first installed" {
	mkdir -p "$TMP/fake" "$TMP/run/systemd/system"
	printf '#!/bin/sh\necho "systemctl $*" >>%s/calls\n' "$TMP" >"$TMP/fake/systemctl"
	chmod 0755 "$TMP/fake/systemctl"
	script="$BATS_TEST_DIRNAME/../nfpm/helper-postinstall.sh"
	helper_postinstall() { sed -e "s#/run/systemd/system#$TMP/run/systemd/system#" -e "s#/var/lib/sermon-helper#$TMP/state#g" "$script" | PATH="$TMP/fake:$PATH" sh -s -- "$@"; }
	for args in "configure" "configure ''" "1"; do
		rm -f "$TMP/calls"
		eval "helper_postinstall $args"
		grep -q 'enable --now sermon-helper.socket' "$TMP/calls" || { echo "not enabled on first install ($args)"; return 1; }
	done
	[ "$(stat -c %a "$TMP/state")" = 700 ]
	for args in "configure 0.0.1" "2"; do
		rm -f "$TMP/calls"
		eval "helper_postinstall $args"
		! grep -q 'enable' "$TMP/calls" || { echo "enabled again on an upgrade ($args)"; return 1; }
		grep -q 'try-restart sermon-helper.service' "$TMP/calls"
	done
}

# Review M4-04: a rerun enables the helper only if it was not installed before, and --no-helper
# switches an installed one off.
@test "a rerun respects a helper the admin switched off, --no-helper switches it off" {
	mkdir -p "$TMP/fake" "$SERMON_INSTALL_ROOT/etc/systemd/system" "$SERMON_INSTALL_ROOT/usr/local/bin" "$TMP/work"
	for tool in systemctl rc-update rc-service; do
		printf '#!/bin/sh\necho "%s $*" >>%s/calls\n' "$tool" "$TMP" >"$TMP/fake/$tool"
		chmod 0755 "$TMP/fake/$tool"
	done
	printf '#!/bin/sh\necho "install $*" >>%s/calls\n' "$TMP" >"$TMP/fake/install"
	chmod 0755 "$TMP/fake/install"
	download() { cp "$BIN" "$2"; }
	verify() { :; }
	SERVER=https://sermon.example.com CONFIG_DIR=/etc/sermon BIN_DIR=/usr/local/bin
	REMOTE_UPDATES='' REMOTE_REBOOT='' SELF_UPDATE='' SMART='' HELPER_FLAGS=''
	PATH="$TMP/fake:$PATH" install_helper "$TMP/work" amd64 systemd 2>/dev/null || true
	grep -q 'systemctl enable --now sermon-helper.socket' "$TMP/calls"
	# Installed before: a rerun restarts but doesn't enable.
	touch "$SERMON_INSTALL_ROOT/usr/local/bin/sermon-helper"
	rm "$TMP/calls"
	PATH="$TMP/fake:$PATH" install_helper "$TMP/work" amd64 systemd 2>/dev/null || true
	! grep -q 'enable' "$TMP/calls"
	grep -q 'try-restart sermon-helper.service' "$TMP/calls"
	rm "$TMP/calls"
	PATH="$TMP/fake:$PATH" install_helper "$TMP/work" amd64 openrc 2>/dev/null || true
	! grep -q 'rc-update add' "$TMP/calls"
	grep -q 'rc-service --ifstarted sermon-helper restart' "$TMP/calls"
	# --no-helper: switched off.
	rm "$TMP/calls"
	PATH="$TMP/fake:$PATH" run remove_helper systemd
	[[ "$output" == *"switched off"* ]]
	grep -q 'systemctl disable --now sermon-helper.socket sermon-helper.service' "$TMP/calls"
}

# repo_server publishes the fake repository keys of sermon.example.org under $TMP/srv/repo/keys/:
# sermon.asc and two apk keys (current and next of a rotation), listed in SHA256SUMS signed by the
# release key; download reads from there. The fake package managers note their calls.
repo_server() {
	keys="$TMP/srv/repo/keys"
	mkdir -p "$keys" "$TMP/fake" "$TMP/work"
	echo "openpgp keys" >"$keys/sermon.asc"
	echo "apk key, current" >"$keys/sermon-0123456789abcdef.rsa.pub"
	echo "apk key, next" >"$keys/sermon-fedcba9876543210.rsa.pub"
	(cd "$keys" && sha256sum sermon-*.rsa.pub sermon.asc >SHA256SUMS)
	sign "$KEY" "$keys/SHA256SUMS"
	for tool in apt-get dnf apk; do
		printf '#!/bin/sh\necho "%s $*" >>%s/calls\n' "$tool" "$TMP" >"$TMP/fake/$tool"
		chmod 0755 "$TMP/fake/$tool"
	done
	download() { cp "$TMP/srv${1#https://sermon.example.org}" "$2" 2>/dev/null; }
	SERVER=https://sermon.example.org NO_HELPER=''
}

# --repo (M4-20, ADR 0036): the repository with its keys for apt, dnf and apk, the packages through
# the package manager; without recommends or weak dependencies --no-helper means no helper. The
# keys go where the agent package keeps them: its updates replace them (rotation, M4-31).
@test "sets up the server's repository and installs the packages through the package manager" {
	repo_server
	PATH="$TMP/fake:$PATH" install_from_repo debian "$TMP/work" 2>/dev/null
	grep -q '^URIs: https://sermon.example.org/repo/apt$' "$SERMON_INSTALL_ROOT/etc/apt/sources.list.d/sermon.sources"
	grep -q '^Signed-By: /usr/share/keyrings/sermon-archive-keyring.asc$' "$SERMON_INSTALL_ROOT/etc/apt/sources.list.d/sermon.sources"
	cmp "$TMP/srv/repo/keys/sermon.asc" "$SERMON_INSTALL_ROOT/usr/share/keyrings/sermon-archive-keyring.asc"
	grep -q '^apt-get install .*--no-install-recommends sermon-agent sermon-helper$' "$TMP/calls"

	NO_HELPER=1
	PATH="$TMP/fake:$PATH" install_from_repo rocky "$TMP/work" 2>/dev/null
	grep -q '^baseurl=https://sermon.example.org/repo/rpm$' "$SERMON_INSTALL_ROOT/etc/yum.repos.d/sermon.repo"
	grep -q '^repo_gpgcheck=1$' "$SERMON_INSTALL_ROOT/etc/yum.repos.d/sermon.repo"
	grep -q '^gpgkey=file:///etc/pki/rpm-gpg/RPM-GPG-KEY-sermon$' "$SERMON_INSTALL_ROOT/etc/yum.repos.d/sermon.repo"
	cmp "$TMP/srv/repo/keys/sermon.asc" "$SERMON_INSTALL_ROOT/etc/pki/rpm-gpg/RPM-GPG-KEY-sermon"
	grep -q '^dnf install .*install_weak_deps=False sermon-agent$' "$TMP/calls"

	NO_HELPER=''
	PATH="$TMP/fake:$PATH" install_from_repo alpine "$TMP/work" 2>/dev/null
	PATH="$TMP/fake:$PATH" install_from_repo alpine "$TMP/work" 2>/dev/null
	[ "$(grep -c 'sermon.example.org/repo/apk' "$SERMON_INSTALL_ROOT/etc/apk/repositories")" = 1 ]
	grep -q '^apk add -q sermon-agent sermon-helper$' "$TMP/calls"

	run install_from_repo arch "$TMP/work"
	[[ "$output" == *"apt, dnf and apk"* ]]
}

# apk takes several keys as files of their own: during a rotation the next one, too (M4-31).
@test "--repo installs every apk key of the server, under its own name" {
	repo_server
	PATH="$TMP/fake:$PATH" install_from_repo alpine "$TMP/work" 2>/dev/null
	cmp "$TMP/srv/repo/keys/sermon-0123456789abcdef.rsa.pub" "$SERMON_INSTALL_ROOT/etc/apk/keys/sermon-0123456789abcdef.rsa.pub"
	cmp "$TMP/srv/repo/keys/sermon-fedcba9876543210.rsa.pub" "$SERMON_INSTALL_ROOT/etc/apk/keys/sermon-fedcba9876543210.rsa.pub"
	[ "$(find "$SERMON_INSTALL_ROOT/etc/apk/keys" -type f | wc -l)" = 2 ]
}

# The list of the keys names only files of the form install.sh expects: no other name, no path.
@test "--repo takes no other apk key names from the list" {
	repo_server
	keys="$TMP/srv/repo/keys"
	echo "evil" >"$keys/evil.rsa.pub"
	{
		sha256sum "$keys/evil.rsa.pub" | sed 's#  .*#  ../../../etc/evil.rsa.pub#'
		sha256sum "$keys/evil.rsa.pub" | sed 's#  .*#  evil.rsa.pub#'
	} >>"$keys/SHA256SUMS"
	sign "$KEY" "$keys/SHA256SUMS"
	PATH="$TMP/fake:$PATH" install_from_repo alpine "$TMP/work" 2>/dev/null
	[ "$(find "$SERMON_INSTALL_ROOT/etc" -name 'evil*' | wc -l)" = 0 ]
	[ "$(find "$SERMON_INSTALL_ROOT/etc/apk/keys" -type f | wc -l)" = 2 ]
	# Without a single apk key of the expected form nothing is set up.
	sed -i '/rsa\.pub$/d' "$keys/SHA256SUMS"
	sign "$KEY" "$keys/SHA256SUMS"
	rm -rf "$SERMON_INSTALL_ROOT/etc/apk" "$TMP/calls"
	run install_from_repo alpine "$TMP/work"
	[ "$status" -ne 0 ]
	[[ "$output" == *"no apk key"* ]]
	[ ! -e "$TMP/calls" ]
}

# The keys come with SHA256SUMS signed by the release key (M4-31): neither a changed key nor a
# changed, unsigned or old list is installed.
@test "--repo checks the repository keys against their list signed by the release key" {
	repo_server
	keys="$TMP/srv/repo/keys"
	echo "other key" >"$keys/sermon.asc"
	PATH="$TMP/fake:$PATH" run install_from_repo debian "$TMP/work"
	[ "$status" -ne 0 ]
	[[ "$output" == *"sermon.asc does not match"* ]]
	[ ! -e "$SERMON_INSTALL_ROOT/usr/share/keyrings/sermon-archive-keyring.asc" ]
	[ ! -e "$SERMON_INSTALL_ROOT/etc/apt/sources.list.d/sermon.sources" ]
	[ ! -e "$TMP/calls" ]

	(cd "$keys" && sha256sum sermon-*.rsa.pub sermon.asc >SHA256SUMS)
	PATH="$TMP/fake:$PATH" run install_from_repo rocky "$TMP/work"
	[ "$status" -ne 0 ]
	[[ "$output" == *"signature check failed for SHA256SUMS"* ]]
	[ ! -e "$SERMON_INSTALL_ROOT/etc/pki/rpm-gpg/RPM-GPG-KEY-sermon" ]

	SIGN_VERSION=1.2.2 sign "$KEY" "$keys/SHA256SUMS"
	PATH="$TMP/fake:$PATH" run install_from_repo alpine "$TMP/work"
	[ "$status" -ne 0 ]
	[[ "$output" == *"version 1.2.2"* ]]

	rm "$keys/SHA256SUMS.minisig"
	PATH="$TMP/fake:$PATH" run install_from_repo debian "$TMP/work"
	[ "$status" -ne 0 ]
	[[ "$output" == *"signature of the repository keys"* ]]
	[ ! -e "$TMP/calls" ]

	# A server without release key: only TLS vouches for the keys, as before.
	RELEASE_KEY='@SERMON_RELEASE_KEY@'
	PATH="$TMP/fake:$PATH" run install_from_repo debian "$TMP/work"
	[ "$status" -eq 0 ]
	[[ "$output" == *"no release key"* ]]
	cmp "$keys/sermon.asc" "$SERMON_INSTALL_ROOT/usr/share/keyrings/sermon-archive-keyring.asc"
}

# A source with a newer package of the same name doesn't replace the agent (M4-31); dnf takes
# nothing but the SerMon packages from the SerMon repository. apk has no priorities.
@test "--repo prefers the SerMon repository for its packages, and only for them" {
	repo_server
	PATH="$TMP/fake:$PATH" install_from_repo debian "$TMP/work" 2>/dev/null
	pin="$SERMON_INSTALL_ROOT/etc/apt/preferences.d/sermon"
	grep -q '^Package: sermon-agent sermon-helper$' "$pin"
	grep -q '^Pin: release o=SerMon,l=SerMon$' "$pin"
	grep -q '^Pin-Priority: 999$' "$pin"
	PATH="$TMP/fake:$PATH" install_from_repo rocky "$TMP/work" 2>/dev/null
	grep -q '^includepkgs=sermon-agent sermon-helper$' "$SERMON_INSTALL_ROOT/etc/yum.repos.d/sermon.repo"
	grep -q '^priority=10$' "$SERMON_INSTALL_ROOT/etc/yum.repos.d/sermon.repo"
}

@test "computes SHA-256 with sha256sum or openssl" {
	printf 'abc' >"$TMP/abc"
	[ "$(sha256_of "$TMP/abc")" = ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad ]
	mkdir -p "$TMP/bin"
	for tool in openssl sed; do ln -sf "$(command -v "$tool")" "$TMP/bin/$tool"; done
	[ "$(PATH="$TMP/bin" sha256_of "$TMP/abc")" = ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad ]
}

@test "--repo takes the package's example configuration but needs a trusted certificate" {
	SERMON_ENROLLMENT_TOKEN=sme_x parse_args --server https://sermon.example.org --repo
	[ "$REPO" = 1 ]
	SERMON_ENROLLMENT_TOKEN=sme_x run parse_args --server https://sermon.example.org --repo --ca-fingerprint sha256:ab
	[ "$status" -ne 0 ]
	[[ "$output" == *"--repo needs a certificate"* ]]
	mkdir -p "$SERMON_INSTALL_ROOT/etc/sermon"
	printf '[server]\nurl = "https://sermon.example.com"\n' >"$SERMON_INSTALL_ROOT/etc/sermon/agent.toml"
	SERVER=https://sermon.example.org AGENT_URL=https://sermon.example.org:8443 CONFIG_DIR=/etc/sermon FORCE=''
	# Without --repo it is a configuration like any other.
	REPO=''
	run write_config
	[ "$status" -ne 0 ]
	REPO=1
	write_config
	grep -q '^url = "https://sermon.example.org"$' "$SERMON_INSTALL_ROOT/etc/sermon/agent.toml"
}

# M4-31: the helper's service and its runs are bounded – memory, tasks, and under systemd the run
# units the helper starts (sermon-helper, systemd-run) – under systemd and OpenRC alike.
@test "the helper's service is bounded under systemd and OpenRC" {
	grep -q '^MemoryMax=' packaging/systemd/sermon-helper.service
	grep -q '^TasksMax=' packaging/systemd/sermon-helper.service
	grep -q '^memory.max ' packaging/openrc/sermon-helper
	grep -q '^pids.max ' packaging/openrc/sermon-helper
}

# M5-18: a device list closes every device not on it; smartctl reads the whole disks the helper
# chooses, read-only, and nothing else.
@test "the helper's unit lets smartctl read the disks and nothing more" {
	grep -q '^ProtectClock=yes$' packaging/systemd/sermon-helper.service
	[ "$(grep -c '^DeviceAllow=' packaging/systemd/sermon-helper.service)" = 2 ]
	grep -q '^DeviceAllow=block-sd r$' packaging/systemd/sermon-helper.service
	grep -q '^DeviceAllow=block-blkext r$' packaging/systemd/sermon-helper.service
	! grep -q '^PrivateDevices=yes' packaging/systemd/sermon-helper.service
}

# V1-20: under OpenRC the agent's output (stdout: its log, stderr: what it prints on a failed
# start) goes to syslog, which rotates – as it goes into the journal under systemd.
@test "the agent's output goes to syslog under OpenRC" {
	grep -q '^output_logger="logger -t sermon-agent -p daemon.info"$' packaging/openrc/sermon-agent
	grep -q '^error_logger="logger -t sermon-agent -p daemon.err"$' packaging/openrc/sermon-agent
	grep -q '^supervisor="supervise-daemon"$' packaging/openrc/sermon-agent
}

# --- --uninstall (V1-28) ------------------------------------------------------------------------

# uninstall_host prepares a host under $SERMON_INSTALL_ROOT as install.sh leaves it (INIT: systemd
# or openrc; how: script or a package manager apt, dnf, apk) and fakes the tools: every call lands
# in $TMP/calls. getent knows the system user sermon (uid 998) unless SERMON_UID says otherwise.
uninstall_host() {
	init=$1 how=$2
	r=$SERMON_INSTALL_ROOT
	mkdir -p "$TMP/fake" "$r/etc/sermon" "$r/var/lib/sermon-agent/identity" "$r/var/lib/sermon-helper" \
		"$r/usr/local/bin" "$r/var/log"
	echo 'url = "https://sermon.example.com"' >"$r/etc/sermon/agent.toml"
	echo 'allow_smart = true' >"$r/etc/sermon/helper.toml"
	echo key >"$r/var/lib/sermon-agent/identity/key.pem"
	echo sig >"$r/var/lib/sermon-helper/agent.minisig"
	case $init in
	systemd)
		mkdir -p "$r/run/systemd/system" "$r/etc/systemd/system"
		[ "$how" != script ] || touch "$r/etc/systemd/system/sermon-agent.service" \
			"$r/etc/systemd/system/sermon-helper.service" "$r/etc/systemd/system/sermon-helper.socket"
		;;
	openrc)
		mkdir -p "$r/sbin" "$r/etc/init.d"
		touch "$r/sbin/openrc-run" && chmod +x "$r/sbin/openrc-run"
		[ "$how" != script ] || touch "$r/etc/init.d/sermon-agent" "$r/etc/init.d/sermon-helper"
		;;
	esac
	[ "$how" != script ] || touch "$r/usr/local/bin/sermon-agent" "$r/usr/local/bin/sermon-helper"
	for tool in systemctl rc-service rc-update userdel groupdel deluser delgroup apt-get dnf apk chgrp; do
		printf '#!/bin/sh\necho "%s $*" >>%s/calls\n' "$tool" "$TMP" >"$TMP/fake/$tool"
		chmod 0755 "$TMP/fake/$tool"
	done
	cat >"$TMP/fake/getent" <<GETENT
#!/bin/sh
case "\$1 \$2" in
"passwd sermon") echo "sermon:x:\${SERMON_UID:-998}:998::/var/lib/sermon-agent:\${SERMON_SHELL:-/usr/sbin/nologin}" ;;
"group sermon") echo "sermon:x:998:" ;;
*) exit 2 ;;
esac
GETENT
	# The package database: only the manager of the installation knows the packages.
	printf '#!/bin/sh\n[ "%s" = apt ] && echo "install ok installed"\n' "$how" >"$TMP/fake/dpkg-query"
	printf '#!/bin/sh\n[ "%s" = dnf ]\n' "$how" >"$TMP/fake/rpm"
	printf '#!/bin/sh\nif [ "$1" = info ]; then [ "%s" = apk ]; else echo "apk $*" >>%s/calls; fi\n' "$how" "$TMP" >"$TMP/fake/apk"
	chmod 0755 "$TMP/fake/getent" "$TMP/fake/dpkg-query" "$TMP/fake/rpm" "$TMP/fake/apk"
}

# remaining lists what is left of the agent under the root.
remaining() {
	(cd "$SERMON_INSTALL_ROOT" && find etc/sermon var/lib/sermon-agent var/lib/sermon-helper usr/local/bin \
		etc/systemd/system etc/init.d -mindepth 1 2>/dev/null | sort)
}

@test "--uninstall needs no server or token, takes only --yes" {
	unset SERMON_ENROLLMENT_TOKEN
	parse_args --uninstall
	[ -n "$UNINSTALL" ] && [ -z "$YES" ]
	parse_args --uninstall --yes
	[ -n "$UNINSTALL" ] && [ -n "$YES" ]
	run parse_args --uninstall --server https://sermon.example.com
	[ "$status" -ne 0 ]
	[[ "$output" == *"--uninstall takes no other options than --yes"* ]]
	run parse_args --server https://sermon.example.com --token-file <(echo sme_x) --yes
	[ "$status" -ne 0 ]
	[[ "$output" == *"--yes belongs to --uninstall"* ]]
}

@test "--uninstall without --yes only says what it would remove" {
	uninstall_host systemd script
	before=$(remaining)
	PATH="$TMP/fake:$PATH" run uninstall
	[ "$status" -ne 0 ]
	[[ "$output" == *"/usr/local/bin/sermon-agent"* ]]
	[[ "$output" == *"/var/lib/sermon-agent"* ]]
	[[ "$output" == *"/etc/sermon"* ]]
	[[ "$output" == *"the user sermon"* ]]
	[[ "$output" == *"nothing removed – confirm with --yes"* ]]
	[ "$(remaining)" = "$before" ]
	[ ! -e "$TMP/calls" ]
}

@test "--uninstall --yes removes an installation of the script under systemd" {
	uninstall_host systemd script
	YES=1 PATH="$TMP/fake:$PATH" run uninstall
	[ "$status" -eq 0 ]
	grep -qx 'systemctl disable --now sermon-agent.service sermon-helper.socket sermon-helper.service' "$TMP/calls"
	grep -qx 'systemctl daemon-reload' "$TMP/calls"
	grep -qx 'userdel sermon' "$TMP/calls"
	! grep -q 'apt-get\|dnf\|apk ' "$TMP/calls"
	[ -z "$(remaining)" ]
	[ ! -e "$SERMON_INSTALL_ROOT/etc/sermon" ] && [ ! -e "$SERMON_INSTALL_ROOT/var/lib/sermon-agent" ]
	# The server still knows the node: the script says where to delete it.
	[[ "$output" == *"delete the node in SerMon"* ]]
}

@test "--uninstall --yes removes an installation of the script under OpenRC and its log access" {
	uninstall_host openrc script
	r=$SERMON_INSTALL_ROOT
	mkdir -p "$r/etc/conf.d"
	printf 'SYSLOGD_OPTS="-t"\n' >"$r/etc/conf.d/syslog"
	# As --grant-log-access left it: busybox syslogd with the block of install.sh.
	echo 'command="/sbin/syslogd"' >"$r/etc/init.d/syslog"
	grant_log_access
	grep -q 'SerMon: --grant-log-access' "$r/etc/conf.d/syslog"
	touch "$r/var/log/messages"
	YES=1 PATH="$TMP/fake:$PATH" run uninstall
	[ "$status" -eq 0 ]
	grep -qx 'rc-service sermon-agent stop' "$TMP/calls"
	grep -qx 'rc-update del sermon-agent default' "$TMP/calls"
	grep -qx 'rc-service sermon-helper stop' "$TMP/calls"
	grep -qx 'rc-update del sermon-helper default' "$TMP/calls"
	# The syslog configuration is as before, syslogd writes with wheel again.
	[ "$(cat "$r/etc/conf.d/syslog")" = 'SYSLOGD_OPTS="-t"' ]
	grep -qx 'rc-service syslog restart' "$TMP/calls"
	grep -q "^chgrp wheel $r/var/log/messages" "$TMP/calls"
	[ ! -e "$r/etc/init.d/sermon-agent" ] && [ ! -e "$r/etc/init.d/sermon-helper" ]
	[ -e "$r/etc/init.d/syslog" ]
	[ -z "$(remaining | grep -v '^etc/init.d/syslog$')" ]
}

@test "--uninstall --yes removes the packages and the repository of --repo" {
	for how in apt dnf apk; do
		rm -rf "$SERMON_INSTALL_ROOT" "$TMP/calls"
		mkdir -p "$SERMON_INSTALL_ROOT/etc"
		uninstall_host systemd "$how"
		r=$SERMON_INSTALL_ROOT
		mkdir -p "$r/etc/apt/sources.list.d" "$r/etc/apt/preferences.d" "$r/etc/yum.repos.d" "$r/etc/apk/keys"
		touch "$r/etc/apt/sources.list.d/sermon.sources" "$r/etc/apt/preferences.d/sermon" \
			"$r/etc/yum.repos.d/sermon.repo" "$r/etc/apk/keys/sermon-0123456789abcdef.rsa.pub" \
			"$r/etc/apk/keys/alpine-devel.rsa.pub" "$r/etc/apt/sources.list.d/debian.sources"
		# Another server's SerMon repository is not ours: only the line of agent.toml's server goes.
		printf 'https://dl-cdn.alpinelinux.org/alpine/v3.22/main\nhttps://sermon.example.com/repo/apk\nhttps://other.example.org/repo/apk\n' >"$r/etc/apk/repositories"
		YES=1 PATH="$TMP/fake:$PATH" run uninstall
		[ "$status" -eq 0 ] || { echo "$how: $output"; return 1; }
		case $how in
		apt) grep -q '^apt-get purge -y -qq sermon-agent sermon-helper$' "$TMP/calls" ;;
		dnf) grep -q '^dnf remove -y -q sermon-agent sermon-helper$' "$TMP/calls" ;;
		apk) grep -q '^apk del -q sermon-agent sermon-helper$' "$TMP/calls" ;;
		esac
		[ ! -e "$r/etc/apt/sources.list.d/sermon.sources" ] && [ ! -e "$r/etc/apt/preferences.d/sermon" ]
		[ ! -e "$r/etc/yum.repos.d/sermon.repo" ] && [ ! -e "$r/etc/apk/keys/sermon-0123456789abcdef.rsa.pub" ]
		# Other sources and keys of the host stay.
		[ -e "$r/etc/apk/keys/alpine-devel.rsa.pub" ] && [ -e "$r/etc/apt/sources.list.d/debian.sources" ]
		[ "$(cat "$r/etc/apk/repositories")" = "$(printf 'https://dl-cdn.alpinelinux.org/alpine/v3.22/main\nhttps://other.example.org/repo/apk')" ]
		[ ! -e "$r/etc/sermon" ] && [ ! -e "$r/var/lib/sermon-agent" ] && [ ! -e "$r/var/lib/sermon-helper" ]
		grep -qx 'userdel sermon' "$TMP/calls"
	done
}

# A person's account named sermon would lose its files: only the system account goes (as install.sh
# refuses to take such an account, check_system_user).
@test "--uninstall keeps a user sermon that is no system account" {
	uninstall_host systemd script
	SERMON_UID=1000 SERMON_SHELL=/bin/bash YES=1 PATH="$TMP/fake:$PATH" run uninstall
	[ "$status" -eq 0 ]
	[[ "$output" == *"keeping the user sermon"* ]]
	! grep -q 'userdel\|deluser' "$TMP/calls"
}

@test "--uninstall on a host without the agent has nothing to do" {
	mkdir -p "$TMP/fake" "$SERMON_INSTALL_ROOT/run/systemd/system"
	for tool in dpkg-query rpm apk getent; do
		printf '#!/bin/sh\nexit 1\n' >"$TMP/fake/$tool" && chmod 0755 "$TMP/fake/$tool"
	done
	PATH="$TMP/fake:$PATH" run uninstall
	[ "$status" -eq 0 ]
	[[ "$output" == *"no SerMon agent found"* ]]
}
