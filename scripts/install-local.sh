#!/usr/bin/env bash
# Build this checkout and install it to /Applications (macOS, ~1-3 min).
# User data lives in ~/Library/Application Support/<identifier> and is not touched.
set -euo pipefail
cd "$(dirname "$0")/.."

PRODUCT="$(node -p 'require("./src-tauri/tauri.conf.json").productName')"
BIN="$(node -p 'require("./package.json").name')"
VERSION="$(node scripts/version.mjs)"
APP="$PRODUCT.app"

echo "▸ Building $PRODUCT $VERSION (fast local profile, no updater signing)…"
pnpm tauri build --bundles app --config "{\"version\":\"$VERSION\"}" -- --profile local

TARGET_DIR="$(cargo metadata --format-version 1 --no-deps --manifest-path src-tauri/Cargo.toml \
  | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>console.log(JSON.parse(s).target_directory))')"
BUILT="$TARGET_DIR/local/bundle/macos/$APP"

echo "▸ Installing to /Applications…"
pkill -x "$BIN" 2>/dev/null && sleep 1 || true
rm -rf "/Applications/$APP"
ditto "$BUILT" "/Applications/$APP"
open "/Applications/$APP"
echo "✓ $PRODUCT $VERSION installed and running."
