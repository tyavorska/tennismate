'use client';

import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import type { Court } from '@/entities/court';
import {
  formatRating,
  openGameQueries,
  playerQueries,
  type NtrpRating,
  type OpenGame,
  type PlayerListing,
} from '@/entities/player';
import {
  filterGames,
  filterPlayers,
  FilterPanel,
  ladderRungs,
  placeRowsOf,
  sortPlayers,
  usePlayerFilters,
  type PlayerSort,
} from '@/features/filter-players';
import { LevelQuizDialog } from '@/features/level-quiz';
import { useToggleJoin } from '@/features/join-game';
import { OfferGameDialog, useRemoveGame } from '@/features/offer-game';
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
import { OpenGameCard } from './OpenGameCard';
import { PlayerCard } from './PlayerCard';
import styles from './PlayerFinder.module.css';

type PlayerFinderProps = {
  players: readonly PlayerListing[];
  courts: readonly Court[];
  viewerRating: NtrpRating;
  /** Sidebar rendered next to the lists, such as the inbox and next games. */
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

type LoadNoticeProps = {
  query: UseQueryResult<readonly OpenGame[]> | UseQueryResult<readonly string[]>;
  loadingText: string;
  failedTitle: string;
};

/** Says that a list is loading or did not load. Shows nothing once the list is up to date. */
function LoadNotice({ query, loadingText, failedTitle }: LoadNoticeProps) {
  const { data, error, isPending, refetch } = query;

  if (isPending) return <p className={styles.loading}>{loadingText}</p>;
  if (error === null) return null;
  if (data === undefined) {
    return (
      <ErrorState title={failedTitle} error={toApiError(error)} onRetry={() => void refetch()} />
    );
  }
  return (
    <div className={styles.refreshFailed}>
      <Banner error={toApiError(error)} onRetry={() => void refetch()} />
    </div>
  );
}

type Failure = Readonly<{
  list: 'players' | 'games';
  message: string;
  referenceId: string | undefined;
}>;

type FailureAlertProps = { failure: Failure | undefined; list: Failure['list'] };

function FailureAlert({ failure, list }: FailureAlertProps) {
  if (failure?.list !== list) return null;
  return (
    <div className={styles.failure}>
      <FormAlert referenceId={failure.referenceId}>{failure.message}</FormAlert>
    </div>
  );
}

export function PlayerFinder({ players, courts, viewerRating, aside }: PlayerFinderProps) {
  const { filters, setFilters, clear } = usePlayerFilters();
  const [myRating, setMyRating] = useState(viewerRating);
  const gamesQuery = useQuery(openGameQueries.list());
  const savedQuery = useQuery(playerQueries.saved());
  const isSavedLoaded = savedQuery.data !== undefined;
  const savedIds: ReadonlySet<string> = new Set(savedQuery.data);
  const toggleSavedPlayer = useToggleSaved();
  const toggleJoinedGame = useToggleJoin();
  const removeMyGame = useRemoveGame();
  const [showAll, setShowAll] = useState(false);
  const [sort, setSort] = useState<PlayerSort>('fit');
  // Both dialogs live in the URL (`?offer=1`, `?quiz=1`), so links and the back button can open and close them.
  const [isOffering, setIsOffering] = useUrlFlag('offer');
  const [isQuizzing, setIsQuizzing] = useUrlFlag('quiz');
  const [announcement, setAnnouncement] = useState('');
  const [failure, setFailure] = useState<Failure>();
  const [playerStripRef, scrollPlayers] = useStrip();
  const [gameStripRef, scrollGames] = useStrip();

  const context = { viewerRating: myRating, savedIds, courts };
  const effectiveSort = filters.lists.has('closestToYou') ? 'distance' : sort;
  const matchedPlayers = sortPlayers(filterPlayers(players, filters, context), effectiveSort);
  const matchedGames =
    gamesQuery.data === undefined ? undefined : filterGames(gamesQuery.data, filters, context);
  const playerCount =
    isSavedLoaded || !filters.lists.has('savedPlayers') ? matchedPlayers.length : undefined;

  function clearMessages(): void {
    setAnnouncement('');
    setFailure(undefined);
  }

  function showFailure(list: Failure['list'], outcome: string, error: ApiError): void {
    setFailure({
      list,
      message: `${outcome} ${error.message}`,
      referenceId: error.kind === 'server' ? error.requestId : undefined,
    });
  }

  function announcePosted(game: OpenGame): void {
    clearMessages();
    setAnnouncement(`Your game at ${game.court} is now visible to players.`);
    // Without a loaded list the cache now holds only this game, which would look like the whole list.
    if (gamesQuery.data === undefined) void gamesQuery.refetch();
  }

  // `mutateAsync`, because callbacks given to `mutate` are dropped when the next press comes first.
  function removeGame(game: OpenGame): void {
    clearMessages();
    removeMyGame.mutateAsync(game.id).then(
      () => setAnnouncement('Your game was removed.'),
      (error: ApiError) => showFailure('games', 'Your game was not removed.', error),
    );
  }

  function toggleSaved(player: PlayerListing): void {
    const saved = !savedIds.has(player.id);
    clearMessages();
    toggleSavedPlayer.mutateAsync({ id: player.id, saved }).then(
      () =>
        setAnnouncement(
          saved ? `${player.name} saved.` : `${player.name} removed from saved players.`,
        ),
      (error: ApiError) => showFailure('players', `${player.name} was not updated.`, error),
    );
  }

  function toggleJoin(game: OpenGame): void {
    const joined = !game.isJoined;
    clearMessages();
    toggleJoinedGame.mutateAsync({ id: game.id, joined }).then(
      () =>
        setAnnouncement(
          joined ? `You joined the game at ${game.court}.` : `You left the game at ${game.court}.`,
        ),
      (error: ApiError) =>
        showFailure('games', `You did not ${joined ? 'join' : 'leave'} the game.`, error),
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
  const savedNotice = (
    <LoadNotice
      query={savedQuery}
      loadingText="Loading saved players…"
      failedTitle="Saved players did not load"
    />
  );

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
        gameCount={matchedGames?.length}
        onTakeQuiz={() => setIsQuizzing(true)}
      />

      <div className={styles.discovery}>
        <div className={styles.lists}>
          {showAll ? (
            <section className={styles.list} aria-labelledby="players-heading">
              <Button variant="outline" className={styles.back} onPress={() => setShowAll(false)}>
                <Icon name="arrowLeft" /> All lists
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
              {savedNotice}
              <ul className={styles.grid}>{playerCards}</ul>
              <FailureAlert failure={failure} list="players" />
            </section>
          ) : (
            <>
              <section className={styles.list} aria-labelledby="players-heading">
                <ListHeading
                  id="players-heading"
                  title="Players"
                  count={playerCount}
                  description="Matches the lists and filters above · best fit first"
                >
                  <Arrows label="players" onScroll={scrollPlayers} />
                  <Button
                    variant="outline"
                    className={styles.seeAll}
                    onPress={() => setShowAll(true)}
                  >
                    See all
                  </Button>
                </ListHeading>
                {savedNotice}
                <ul className={styles.strip} ref={playerStripRef}>
                  {playerCards}
                </ul>
                <FailureAlert failure={failure} list="players" />
              </section>

              <section className={styles.list} aria-labelledby="games-heading">
                <ListHeading
                  id="games-heading"
                  title="Open games"
                  count={matchedGames?.length}
                  description="Matches your filters · the host gets a message when you join"
                >
                  <Arrows label="games" onScroll={scrollGames} />
                  <Button
                    variant="primary"
                    className={styles.offer}
                    onPress={() => setIsOffering(true)}
                  >
                    <span className={styles.ball} aria-hidden="true" />
                    Offer a game
                  </Button>
                </ListHeading>
                <LoadNotice
                  query={gamesQuery}
                  loadingText="Loading open games…"
                  failedTitle="Open games did not load"
                />
                {matchedGames !== undefined && (
                  <ul className={styles.strip} ref={gameStripRef}>
                    {matchedGames.map((game) => (
                      <OpenGameCard
                        key={game.id}
                        game={game}
                        isPending={
                          (toggleJoinedGame.isPending &&
                            toggleJoinedGame.variables.id === game.id) ||
                          (removeMyGame.isPending && removeMyGame.variables === game.id)
                        }
                        onToggleJoin={() => toggleJoin(game)}
                        onRemove={() => removeGame(game)}
                      />
                    ))}
                  </ul>
                )}
                <FailureAlert failure={failure} list="games" />
              </section>
            </>
          )}
        </div>

        {aside}
      </div>

      <OfferGameDialog
        isOpen={isOffering}
        onOpenChange={setIsOffering}
        viewerRating={myRating}
        courts={courts}
        ratings={ladderRungs}
        onPosted={announcePosted}
      />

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
