import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { legalDetails } from '@/shared/config';
import { PrivacyPage, TermsPage } from '../index';

describe('TermsPage', () => {
  it('has one main heading, says who runs the app and links to the privacy policy', () => {
    render(<TermsPage />);

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Terms of use');
    expect(screen.getByRole('main')).toHaveTextContent(legalDetails.operatorName);
    expect(screen.getByRole('link', { name: 'privacy policy' })).toHaveAttribute(
      'href',
      '/privacy',
    );
  });
});

describe('PrivacyPage', () => {
  it('has one main heading, says who to write to and links to the terms', () => {
    render(<PrivacyPage />);

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Privacy policy');
    expect(screen.getByRole('main')).toHaveTextContent(legalDetails.contactEmail);
    expect(screen.getByRole('link', { name: 'terms of use' })).toHaveAttribute('href', '/terms');
  });
});
