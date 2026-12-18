import { createAppDriver } from '../harness/app-driver';
import {
  createTextRunEvents,
  type HashbrownRunInput,
  registerRunFixture,
} from '../harness/agui';
import { openScenario } from '../harness/browser';
import { expect, test } from '../harness/test-fixture';

const answerResponseSchema = {
  $schema: 'http://json-schema.org/draft-07/schema#',
  type: 'object',
  properties: {
    count: { type: 'number', description: 'Result count' },
    answer: { type: 'string', description: 'Answer text' },
  },
  required: ['count', 'answer'],
  additionalProperties: false,
  description: 'Runtime smoke answer',
};

test('streams structured output progressively', async ({ page, aimock }) => {
  const captured: HashbrownRunInput[] = [];
  const delay = 1_000;
  const hygiene = await openScenario(page, aimock, {
    scenario: 'structured',
    register: () =>
      registerRunFixture(
        aimock.aguiMock,
        captured,
        () => true,
        (input) =>
          createTextRunEvents(input, 'structured-answer', [
            '{"count":2,"answer":"det',
            'ermin',
            'istic"}',
          ]),
        delay,
      ),
  });
  const driver = createAppDriver(page);

  await driver.send('Count the results');

  await expect(driver.userMessage()).toHaveJSProperty(
    'textContent',
    'Count the results',
  );
  await driver.expectLoading();
  await expect(driver.structuredAnswer()).toHaveJSProperty('textContent', '');
  await expect(driver.structuredAnswer()).toHaveJSProperty(
    'textContent',
    'det',
  );
  await expect(driver.structuredAnswer()).toHaveJSProperty(
    'textContent',
    'deterministic',
  );
  await expect(driver.structuredCount()).toHaveJSProperty('textContent', '2');
  await driver.expectIdle();
  await expect(driver.error()).toHaveJSProperty('textContent', '');
  await expect(driver.sendingError()).toHaveJSProperty('textContent', '');
  await expect(driver.generatingError()).toHaveJSProperty('textContent', '');
  expect(captured).toHaveLength(1);
  const [input] = captured;
  if (!input) {
    throw new Error('Expected one captured structured run input.');
  }
  expect(input).not.toHaveProperty('hashbrown');
  expect(input.forwardedProps?.hashbrown).toEqual({
    responseSchema: answerResponseSchema,
  });
  expect(
    input.messages.map(({ role, content }) => ({ role, content })),
  ).toEqual([
    { role: 'system', content: 'Runtime smoke system prompt.' },
    { role: 'user', content: 'Count the results' },
  ]);
  expect(input).not.toHaveProperty('responseSchema');
  await hygiene.assertClean();
});

test('U05 the completed tag replaces the provisional preview and only the final result is transformed', async ({
  page,
  aimock,
}) => {
  const captured: HashbrownRunInput[] = [];
  const hygiene = await openScenario(page, aimock, {
    scenario: 'union',
    register: () =>
      registerRunFixture(
        aimock.aguiMock,
        captured,
        () => true,
        (input) =>
          createTextRunEvents(input, 'union-answer', [
            '{"request":{"id":"0042","kind":"book',
            'ing"',
            '}}',
          ]),
        750,
      ),
  });

  await page.getByTestId('send').click();

  await expect(page.getByTestId('preview')).toHaveText('book 0042');
  await expect(page.getByTestId('result')).toBeEmpty();
  await expect(page.getByTestId('preview')).toHaveText('booking 0042');
  await expect(page.getByTestId('result')).toHaveText('42');
  await expect(page.getByTestId('json')).toHaveText('0042');
  expect(captured).toHaveLength(1);
  expect(captured[0].forwardedProps?.hashbrown?.responseSchema).toMatchObject({
    type: 'object',
    properties: {
      request: {
        anyOf: [
          { properties: { kind: { const: 'book' } } },
          { properties: { kind: { const: 'booking' } } },
        ],
      },
    },
  });
  await hygiene.assertClean();
});
