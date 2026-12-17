'use client';

import {
  type ReactNode,
  type ToggleEvent,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react';
import styles from './DropdownMenu.module.css';

function placePanel(
  trigger: HTMLElement | null,
  panel: HTMLElement | null,
  offsetY: number,
): void {
  if (!trigger || !panel) {
    return;
  }
  const rect = trigger.getBoundingClientRect();
  const { width, height } = panel.getBoundingClientRect();
  const gutter = 8;
  const viewport = window.visualViewport;
  const top = (viewport?.offsetTop ?? 0) + gutter;
  const left = (viewport?.offsetLeft ?? 0) + gutter;
  const right = left + (viewport?.width ?? window.innerWidth) - 2 * gutter;
  const bottom = top + (viewport?.height ?? window.innerHeight) - 2 * gutter;
  const below = rect.bottom + offsetY;
  const above = rect.top - offsetY - height;
  const y = below + height > bottom && above >= top ? above : below;
  panel.style.top = Math.max(top, Math.min(y, bottom - height)) + 'px';
  panel.style.left = Math.max(left, Math.min(rect.left, right - width)) + 'px';
}

function items(panel: HTMLElement) {
  return Array.from(
    panel.querySelectorAll<HTMLElement>(
      ':is([role="menuitem"], [role="menuitemradio"]):not(:disabled)',
    ),
  );
}

/**
 * A keyboard-accessible native popover that opens above the trigger when the
 * options would extend below the visible viewport.
 */
export function DropdownMenu({
  label,
  children,
  triggerClassName,
  triggerLabel,
  menuLabel,
  offsetY = 4,
}: {
  /** Contents of the trigger button. */
  label: ReactNode;
  /** Contents of the panel. */
  children: ReactNode;
  triggerClassName?: string;
  /** Accessible name when the visible trigger needs context. */
  triggerLabel?: string;
  /** Accessible name for the popover when multiple menus share a page. */
  menuLabel?: string;
  offsetY?: number;
}) {
  const menuId = useId();
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const firstIndex = useRef(0);

  // Follow the trigger while open, as the CDK's reposition strategy did.
  useEffect(() => {
    if (!open) {
      return;
    }
    const place = () =>
      placePanel(triggerRef.current, panelRef.current, offsetY);
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    window.visualViewport?.addEventListener('resize', place);
    window.visualViewport?.addEventListener('scroll', place);
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
      window.visualViewport?.removeEventListener('resize', place);
      window.visualViewport?.removeEventListener('scroll', place);
    };
  }, [open, offsetY]);

  return (
    <div
      className={styles.host}
      onBlur={(event) => {
        if (
          open &&
          event.relatedTarget &&
          !event.currentTarget.contains(event.relatedTarget)
        )
          panelRef.current?.hidePopover();
      }}
    >
      <button
        ref={triggerRef}
        type="button"
        className={[styles.trigger, triggerClassName].filter(Boolean).join(' ')}
        popoverTarget={menuId}
        aria-label={triggerLabel}
        aria-controls={menuId}
        aria-expanded={open}
        aria-haspopup="menu"
        onKeyDown={(event) => {
          if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
          event.preventDefault();
          firstIndex.current = event.key === 'ArrowUp' ? -1 : 0;
          panelRef.current?.showPopover();
        }}
      >
        {label}
      </button>
      <div
        ref={panelRef}
        id={menuId}
        popover="auto"
        role="menu"
        aria-label={menuLabel}
        tabIndex={-1}
        className={styles.panel}
        onBeforeToggle={(event: ToggleEvent<HTMLDivElement>) => {
          if (event.newState === 'open') {
            // Hidden popovers have no measurable dimensions until toggle.
            event.currentTarget.style.opacity = '0';
          }
        }}
        onToggle={(event: ToggleEvent<HTMLDivElement>) => {
          setOpen(event.newState === 'open');
          if (event.newState !== 'open') return;
          const panel = event.currentTarget;
          placePanel(triggerRef.current, panel, offsetY);
          panel.style.opacity = '1';
          items(panel).at(firstIndex.current)?.focus({ preventScroll: true });
          firstIndex.current = 0;
        }}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            event.preventDefault();
            event.currentTarget.hidePopover();
            triggerRef.current?.focus({ preventScroll: true });
            return;
          }
          const options = items(event.currentTarget);
          const index = options.findIndex(
            (item) => item === document.activeElement,
          );
          const target = {
            Home: 0,
            End: -1,
            ArrowDown: (index + 1) % options.length,
            ArrowUp: index - 1,
          }[event.key];
          if (target === undefined) return;
          event.preventDefault();
          options.at(target)?.focus({ preventScroll: true });
        }}
        onClick={() => panelRef.current?.hidePopover()}
      >
        {children}
      </div>
    </div>
  );
}
