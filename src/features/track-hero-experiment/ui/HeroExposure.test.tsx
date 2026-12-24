import { render } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { HeroAssignment } from '@/entities/landing-hero';

const enrolled: HeroAssignment = {
  status: 'enrolled',
  variant: 'treatment',
  experimentId: 'landing-hero-outcome',
  variationId: 'treatment',
};
const ids = { experiment_id: 'landing-hero-outcome', variation_id: 'treatment' };

type Loaded = Readonly<{
  view: (assignment: HeroAssignment) => void;
  signUp: () => void;
  sent: () => readonly (readonly [string, object])[];
}>;

/** Loads the modules fresh, as a page load does: the queue and the choice live in memory. */
async function loadPage(consent?: 'granted' | 'denied'): Promise<Loaded> {
  vi.resetModules();
  vi.stubEnv('NEXT_PUBLIC_GA_ID', 'G-TEST123');
  if (consent !== undefined) localStorage.setItem('analytics-consent', consent);
  const { HeroExposure } = await import('../index');
  const { resumeAnalytics, trackEvent } = await import('@/shared/lib');
  resumeAnalytics();
  return {
    view: (assignment) => {
      const { rerender } = render(<HeroExposure assignment={assignment} />);
      rerender(<HeroExposure assignment={{ ...assignment }} />);
    },
    signUp: () => trackEvent('sign_up', { method: 'email' }),
    sent: () =>
      (window.dataLayer ?? [])
        .map((command) => Array.from(command))
        .filter(([kind]) => kind === 'event')
        .map(([, name, params]) => [name, params] as const),
  };
}

beforeEach(() => {
  localStorage.clear();
  document.head.replaceChildren();
  delete window.dataLayer;
});

describe('hero experiment events', () => {
  it('counts one exposure and puts the variant on the sign-up', async () => {
    const page = await loadPage('granted');
    page.view(enrolled);
    page.signUp();

    expect(page.sent()).toEqual([
      ['experiment_viewed', ids],
      ['sign_up', { ...ids, method: 'email' }],
    ]);
  });

  it('sends nothing for a preview, not even the sign-up', async () => {
    const page = await loadPage('granted');
    page.view({ status: 'preview', variant: 'treatment' });
    page.signUp();

    expect(page.sent()).toEqual([]);
  });

  it('counts no exposure when no experiment is running', async () => {
    const page = await loadPage('granted');
    page.view({ status: 'off', variant: 'control' });
    page.signUp();

    expect(page.sent()).toEqual([['sign_up', { method: 'email' }]]);
  });

  it('loads and sends nothing before the visitor decides, then sends what waited', async () => {
    const page = await loadPage();
    page.view(enrolled);
    expect(document.querySelector('script')).toBeNull();
    expect(page.sent()).toEqual([]);

    const { saveAnalyticsConsent } = await import('@/shared/lib');
    saveAnalyticsConsent('granted');

    expect(document.querySelector('script')?.src).toContain('id=G-TEST123');
    expect(page.sent()).toEqual([['experiment_viewed', ids]]);
  });

  it('loads and sends nothing after a decline', async () => {
    const page = await loadPage('denied');
    page.view(enrolled);
    page.signUp();

    expect(document.querySelector('script')).toBeNull();
    expect(page.sent()).toEqual([]);
  });
});
