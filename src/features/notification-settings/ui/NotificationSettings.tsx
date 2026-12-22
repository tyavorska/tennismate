'use client';

import { Switch } from '@/shared/ui';
import styles from './NotificationSettings.module.css';

export function NotificationSettings() {
  return (
    <div className={styles.list} role="group" aria-label="Notifications">
      <Switch isDisabled aria-describedby="email-notifications-note">
        Email me about invites and cancelled games
      </Switch>
      <p id="email-notifications-note" className={styles.note}>
        Coming soon. Until then, check your messages here in Let.
      </p>
    </div>
  );
}
