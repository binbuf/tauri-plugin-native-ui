// SPDX-License-Identifier: MIT OR Apache-2.0
//
// Polyglot version sync. Changesets bumps the proxy package.json at
// crates/tauri-plugin-native-ui/package.json (because the crate is part of
// the linked @native-ui/* group). This script mirrors that version into
// Cargo.toml so the npm publish (`@native-ui/*`) and the cargo publish
// (`tauri-plugin-native-ui`) ship the same version atomically.
//
// We do an in-place regex rewrite of the first `version = "..."` line under
// `[package]` rather than parse/stringify the whole TOML — Cargo.toml is
// heavily commented and round-tripping through a TOML library would strip
// the comments and reorder keys.
//
// See docs/design/13-distribution.md#polyglot-version-sync.

import fs from "node:fs";

const proxyPath = "crates/tauri-plugin-native-ui/package.json";
const cargoPath = "crates/tauri-plugin-native-ui/Cargo.toml";

const proxy = JSON.parse(fs.readFileSync(proxyPath, "utf-8")) as {
  version: string;
};
const cargoSrc = fs.readFileSync(cargoPath, "utf-8");

// Match the first `version = "..."` line that follows `[package]` and
// precedes any other `[section]` header.
const versionLineRe = /(\[package\][^\[]*?\nversion\s*=\s*")([^"]+)(")/s;
const match = cargoSrc.match(versionLineRe);
if (!match) {
  console.error(`Could not locate [package].version in ${cargoPath}`);
  process.exit(1);
}

const current = match[2];
if (current === proxy.version) {
  console.log(`Cargo.toml already at ${proxy.version}`);
  process.exit(0);
}

const updated = cargoSrc.replace(versionLineRe, `$1${proxy.version}$3`);
fs.writeFileSync(cargoPath, updated);
console.log(`Synced Cargo.toml ${current} -> ${proxy.version}`);
