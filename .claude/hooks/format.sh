#!/bin/bash
# PostToolUse (Edit|Write): format the touched file. Never fails the session.
f=$(jq -r '.tool_input.file_path // empty' 2>/dev/null)
[ -z "$f" ] && exit 0
root="${CLAUDE_PROJECT_DIR:-$(pwd)}"
cd "$root" 2>/dev/null || exit 0
case "$f" in /*) abs="$f" ;; *) abs="$root/$f" ;; esac
# only files inside the project
case "$abs" in "$root"/*) ;; *) exit 0 ;; esac
[ -f "$abs" ] || exit 0
echo "$abs" | grep -Eq '\.(ts|tsx|js|mjs|json|css|md)$' || exit 0
pnpm exec prettier --write --ignore-unknown "$abs" >/dev/null 2>&1
if echo "$abs" | grep -Eq '\.(ts|tsx|js|mjs)$'; then
  pnpm exec eslint --fix --no-warn-ignored "$abs" >/dev/null 2>&1
fi
exit 0
