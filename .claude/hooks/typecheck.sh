#!/bin/bash
# Stop hook: run typecheck. On failure exit 2 once so Claude sees the errors;
# if Claude is already continuing because of this hook (stop_hook_active),
# exit 0 to avoid an endless loop.
active=$(jq -r '.stop_hook_active // false' 2>/dev/null)
cd "${CLAUDE_PROJECT_DIR:-.}" 2>/dev/null || exit 0
out=$(pnpm typecheck 2>&1)
if [ $? -ne 0 ]; then
  [ "$active" = "true" ] && exit 0
  echo "$out" | tail -40 >&2
  exit 2
fi
exit 0
