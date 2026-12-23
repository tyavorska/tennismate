import type { Court } from '@/entities/court';
import type { NtrpRating } from '@/entities/player';
import { isoDateSchema, MonthCalendar } from '@/widgets/month-calendar';
import styles from './CalendarPage.module.css';

type CalendarPageProps = {
  /** Today in Kraków as `YYYY-MM-DD`. */
  today: string;
  /** The day to open, from the `day` query parameter. */
  day?: string;
  /** The viewer's city zone, for the times games end. */
  timeZone: string;
  /** The city's courts, for the offer form. */
  courts: readonly Court[];
  viewerRating: NtrpRating;
};

export function CalendarPage({ today, day, timeZone, courts, viewerRating }: CalendarPageProps) {
  const todayIso = isoDateSchema.parse(today);
  const initialDay = isoDateSchema.safeParse(day);

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div className={styles.headerText}>
          <p className={styles.eyebrow}>My calendar</p>
          <h1 className={styles.title}>Your games</h1>
        </div>
        <p className={styles.lead}>
          Your games and the open games in your city. Pick a day to see the details.
        </p>
      </header>

      <MonthCalendar
        todayIso={todayIso}
        timeZone={timeZone}
        initialDay={initialDay.success ? initialDay.data : undefined}
        courts={courts}
        viewerRating={viewerRating}
      />
    </div>
  );
}
