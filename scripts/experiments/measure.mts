// Loads each version of the landing page in Chrome and records its Core Web Vitals.
// docs/experiments/README.md says how to start the two servers it needs.

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { availableParallelism, loadavg } from 'node:os';
import { dirname } from 'node:path';
import { parseArgs } from 'node:util';
import puppeteer, { type Browser } from 'puppeteer-core';
import { z } from 'zod';

const { values: options } = parseArgs({
  options: {
    /** This version, started with `npm run experiment:lab`. */
    url: { type: 'string', default: 'http://localhost:3100' },
    /** The version from before the experiment. */
    before: { type: 'string', default: 'http://localhost:3101' },
    runs: { type: 'string', default: '7' },
    /** Chrome processes at once. Keep it well under the number of CPU cores. */
    lanes: { type: 'string', default: '5' },
    out: { type: 'string', default: 'docs/experiments/landing-hero-vitals.json' },
  },
});
const count = z.coerce.number().int().positive();
const runs = count.parse(options.runs);
const lanes = count.parse(options.lanes);

const versions = [
  { id: 'before', label: 'Before the experiment', url: options.before },
  { id: 'server', label: 'Variant chosen on the server', url: options.url },
  { id: 'client-swap', label: 'Client-side, swap when ready', url: `${options.url}/lab/swap` },
  { id: 'client-hide', label: 'Client-side, hide until ready', url: `${options.url}/lab/hide` },
] as const;

// An id that hashes to the treatment, so the server version takes the same path as a real visitor.
const treatmentVisitorId = '6f1b1c1e-6a52-4a53-9d2b-0d7a3f3c1a11';

async function headlineOf(path: string, headers: Record<string, string> = {}): Promise<string> {
  const html = await (await fetch(new URL(path, options.url), { headers })).text();
  return /<h1[\s\S]*?<\/h1>/.exec(html)?.[0].replaceAll(/<[^>]+>/g, '') ?? '';
}

const shown = await headlineOf('/', { cookie: `visitor=${treatmentVisitorId}` });
if (shown === '' || shown !== (await headlineOf('/?hero=treatment'))) {
  throw new Error('The test visitor does not get the treatment. Is the experiment on?');
}

// Lighthouse's "slow 4G" and "dense 4G" presets, applied by Chrome instead of simulated.
const profiles = {
  mobile: {
    viewport: { width: 412, height: 823, deviceScaleFactor: 1.75, isMobile: true, hasTouch: true },
    cpuSlowdown: 4,
    latencyMs: 562.5,
    downloadKbps: 1474.56,
    uploadKbps: 675,
  },
  desktop: {
    viewport: { width: 1350, height: 940 },
    cpuSlowdown: 1,
    latencyMs: 40,
    downloadKbps: 10_240,
    uploadKbps: 10_240,
  },
} as const;
type ProfileName = keyof typeof profiles;

const sampleSchema = z.object({
  ttfb: z.number(),
  fcp: z.number(),
  lcp: z.number(),
  lcpElement: z.string(),
  cls: z.number(),
  /** When the variant replaced the original. Missing when the page never showed the original. */
  variantAppliedAt: z.number().optional(),
});
type Sample = z.infer<typeof sampleSchema>;

const webVitals = readFileSync(
  createRequire(import.meta.url)
    .resolve('web-vitals')
    .replace(/web-vitals[^/]*$/, 'web-vitals.attribution.iife.js'),
  'utf8',
);

// Runs in the page before its own scripts. It keeps the latest value of each metric.
const collector = `${webVitals};
(() => {
  const vitals = (window.__vitals = {});
  const all = { reportAllChanges: true };
  webVitals.onTTFB((m) => { vitals.ttfb = m.value; }, all);
  webVitals.onFCP((m) => { vitals.fcp = m.value; }, all);
  webVitals.onCLS((m) => { vitals.cls = m.value; }, all);
  webVitals.onLCP((m) => { vitals.lcp = m.value; vitals.lcpElement = m.attribution.target ?? 'unknown'; }, all);
})();`;

const readVitals = `(() => ({
  ...window.__vitals,
  variantAppliedAt: performance.getEntriesByName('hero-variant-applied')[0]?.startTime,
}))()`;

const settleMs = 1000;
const kbps = (value: number): number => (value * 1000) / 8;

