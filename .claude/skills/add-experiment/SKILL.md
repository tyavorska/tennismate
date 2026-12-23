---
name: add-experiment
description: Add, change, measure or stop an A/B test in Let. Use when the user wants to test a variant of a page, add a feature flag, change the landing hero test, touch `src/proxy.ts` assignment, `server/experiments`, GA4 events or the consent banner, asks about flicker, sample size, SRM or peeking, or wants to read or end an experiment.
---

# A/B tests

How it works and the go-live checklist: `docs/experiments/README.md`. The worked example is the
landing hero (`entities/landing-hero`, `server/experiments`, `features/track-hero-experiment`).

## Before writing code

Ask for whatever is missing. Do not invent a number.

1. The hypothesis, one primary metric and the guardrails.
2. Today's rate and the smallest lift worth finding. Run `npm run experiment:plan`, or
   `sampleSizePerArm` in `scripts/experiments/stats.ts`. If the traffic cannot reach that size in
   about four weeks, say so and suggest a bigger change.

## Building it

- **Choose the variant on the server, before the render.** Never swap content in the browser. The case
  study shows what it costs.
- **Assign with `evalFeature` and the visitor id.** Do not write another hash or another cookie.
- **Pass the variant in a request header the proxy always overwrites**, and parse it with Zod. Anything
  unknown falls back to the control, outside the experiment.
- **Fail to the control.** When the flags or the CMS do not load, the page still renders and nobody is
  enrolled.
- **Count the view in the browser**, once per page load, only for `enrolled`. Never in the proxy, which
  also sees prefetches and bots.
- **Events:** `experiment_viewed` with `experiment_id` and `variation_id`, then the conversion after the
  server has confirmed it. No email, user id or visitor id.
- **Nothing is sent before consent.** Use `trackEvent` from `@/shared/lib`, never `gtag` directly.
- A variant may not invent players, numbers or features (`docs/roadmap.md`).

## Tests to write

Copy from `src/proxy.test.ts`, `server/experiments/assignHero.test.ts` and
`features/track-hero-experiment/ui/HeroExposure.test.tsx`:

- the same visitor always gets the same variant, and the split is about even
- the cookie is set once, and not for previews, logged-in players or a stopped test
- missing flags, an unknown value and a malformed header all show the control
- one exposure per view, and the conversion on success only

## Measuring

Follow "Run it locally" in `docs/experiments/README.md`.

- **Compare with a build from before the change**, never with the control of the same build. The control
  carries everything the experiment added.
- **Measure what visitors get**: the real cookie path, not a preview link, with the consent banner on.
- **Check what the page ships.** The browser flag SDK belongs only to `views/hero-lab`. Count the
  blocking stylesheets too: a new one delays the first paint (`widgets/landing-sections/index.ts`).
- **Look at the raw samples and at the page.** CLS can be 0 while the page flashes.

## Reading and stopping

1. Read only on the planned date.
2. Check `srmPValue` first. Below 0.001, stop and look for the cause.
3. Report the lift with its interval, and the guardrails. "No difference found" is a result.
4. Remove the losing version, the flag and the tracking in one change.

Never present simulated or lab numbers as results from visitors.
