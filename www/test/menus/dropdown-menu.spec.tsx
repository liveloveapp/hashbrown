// @vitest-environment jsdom
import { cleanup, fireEvent, render } from '@testing-library/react';
import { expect, onTestFinished, test, vi } from 'vitest';
import { DropdownMenu } from '../../src/components/menus/DropdownMenu';

function menuAt(x: number, y: number) {
  onTestFinished(cleanup);
  vi.stubGlobal('innerWidth', 375);
  vi.stubGlobal('innerHeight', 667);
  const view = render(
    <DropdownMenu label="Framework" offsetY={6}>
      <button role="menuitemradio" aria-checked="true">
        React
      </button>
      <button role="menuitemradio" disabled aria-checked="false">
        Unavailable
      </button>
      <button role="menuitemradio" aria-checked="false">
        Angular
      </button>
    </DropdownMenu>,
  );
  const button = view.getByRole('button');
  const menu = view.getByRole('menu', { hidden: true });
  vi.spyOn(button, 'getBoundingClientRect').mockReturnValue(
    new DOMRect(x, y, 100, 44),
  );
  vi.spyOn(menu, 'getBoundingClientRect').mockReturnValue(
    new DOMRect(0, 0, 134, 98),
  );
  menu.showPopover = vi.fn(() =>
    fireEvent(menu, Object.assign(new Event('toggle'), { newState: 'open' })),
  );
  menu.hidePopover = vi.fn(() =>
    fireEvent(menu, Object.assign(new Event('toggle'), { newState: 'closed' })),
  );
  return {
    button,
    menu,
    items: view.getAllByRole('menuitemradio', { hidden: true }),
  };
}

test('flips a framework menu above the trigger and keeps it inside the viewport on scroll', () => {
  const { button, menu } = menuAt(270, 598);

  menu.showPopover();
  const flipped = [menu.style.top, menu.style.left];
  vi.mocked(button.getBoundingClientRect).mockReturnValue(
    new DOMRect(12, 110, 100, 44),
  );
  fireEvent.scroll(window);

  expect(flipped).toEqual(['494px', '233px']);
  expect(menu.style.top).toBe('160px');
  expect(menu.style.left).toBe('12px');
});

test('tabbing back through the trigger closes the menu on focus exit', () => {
  const { button, menu } = menuAt(100, 25);

  menu.showPopover();
  button.focus();
  const stayedOpen = !vi.mocked(menu.hidePopover).mock.calls.length;
  fireEvent.blur(button, { relatedTarget: document.body });

  expect(stayedOpen).toBe(true);
  expect(menu.hidePopover).toHaveBeenCalledOnce();
});

test('keyboard navigation wraps, skips disabled items and restores trigger focus on escape', () => {
  const { button, menu, items } = menuAt(100, 25);

  fireEvent.keyDown(button, { key: 'ArrowUp' });
  const firstFocus = document.activeElement;
  fireEvent.keyDown(menu, { key: 'ArrowDown' });
  const nextFocus = document.activeElement;
  fireEvent.keyDown(menu, { key: 'ArrowDown' });
  const lastFocus = document.activeElement;
  fireEvent.keyDown(menu, { key: 'Escape' });

  expect(firstFocus).toBe(items[2]);
  expect(nextFocus).toBe(items[0]);
  expect(lastFocus).toBe(items[2]);
  expect(menu.hidePopover).toHaveBeenCalled();
  expect(document.activeElement).toBe(button);
});
