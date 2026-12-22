'use client';

import { useRef, useState, type ReactNode, type Ref } from 'react';
import { Label, TextArea, TextField } from 'react-aria-components';
import { useToggleJoin } from '@/features/join-game';
import { formatTimeRange } from '@/shared/lib';
import { Avatar, Button, ButtonLink, FormAlert, VisuallyHidden } from '@/shared/ui';
import {
  describeDay,
  eventsOn,
  formatDay,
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
  note: string;
  onNoteChange: (note: string) => void;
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
};

function Row({ initials, title, subtitle, action }: RowProps) {
  return (
    <li className={styles.row}>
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
    </li>
  );
}

export function DayPanel({
  iso,
  todayIso,
  timeZone,
  events,
  upcomingTournaments,
  note,
  onNoteChange,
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
                <Row
                  key={game.id}
                  initials={game.title.slice(0, 2).toUpperCase()}
                  title={`${formatTimeRange(game.time, game.endsAt, timeZone)} · vs ${game.title}`}
                  subtitle={
                    <>
                      {game.court} ·{' '}
                      {game.confirmed ? (
                        <span className={styles.confirmed}>Confirmed</span>
                      ) : (
                        'Waiting for reply'
                      )}
                    </>
                  }
                  action={
                    game.canLeave &&
                    !isPast && (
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
          <ul className={styles.rows}>
            {openGames.map((game) =>
              game.kind === 'open' ? (
                <Row
                  key={game.id}
                  initials={game.host.slice(0, 2).toUpperCase()}
                  title={`${formatTimeRange(game.time, game.endsAt, timeZone)} · ${game.host}`}
                  subtitle={`${game.court} · ${game.format}`}
                  action={
                    !isPast && (
                      <Button
                        variant="ball"
                        className={styles.action}
                        isPending={changingId === game.id}
                        isDisabled={changingId !== undefined && changingId !== game.id}
                        onPress={() => changeJoined(game.id, game.court, true)}
                      >
                        {changingId === game.id ? 'Joining…' : 'Join'}
                      </Button>
                    )
                  }
                />
              ) : null,
            )}
          </ul>
        </Block>
      )}

      <TextField value={note} onChange={onNoteChange} className={styles.block}>
        <Label className={styles.blockHead}>My note</Label>
        <TextArea
          className={styles.note}
          placeholder="e.g. Ask Ola about Saturday, restring racket"
          rows={2}
        />
      </TextField>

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
