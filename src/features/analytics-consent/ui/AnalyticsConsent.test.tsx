import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
// Each test loads the feature again. Loading the UI kit here keeps its first, slow load out of them.
import '@/shared/ui';

async function renderBanner(gaId: string): Promise<void> {
  vi.resetModules();
  vi.stubEnv('NEXT_PUBLIC_GA_ID', gaId);
  const { AnalyticsConsent, AnalyticsSettingsButton } = await import('../index');
  render(
    <>
      <AnalyticsConsent />
      <AnalyticsSettingsButton />
    </>,
  );
}

const banner = (): HTMLElement | null =>
  screen.queryByRole('region', { name: 'Analytics cookies' });

beforeEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  document.documentElement.removeAttribute('data-notice');
  document.head.replaceChildren();
});

describe('AnalyticsConsent', () => {
  it('asks nothing when no analytics is configured', async () => {
    await renderBanner('');

    expect(banner()).not.toBeInTheDocument();
  });

  it('does not ask again after a decision', async () => {
    localStorage.setItem('analytics-consent', 'denied');
    await renderBanner('G-TEST123');

    expect(banner()).not.toBeInTheDocument();
    expect(document.documentElement).not.toHaveAttribute('data-notice');
  });

  it('closes after an answer even when the browser blocks storage', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    const user = userEvent.setup();
    await renderBanner('G-TEST123');
    await user.click(screen.getByRole('button', { name: 'Decline' }));

    expect(banner()).not.toBeInTheDocument();
  });

  it('remembers a decline and loads nothing', async () => {
    const user = userEvent.setup();
    await renderBanner('G-TEST123');
    await user.click(screen.getByRole('button', { name: 'Decline' }));

    expect(banner()).not.toBeInTheDocument();
    expect(localStorage.getItem('analytics-consent')).toBe('denied');
    expect(document.querySelector('script')).toBeNull();
  });

  it('lets a visitor who accepted turn analytics off again', async () => {
    const user = userEvent.setup();
    await renderBanner('G-TEST123');
    await user.click(screen.getByRole('button', { name: 'Accept' }));
    expect(document.querySelector('script')).not.toBeNull();

    document.cookie = '_ga=GA1.1.1; Path=/';
    await user.click(screen.getByRole('button', { name: 'Turn off analytics cookies' }));

    expect(localStorage.getItem('analytics-consent')).toBe('denied');
    expect(document.cookie).not.toContain('_ga');
    expect(Reflect.get(window, 'ga-disable-G-TEST123')).toBe(true);
  });
});
