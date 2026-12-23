import { dehydrate, HydrationBoundary, QueryClient } from '@tanstack/react-query';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { calendarQueries } from '@/entities/game';
import { noteQueries } from '@/entities/note';
import { getCurrentUser } from '@/server/auth';
import { listCourts } from '@/server/courts';
import { listCalendarEvents } from '@/server/games';
import { listNotes } from '@/server/notes';
import { getProfile } from '@/server/profiles';
import { todayIn } from '@/shared/lib';
import { CalendarPage } from '@/views/calendar';
import { isoDateSchema, visibleRange, weekOffsetFor } from '@/widgets/month-calendar';
import { routes } from '@/shared/config';

export const metadata: Metadata = { title: 'My calendar | Let.' };

const searchParamsSchema = z.object({ day: z.string().optional() });

export default async function Page(props: PageProps<'/calendar'>) {
  const user = await getCurrentUser();
  if (user === undefined) redirect(routes.signIn);
  const viewer = getProfile(user);
  if (viewer === undefined) redirect(routes.chooseCity);

  const { day } = searchParamsSchema.catch({}).parse(await props.searchParams);
  const today = todayIn(new Date(), viewer.city.timezone);
  const initialDay = isoDateSchema.safeParse(day);

  // The first five weeks and the notes are handed over, so the calendar opens with them in place.
  const { from, to } = visibleRange(
    today,
    initialDay.success ? weekOffsetFor(today, initialDay.data) : 0,
  );
  const queryClient = new QueryClient();
  await Promise.all([
    queryClient.prefetchQuery({
      queryKey: calendarQueries.range(from, to).queryKey,
      queryFn: () => listCalendarEvents(user, from, to),
    }),
    queryClient.prefetchQuery({
      queryKey: noteQueries.list().queryKey,
      queryFn: () => listNotes(user),
    }),
  ]);

  return (
    <HydrationBoundary state={dehydrate(queryClient)}>
      <CalendarPage
        today={today}
        day={day}
        timeZone={viewer.city.timezone}
        courts={listCourts(viewer.city.id)}
        viewerRating={viewer.rating}
      />
    </HydrationBoundary>
  );
}
