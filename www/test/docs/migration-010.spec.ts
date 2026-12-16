import { expect, test } from 'vitest';
import { docsMenuSections } from '../../src/components/menus/docs-menu.data';
import { conceptModules } from '../../src/tools/check-docs-examples';
import { readDoc, SDKS } from '../../src/lib/content';

for (const sdk of SDKS) {
  for (const library of ['zod', 'arktype']) {
    test(`${sdk} shows automatic ${library} tool validation alongside the order lookup`, () => {
      const path = ['recipes', 'using-' + library];

      const recipe = readDoc(sdk, path)?.body;

      expect(recipe).toContain('schema: order,');
      expect(recipe).toContain('<hb-workbench lesson="schema-interop">');
      expect(recipe).toContain('ORD-1099');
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
          ]
        : ['useStructuredChat', 'useStructuredCompletion', 'useTool', 'output'];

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
      'replay',
    ]) {
      expect(guide).toContain(term);
      expect(prompt).toContain(term);
    }
  });
}
