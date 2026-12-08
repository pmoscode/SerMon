# Builds apk repositories: of the agent packages (scripts/build-repos.sh, M4-20) and of the E2E
# environment (deploy/e2e/repos, M4-08): apk index and abuild-sign.
FROM alpine:3.25@sha256:69447917796609cfd4bc55d0e4989e311549510ca3c5ee4eb768e25dce5f78bc
RUN apk add --no-cache -q abuild
