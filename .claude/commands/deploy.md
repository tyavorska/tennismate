---
description: Start a production deploy of main through the deploy.yml workflow
disable-model-invocation: true
allowed-tools: Bash(git status *) Bash(git fetch *) Bash(git rev-parse *) Bash(git log *) Bash(gh run list *) Bash(gh run watch *) Bash(gh workflow run *)
---

Deploy `main` to production. How the pipeline works is in `docs/deploy.md`; read it first.

`deploy.yml` runs only on `workflow_dispatch` and calls `ci.yml` before it builds the image. The
`production` environment needs a reviewer's approval in GitHub.

1. Run `git fetch origin main`. Show the commits on `origin/main` since the last successful deploy
   (`gh run list --workflow deploy.yml --status success --limit 1`).
2. Check the latest CI run on `main` (`gh run list --workflow ci.yml --branch main --limit 1`). If
   it is not green, stop and say why.
3. Check whether this deploy adds a migration (`src/server/db/migrations/`). If it does, say so: the
   SQLite file in the `app-data` volume should be copied on the server first.
4. Summarize what will ship and **ask me to confirm**. Do not continue without a clear yes.
5. Run `gh workflow run deploy.yml --ref main`, then follow it with `gh run watch`. Remind me to
   approve the `production` deployment in the Actions tab.
6. Report the result and the `/api/health` check from the workflow log.

Extra notes: $ARGUMENTS
