'use client';

import { useRef, useState, type ReactNode, type Ref } from 'react';
import { formatSpots } from '@/entities/player';
import { MessageButton } from '@/features/inbox';
import { useToggleJoin } from '@/features/join-game';
import { useRemoveGame } from '@/features/offer-game';
import { DayNote } from '@/features/write-note';
import { formatTimeRange } from '@/shared/lib';
import { Avatar, Button, FormAlert, VisuallyHidden } from '@/shared/ui';
import {
  describeDay,
  eventsOn,
  formatDay,
  planOf,
  plural,
  type CalendarEvent,
  type IsoDate,
  type YourGame,
} from '../model/calendar';
import { CancelGameDialog } from './CancelGameDialog';
import styles from './DayPanel.module.css';

type DayPanelProps = {
  iso: IsoDate;
  todayIso: IsoDate;
  timeZone: string;
  events: readonly CalendarEvent[];
  upcomingTournaments: readonly CalendarEvent[];
  noteDraft: string | undefined;
  onNoteDraftChange: (draft: string | undefined) => void;
};

type BlockProps = {
  title: string;
  count?: number;
  /** Lets the block take focus from a control that is about to disappear. */
  ref?: Ref<HTMLElement>;
  children: ReactNode;
};

function Block({ title, count, ref, children }: BlockProps) {
  return (
    <section
      ref={ref}
      tabIndex={ref === undefined ? undefined : -1}
      className={styles.block}
      aria-label={title}
    >
      <h3 className={styles.blockHead}>
        <span>{title}</span>
        {count !== undefined && <span>{count}</span>}
      </h3>
      {children}
    </section>
  );
}

type RowProps = {
  initials?: string;
  title: string;
  subtitle: ReactNode;
  action?: ReactNode;
  /** Shown under the row, such as the players of a game. */
  children?: ReactNode;
};

function Row({ initials, title, subtitle, action, children }: RowProps) {
  return (
    <li>
      <div className={styles.row}>
        {initials === undefined ? (
          <span className={styles.ball} aria-hidden="true" />
        ) : (
          <Avatar initials={initials} className={styles.avatar} />
        )}
        <p className={styles.rowText}>
          <strong>{title}</strong>
          <span>{subtitle}</span>
        </p>
        {action}
      </div>
      {children}
    </li>
  );
}

/** A game agreed in a chat is settled. An open game says how many can still join. */
function GameStatus({ game, isPast }: { game: YourGame; isPast: boolean }) {
  if (game.spotsOpen === undefined) return <span className={styles.confirmed}>Confirmed</span>;
  if (isPast) return game.players.length === 0 ? 'Nobody joined' : 'Played';
  return game.players.length === 0 ? 'Nobody has joined yet' : formatSpots(game.spotsOpen);
}

type YourGameRowProps = {
  game: YourGame;
  timeZone: string;
  isPast: boolean;
  /** This game is being left or cancelled. */
  isPending: boolean;
  /** Another game is being changed. */
  isDisabled: boolean;
  onLeave: () => void;
  onCancel: () => void;
};

function YourGameRow({
  game,
  timeZone,
  isPast,
  isPending,
  isDisabled,
  onLeave,
  onCancel,
}: YourGameRowProps) {
  const [isConfirming, setIsConfirming] = useState(false);
  const isOpenGame = game.spotsOpen !== undefined;
  const [partner] = game.players;
  const plan = planOf(game, timeZone, new Date());
  const changeButton = {
    variant: 'outline',
    className: styles.action,
    isPending,
    isDisabled,
  } as const;

  return (
    <Row
      initials={game.title.slice(0, 2).toUpperCase()}
      title={`${formatTimeRange(game.time, game.endsAt, timeZone)} · ${isOpenGame ? '' : 'vs '}${game.title}`}
      subtitle={
        <>
          {game.court} · <GameStatus game={game} isPast={isPast} />
        </>
      }
      action={
        <>
          {!isOpenGame && partner !== undefined && <MessageButton player={partner} plan={plan} />}
          {game.canLeave && (
            <Button {...changeButton} onPress={onLeave}>
              {isPending ? 'Leaving…' : 'Leave'}
            </Button>
          )}
          {game.canCancel && (
            <Button
              {...changeButton}
              onPress={() => (game.players.length > 0 ? setIsConfirming(true) : onCancel())}
            >
              {isPending ? 'Cancelling…' : 'Cancel game'}
            </Button>
          )}
        </>
      }
    >
      {isOpenGame && game.players.length > 0 && (
        <ul className={styles.players} aria-label={`Players in the ${game.time} game`}>
          {game.players.map((player) => (
            <li key={player.id} className={styles.player}>
              <p className={styles.rowText}>
                <strong>{player.name}</strong>
                <span>{player.subtitle}</span>
              </p>
              <MessageButton player={player} plan={plan} />
            </li>
          ))}
        </ul>
      )}
      <CancelGameDialog
        game={game}
        isOpen={isConfirming}
        onOpenChange={setIsConfirming}
        onCancelGame={onCancel}
      />
    </Row>
  );
}

