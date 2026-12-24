'use client';

import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import type { Court } from '@/entities/court';
import {
  formatRating,
  playerQueries,
  type NtrpRating,
  type PlayerListing,
} from '@/entities/player';
import {
  filterPlayers,
  FilterPanel,
  placeRowsOf,
  sortPlayers,
  usePlayerFilters,
  type PlayerSort,
} from '@/features/filter-players';
import { LevelQuizDialog } from '@/features/level-quiz';
import { useToggleSaved } from '@/features/save-player';
import { toApiError, type ApiError } from '@/shared/api';
import { useUrlFlag } from '@/shared/hooks';
import {
  Banner,
  Button,
  CountBadge,
  ErrorState,
  FormAlert,
  Icon,
  SelectField,
  VisuallyHidden,
  type SelectOption,
} from '@/shared/ui';
import { useStrip } from '../model/useStrip';
import { PlayerCard } from './PlayerCard';
import styles from './PlayerFinder.module.css';

type PlayerFinderProps = {
  players: readonly PlayerListing[];
  courts: readonly Court[];
  viewerRating: NtrpRating;
  /** Sidebar rendered next to the players, such as the inbox. */
  aside: ReactNode;
};

const sortOptions: readonly SelectOption[] = [
  { id: 'fit', label: 'Best fit' },
  { id: 'distance', label: 'Closest' },
  { id: 'level', label: 'Highest level' },
];

function sortFromId(id: string): PlayerSort {
  if (id === 'distance' || id === 'level') return id;
  return 'fit';
}

type ListHeadingProps = {
  id: string;
  title: string;
  /** Left out while the list is not loaded, because 0 would read as an empty list. */
  count: number | undefined;
  description: string;
  children: ReactNode;
};

function ListHeading({ id, title, count, description, children }: ListHeadingProps) {
  return (
    <div className={styles.heading}>
      <div className={styles.headingText}>
        <h2 id={id} className={styles.title}>
          {title} {count !== undefined && <CountBadge>{count}</CountBadge>}
        </h2>
        <p className={styles.description}>{description}</p>
      </div>
      <div className={styles.controls}>{children}</div>
    </div>
  );
}

type ArrowsProps = { label: string; onScroll: (direction: 1 | -1) => void };

function Arrows({ label, onScroll }: ArrowsProps) {
  return (
    <>
      <Button
        variant="outline"
        className={styles.arrow}
        onPress={() => onScroll(-1)}
        aria-label={`Previous ${label}`}
      >
        <Icon name="arrowLeft" />
      </Button>
      <Button
        variant="outline"
        className={styles.arrow}
        onPress={() => onScroll(1)}
        aria-label={`Next ${label}`}
      >
        <Icon name="arrowRight" />
      </Button>
    </>
  );
}

type SavedPlayersNoticeProps = { query: UseQueryResult<readonly string[]> };

/** Says that saved players are loading or did not load. Shows nothing once they are up to date. */
function SavedPlayersNotice({ query }: SavedPlayersNoticeProps) {
  const { data, error, isPending, refetch } = query;

  if (isPending) return <p className={styles.loading}>Loading saved players…</p>;
  if (error === null) return null;
  if (data === undefined) {
    return (
      <ErrorState
        title="Saved players did not load"
        error={toApiError(error)}
        onRetry={() => void refetch()}
      />
    );
  }
  return (
    <div className={styles.refreshFailed}>
      <Banner error={toApiError(error)} onRetry={() => void refetch()} />
    </div>
  );
}

type Failure = Readonly<{ message: string; referenceId: string | undefined }>;

function FailureAlert({ failure }: { failure: Failure | undefined }) {
  if (failure === undefined) return null;
  return (
    <div className={styles.failure}>
      <FormAlert referenceId={failure.referenceId}>{failure.message}</FormAlert>
    </div>
  );
}

