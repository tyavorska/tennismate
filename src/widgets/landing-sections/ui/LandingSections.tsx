import type { ReactNode } from 'react';
import type { City } from '@/entities/city';
import { AnalyticsSettingsButton } from '@/features/analytics-consent';
import { ButtonLink, Card, Eyebrow, LogoLink } from '@/shared/ui';
import { HeroAuthCard } from './HeroAuthCard';
import { HeroStage } from './HeroStage';
import { HomeIcon, type HomeIconName } from './HomeIcons';
import styles from './LandingSections.module.css';

const features = [
  {
    icon: 'search',
    title: 'Players at your level',
    text: 'Filter players in your city by level and district. Not sure of your level? Take the quiz.',
  },
  {
    icon: 'ball',
    title: 'Offer or join a game',
    text: 'Post a game with a day, time and court, or join one with a free spot. You book the court yourself.',
  },
  {
    icon: 'chat',
    title: 'Chat and invites',
    text: 'Message a player and propose a court and time. Once they accept, the game is confirmed.',
  },
  {
    icon: 'calendar',
    title: 'Your calendar',
    text: 'Your games and the open games in your city, day by day.',
  },
] as const satisfies ReadonlyArray<{ icon: HomeIconName; title: string; text: string }>;

const devices = [
  {
    icon: 'laptop',
    title: 'Web app',
    text: 'Works in the browser on your phone, tablet or computer',
    live: true,
  },
  {
    icon: 'phone',
    title: 'iPhone app',
    text: 'Planned for the App Store',
    live: false,
  },
  {
    icon: 'phone',
    title: 'Android app',
    text: 'Planned for Google Play',
    live: false,
  },
] as const satisfies ReadonlyArray<{
  icon: HomeIconName;
  title: string;
  text: string;
  live: boolean;
}>;

type LandingSectionsProps = {
  /** The part under test: everything in the hero above the sign-up card. */
  heroCopy: ReactNode;
  /** The cities a new account can start in. */
  cities: readonly City[];
};

/** Everything on the landing page below the header. */
export function LandingSections({ heroCopy, cities }: LandingSectionsProps) {
  return (
    <main>
      <section className={styles.hero} aria-labelledby="hero-heading">
        <div className={styles.heroCopy}>
          {heroCopy}
          <div className={styles.signUp}>
            <HeroAuthCard cities={cities} />
          </div>
        </div>
        <HeroStage />
      </section>

      <section className={styles.features} aria-labelledby="features-heading">
        <div className={styles.intro}>
          <Eyebrow>What you can do today</Eyebrow>
          <h2 id="features-heading" className={styles.heading}>
            Your tennis club in your pocket
          </h2>
          <p className={styles.lead2}>
            Let. is free and runs in your browser, so there is nothing to install.
          </p>
        </div>
        <ul className={styles.cards}>
          {features.map((feature) => (
            <Card as="li" key={feature.title} className={styles.card}>
              <HomeIcon name={feature.icon} />
              <h3 className={styles.cardTitle}>{feature.title}</h3>
              <p className={styles.cardText}>{feature.text}</p>
            </Card>
          ))}
        </ul>
      </section>

      <section className={styles.devices} aria-labelledby="devices-heading">
        <div className={styles.intro}>
          <Eyebrow>Web and mobile</Eyebrow>
          <h2 id="devices-heading" className={styles.heading}>
            Play from any device
          </h2>
        </div>
        <ul className={styles.devicesList}>
          {devices.map((device) => (
            <li key={device.title} className={styles.device}>
              <HomeIcon name={device.icon} />
              <div className={styles.deviceText}>
                <h3 className={styles.deviceTitle}>{device.title}</h3>
                <p className={styles.deviceNote}>{device.text}</p>
              </div>
              <span className={device.live ? styles.deviceTagLive : styles.deviceTag}>
                {device.live ? 'Open now' : 'Coming soon'}
              </span>
            </li>
          ))}
        </ul>

        <div className={styles.cta}>
          <p className={styles.ctaText}>
            Sign up with your email, pick your city and start playing.
          </p>
          <ButtonLink href="/#sign-up" className={styles.ctaLink}>
            Create your free account
          </ButtonLink>
        </div>
      </section>

      <footer className={styles.footer}>
        <LogoLink href="/" className={styles.footerLogo} />
        <p className={styles.footerText}>
          Made for tennis players. Let. does not book courts, so book yours with the place that runs
          it.
        </p>
        <AnalyticsSettingsButton />
      </footer>
    </main>
  );
}
