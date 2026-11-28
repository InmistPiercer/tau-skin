#!/bin/sh
# Launch via Tau first, then Dashboard, then the bundled launcher's direct path.
set -eu
tau="$HOME/Applications/Antigravity (Tau).app"
dashboard="$HOME/Applications/Antigravity (Dashboard).app"
bundled="$(cd "$(dirname "$0")" && pwd)/Antigravity (Tau).app"
if [ -n "${TAU_SKIN_LAUNCHER:-}" ]; then
  exec /usr/bin/open "$TAU_SKIN_LAUNCHER" "$@"
fi
if [ -n "${TAU_SKIN_APP:-}${TAU_SKIN_PROFILE:-}" ]; then
  exec "$bundled/Contents/MacOS/launcher" "$@"
fi
if [ -d "$tau" ]; then exec /usr/bin/open "$tau" "$@"; fi
if [ -d "$dashboard" ]; then exec /usr/bin/open "$dashboard" "$@"; fi
exec "$bundled/Contents/MacOS/launcher" "$@"
