import { fireEvent } from '@testing-library/react';

/** Clicks a popover trigger and supplies native visibility behavior missing in jsdom. */
export function openPopover(trigger: HTMLElement) {
  const target = document.getElementById(
    trigger.getAttribute('popovertarget') ?? '',
  );
  if (!target?.hasAttribute('popover'))
    throw new Error('Missing popover target');

  fireEvent.click(trigger);
  if (typeof target.showPopover !== 'function') {
    target.style.display = 'block';
    target.hidePopover = () => target.style.removeProperty('display');
  }
}
