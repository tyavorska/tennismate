#!/usr/bin/env bash
# PostToolUse (Edit|Write): format the file Claude just changed with the repo's Prettier.
# Quietly does nothing when jq or Prettier is missing, so it never blocks a teammate.
set -u
command -v jq >/dev/null 2>&1 || exit 0
prettier="$CLAUDE_PROJECT_DIR/node_modules/.bin/prettier"
[ -x "$prettier" ] || exit 0

file=$(jq -r '.tool_input.file_path // empty')
[ -n "$file" ] && [ -f "$file" ] || exit 0

case "$file" in
  "$CLAUDE_PROJECT_DIR"/*) ;;
  *) exit 0 ;;
esac

cd "$CLAUDE_PROJECT_DIR" && "$prettier" --write --ignore-unknown --log-level silent "$file" || true
exit 0
