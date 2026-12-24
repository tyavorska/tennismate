import Link from 'next/link';
import type { ReactNode } from 'react';
import styles from './Button.module.css';

type ButtonLinkProps = {
  href: string;
  variant?: 'ball' | 'solid' | 'outlineOnDark';
  className?: string;
  /** Pass `false` to keep the scroll position after navigating. */
  scroll?: boolean;
  children: ReactNode;
};

/** A link that looks like a pill button. Use it to navigate; use `Button` for actions. */
export function ButtonLink({
  href,
  variant = 'ball',
  className,
  scroll,
  children,
}: ButtonLinkProps) {
  const classes = [styles.button, styles.link, styles[variant], className]
    .filter(Boolean)
    .join(' ');
  // Hash links stay native anchors so the page can react to them without a route change.
  if (href.includes('#')) {
    return (
      <a href={href} className={classes}>
        {children}
      </a>
    );
  }
  return (
    <Link href={href} className={classes} scroll={scroll}>
      {children}
    </Link>
  );
}
