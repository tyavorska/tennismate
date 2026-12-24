import type { ReactNode } from 'react';
import styles from './Notice.module.css';

type NoticeProps = {
  /** Names the region for screen readers. */
  label: string;
  children: ReactNode;
  /** Buttons that answer the notice. They share one row and get equal width. */
  actions: ReactNode;
};

/**
 * A question that floats over the page, so it never moves the content. The server always renders it,
 * hidden, and a script in the head shows it by setting `data-notice` on `<html>`. It then paints with
 * the page. Added after hydration, it would become the largest element on a phone seconds later.
 */
export function Notice({ label, children, actions }: NoticeProps) {
  return (
    <section className={styles.notice} aria-label={label}>
      <p className={styles.text}>{children}</p>
      <div className={styles.actions}>{actions}</div>
    </section>
  );
}
