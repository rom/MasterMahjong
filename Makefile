# Master Mahjong
#   make build       static binary in bin/mastermahjong (client embedded)
#   make run         run from source, serving web/ from disk (port 8080)
#   make test        go vet + tests (sandbox tests need CGO_ENABLED=0)
#   make release     static binaries for linux/amd64 and linux/arm64 in dist/
#   make install     install as a hardened systemd service (sudo)
#   make certs       self-signed certificate in ./tls
#   make screenshots regenerate the README pictures (needs Playwright)
#   make docker      container image mastermahjong:$(VERSION)

BINARY  := mastermahjong
VERSION ?= $(shell git describe --tags --always --dirty 2>/dev/null || echo dev)
LDFLAGS := -s -w -X github.com/rom/mastermahjong/internal/version.Version=$(VERSION)
GOFLAGS := -trimpath
export CGO_ENABLED := 0

PORT ?= 8080
ARGS ?=

.PHONY: all build run test vet fmt release install uninstall certs screenshots docker clean check-config

all: test build

build:
	go build $(GOFLAGS) -ldflags '$(LDFLAGS)' -o bin/$(BINARY) ./cmd/mastermahjong

run:
	go run ./cmd/mastermahjong -static-dir web -port $(PORT) -data-dir data -sandbox=false $(ARGS)

vet:
	go vet ./...

fmt:
	gofmt -s -w cmd internal web/embed.go

test: vet
	go test -count=1 ./...
	@if command -v node >/dev/null; then \
	  node --test web/js/solitaire/test/*.test.mjs web/js/i18n/test/*.test.mjs web/js/table/test/*.test.mjs; \
	else echo 'node not found: skipping client tests'; fi

check-config: build
	bin/$(BINARY) -config configs/mastermahjong.json -data-dir data -check-config

release:
	@mkdir -p dist
	for arch in amd64 arm64; do \
	  GOOS=linux GOARCH=$$arch go build $(GOFLAGS) -ldflags '$(LDFLAGS)' -o dist/$(BINARY)-$(VERSION)-linux-$$arch ./cmd/mastermahjong || exit 1; \
	done
	cd dist && sha256sum $(BINARY)-$(VERSION)-* > SHA256SUMS

install: build
	sudo scripts/install.sh -b bin/$(BINARY) -p $(PORT)

uninstall:
	sudo scripts/uninstall.sh

certs:
	scripts/gen-selfsigned.sh -o tls

screenshots: build
	scripts/screenshots.sh

docker:
	docker build --build-arg VERSION=$(VERSION) -t $(BINARY):$(VERSION) .

clean:
	rm -rf bin dist
