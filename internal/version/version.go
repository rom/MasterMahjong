// Package version holds the build version, set by the linker:
//
//	go build -ldflags "-X github.com/rom/mastermahjong/internal/version.Version=1.2.3"
package version

// Version of the build.
var Version = "dev"
