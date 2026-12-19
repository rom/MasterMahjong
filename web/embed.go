// Package web embeds the browser client of Master Mahjong.
//
// The client is plain ES modules: no bundler and no build step. The files
// in this directory are exactly what the browser loads.
package web

import "embed"

// Files is the client, served at "/".
//
//go:embed index.html manifest.webmanifest css js fonts img vendor
var Files embed.FS
