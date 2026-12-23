import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ntrpRatingSchema } from '@/entities/player';
import { errorPolicy } from '@/shared/api';
import { renderWithQuery } from '@/shared/testing';
import { Button } from '@/shared/ui';
import { OfferGameDialog } from '../index';

const courts = [
  { name: 'Kazimierz Clay Club', district: 'Kazimierz' },
  { name: 'Park Jordana', district: 'Krowodrza' },
];
const rating = ntrpRatingSchema.parse(3.5);
const offerForm = { name: 'Offer myself as a player' };

function OfferButton() {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <>
      <Button onPress={() => setIsOpen(true)}>Offer a game</Button>
      <OfferGameDialog
        isOpen={isOpen}
        onOpenChange={setIsOpen}
        viewerRating={rating}
        courts={courts}
        ratings={[rating]}
        onPosted={vi.fn()}
      />
    </>
  );
}

async function openForm(): Promise<ReturnType<typeof userEvent.setup>> {
  const user = userEvent.setup();
  renderWithQuery(<OfferButton />);
  await user.click(screen.getByRole('button', { name: 'Offer a game' }));
  return user;
}

function respondWith(response: () => Response): void {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => response()),
  );
}

afterEach(() => vi.unstubAllGlobals());

describe('OfferGameDialog', () => {
  it('starts with a singles game today at your level', async () => {
    await openForm();

    const dialog = screen.getByRole('dialog', offerForm);
    expect(within(dialog).getByRole('button', { name: /Day/ })).toHaveTextContent('Today');
    expect(within(dialog).getByText('Today · 18:30')).toBeInTheDocument();
    expect(
      within(dialog).getByText(/Singles · NTRP 3\.5 · Kazimierz Clay Club/),
    ).toBeInTheDocument();
  });

  it('shows the court you choose in the preview', async () => {
    const user = await openForm();

    await user.click(screen.getByRole('button', { name: /Court/ }));
    await user.click(screen.getByRole('option', { name: 'Park Jordana' }));

    expect(screen.getByText(/Singles · NTRP 3\.5 · Park Jordana/)).toBeInTheDocument();
  });

  it('closes on Escape and returns focus to the button that opened it', async () => {
    const user = await openForm();

    await user.keyboard('{Escape}');

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Offer a game' })).toHaveFocus());
  });

  it('shows the server message for a select field, such as a time that has passed', async () => {
    const message = 'Choose a time that has not passed.';
    respondWith(() =>
      Response.json({ kind: 'validation', fieldErrors: { time: message } }, { status: 422 }),
    );
    const user = await openForm();
    await user.type(screen.getByRole('textbox', { name: 'Note' }), 'Bring balls');

    await user.click(screen.getByRole('button', { name: 'Post my game' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    expect(screen.getByRole('dialog', offerForm)).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Note' })).toHaveValue('Bring balls');
  });

  it('does not show an old error when the form is opened again', async () => {
    respondWith(() => Response.json({ kind: 'server' }, { status: errorPolicy.server.status }));
    const user = await openForm();
    await user.click(screen.getByRole('button', { name: 'Post my game' }));
    await screen.findByRole('alert');

    await user.click(screen.getByRole('button', { name: 'Close' }));
    await user.click(screen.getByRole('button', { name: 'Offer a game' }));

    expect(screen.getByRole('dialog', offerForm)).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});
