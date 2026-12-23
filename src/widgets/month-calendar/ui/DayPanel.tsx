'use client';

import { useRef, useState, type ReactNode, type Ref } from 'react';
import { formatSpots } from '@/entities/player';
import { MessageButton } from '@/features/inbox';
import { useToggleJoin } from '@/features/join-game';
import { DayNote } from '@/features/write-note';
import { formatTimeRange } from '@/shared/lib';
import { Avatar, Button, ButtonLink, FormAlert, VisuallyHidden } from '@/shared/ui';
import {
  describeDay,
  eventsOn,
  formatDay,
  planOf,
  plural,
  type CalendarEvent,
  type IsoDate,
} from '../model/calendar';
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

type YourGame = Extract<CalendarEvent, { kind: 'game' }>;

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
  leaveButton: ReactNode;
};

function YourGameRow({ game, timeZone, isPast, leaveButton }: YourGameRowProps) {
  const isOpenGame = game.spotsOpen !== undefined;
  const [partner] = game.players;
  const plan = planOf(game, timeZone, new Date());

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
        isOpenGame
          ? leaveButton
          : partner !== undefined && <MessageButton player={partner} plan={plan} />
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
  const [announcement, setAnnouncement] = useState('');
  const yourGamesRef = useRef<HTMLElement>(null);
  const dayEvents = eventsOn(events, iso);
  const games = dayEvents.filter((event) => event.kind === 'game');
  const openGames = dayEvents.filter((event) => event.kind === 'open');
  const isPast = iso < todayIso;
  const changingId = toggleJoin.isPending ? toggleJoin.variables.id : undefined;

  function changeJoined(id: string, court: string, joined: boolean): void {
    if (toggleJoin.isPending) return;
    setAnnouncement('');
    toggleJoin.mutate(
      { id, joined },
      {
        onSuccess: () => {
          setAnnouncement(`You ${joined ? 'joined' : 'left'} the game at ${court}.`);
          // The pressed button goes away with its row, so keyboard focus needs a new place.
          yourGamesRef.current?.focus();
        },
      },
    );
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
                  leaveButton={
                    game.canLeave && (
                      <Button
                        variant="outline"
                        className={styles.action}
                        isPending={changingId === game.id}
                        isDisabled={changingId !== undefined && changingId !== game.id}
                        onPress={() => changeJoined(game.id, game.court, false)}
                      >
                        {changingId === game.id ? 'Leaving…' : 'Leave'}
                      </Button>
                    )
                  }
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

      {!isPast && (
        <div className={styles.actions}>
          <ButtonLink href="/players?offer=1" variant="ball" className={styles.free}>
            I&apos;m free this day
          </ButtonLink>
        </div>
      )}

      <p role="status" className={styles.announcement}>
        <VisuallyHidden>{announcement}</VisuallyHidden>
      </p>
    </section>
  );
}
