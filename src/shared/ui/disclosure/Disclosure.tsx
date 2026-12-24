'use client';

import type { ReactNode, Ref } from 'react';
import { Button, Disclosure as AriaDisclosure, DisclosurePanel } from 'react-aria-components';
import { Icon } from '../icon/Icon';
import styles from './Disclosure.module.css';

type DisclosureProps = {
  /** Content of the button that opens and closes the panel. It names both. */
  trigger: ReactNode;
  /** Lets the button take focus when the panel closes around the focused control. */
  triggerRef?: Ref<HTMLButtonElement>;
  isExpanded: boolean;
  onExpandedChange: (isExpanded: boolean) => void;
  /** Runs when the press ends. Move focus here: a key still held down would type into the new place. */
  onTriggerPress?: () => void;
  children: ReactNode;
};

/** One quiet line that opens the content under it. */
export function Disclosure({
  trigger,
  triggerRef,
  isExpanded,
  onExpandedChange,
  onTriggerPress,
  children,
}: DisclosureProps) {
  return (
    <AriaDisclosure isExpanded={isExpanded} onExpandedChange={onExpandedChange}>
      <Button slot="trigger" ref={triggerRef} className={styles.trigger} onPress={onTriggerPress}>
        {trigger}
        <Icon name="chevron" className={styles.chevron} />
      </Button>
      <DisclosurePanel>
        <div className={styles.content}>{children}</div>
      </DisclosurePanel>
    </AriaDisclosure>
  );
}
