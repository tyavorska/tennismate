import type { ReactNode } from 'react';
import styles from './LegalDocument.module.css';

type LegalDocumentProps = {
  title: string;
  /** The day the text last changed, as `2026-12-22`. */
  updatedOn: string;
  children: ReactNode;
};

const dateFormat = new Intl.DateTimeFormat('en-GB', { dateStyle: 'long', timeZone: 'UTC' });

/** A page of plain text with headings and lists: the terms and the privacy policy. */
export function LegalDocument({ title, updatedOn, children }: LegalDocumentProps) {
  return (
    <main className={styles.page}>
      <h1 className={styles.title}>{title}</h1>
      <p className={styles.updated}>
        Last updated <time dateTime={updatedOn}>{dateFormat.format(new Date(updatedOn))}</time>
      </p>
      <div className={styles.text}>{children}</div>
    </main>
  );
}
