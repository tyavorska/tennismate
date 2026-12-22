---
description: Review the uncommitted changes against CLAUDE.md and .claude/rules, without changing anything
argument-hint: '[focus, e.g. "city isolation" or a path]'
---

Use the `code-reviewer` agent to review the uncommitted changes in this repo. Pass it this focus
when one is given: $ARGUMENTS

When the diff touches Route Handlers, SQL, auth, sockets, or anything that returns another player's
data, also run the `security-auditor` agent on the same changes, in parallel.

Relay both reports as they come back: findings first, ordered by severity, each with its
`file:line`. Do not fix anything unless I ask.
