# Slack's incoming webhooks for the E2E demo (M2-27): a few lines of Go without dependencies,
# built with the toolchain of the server image.
FROM golang:1.27.5-trixie@sha256:523e75d7317f946a01ec5c2be132f9b54a7440a23c82cc1c05410652921e8001 AS build
WORKDIR /src
COPY slack-mock/ ./
RUN CGO_ENABLED=0 go build -trimpath -o /slack-mock .

FROM gcr.io/distroless/static-debian13:nonroot@sha256:aafe993665bf6200db38a02c11a9351e782a84b6a45e7f33b6695638c88e3931
COPY --from=build /slack-mock /slack-mock
ENTRYPOINT ["/slack-mock"]
