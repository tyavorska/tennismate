# Experiments

How the landing page test works, how to run it locally, and what to do before turning it on. The
results so far are in [landing-hero.md](./landing-hero.md).

## How a visit works

1. `src/proxy.ts` reads the `visitor` cookie, or makes a random id.
2. `server/experiments` hashes the id into a variant with GrowthBook's SDK. The cookie is set only if
   the visitor is enrolled.
3. The proxy puts the variant in a request header, and the page renders that version. Its copy comes
   from `server/landing-content` (Sanity, or the code).
4. In the browser, `HeroExposure` sends `experiment_viewed`. A new account sends `sign_up` with the same
   `experiment_id` and `variation_id`.

`/?hero=control` and `/?hero=treatment` show a version without counting the visit.

## Run it locally

```bash
# 1. The page from before the experiment, in a folder of its own, on port 3101
git worktree add --detach ../let-before c5540ed
cd ../let-before && npm ci && npm run build && npx next start -p 3101

# 2. This version, on port 3100. The made-up id shows the consent banner, as real visitors will see it
NEXT_PUBLIC_GA_ID=G-LABTEST01 npm run build
npm run experiment:lab

# 3. With both running (needs Google Chrome, takes about a minute, writes landing-hero-vitals.json)
npm run experiment:measure

# Sample sizes and the peeking simulation, no server needed
npm run experiment:plan
```

Always compare with the old build, not with the control of the new one. Both sides of the new build
carry whatever the experiment added.

## Connect the accounts

Each one is optional and independent. Until it is connected, the app uses what is in the code.

| Service    | What to do                                                                                                                                                                                                  | Set                                                              |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| GrowthBook | Create an SDK connection and a string feature `landing-hero` with the values `control` and `treatment`. Add an experiment rule on the `id` attribute.                                                       | `GROWTHBOOK_CLIENT_KEY`                                          |
| GA4        | Create a web stream and link it to BigQuery, because GrowthBook reads GA4 only from there. Register `experiment_id` and `variation_id` as event-scoped custom dimensions and mark `sign_up` as a key event. | `NEXT_PUBLIC_GA_ID` (build time; the `GA_ID` variable in GitHub) |
| Sanity     | Create a project with a public `production` dataset. In `studio/`: `npm install`, copy `.env.example` to `.env`, `npx sanity login`, `npm run seed` (publishes both heroes), `npm run dev`.                 | `SANITY_PROJECT_ID`                                              |

On the server, put the values in `~/let/.env`.

## Before turning it on for real visitors

- [ ] **Update the privacy policy.** It says there are no analytics cookies, which stops being true.
      Name the `visitor` cookie (a random id, 90 days, never linked to an account) and Google Analytics.
- [ ] **Decide whether the `visitor` cookie needs consent.** It is set before the banner is answered.
      EU countries treat test cookies differently, so this is a legal question.
- [ ] In GA4, turn off "Page changes based on browser history events". Otherwise pages opened after
      signing up in the same tab are also recorded.
- [ ] Write down the sign-up rate, the smallest lift worth finding and the end date.
- [ ] Set `EXPERIMENTS_ENABLED=true`, and leave `EXPERIMENT_LAB` off.

While it runs, do not change the weights, the seed or the copy. Visitors would switch sides or see a
third version. To stop, turn the feature off in GrowthBook.

## WordPress version

`wordpress/let-landing` is the same landing page as a Timber and Twig theme. The hero is edited under
Appearance → Customize, and the cards are a `Features` post type.

```bash
wordpress/setup.sh   # http://localhost:8090, needs podman and podman-compose (or CONTAINER_CLI=docker)
```

The first run prints the admin password once. To get a new one, run this in `wordpress/`:

```bash
podman-compose run --rm cli wp user reset-password admin --skip-email --show-password
```
