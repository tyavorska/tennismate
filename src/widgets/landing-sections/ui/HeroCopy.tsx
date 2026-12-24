import type { HeroCopy as HeroCopyContent } from '@/entities/landing-hero';
import { Eyebrow } from '@/shared/ui';
// Shared on purpose: a stylesheet of its own becomes one more file that blocks the first paint.
import styles from './LandingSections.module.css';

type HeroCopyProps = {
  copy: HeroCopyContent;
};

export function HeroCopy({ copy }: HeroCopyProps) {
  return (
    <>
      <Eyebrow tone="onDark">{copy.eyebrow}</Eyebrow>
      <h1 id="hero-heading" className={styles.title}>
        <span>{copy.headline}</span>
        <span className={styles.accent}>{copy.accent}</span>
        <span className={styles.ball} aria-hidden="true" />
      </h1>
      <p className={styles.lead}>{copy.lead}</p>
      {copy.points.length > 0 && (
        <ul className={styles.points}>
          {copy.points.map((point) => (
            <li key={point} className={styles.point}>
              {point}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
