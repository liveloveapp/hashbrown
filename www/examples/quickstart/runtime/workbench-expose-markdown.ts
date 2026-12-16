import { create, push } from '@cacheplane/json-stream';
import { markdownComponent, s } from '@hashbrownai/core';
import {
  type ExposeMarkdownResult,
  isExposeMarkdownResult,
} from './workbench-local-script-results';
import type { TurnEvidence } from './workbench-result-steps';
export {
  isExposeMarkdownResult,
  type ExposeMarkdownResult,
} from './workbench-local-script-results';

/** Project streamed JSON into the same children node as the SDK's Markdown component. */
export function* exposeMarkdownFrames(): Generator<ExposeMarkdownResult> {
  const definition = markdownComponent({ citations: true });
  const children = definition.props?.['children'];
  if (!s.isHashbrownType(children)) throw new Error('Missing Markdown schema.');
  const props = s.streaming.object(definition.name, { children });
  let stream = create();
  const chunks = [
    ['component', '{"children":"Returns'],
    ['parse', ' are accepted within **30 days**'],
    ['marker', ' with a receipt.[^policy]'],
    [
      'definition',
      '\\n\\n[^policy]: Return policy https://example.com/returns"}',
    ],
  ] as const;
  for (const [stage, chunk] of chunks) {
    stream = push(stream, chunk);
    const node = s.fromJsonAst(props, stream).result;
    if (node.state !== 'match') throw new Error('Incomplete Markdown props.');
    const result = {
      kind: 'expose-markdown',
      stage,
      children: node.value.children,
    };
    if (!isExposeMarkdownResult(result))
      throw new Error('Invalid Markdown node.');
    yield result;
  }
}

/** Connect the exposed prop and its lifecycle to renderer-owned behavior. */
export function exposeMarkdownSteps({ frames, add, framework }: TurnEvidence) {
  for (const item of frames) {
    const { kind, release: result } = item.frame;
    if (result?.kind !== 'expose-markdown') continue;
    const { children } = result;
    if (kind === 'complete')
      add(
        item,
        'render',
        'Renderer',
        'Finalizes the paragraph',
        framework +
          ' reads children.complete to remove the caret. The application owns citation clicks.',
        undefined,
        { label: 'Completed node', data: children },
      );
    if (kind !== 'parsed') continue;
    switch (result.stage) {
      case 'component':
        add(
          item,
          'component',
          'Browser',
          'Exposes only children',
          'The application configures the caret, styles and citation behavior. Only Markdown text can stream in.',
          undefined,
          { label: 'Exposed props', data: { children: 'string' } },
        );
        break;
      case 'parse':
        add(
          item,
          'parse',
          'Hashbrown',
          'Streams Markdown',
          'The children node carries partial text and completion state together.',
          undefined,
          { label: 'Partial node', data: children },
        );
        break;
      case 'marker':
        add(
          item,
          'marker',
          'Hashbrown',
          'Reads a citation marker',
          'The reference arrives before its definition. Prose keeps track of its ID.',
          undefined,
          {
            label: 'Inline marker',
            data: children.partialValue,
            language: 'markdown',
          },
        );
        break;
      case 'definition':
        add(
          item,
          'definition',
          'Hashbrown',
          'Resolves the citation',
          'The matching footnote supplies the title and URL for the inline citation.',
          undefined,
          {
            label: 'Footnote definition',
            data: children.value,
            language: 'markdown',
          },
        );
        break;
    }
  }
}
