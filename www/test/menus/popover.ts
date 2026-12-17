import { fireEvent } from '@testing-library/react';
import { vi } from 'vitest';

/** Models popover visibility and toggle events together so only open menus receive focus. */
export function stubPopover(target: HTMLElement) {
  const toggle = (newState: 'open' | 'closed') => {
    if (newState === 'open') target.style.display = 'block';
    else target.style.removeProperty('display');
    fireEvent(target, Object.assign(new Event('toggle'), { newState }));
  };
  target.showPopover = vi.fn(() => toggle('open'));
  target.hidePopover = vi.fn(() => toggle('closed'));
}

/** Clicks a popover trigger and supplies native visibility behavior missing in jsdom. */
export function openPopover(trigger: HTMLElement) {
  const target = document.getElementById(
    trigger.getAttribute('popovertarget') ?? '',
  );
  if (!target?.hasAttribute('popover'))
    throw new Error('Missing popover target');

  fireEvent.click(trigger);
  if (typeof target.showPopover !== 'function') {
    stubPopover(target);
    target.showPopover();
  }
}
