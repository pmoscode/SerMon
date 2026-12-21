# Builds apk repositories: of the agent packages (scripts/build-repos.sh, M4-20) and of the E2E
# environment (deploy/e2e/repos, M4-08): apk index and abuild-sign.
FROM alpine:3.25@sha256:deacde40308b959536d03736c06b3d40e090189155a25fe244ec5c606cf9dc2e
RUN apk add --no-cache -q abuild
