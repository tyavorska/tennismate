// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defaultHeroCopy } from '@/entities/landing-hero';
import { getHeroCopy } from './index';

const published = {
  eyebrow: 'Tennis in your city',
  headline: 'Play',
  accent: 'tonight.',
  lead: 'Copy from the CMS.',
  points: ['One', 'Two'],
};

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => vi.restoreAllMocks());

describe('getHeroCopy', () => {
  it('uses the copy in the code when no CMS is configured', async () => {
    await expect(getHeroCopy('treatment')).resolves.toEqual(defaultHeroCopy.treatment);
  });

  it('asks the CMS for the variant and returns its copy', async () => {
    const fetch = vi.fn().mockResolvedValue(published);

    await expect(getHeroCopy('treatment', { fetch })).resolves.toEqual(published);
    expect(fetch.mock.calls[0]?.[1]).toEqual({ heroVariant: 'treatment' });
  });

  it.each([
    ['the CMS is down', vi.fn().mockRejectedValue(new Error('timeout'))],
    ['nothing is published', vi.fn().mockResolvedValue(null)],
    ['a field is empty', vi.fn().mockResolvedValue({ ...published, headline: '' })],
  ])('falls back to the copy in the code when %s', async (_, fetch) => {
    await expect(getHeroCopy('control', { fetch })).resolves.toEqual(defaultHeroCopy.control);
    expect(console.error).toHaveBeenCalledOnce();
  });
});
