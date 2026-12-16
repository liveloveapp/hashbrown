import { LocalUiWorkflow } from './local-ui-workflow';
import { LocalMedia } from './local-media';
import { LocalVision } from './local-vision';
import { LocalWorkflow } from './local-workflow';
import { LocalSchemaWorkflow } from './local-schema-workflow';
import { CompletionSmoke } from './completion-smoke';
import { DecisionSmoke } from './decision-smoke';
import { PlainSmoke } from './plain-smoke';
import { UnionSmoke } from './union-smoke';
import { StructuredSmoke } from './structured-smoke';
import { UiSmoke } from './ui-smoke';

type Scenario =
  'plain' | 'tool' | 'structured' | 'union' | 'ui' | 'completion' | 'decision';

function readScenario(): Scenario {
  const scenario = new URL(globalThis.location.href).searchParams.get(
    'scenario',
  );

  return scenario === 'tool' ||
    scenario === 'union' ||
    scenario === 'structured' ||
    scenario === 'ui' ||
    scenario === 'completion' ||
    scenario === 'decision'
    ? scenario
    : 'plain';
}

/** Minimal React fixture shell selected by the scenario query parameter. */
export function App() {
  const scenario = readScenario();
  const localWorkflow =
    new URL(globalThis.location.href).searchParams.get('localWorkflow') ===
    'true';

  const parameters = new URL(globalThis.location.href).searchParams;
  const localVision =
    parameters.get('localModel') === 'webllm' &&
    parameters.get('localMedia') === 'image' &&
    parameters.get('localVision') === '1';
  const localMedia = new URL(globalThis.location.href).searchParams.get(
    'localMedia',
  );
  const localSchemaWorkflow =
    new URL(globalThis.location.href).searchParams.get(
      'localSchemaWorkflow',
    ) === 'true';

  const localUiWorkflow =
    new URL(globalThis.location.href).searchParams.get('localUiWorkflow') ===
    'true';

  return (
    <main data-testid="fixture-ready">
      {localVision ? (
        <LocalVision />
      ) : localMedia === 'image' || localMedia === 'audio' ? (
        <LocalMedia />
      ) : localUiWorkflow ? (
        <LocalUiWorkflow />
      ) : localSchemaWorkflow ? (
        <LocalSchemaWorkflow />
      ) : localWorkflow ? (
        <LocalWorkflow />
      ) : scenario === 'plain' || scenario === 'tool' ? (
        <PlainSmoke scenario={scenario} />
      ) : scenario === 'union' ? (
        <UnionSmoke />
      ) : scenario === 'structured' ? (
        <StructuredSmoke />
      ) : scenario === 'completion' ? (
        <CompletionSmoke />
      ) : scenario === 'decision' ? (
        <DecisionSmoke />
      ) : (
        <UiSmoke />
      )}
    </main>
  );
}
