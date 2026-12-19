# Master Mahjong container image: a static binary on an empty base image.
#   docker build -t mastermahjong .
#   docker run -d -p 8080:8080 -v mm-data:/data --read-only --cap-drop ALL \
#     --security-opt no-new-privileges mastermahjong
# There is no shell or curl in the image, so no HEALTHCHECK is defined here;
# use your orchestrator's HTTP probe on /healthz instead.
FROM golang:1.24-alpine AS build
WORKDIR /src
COPY go.mod go.sum ./
RUN go mod download
COPY . .
ARG VERSION=dev
RUN CGO_ENABLED=0 go build -trimpath \
      -ldflags "-s -w -X github.com/rom/mastermahjong/internal/version.Version=${VERSION}" \
      -o /out/mastermahjong ./cmd/mastermahjong && \
    mkdir -p /out/data

FROM scratch
COPY --from=build /etc/ssl/certs/ca-certificates.crt /etc/ssl/certs/
COPY --from=build /out/mastermahjong /mastermahjong
COPY --from=build --chown=65532:65532 /out/data /data
USER 65532:65532
EXPOSE 8080
VOLUME ["/data"]
ENV MM_DATA_DIR=/data MM_LISTEN=0.0.0.0 MM_PORT=8080 MM_LOG_FORMAT=json
ENTRYPOINT ["/mastermahjong"]
