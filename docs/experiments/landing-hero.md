# Case study: an A/B test that costs the page nothing

Built and measured in the lab. It has not run on real visitors, so there is **no conversion result**.

## Hypothesis

"Let's play." does not say what the product does. Leading with the outcome ("Find a partner at your
level") and three short answers above the form will raise completed sign-ups per visitor.
**Guardrails:** LCP, CLS and sign-up errors. The new hero also pushes the form about 100px down on a
phone, which could cancel the gain.

## Choosing the variant on the server

`src/proxy.ts` hashes a random visitor id into a variant with GrowthBook, and the page renders once with
that variant. I built the two usual client-side versions with the same copy and flag SDK, and compared
all three with the page from before the test. Medians of 7 loads:

|                             | Phone LCP    | Phone CLS | Desktop LCP | What the visitor sees on the phone  |
| --------------------------- | ------------ | --------- | ----------- | ----------------------------------- |
| Before the experiment       | 1,660 ms     | 0         | 220 ms      | The original                        |
| **Chosen on the server**    | **1,672 ms** | **0**     | **232 ms**  | The variant from the first paint    |
| Client-side, swap           | 1,668 ms     | **0.095** | 220 ms      | The original for 3.9 s, then a jump |
| Client-side, hide until set | **5,580 ms** | 0         | 732 ms      | Nothing for 5.6 s                   |

Swapping spends almost the whole CLS budget (0.1). Hiding turns a good LCP into a poor one. The server
version stays within the noise.

**The metrics can miss the worst case.** In a slower build the 4-second safety timeout ran out first: a
blank page, then the original for 0.2 s, then the variant. Chrome reported no layout shift for it.

**My first "no cost" result was wrong.** I had compared two versions of my own build. Against the real
old page I found three problems: the test SDK shipped to every visitor, an extra stylesheet delayed the
first paint by 0.35 s, and the consent banner arrived late and pushed the variant's phone LCP to 5.4 s.
All three are fixed.

**It is not edge bucketing.** Next.js 16 runs `proxy.ts` on Node, and this app is one server. Behind a
CDN I would make each variant a static page, choose it in an edge function and cache per variant.

## Keeping the result honest

- **Sample size:** finding 5% → 6% needs **8,158 visitors per side** (α 5%, power 80%). The 5% is a
  placeholder until there is a real rate.
- **Peeking:** read once, on the planned date. In 4,000 _simulated_ tests with no real difference, one
  reading gave 5.0% false wins. Checking daily and stopping at p < 0.05 gave **23.4%**.
- **Sample ratio mismatch:** check the 50/50 split first, with a chi-square test. At p < 0.001 the result
  is thrown away. To prevent one, the browser counts views, because the proxy also sees bots and
  prefetches. If the flags do not load, nobody is enrolled.
- **Known risk:** only visitors who accept analytics are counted, and the banner is on the tested page.

Lab setup: one laptop, Chrome, slow 4G with a 4× slower CPU for the phone, no HTTPS. The client-side
versions ask for flags after React starts, as the React SDK does. A script in the `<head>` would be
sooner. [Raw data](./landing-hero-vitals.json) · [How to repeat it](./README.md)
