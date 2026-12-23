import 'server-only';

import { baseline } from './001_baseline';
import { cities } from './002_cities';
import { courtSources } from './003_court_sources';
import { courtElementsPerCity } from './004_court_elements_per_city';
import { conversations } from './005_conversations';
import { messageInvites } from './006_message_invites';
import { gameInvites } from './007_game_invites';
import { deletedUsers } from './008_deleted_users';
import { gameDurations } from './009_game_durations';
import { gameCancellations } from './010_game_cancellations';
import { dayNotes } from './011_day_notes';
import { messageDeliveries } from './012_message_deliveries';
import type { Migration } from './migration';

export const migrations: readonly Migration[] = [
  baseline,
  cities,
  courtSources,
  courtElementsPerCity,
  conversations,
  messageInvites,
  gameInvites,
  deletedUsers,
  gameDurations,
  gameCancellations,
  dayNotes,
  messageDeliveries,
];

export type { Migration } from './migration';
