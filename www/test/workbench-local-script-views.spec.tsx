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

test('only validated lookup results display a decision', () => {
  const frames = [...schemaInteropFrames()];
  const view = render(<SchemaInteropView result={frames[1]} />);
  onTestFinished(() => view.unmount());

  expect(view.container.textContent).not.toContain('Eligible for return');
  view.rerender(<SchemaInteropView result={frames[4]} />);

  expect(view.container.textContent).toContain('Eligible for return');
  expect(view.container.textContent).toContain('ORD-1099');
});

test('the rejected order has its own visible decision and reason', () => {
  const result = [...schemaInteropFrames()][4];

  const view = render(<SchemaInteropView result={result} />);
  onTestFinished(() => view.unmount());

  const rejection = view.container.querySelector('[data-status="failure"]');
  expect(rejection?.textContent).toContain('ORD-1099');
  expect(rejection?.textContent).toContain('another account');
});