export function PlayerFinder({ players, courts, viewerRating, aside }: PlayerFinderProps) {
  const { filters, setFilters, clear } = usePlayerFilters();
  const [myRating, setMyRating] = useState(viewerRating);
  const savedQuery = useQuery(playerQueries.saved());
  const isSavedLoaded = savedQuery.data !== undefined;
  const savedIds: ReadonlySet<string> = new Set(savedQuery.data);
  const toggleSavedPlayer = useToggleSaved();
  const [showAll, setShowAll] = useState(false);
  const [sort, setSort] = useState<PlayerSort>('fit');
  // In the URL (`?quiz=1`), so links and the back button can open and close the quiz.
  const [isQuizzing, setIsQuizzing] = useUrlFlag('quiz');
  const [announcement, setAnnouncement] = useState('');
  const [failure, setFailure] = useState<Failure>();
  const [playerStripRef, scrollPlayers] = useStrip();

  const context = { viewerRating: myRating, savedIds, courts };
  const effectiveSort = filters.lists.has('closestToYou') ? 'distance' : sort;
  const matchedPlayers = sortPlayers(filterPlayers(players, filters, context), effectiveSort);
  const playerCount =
    isSavedLoaded || !filters.lists.has('savedPlayers') ? matchedPlayers.length : undefined;

  function clearMessages(): void {
    setAnnouncement('');
    setFailure(undefined);
  }

  // `mutateAsync`, because callbacks given to `mutate` are dropped when the next press comes first.
  function toggleSaved(player: PlayerListing): void {
    const saved = !savedIds.has(player.id);
    clearMessages();
    toggleSavedPlayer.mutateAsync({ id: player.id, saved }).then(
      () =>
        setAnnouncement(
          saved ? `${player.name} saved.` : `${player.name} removed from saved players.`,
        ),
      (error: ApiError) =>
        setFailure({
          message: `${player.name} was not updated. ${error.message}`,
          referenceId: error.kind === 'server' ? error.requestId : undefined,
        }),
    );
  }

  const playerCards = matchedPlayers.map((player) => (
    <PlayerCard
      key={player.id}
      player={player}
      isSaved={isSavedLoaded ? savedIds.has(player.id) : undefined}
      onToggleSave={() => toggleSaved(player)}
    />
  ));

  return (
    <>
      <FilterPanel
        filters={filters}
        onChange={setFilters}
        onClear={clear}
        viewerRating={myRating}
        onViewerRatingChange={setMyRating}
        places={placeRowsOf(players, courts)}
        playerCount={playerCount}
        onTakeQuiz={() => setIsQuizzing(true)}
      />

      <div className={styles.discovery}>
        {showAll ? (
          <section className={styles.list} aria-labelledby="players-heading">
            <Button variant="outline" className={styles.back} onPress={() => setShowAll(false)}>
              <Icon name="arrowLeft" /> Back
            </Button>
            <ListHeading
              id="players-heading"
              title="Players"
              count={playerCount}
              description="Matches the lists and filters above"
            >
              <SelectField
                variant="pill"
                inlineLabel
                label="Sort"
                options={sortOptions}
                value={effectiveSort}
                onChange={(id) => setSort(sortFromId(id))}
              />
            </ListHeading>
            <SavedPlayersNotice query={savedQuery} />
            <ul className={styles.grid}>{playerCards}</ul>
            <FailureAlert failure={failure} />
          </section>
        ) : (
          <section className={styles.list} aria-labelledby="players-heading">
            <ListHeading
              id="players-heading"
              title="Players"
              count={playerCount}
              description="Matches the lists and filters above · best fit first"
            >
              <Arrows label="players" onScroll={scrollPlayers} />
              <Button variant="outline" className={styles.seeAll} onPress={() => setShowAll(true)}>
                See all
              </Button>
            </ListHeading>
            <SavedPlayersNotice query={savedQuery} />
            <ul className={styles.strip} ref={playerStripRef}>
              {playerCards}
            </ul>
            <FailureAlert failure={failure} />
          </section>
        )}

        {aside}
      </div>

      <LevelQuizDialog
        isOpen={isQuizzing}
        onOpenChange={setIsQuizzing}
        countNear={(rating) =>
          players.filter((player) => Math.abs(player.rating - rating) <= 0.5).length
        }
        onUse={(rating) => {
          setMyRating(rating);
          setAnnouncement(`Level set to NTRP ${formatRating(rating)}.`);
        }}
      />

      <p role="status">
        <VisuallyHidden>{announcement}</VisuallyHidden>
      </p>
    </>
  );
}
