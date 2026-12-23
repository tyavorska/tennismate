# Working with AI in this repo

How Claude Code is set up here, and what it got wrong while building the
[landing page experiment](./experiments/landing-hero.md).

## The setup

| Part                  | What is there                                                                                                       | Why                                                           |
| --------------------- | ------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| `.claude/CLAUDE.md`   | Stack decisions and the rules that always apply, such as city isolation in SQL                                      | Short, because it is read in every session                    |
| `.claude/rules/`      | 11 files for areas such as backend, accessibility and time. Each loads only when matching files are touched         | Detail without filling the context                            |
| `.claude/skills/`     | Procedures for rarer work: error handling, tests, Figma to code, prototype to Figma, chat, code review, experiments | Loaded by task, not by file                                   |
| `.claude/agents/`     | `code-reviewer` and `security-auditor`. Both are read-only                                                          | A review from a fresh context that cannot "fix" what it finds |
| `.claude/hooks/`      | Block commits on `main`, block edits to merged migrations, format each edited file                                  | Rules that must hold are code, not text                       |
| `.mcp.json`           | Figma (designs and variables) and GitHub (issues and pull requests)                                                 | The agent reads the source instead of a pasted copy           |
| ESLint                | Import layers, no `any`, no type assertions, no `server/` import in client code                                     | The same limits for people and for agents                     |
| `npm run eval:review` | 5 cases for the review skill, including a planted city data leak. Each runs 3 times by default                      | A change to the prompt is tested like a change to code        |

## What had to be caught

The first version of this project looked finished several times before it was right.

| What looked right at first                                                | How it was caught                                                                    | What changed                                          |
| ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ | ----------------------------------------------------- |
| A plan for "edge middleware"                                              | The docs of the installed Next.js version: `middleware.ts` is deprecated, Node only  | Built on `proxy.ts`, and not described as edge        |
| "Hide until ready" with a CLS of 0, which looked perfect                  | The number did not fit the timings, so every frame was logged                        | The case study reports a flash that CLS does not show |
| A "variant applied" mark set after the paint                              | The same check                                                                       | The mark moved to the moment the DOM changes          |
| A preview link that ignored `?hero=` when an old session cookie was there | Opening the page in a real browser. The curl checks had passed                       | Fixed, with a test                                    |
| "The server version costs nothing", measured against its own build        | A second AI reviewer asked what the real page ships. Then a build of the old version | Three speed problems found and fixed                  |
| A consent banner added after the page loads                               | Measuring with the banner on, as visitors get it                                     | The server renders it. Phone LCP: 5.4 s → 2.0 s       |
| A test cookie that would have made the privacy policy untrue              | Reading the policy before writing the code                                           | The experiment is off by default, with a checklist    |

## Where it helps, and where it does not

- **Good at:** work with a clear check, such as tests, types, a known API or a second version of
  something that exists.
- **Weak at:** noticing that a good number is wrong. Raw data and a look at the real page are not
  optional.
- **Not its call:** what to test, what the privacy policy promises, and whether to ship.

## Habits that paid off

- Read the docs of the installed version, not the model's memory of an older one.
- Ask for a review of the evidence, not only of the code. All tests were green while the main claim was
  wrong.
- Give each session its own git worktree. Two sessions in one folder mix their changes.
- Ask for the failure path: service down, consent refused, cookie malformed.
