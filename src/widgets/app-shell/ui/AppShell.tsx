import type { ReactNode } from 'react';
import type { Player } from '@/entities/player';
import { InboxButton, InboxProvider } from '@/features/inbox';
import { ThemeToggle } from '@/features/toggle-theme';
import { ButtonLink, LogoLink } from '@/shared/ui';
import { AccountMenu } from './AccountMenu';
import { NavLink } from './NavLink';
import styles from './AppShell.module.css';
import { routes } from '@/shared/config';

type AppShellProps = {
  viewer: Player;
  children: ReactNode;
};

export function AppShell({ viewer, children }: AppShellProps) {
  return (
    <InboxProvider viewer={{ id: viewer.id, timezone: viewer.city.timezone }}>
      <div className={styles.shell}>
        <header className={styles.header}>
          <div className={styles.bar}>
            <div className={styles.brand}>
              <LogoLink href={routes.players} className={styles.logo} />
              <p className={styles.city}>
                <span className={styles.cityDot} aria-hidden="true" />
                {viewer.city.name}
              </p>
            </div>

            <nav className={styles.nav} aria-label="Main">
              <ul className={styles.navList}>
                {/* <li>
                  <NavLink href={routes.home}>Home</NavLink>
                </li> */}
                <li>
                  <NavLink href={routes.players}>Players</NavLink>
                </li>
                <li>
                  <NavLink href={routes.calendar}>My calendar</NavLink>
                </li>
              </ul>
            </nav>

            <div className={styles.actions}>
              <InboxButton />
              <ThemeToggle />
              <ButtonLink href="/players?offer=1" className={styles.freeToPlay}>
                <span>
                  I&apos;m free <span className={styles.freeToPlayRest}>to play</span>
                </span>
              </ButtonLink>
              <AccountMenu viewer={viewer} />
            </div>
          </div>
        </header>

        <main className={styles.content}>{children}</main>

        <footer className={styles.footer}>
          <p>
            Court data ©{' '}
            <a href="https://www.openstreetmap.org/copyright" className={styles.footerLink}>
              OpenStreetMap contributors
            </a>
            . City data from{' '}
            <a href="https://www.geonames.org/" className={styles.footerLink}>
              GeoNames
            </a>{' '}
            (CC BY 4.0).
          </p>
        </footer>
      </div>
    </InboxProvider>
  );
}
