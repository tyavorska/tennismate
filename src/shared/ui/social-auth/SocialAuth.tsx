import { Button } from '../button/Button';
import styles from './SocialAuth.module.css';

/** Google and Apple, marked as coming soon, and the "or with email" divider that follows them. */
export function SocialAuth() {
  return (
    <>
      <div className={styles.providers}>
        <Button variant="outline" isDisabled>
          Google · coming soon
        </Button>
        <Button variant="outline" isDisabled>
          Apple · coming soon
        </Button>
      </div>
      <p className={styles.divider}>
        <span>or with email</span>
      </p>
    </>
  );
}
