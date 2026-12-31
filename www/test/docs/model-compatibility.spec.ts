import { expect, test } from 'vitest';
import { readDoc, SDKS } from '../../src/lib/content';

for (const sdk of SDKS) {
  test(`${sdk} documents the four live provider checks and links to the matrix`, () => {
    const guide = readDoc(sdk, ['guide', 'choosing-model'])?.body ?? '';
    const pages = [
      'start/platforms',
      'platform/openai',
      'platform/anthropic',
      'platform/google',
    ];

    const section = guide.split('## Model compatibility')[1]?.split('\n## ')[0];
    const rows = section
      ?.split('\n')
      .filter((line) => line.startsWith('|'))
      .map((line) =>
        line
          .split('|')
          .slice(1, -1)
          .map((cell) => cell.trim()),
      );

    expect(rows?.[0]).toEqual([
      'Model',
      'Streaming',
      'Structured output',
      'Tool calling',
      'Reasoning',
    ]);
    expect(rows?.slice(2)).toEqual([
      ['`gpt-6-luna`', 'Passed', 'Passed', 'Passed', 'Encrypted'],
      ['`gpt-6.3-astra`', 'Passed', 'Passed', 'Passed', 'Encrypted'],
      [
        '`claude-haiku-5-5`',
        'Passed',
        'Passed',
        'Passed',
        'Summary and encrypted',
      ],
      ['`gemini-4-hydrogen`', 'Passed', 'Passed', 'Passed', 'Summary'],
    ]);
    for (const page of pages) {
      expect(readDoc(sdk, page.split('/'))?.body, page).toContain(
        `/docs/${sdk}/guide/choosing-model#model-compatibility`,
      );
    }
  });
}
