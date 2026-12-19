//go:build linux && !amd64 && !arm64

package sandbox

func applySeccomp() error { return errSeccompArch }
