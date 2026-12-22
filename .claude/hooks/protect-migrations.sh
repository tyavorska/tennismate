#!/usr/bin/env bash
# PreToolUse (Edit|Write): a migration that is already on main stays as it is.
# Rule: .claude/rules/migrations.md ("Never edit a migration that has been merged").
set -u
command -v jq >/dev/null 2>&1 || exit 0

file=$(jq -r '.tool_input.file_path // empty')
case "$file" in
  */src/server/db/migrations/[0-9][0-9][0-9]_*.ts) ;;
  *) exit 0 ;;
esac

rel=${file#"$CLAUDE_PROJECT_DIR"/}
if git -C "$CLAUDE_PROJECT_DIR" cat-file -e "main:$rel" 2>/dev/null; then
  echo "Blocked: $rel is merged into main and must not change. Add the next numbered migration and list it in migrations/index.ts." >&2
  exit 2
fi
exit 0