export function DayPanel({
  iso,
  todayIso,
  timeZone,
  events,
  upcomingTournaments,
  noteDraft,
  onNoteDraftChange,
}: DayPanelProps) {
  const toggleJoin = useToggleJoin();
  const removeGame = useRemoveGame();
  const [announcement, setAnnouncement] = useState('');
  const yourGamesRef = useRef<HTMLElement>(null);
  const dayEvents = eventsOn(events, iso);
  const games = dayEvents.filter((event) => event.kind === 'game');
  const openGames = dayEvents.filter((event) => event.kind === 'open');
  const isPast = iso < todayIso;
  const joiningId = toggleJoin.isPending ? toggleJoin.variables.id : undefined;
  const cancellingId = removeGame.isPending ? removeGame.variables : undefined;
  const changingId = joiningId ?? cancellingId;

  function clearMessages(): void {
    setAnnouncement('');
    toggleJoin.reset();
    removeGame.reset();
  }

  function showDone(message: string): void {
    setAnnouncement(message);
    // The pressed button goes away with its row, so keyboard focus needs a new place.
    yourGamesRef.current?.focus();
  }

  function changeJoined(id: string, court: string, joined: boolean): void {
    if (changingId !== undefined) return;
    clearMessages();
    toggleJoin.mutate(
      { id, joined },
      { onSuccess: () => showDone(`You ${joined ? 'joined' : 'left'} the game at ${court}.`) },
    );
  }

  function cancelGame(id: string, court: string): void {
    if (changingId !== undefined) return;
    clearMessages();
    removeGame.mutate(id, {
      onSuccess: () => showDone(`You cancelled the game at ${court}.`),
    });
  }

  return (
    <section className={styles.panel} aria-label="Selected day">
      <div className={styles.head}>
        <p className={styles.eyebrow}>{describeDay(iso, todayIso)}</p>
        <h2 className={styles.date}>{formatDay(iso)}</h2>
        <p className={styles.summary}>
          {plural(games.length, 'game', 'games')} ·{' '}
          {plural(openGames.length, 'open game', 'open games')}
        </p>
      </div>

      {toggleJoin.isError && (
        <FormAlert
          referenceId={toggleJoin.error.kind === 'server' ? toggleJoin.error.requestId : undefined}
        >
          {`You did not ${toggleJoin.variables.joined ? 'join' : 'leave'} the game. ${toggleJoin.error.message}`}
        </FormAlert>
      )}

      {removeGame.isError && (
        <FormAlert
          referenceId={removeGame.error.kind === 'server' ? removeGame.error.requestId : undefined}
        >
          {`Your game was not cancelled. ${removeGame.error.message}`}
        </FormAlert>
      )}

      <Block title="Your games" ref={yourGamesRef}>
        {games.length === 0 ? (
          <p className={styles.empty}>No games this day.</p>
        ) : (
          <ul className={styles.rows}>
            {games.map((game) =>
              game.kind === 'game' ? (
                <YourGameRow
                  key={game.id}
                  game={game}
                  timeZone={timeZone}
                  isPast={isPast}
                  isPending={changingId === game.id}
                  isDisabled={changingId !== undefined && changingId !== game.id}
                  onLeave={() => changeJoined(game.id, game.court, false)}
                  onCancel={() => cancelGame(game.id, game.court)}
                />
              ) : null,
            )}
          </ul>
        )}
      </Block>

      {openGames.length > 0 && (
        <Block title="Open games this day">
          <p className={styles.hint}>The host gets a message when you join.</p>
          <ul className={styles.rows}>
            {openGames.map((game) =>
              game.kind === 'open' ? (
                <Row
                  key={game.id}
                  initials={game.host.slice(0, 2).toUpperCase()}
                  title={`${formatTimeRange(game.time, game.endsAt, timeZone)} · ${game.host}`}
                  subtitle={`${game.court} · ${game.format}`}
                  action={
                    <Button
                      variant="ball"
                      className={styles.action}
                      isPending={changingId === game.id}
                      isDisabled={changingId !== undefined && changingId !== game.id}
                      onPress={() => changeJoined(game.id, game.court, true)}
                    >
                      {changingId === game.id ? 'Joining…' : 'Join'}
                    </Button>
                  }
                />
              ) : null,
            )}
          </ul>
        </Block>
      )}

      <DayNote date={iso} draft={noteDraft} onDraftChange={onNoteDraftChange} />

      {upcomingTournaments.length > 0 && (
        <Block title="Next tournaments">
          <ul className={styles.rows}>
            {upcomingTournaments.map((tournament) =>
              tournament.kind === 'tournament' ? (
                <Row
                  key={tournament.id}
                  title={tournament.name}
                  subtitle={`${formatDay(tournament.date)} · ${tournament.venue}`}
                />
              ) : null,
            )}
          </ul>
        </Block>
      )}

      <p role="status" className={styles.announcement}>
        <VisuallyHidden>{announcement}</VisuallyHidden>
      </p>
    </section>
  );
}
