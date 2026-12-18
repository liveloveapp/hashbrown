import { expect, test } from 'vitest';
import { docsMenuSections } from '../../src/components/menus/docs-menu.data';
import { conceptModules } from '../../src/tools/check-docs-examples';
import { readDoc, SDKS } from '../../src/lib/content';

for (const sdk of SDKS) {
  test(`${sdk} covers a tool call without an answer and a silent wrapper change`, () => {
    const page = readDoc(sdk, ['migrations', 'v0-10']);

    const [guide, prompt] =
      page?.body.split('<hb-code-example header="migration-prompt.md">') ?? [];

    expect(guide).toContain('`message.json` is `undefined`');
    expect(guide).toContain('`toolCallId`');
    expect(prompt).toContain('toolCallId');
    expect(prompt).toContain('0.9.x conversation');
    expect(prompt).toContain('third type argument');
    expect(prompt).toContain('parse');
  });

  test(`${sdk} uses the structured assistant preview for the workbench plan`, () => {
    const path = ['concept', 'structured-output'];

    const lesson = readDoc(sdk, path)?.body.split(
      '## Explore it in the workbench',
    )[1];

    expect(lesson).toContain('`message.preview`');
    expect(lesson).not.toContain('parsed plan in `content`');
  });

  test(`${sdk} explains when a client tool runs its validator`, () => {
    const path = ['concept', 'functions'];

    const guide = readDoc(sdk, path)?.body;

    expect(guide).toContain('Chat.ToolValidationError');
    expect(guide).toContain('s.InferToolInput');
    expect(guide).toContain('s.fromJsonSchema()');
    expect(guide).not.toMatch(/`(?:Use|Create)ToolOptions`/);
  });

  for (const library of ['zod', 'arktype']) {
    test(`${sdk} shows automatic ${library} tool validation alongside the order lookup`, () => {
      const path = ['recipes', 'using-' + library];

      const recipe = readDoc(sdk, path)?.body;

      expect(recipe).toContain('schema: order,');
      expect(recipe).toContain('<hb-workbench lesson="schema-interop">');
      expect(recipe).toContain('pickup window');
      expect(recipe).not.toMatch(/order\(input\)|order\.(safeParse|parse)\(/);
    });
  }

  test(`${sdk} links the 0.10 migration and includes a standalone upgrade prompt`, () => {
    const path = '/docs/' + sdk + '/migrations/v0-10';
    const apis =
      sdk === 'angular'
        ? [
            'structuredChatResource',
            'structuredCompletionResource',
            'createTool',
            'value()',
            'StructuredCompletionResourceRef',
          ]
        : [
            'useStructuredChat',
            'useStructuredCompletion',
            'useTool',
            'output',
            'UseStructuredCompletionResult',
          ];

    const menu = docsMenuSections(sdk).flatMap((section) =>
      section.links.map((link) => link.href),
    );
    const page = readDoc(sdk, ['migrations', 'v0-10']);
    const [guide, example] =
      page?.body.split('<hb-code-example header="migration-prompt.md">') ?? [];
    const prompt = example?.split('</hb-code-example>')[0];

    expect(menu).toContain(path);
    expect(
      conceptModules(guide ?? '', sdk, 'migrations', 'v0-10'),
    ).toHaveLength(1);
    expect(guide).toContain('<hb-workbench lesson="structured-output">');
    expect(guide).toContain('](#migrate-with-an-ai-assistant)');
    expect(guide).toContain(`@hashbrownai/${sdk}@0.10.0`);
    expect(prompt).toContain('0.9.x to 0.10.0');
    expect(prompt).toContain(path);
    for (const term of [
      ...apis,
      'json',
      'preview',
      'result',
      'validateMessage',
      'Standard Schema',
      's.anyOf()',
      's.fromJsonSchema()',
      'TypeScript 6',
      '@types/node',
      'Chat.StructuredMessageInput',
      'Chat.ToolValidationError',
      'validation.status',
      'replay',
    ]) {
      expect(guide).toContain(term);
      expect(prompt).toContain(term);
    }
  });

  test(`${sdk} quickstart directs existing apps to the current upgrade guide`, () => {
    const path = ['start', 'quick'];

    const upgrade = readDoc(sdk, path)?.body.match(
      /Upgrading an existing app\?.*/,
    )?.[0];

    expect(upgrade).toContain(
      `[Upgrade to v0.10](/docs/${sdk}/migrations/v0-10)`,
    );
    expect(upgrade).not.toContain('testing 0.10');
  });

  test(`${sdk} checks structured validation before enabling trip review`, () => {
    const path = ['recipes', 'natural-language-to-structured-data'];

    const recipe = readDoc(sdk, path)?.body;

    expect(recipe).toMatch(
      /result\.validation(?:\(\))?\.status === 'valid' &&/,
    );
  });

  test(`${sdk} history keeps tool calls without structured answers`, () => {
    const path = ['concept', 'message-history'];

    const history = readDoc(sdk, path)?.body;

    expect(history).toContain('Chat.StructuredMessageInput');
    expect(history).toContain('toolCallId');
  });
}
