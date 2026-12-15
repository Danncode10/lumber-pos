#!/usr/bin/env bash
# Screenshot of the dev app's window for the staff guide (docs/guide).
#   scripts/guide/shot.sh <name>   →  docs/guide/img/raw/<name>.png (git-ignored; annotate.py makes the real picture)
# The dev app must be open (pnpm tauri dev --config '{"identifier":"com.dann.lumberpos.guide"}') with SAMPLE DATA only.
# macOS only. The first run may ask to allow Screen Recording for the terminal app.
set -euo pipefail
name="${1:?usage: shot.sh <name>}"
[[ "$name" =~ ^[a-z0-9-]+$ ]] || { echo "name: lowercase letters, digits and - only" >&2; exit 1; }
root="$(cd "$(dirname "$0")/../.." && pwd)"
out="$root/docs/guide/img/raw/$name.png"
mkdir -p "$(dirname "$out")"
# Position and size of the dev app's front window (process name of `tauri dev`: lumber-pos).
bounds="$(osascript -e 'tell application "System Events"
  set p to first process whose name is "lumber-pos"
  set frontmost of p to true
  set {x, y} to position of window 1 of p
  set {w, h} to size of window 1 of p
  return (x as text) & "," & (y as text) & "," & (w as text) & "," & (h as text)
end tell')" || { echo "Open the dev app first (lumber-pos process not found)." >&2; exit 1; }
sleep 0.4
screencapture -x -o -R "$bounds" "$out"
echo "$out"