async function loadOnce(browser: Browser, url: string, profileName: ProfileName): Promise<Sample> {
  const profile = profiles[profileName];
  // A new context has no cache, so every load downloads everything, as a first visit does.
  const context = await browser.createBrowserContext();
  try {
    await context.setCookie({
      name: 'visitor',
      value: treatmentVisitorId,
      domain: 'localhost',
      path: '/',
      httpOnly: true,
    });
    const page = await context.newPage();
    await page.setViewport(profile.viewport);
    await page.evaluateOnNewDocument(collector);
    const session = await page.createCDPSession();
    await session.send('Network.enable');
    await session.send('Network.emulateNetworkConditions', {
      offline: false,
      latency: profile.latencyMs,
      downloadThroughput: kbps(profile.downloadKbps),
      uploadThroughput: kbps(profile.uploadKbps),
    });
    await session.send('Emulation.setCPUThrottlingRate', { rate: profile.cpuSlowdown });
    await page.goto(url, { waitUntil: 'networkidle0' });
    if (url.includes('/lab/')) {
      await page.waitForFunction("performance.getEntriesByName('hero-variant-applied').length > 0");
    }
    // The hidden version paints only after the variant is applied, so wait for the paint too.
    await page.waitForFunction('window.__vitals.lcp !== undefined');
    // Layout shifts and the last LCP candidate are reported a moment after the paint.
    await new Promise((resolve) => setTimeout(resolve, settleMs));
    return sampleSchema.parse(await page.evaluate(readVitals));
  } finally {
    await context.close();
  }
}

type Row = Readonly<{ profile: ProfileName; version: string; samples: readonly Sample[] }>;

type Load = (typeof versions)[number];

// Chrome can outlive close() and a failed run, so every process is ended when the script ends.
const browsers = new Set<Browser>();
process.on('exit', () => browsers.forEach((browser) => browser.process()?.kill('SIGKILL')));

/** Each lane is its own Chrome and takes the next load, so the versions are always interleaved. */
async function measureProfile(profile: ProfileName): Promise<readonly Row[]> {
  const queue: Load[] = Array.from({ length: runs }, () => versions).flat();
  const samples = new Map<string, Sample[]>(versions.map(({ id }) => [id, []]));

  async function runLane(): Promise<void> {
    const browser = await puppeteer.launch({ channel: 'chrome', headless: true });
    browsers.add(browser);
    try {
      // The first load in a new Chrome is slow for reasons that have nothing to do with the page.
      await loadOnce(browser, versions[0].url, profile);
      for (let load = queue.shift(); load !== undefined; load = queue.shift()) {
        samples.get(load.id)?.push(await loadOnce(browser, load.url, profile));
      }
    } finally {
      await browser.close();
    }
  }
  await Promise.all(Array.from({ length: lanes }, runLane));
  return versions.map(({ id }) => ({ profile, version: id, samples: samples.get(id) ?? [] }));
}

function median(values: readonly number[]): number {
  const sorted = values.toSorted((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  const upper = sorted[middle] ?? Number.NaN;
  return sorted.length % 2 === 1 ? upper : ((sorted[middle - 1] ?? Number.NaN) + upper) / 2;
}

function summary(values: readonly number[], digits: number): string {
  const [low, high] = [Math.min(...values), Math.max(...values)];
  return `${median(values).toFixed(digits)} (${low.toFixed(digits)}–${high.toFixed(digits)})`;
}

const [load = 0] = loadavg();
if (load > availableParallelism() / 2) {
  console.warn(
    `This computer is busy (load ${load.toFixed(1)}), so expect slower and wider numbers.`,
  );
}

const startedAt = performance.now();
// Warms the server, so no version pays for the first render.
for (const { url } of versions) await fetch(url);
const rows: Row[] = [];
for (const profile of ['mobile', 'desktop'] as const) rows.push(...(await measureProfile(profile)));

for (const profile of ['mobile', 'desktop'] as const) {
  console.log(`\n${profile}, ${runs} loads each: median (lowest–highest), times in ms`);
  console.table(
    rows
      .filter((row) => row.profile === profile)
      .map(({ version, samples }) => ({
        version: versions.find(({ id }) => id === version)?.label,
        FCP: summary(
          samples.map(({ fcp }) => fcp),
          0,
        ),
        LCP: summary(
          samples.map(({ lcp }) => lcp),
          0,
        ),
        CLS: summary(
          samples.map(({ cls }) => cls),
          3,
        ),
        'original on screen': samples.every(
          ({ variantAppliedAt }) => variantAppliedAt !== undefined,
        )
          ? summary(
              samples.map((s) => Math.max(0, (s.variantAppliedAt ?? 0) - s.fcp)),
              0,
            )
          : 'never',
        'LCP element': [...new Set(samples.map(({ lcpElement }) => lcpElement))].join(' | '),
      })),
  );
}

mkdirSync(dirname(options.out), { recursive: true });
writeFileSync(
  options.out,
  `${JSON.stringify({ measuredOn: new Date().toISOString().slice(0, 10), runs, profiles, rows }, null, 2)}\n`,
);
console.log(
  `\nRaw samples: ${options.out}. Took ${Math.round((performance.now() - startedAt) / 1000)} s.`,
);
// Puppeteer can leave a handle open after every browser is closed, and the script would never end.
process.exit(0);
