#!/bin/sh
# GUI-launched processes on macOS get a minimal PATH; resolve node explicitly.
for candidate in "$TAU_SKIN_NODE" "$(command -v node 2>/dev/null)" "$HOME/.local/bin/node" /opt/homebrew/bin/node /usr/local/bin/node; do
  if [ -n "$candidate" ] && [ -x "$candidate" ]; then
    exec "$candidate" "$(dirname "$0")/main.mjs" "$@"
  fi
done
echo "[tau-skin] node not found; set TAU_SKIN_NODE in sidecar.json env" >&2
exit 1
