'use client';

import { keepPreviousData, useQuery, useQueryClient, type QueryKey } from '@tanstack/react-query';
import { useState, type Key } from 'react';
import type { Court } from '@/entities/court';
import { calendarQueries } from '@/entities/game';
import { noteQueries } from '@/entities/note';
import type { NtrpRating } from '@/entities/player';
import { ladderRungs } from '@/features/filter-players';
import { OfferGameDialog } from '@/features/offer-game';
import { useUrlFlag } from '@/shared/hooks';
import { Button, Icon, ToggleGroup, ToggleItem, VisuallyHidden } from '@/shared/ui';
import {
  buildDays,
  eventsOn,
  formatDay,
  isoDateSchema,
  plural,
  rangeTitle,
  type CalendarDay,
  type CalendarEvent,
  type IsoDate,
  visibleRange,
  weekOffsetFor,
} from '../model/calendar';
import { DayPanel } from './DayPanel';
import styles from './MonthCalendar.module.css';

const weekdayHeads = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;
const legend = [
  { label: 'Your game', className: styles.swatchGame },
  { label: 'Waiting for players', className: styles.swatchWaiting },
  { label: 'Open game', className: styles.swatchOpen },
] as const;
const tournamentLegend = { label: 'Tournament', className: styles.swatchTournament } as const;

type MonthCalendarProps = {
  todayIso: IsoDate;
  timeZone: string;
  /** The day to select on arrival, such as when a game was opened from a list. Today when absent. */
  initialDay?: IsoDate;
  courts: readonly Court[];
  viewerRating: NtrpRating;
};

function dayLabel(day: CalendarDay, events: readonly CalendarEvent[], hasNote: boolean): string {
  const parts = events.map((event) => {
    if (event.kind === 'game') {
      return `${event.time} ${event.title}${event.confirmed ? '' : ', waiting for players'}`;
    }
    if (event.kind === 'tournament') return `tournament ${event.name}`;
    return `open game at ${event.time}`;
  });
  if (hasNote) parts.push('note');
  const when = `${formatDay(day.iso)}${day.isToday ? ', today' : ''}`;
  return parts.length === 0 ? when : `${when}: ${parts.join('; ')}`;
}

function loadedEventsOf(
  ranges: ReadonlyArray<readonly [QueryKey, readonly CalendarEvent[] | undefined]>,
): readonly CalendarEvent[] {
  const byId = new Map(
    ranges.flatMap(([, events]) => events ?? []).map((event) => [event.id, event]),
  );
  return [...byId.values()];
}

type EventChipsProps = { events: readonly CalendarEvent[]; hasNote: boolean };

function EventChips({ events, hasNote }: EventChipsProps) {
  const openGames = events.filter((event) => event.kind === 'open');
  return (
    <>
      {events.map((event) => {
        if (event.kind === 'game') {
          return (
            <span key={event.id} className={event.confirmed ? styles.chipGame : styles.chipWaiting}>
              {event.time} {event.title}
            </span>
          );
        }
        if (event.kind === 'tournament') {
          return (
            <span key={event.id} className={styles.chipTournament}>
              {event.name}
            </span>
          );
        }
        return null;
      })}
      {openGames.length > 0 && (
        <span className={styles.chipOpen}>
          {plural(openGames.length, 'open game', 'open games')}
        </span>
      )}
      {hasNote && <span className={styles.chipNote}>✎ note</span>}
    </>
  );
}

