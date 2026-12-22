import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { inviteSchema, type Invite } from '@/entities/conversation';
import { ApiError } from '@/shared/api';
import { InviteCard } from './InviteCard';

const ana = '00000000-0000-4000-8000-00000000000a';
const ben = '00000000-0000-4000-8000-00000000000b';

function inviteWith(overrides: Partial<Invite>): Invite {
  return inviteSchema.parse({
    id: '00000000-0000-4000-8000-000000000001',
    status: 'accepted',
    proposerId: ana,
    court: 'Park Jordana',
    date: '2099-11-14',
    time: '10:00',
    startsAt: '2099-11-14T09:00:00.000Z',
    durationMinutes: 90,
    endsAt: '2099-11-14T10:30:00.000Z',
    ...overrides,
  });
}

function renderCard(invite: Invite, onRespond = vi.fn(), isResponding = false, error?: ApiError) {
  render(
    <ul>
      <InviteCard
        invite={invite}
        sentAt="2099-11-04T09:30:00.000Z"
        viewerId={ben}
        partnerName="Ana"
        timeZone="Europe/Warsaw"
        isResponding={isResponding}
        error={error}
        onRespond={onRespond}
      />
    </ul>,
  );
  return { onRespond, user: userEvent.setup() };
}

describe('InviteCard', () => {
  describe('a confirmed game', () => {
    it('cancels with the reason after asking to confirm', async () => {
      const { onRespond, user } = renderCard(inviteWith({}));

      await user.click(screen.getByRole('button', { name: 'Cancel game' }));
      const form = screen.getByRole('form', { name: 'Cancel this game' });
      expect(within(form).getByLabelText('Reason (optional)')).toHaveFocus();
      await user.type(within(form).getByLabelText('Reason (optional)'), "I'm ill, sorry");
      await user.click(within(form).getByRole('button', { name: 'Cancel game' }));

      expect(onRespond).toHaveBeenCalledWith('cancelGame', "I'm ill, sorry");
    });

    it('cancels without a reason when the box is left empty', async () => {
      const { onRespond, user } = renderCard(inviteWith({}));

      await user.click(screen.getByRole('button', { name: 'Cancel game' }));
      await user.click(
        within(screen.getByRole('form', { name: 'Cancel this game' })).getByRole('button', {
          name: 'Cancel game',
        }),
      );

      expect(onRespond).toHaveBeenCalledWith('cancelGame', undefined);
    });

    it('keeps the game when the player changes their mind', async () => {
      const { onRespond, user } = renderCard(inviteWith({}));

      await user.click(screen.getByRole('button', { name: 'Cancel game' }));
      await user.click(screen.getByRole('button', { name: 'Keep game' }));

      expect(screen.queryByRole('form', { name: 'Cancel this game' })).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Cancel game' })).toHaveFocus();
      expect(onRespond).not.toHaveBeenCalled();
    });

    it('limits the reason to 30 characters', async () => {
      const { user } = renderCard(inviteWith({}));

      await user.click(screen.getByRole('button', { name: 'Cancel game' }));
      const reason = screen.getByLabelText('Reason (optional)');
      await user.type(reason, 'x'.repeat(40));

      expect(reason).toHaveValue('x'.repeat(30));
    });

    it('offers no cancel once the game has started', () => {
      renderCard(
        inviteWith({ startsAt: '2020-11-14T09:00:00.000Z', endsAt: '2020-11-14T10:30:00.000Z' }),
      );

      expect(screen.queryByRole('button', { name: 'Cancel game' })).not.toBeInTheDocument();
    });
  });

  it('shows why the last answer to this invite failed, inside the card', () => {
    renderCard(
      inviteWith({ status: 'pending' }),
      vi.fn(),
      false,
      new ApiError({ kind: 'conflict', message: 'You already have a game then.' }),
    );

    const card = screen.getByRole('article', { name: "Let's play invite" });
    expect(within(card).getByRole('alert')).toHaveTextContent('You already have a game then.');
  });

  describe('a cancelled game', () => {
    it('says who cancelled it', () => {
      renderCard(
        inviteWith({
          status: 'cancelled',
          gameCancelledAt: '2099-11-10T09:00:00.000Z',
          cancelledBy: ana,
        }),
      );

      expect(screen.getByText('Game cancelled by Ana')).toBeInTheDocument();
    });

    it('says "you" to the player who cancelled it', () => {
      renderCard(
        inviteWith({
          status: 'cancelled',
          gameCancelledAt: '2099-11-10T09:00:00.000Z',
          cancelledBy: ben,
        }),
      );

      expect(screen.getByText('Game cancelled by you')).toBeInTheDocument();
    });

    it('still says "Cancelled" for an invite withdrawn before it was accepted', () => {
      renderCard(inviteWith({ status: 'cancelled' }));

      expect(screen.getByText('Cancelled')).toBeInTheDocument();
    });
  });
});
