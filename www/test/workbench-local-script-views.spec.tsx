// @vitest-environment jsdom
import { fireEvent, render } from '@testing-library/react';
import { expect, onTestFinished, test } from 'vitest';
import { ExposeMarkdownView } from '../examples/quickstart/react/src/ExposeMarkdownWorkbench';
import { SchemaInteropView } from '../examples/quickstart/react/src/SchemaInteropWorkbench';
import { exposeMarkdownFrames } from '../examples/quickstart/runtime/workbench-expose-markdown';
import { schemaInteropFrames } from '../examples/quickstart/runtime/workbench-schema-interop';

test('the exposed component derives its caret from the captured children and handles a citation locally', () => {
  const frames = [...exposeMarkdownFrames()];
  const view = render(<ExposeMarkdownView result={frames[1]} />);
  onTestFinished(() => view.unmount());

  expect(
    view.container.querySelector('.wb-markdown [data-prose-caret]'),
  ).not.toBeNull();
  view.rerender(<ExposeMarkdownView result={frames[3]} />);
  const note = view.getByRole('doc-noteref');
  fireEvent.click(note);

  expect(view.container.querySelector('[data-prose-caret]')).toBeNull();
  expect(view.getByRole('status').textContent).toContain('Return policy');

  view.rerender(<ExposeMarkdownView result={frames[0]} />);
  view.rerender(<ExposeMarkdownView result={frames[3]} />);

  expect(view.queryByRole('status')).toBeNull();
});

test('the pickup table reveals each comparison only at its recorded step', async () => {
  const frames = [];
  for await (const frame of schemaInteropFrames()) frames.push(frame);
  const view = render(<SchemaInteropView result={frames[0]} />);
  onTestFinished(() => view.unmount());

  expect(
    view.getAllByRole('columnheader').map((cell) => cell.textContent),
  ).toEqual(['Input', 'Skillet', 'Zod', 'ArkType']);
  expect(view.queryByText('Local time')).toBeNull();

  view.rerender(<SchemaInteropView result={frames[4]} />);

  expect(
    view.getByRole('row', { name: /No offset Rejected Rejected Local time/ }),
  ).toBeTruthy();
  expect(view.getAllByText('123 ms')).toHaveLength(2);
});
