# Builds apt repositories: of the agent packages (scripts/build-repos.sh, M4-20) and of the E2E
# environment (deploy/e2e/repos, M4-08): apt-ftparchive and gpg.
FROM debian:13@sha256:db311a288aef4e4e0a3c2c1de9a948150774c7a16ac449fc117c899faff8902c
RUN apt-get update -qq && DEBIAN_FRONTEND=noninteractive apt-get install -y -qq --no-install-recommends apt-utils gnupg >/dev/null && rm -rf /var/lib/apt/lists/*
