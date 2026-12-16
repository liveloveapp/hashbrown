'use client';

import { type ReactNode, useCallback, useId, useState } from 'react';
import { useHydrated } from './use-hydrated';
import styles from './WorkbenchLauncher.module.css';

/** Props for {@link WorkbenchLauncherToggle}. */
export interface WorkbenchLauncherToggleProps {
  /** The lesson's display title. */
  readonly title: string;
  /** The panel to reveal; nothing in it mounts until the reader expands. */
  readonly children: ReactNode;
}

/**
 * The launcher card's interactive half: a button that reveals its children
 * (the workbench panel) and moves focus to them. The first expansion mounts the panel.
 * Later collapses preserve the session, including any unsent message.
 */
export function WorkbenchLauncherToggle({
  title,
  children,
}: WorkbenchLauncherToggleProps) {
  const hydrated = useHydrated();
  const [state, setState] = useState<'initial' | 'open' | 'hidden'>('initial');
  const expanded = state === 'open';
  const regionId = useId();
  // Reattach the focus callback each time the existing panel is revealed.
  const focusRegion = useCallback((element: HTMLDivElement | null) => {
    element?.focus({ preventScroll: false });
  }, []);
  return (
    <aside className={styles.launcher} aria-label="Workbench lesson">
      <div className={styles.bar}>
        <p className={styles.copy}>
          Try this in the workbench: <strong>{title}</strong>
        </p>
        <button
          type="button"
          className={styles.button}
          aria-expanded={expanded}
          aria-controls={regionId}
          disabled={!hydrated}
          onClick={() => setState(expanded ? 'hidden' : 'open')}
        >
          {expanded ? 'Hide the workbench' : 'Open the workbench'}
        </button>
      </div>
      <div id={regionId} hidden={!expanded}>
        {state !== 'initial' ? (
          <div
            ref={expanded ? focusRegion : null}
            role="region"
            // Not "<title> workbench": the panel's tablist inside has that name.
            aria-label={`${title} workbench lesson`}
            tabIndex={-1}
            className={styles.region}
          >
            {children}
          </div>
        ) : null}
      </div>
    </aside>
  );
}
