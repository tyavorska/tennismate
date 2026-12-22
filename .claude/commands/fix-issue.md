---
description: Fix a GitHub issue end to end, from a failing test to a commit on its own branch
argument-hint: '<issue number>'
---

Fix GitHub issue #$ARGUMENTS.

1. **Read it.** Run `gh issue view $ARGUMENTS --comments`. Restate the bug or request in one or two
   sentences. If it is unclear or too big for one change, stop and say what is missing.
2. **Branch.** From an up-to-date `main`, create `fix/<number>-<short-slug>` (or `feat/…` for a
   feature).
3. **Find the code.** Locate the slice(s) involved. Read `.claude/rules/` files whose `paths` match
   what you will touch.
4. **Reproduce.** Write a failing test first, next to the code, following the `testing-patterns`
   skill. Run it and show that it fails for the reason in the issue.
5. **Fix.** Make the smallest change that passes the test. Keep city isolation, Zod boundaries and
   the `server/` boundary from `.claude/CLAUDE.md`. Schema changes go in a new migration.
6. **Check.** Run `npm run lint`, `npm run typecheck`, `npm run format:check` and `npm test`. All
   must pass.
7. **Commit.** One Conventional Commit, such as `fix: keep the court when an invite fails (#123)`,
   with `Closes #$ARGUMENTS` in the body. Do not add a `Co-Authored-By` trailer. Do not push or open
   a PR unless I ask.
8. **Report** the cause, the fix, the test, and anything you noticed but left alone.
