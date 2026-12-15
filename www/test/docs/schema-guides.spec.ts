import { expect, test } from 'vitest';
import { docsMenuSections } from '../../src/components/menus/docs-menu.data';
import { readDoc, SDKS } from '../../src/lib/content';

for (const sdk of SDKS) {
  test(`${sdk} schema recipes are reachable from the menu and related guides`, () => {
    const recipes = ['using-zod', 'using-arktype'];
    const concepts = ['schema', 'functions', 'structured-output', 'components'];

    const links = docsMenuSections(sdk).flatMap((section) =>
      section.links.map((link) => link.href),
    );
    const guides = concepts.map(
      (slug) => readDoc(sdk, ['concept', slug])?.body,
    );

    for (const recipe of recipes) {
      const href = `/docs/${sdk}/recipes/${recipe}`;
      expect(readDoc(sdk, ['recipes', recipe])).toBeDefined();
      expect(links).toContain(href);
      for (const guide of guides) expect(guide).toContain(href);
    }
    expect(guides[0]).toContain('s.fromJsonSchema(');
  });
}
