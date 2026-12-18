import { expect, test } from 'vitest';
import { diagramIdsIn, diagramTargetsIn } from '../src/lib/element-inventory';
import {
  diagramAuditGroups,
  type DiagramGeometry,
  geometryIssues,
  inventoryIssues,
} from '../src/lib/diagram-checks';
const box = (x: number, y: number, width: number, height: number) => ({
  x,
  y,
  width,
  height,
});
const clean: DiagramGeometry = {
  fonts: [{ family: 'Hanken Grotesk', loaded: true }],
  canvas: box(0, 0, 720, 400),
  nodes: [{ id: 'one', box: box(20, 20, 220, 100) }],
  texts: [{ text: 'Title', node: 'one', box: box(40, 40, 80, 20) }],
  viewportWidth: 744,
  documentWidth: 1440,
  windowWidth: 1440,
  naturalWidth: 720,
};
test('inventory ignores code and preserves duplicate actual placements', () => {
  expect(
    diagramIdsIn(
      '`<hb-diagram diagram="fake">`\n\n```html\n<hb-diagram diagram="fake">\n```\n\n<hb-diagram diagram="real"> </hb-diagram>\n<hb-diagram diagram="real"> </hb-diagram>',
    ),
  ).toEqual(['real', 'real']);
});
test('inventory fails missing, duplicated, unknown and empty audit targets', () => {
  expect(inventoryIssues(['one', 'one'], ['one'], ['one'])).not.toEqual([]);
  expect(inventoryIssues(['one'], ['one', 'one'], ['one'])).not.toEqual([]);
  expect(inventoryIssues(['unknown'], ['unknown'], ['one'])).not.toEqual([]);
  expect(inventoryIssues([], [], ['one'])).not.toEqual([]);
});
test('clean geometry passes, mobile contained scrolling is allowed', () => {
  expect(geometryIssues(clean, true)).toEqual([]);
  expect(
    geometryIssues(
      { ...clean, viewportWidth: 286, documentWidth: 320, windowWidth: 320 },
      false,
    ),
  ).toEqual([]);
});
test('detects clipped text, node collision, text collision and labels over nodes', () => {
  expect(
    geometryIssues(
      { ...clean, texts: [{ text: 'Clip', box: box(710, 20, 80, 20) }] },
      true,
    ).join(),
  ).toContain('canvas');
  expect(
    geometryIssues(
      {
        ...clean,
        nodes: [...clean.nodes, { id: 'two', box: box(200, 20, 220, 100) }],
      },
      true,
    ).join(),
  ).toContain('nodes');
  expect(
    geometryIssues(
      {
        ...clean,
        texts: [
          ...clean.texts,
          { text: 'Type', node: 'one', box: box(100, 40, 80, 20) },
        ],
      },
      true,
    ).join(),
  ).toContain('text overlap');
  expect(
    geometryIssues(
      { ...clean, texts: [{ text: 'Edge', box: box(40, 40, 80, 20) }] },
      true,
    ).join(),
  ).toContain('label');
});
test('detects desktop overflow, page overflow and shrunken text', () => {
  expect(
    geometryIssues({ ...clean, viewportWidth: 680 }, true).join(),
  ).toContain('desktop');
  expect(
    geometryIssues({ ...clean, documentWidth: 1500 }, false).join(),
  ).toContain('page');
  expect(
    geometryIssues({ ...clean, naturalWidth: 1020 }, false).join(),
  ).toContain('shrunk');
});

test('fallback geometry cannot pass when a requested font failed', () => {
  expect(
    geometryIssues(
      { ...clean, fonts: [{ family: 'Hanken Grotesk', loaded: false }] },
      true,
    ).join(),
  ).toContain('font');
});

test('discovers nested docs routes and ignores pages containing only code examples', () => {
  expect(
    diagramTargetsIn([
      {
        sdk: 'react',
        slug: ['concept', 'components'],
        body: '<hb-diagram diagram="components"> </hb-diagram>',
      },
      {
        sdk: 'angular',
        slug: ['start', 'quick'],
        body: '`<hb-diagram diagram="example">`',
      },
    ]),
  ).toEqual([{ path: '/docs/react/concept/components', ids: ['components'] }]);
});

test('bounded diagram groups audit every page once at desktop and mobile widths', () => {
  const pages = Object.freeze(['a', 'b', 'c', 'd', 'e']);

  const groups = diagramAuditGroups(pages);

  expect(groups).toHaveLength(4);
  expect([...new Set(groups.map((group) => group.width))].sort()).toEqual([
    1440, 320,
  ]);
  for (const width of [1440, 320]) {
    const batches = groups.filter((group) => group.width === width);
    expect(batches.flatMap((group) => group.pages).sort()).toEqual(pages);
  }
  expect(diagramAuditGroups(['only'])).toHaveLength(2);
});

test('remote diagram auditing uses five balanced batches per width with the full ordered inventory', () => {
  const pages = Object.freeze(Array.from({ length: 104 }, (_, i) => i));

  const groups = diagramAuditGroups(pages, 'deployed');

  expect(groups).toHaveLength(10);
  for (const width of [1440, 320]) {
    const batches = groups.filter((group) => group.width === width);
    expect(batches.map((group) => group.pages.length)).toEqual([
      21, 21, 21, 21, 20,
    ]);
    expect(batches.flatMap((group) => group.pages)).toEqual(pages);
  }
  expect(diagramAuditGroups([], 'deployed')).toEqual([]);
  expect(diagramAuditGroups(['one'], 'deployed')).toHaveLength(2);
});

test('the deployed audit balances multiple diagrams per page without reordering placements', () => {
  const pages = Array.from({ length: 100 }, (_, i) => ({
    id: i,
    ids: Array.from({ length: i >= 20 && i < 40 ? 3 : 1 }, () => 'example'),
  }));

  const groups = diagramAuditGroups(
    pages,
    'deployed',
    (page) => 1 + page.ids.length,
  );

  for (const width of [320, 1440]) {
    const batches = groups.filter((g) => g.width === width);
    const work = batches.map((g) =>
      g.pages.reduce((sum, page) => sum + 1 + page.ids.length, 0),
    );
    expect(batches.flatMap((g) => g.pages)).toEqual(pages);
    expect(Math.max(...work) - Math.min(...work)).toBeLessThanOrEqual(4);
  }
});
