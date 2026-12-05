# Slack's incoming webhooks for the E2E demo (M2-27): a few lines of Go without dependencies,
# built with the toolchain of the server image.
FROM golang:1.27.4-trixie@sha256:0265811751813d84b20ece57dc7af6c2f9832595c5e8dc3d138f05aca9f9bf28 AS build
WORKDIR /src
COPY slack-mock/ ./
RUN CGO_ENABLED=0 go build -trimpath -o /slack-mock .

FROM gcr.io/distroless/static-debian13:nonroot@sha256:aafe993665bf6200db38a02c11a9351e782a84b6a45e7f33b6695638c88e3931
COPY --from=build /slack-mock /slack-mock
ENTRYPOINT ["/slack-mock"]
