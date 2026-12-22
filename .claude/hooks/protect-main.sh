#!/usr/bin/env bash
# PreToolUse (Bash): refuse `git commit` and `git push` while main is checked out.
# Exit 2 blocks the call and shows the message to Claude.
set -u
command -v jq >/dev/null 2>&1 || exit 0

cmd=$(jq -r '.tool_input.command // empty')
echo "$cmd" | grep -Eq '(^|[;&|[:space:]])git([[:space:]]+-[^[:space:]]+)*[[:space:]]+(commit|push)([[:space:]]|$)' || exit 0

branch=$(git -C "$CLAUDE_PROJECT_DIR" branch --show-current 2>/dev/null)
if [ "$branch" = "main" ]; then
  echo "Blocked: you are on main. Create a feature branch (git switch -c <type>/<name>) and commit there." >&2
  exit 2
fi
if echo "$cmd" | grep -Eq 'git[[:space:]].*push.*[[:space:]](origin[[:space:]]+)?(HEAD:)?main([[:space:]]|$)'; then
  echo "Blocked: never push to main directly. Push the feature branch and open a pull request." >&2
  exit 2
fi
exit 0
