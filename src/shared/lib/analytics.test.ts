// @vitest-environment-options {"url": "https://app.let-tennis.com/"}
import { expect, it, vi } from 'vitest';

it('removes the Google Analytics cookies from the parent domain, and no others', async () => {
  vi.stubEnv('NEXT_PUBLIC_GA_ID', 'G-TEST123');
  const { saveAnalyticsConsent } = await import('./analytics');
  document.cookie = '_ga=GA1.1.1; Path=/; Domain=let-tennis.com';
  document.cookie = '_ga_TEST123=GS1.1; Path=/; Domain=let-tennis.com';
  document.cookie = 'theme=dark; Path=/';
  expect(document.cookie).toContain('_ga=');

  saveAnalyticsConsent('denied');

  expect(document.cookie).toBe('theme=dark');
});
