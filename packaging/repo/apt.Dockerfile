# Builds apt repositories: of the agent packages (scripts/build-repos.sh, M4-20) and of the E2E
# environment (deploy/e2e/repos, M4-08): apt-ftparchive and gpg.
FROM debian:13@sha256:3cda3ca472ce45507a5109c6a3907093e24d9ae67d55954c9a07a45665dafba2
RUN apt-get update -qq && DEBIAN_FRONTEND=noninteractive apt-get install -y -qq --no-install-recommends apt-utils gnupg >/dev/null && rm -rf /var/lib/apt/lists/*
