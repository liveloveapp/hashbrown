import { expect, test } from 'vitest';
import { isPrivateCoreDiagnostic } from '@hashbrownai-internal/core-diagnostics';

test('the website recognizes the core internal prefix without accepting unmarked names', () => {
  const rule = 'ae-internal-missing-underscore';

  const results = ['ɵreadToolStep', 'readToolStep'].map((name) =>
    isPrivateCoreDiagnostic(rule, name, 'models/tool-step.ts'),
  );

  expect(results).toEqual([true, false]);
});

test('private schema and local transport references are scoped to their own declarations', () => {
  const rule = 'ae-forgotten-export';

  const results = [
    ['StringTypeInternals', 'schema/base.ts'],
    [
      'LanguageModelSession_2',
      'transport/experimental-edge-local-transport.ts',
    ],
    ['LanguageModelSession', 'models/chat.ts'],
    ['PublicInterface', 'schema/base.ts'],
    ['UnexpectedTypeInternals', 'schema/base.ts'],
  ].map(([name, file]) => isPrivateCoreDiagnostic(rule, name, file));

  expect(results).toEqual([true, true, false, false, false]);
});