export function MonthCalendar({
  todayIso,
  timeZone,
  initialDay,
  courts,
  viewerRating,
}: MonthCalendarProps) {
  const [weekOffset, setWeekOffset] = useState(() =>
    initialDay === undefined ? 0 : weekOffsetFor(todayIso, initialDay),
  );
  const [selectedIso, setSelectedIso] = useState(initialDay ?? todayIso);
  // In the URL (`?offer=1`), so the header button can open the form and the back button can close it.
  const [isOffering, setIsOffering] = useUrlFlag('offer');
  const [announcement, setAnnouncement] = useState('');
  const [noteDrafts, setNoteDrafts] = useState<Readonly<Record<string, string | undefined>>>({});
  // A failed load is shown in the day panel, where the note would be.
  const { data: notes } = useQuery(noteQueries.list());
  const days = buildDays(todayIso, weekOffset);
  const { from, to } = visibleRange(todayIso, weekOffset);
  const queryClient = useQueryClient();
  // Keeps showing the weeks already loaded while the next ones arrive.
  const eventsQuery = useQuery({
    ...calendarQueries.range(from, to),
    placeholderData: keepPreviousData,
  });
  // The weeks overlap, so when new ones fail to load the days already fetched can still be shown.
  const loadedEvents = loadedEventsOf(
    queryClient.getQueriesData<readonly CalendarEvent[]>(calendarQueries.all()),
  );
  const events = eventsQuery.data ?? loadedEvents;

  function select(keys: Set<Key>): void {
    const [key] = keys;
    const parsed = isoDateSchema.safeParse(key);
    if (parsed.success) setSelectedIso(parsed.data);
  }

  function changeOffering(isOpen: boolean): void {
    setAnnouncement('');
    setIsOffering(isOpen);
  }

  function goToToday(): void {
    setWeekOffset(0);
    setSelectedIso(todayIso);
  }

  const shownLegend = events.some((event) => event.kind === 'tournament')
    ? [...legend, tournamentLegend]
    : legend;
  const upcomingTournaments = events
    .filter((event) => event.kind === 'tournament' && event.date >= selectedIso)
    .slice(0, 2);

  return (
    <div className={styles.layout}>
      <section className={styles.calendar} aria-label="Calendar">
        <div className={styles.bar}>
          <h2 className={styles.title}>{rangeTitle(days)}</h2>
          <div className={styles.nav}>
            <Button
              variant="outline"
              className={styles.arrow}
              aria-label="Previous week"
              onPress={() => setWeekOffset(weekOffset - 1)}
            >
              <Icon name="arrowLeft" strokeWidth={2.4} />
            </Button>
            <Button variant="outline" className={styles.today} onPress={goToToday}>
              Today
            </Button>
            <Button
              variant="outline"
              className={styles.arrow}
              aria-label="Next week"
              onPress={() => setWeekOffset(weekOffset + 1)}
            >
              <Icon name="arrowRight" strokeWidth={2.4} />
            </Button>
          </div>
        </div>

        {eventsQuery.isError && (
          <p className={styles.notice} role="status">
            {loadedEvents.length === 0
              ? "We couldn't load your games."
              : "We couldn't refresh your games. These may be out of date."}
            <Button variant="outline" onPress={() => void eventsQuery.refetch()}>
              Try again
            </Button>
          </p>
        )}

        <div className={styles.weekdays} aria-hidden="true">
          {weekdayHeads.map((name) => (
            <span key={name} className={styles.weekday}>
              <span className={styles.weekdayFull}>{name}</span>
              <span className={styles.weekdayShort}>{name.slice(0, 1)}</span>
            </span>
          ))}
        </div>

        <ToggleGroup
          className={styles.grid}
          aria-label="Day"
          aria-busy={eventsQuery.isFetching}
          selectedKeys={[selectedIso]}
          onSelectionChange={select}
        >
          {days.map((day) => {
            const dayEvents = eventsOn(events, day.iso);
            const hasNote = notes?.some((note) => note.date === day.iso) ?? false;
            const classes = [
              styles.day,
              day.isPast ? styles.past : '',
              day.isToday ? styles.isToday : '',
            ]
              .filter(Boolean)
              .join(' ');
            return (
              <ToggleItem
                key={day.iso}
                id={day.iso}
                className={classes}
                aria-label={dayLabel(day, dayEvents, hasNote)}
              >
                <span className={styles.number}>
                  <span className={styles.numeral}>{day.dayOfMonth}</span>
                  {(day.dayOfMonth === 1 || day.iso === days[0]?.iso) && (
                    <small className={styles.monthName}>{day.month}</small>
                  )}
                </span>
                <EventChips events={dayEvents} hasNote={hasNote} />
              </ToggleItem>
            );
          })}
        </ToggleGroup>

        <ul className={styles.legend}>
          {shownLegend.map((item) => (
            <li key={item.label} className={styles.legendItem}>
              <span className={`${styles.swatch} ${item.className}`} aria-hidden="true" />
              {item.label}
            </li>
          ))}
        </ul>
      </section>

      <DayPanel
        key={selectedIso}
        iso={selectedIso}
        todayIso={todayIso}
        timeZone={timeZone}
        events={events}
        upcomingTournaments={upcomingTournaments}
        noteDraft={noteDrafts[selectedIso]}
        onNoteDraftChange={(draft) =>
          setNoteDrafts((current) => ({ ...current, [selectedIso]: draft }))
        }
      />

      <OfferGameDialog
        isOpen={isOffering}
        onOpenChange={changeOffering}
        viewerRating={viewerRating}
        courts={courts}
        ratings={ladderRungs}
        onPosted={(game) =>
          setAnnouncement(`Your game at ${game.court} is now visible to players.`)
        }
      />

      {/* Empty while the form is open, so a second game at the same court is announced too. */}
      <p role="status" className={styles.announcement}>
        <VisuallyHidden>{isOffering ? '' : announcement}</VisuallyHidden>
      </p>
    </div>
  );
}
