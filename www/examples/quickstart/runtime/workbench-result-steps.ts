import { releaseSteps } from './workbench-release-steps';
import { advancedSteps } from './workbench-advanced-steps';
import { coreSteps } from './workbench-core-steps';
import type { ResultLesson } from './workbench-guided-lessons';
import { create, finish, push, resolve } from '@cacheplane/partial-markdown';
import type { SourceFocus } from './workbench-source-focus';
import type { WorkbenchFrame, WorkbenchSnapshot } from './workbench';
import { isRecord } from './workbench-capture';

/** A teaching point in a recording, addressed by the original store index. */
export interface ResultStep {
  readonly index: number;
  readonly focus: SourceFocus;
  readonly actor: string;
  readonly title: string;
  readonly explanation: string;
  readonly marker?: string;
  readonly detail?: StepDetail;
}

/** A focused piece of evidence, independent of the full raw event. */
export interface StepDetail {
  readonly label?: string;
  readonly data?: unknown;
  readonly summary?: string;
  readonly language?: 'text' | 'json' | 'markdown';
}

/** A frame and its absolute position in the unfiltered recording. */
export interface TurnFrame {
  readonly index: number;
  readonly frame: WorkbenchFrame;
}

/** Lessons describe the actor independently of the selected framework. */
type AddStep = (
  item: TurnFrame | undefined,
  focus: SourceFocus,
  actor: string,
  title: string,
  explanation: string,
  marker?: string,
  detail?: StepDetail,
) => void;

/** Events available to one lesson while identifying its teaching points. */
export interface TurnEvidence {
  readonly frames: readonly TurnFrame[];
  readonly complete: TurnFrame | undefined;
  readonly framework: string;
  readonly add: AddStep;
}

/** Setup belongs to the first run. A recovery-only recording has no numbered turns. */
export function resultTurns(events: readonly WorkbenchFrame[]): number[] {
  const turns = new Set<number>();
  for (const event of events) if (event.turn > 0) turns.add(event.turn);
  return turns.size ? [...turns] : events.length ? [0] : [];
}

/** Shows the selected answer, including the exact chunk before the next SDK observation. */
export function resultMessages(snapshot: WorkbenchSnapshot) {
  const frame = snapshot.frame;
  const messages = frame?.messages ?? [];
  if (!frame || snapshot.cursor === null) return messages;
  const answer = messages.slice(
    messages.map((message) => message.role).lastIndexOf('user') + 1,
  );
  // Transport frames inherit the previous recipe. Let the renderer read the
  // just-arrived content until the matching parsed frame has been recorded.
  const latest = answer.at(-1);
  if (
    isTextChunk(frame) &&
    latest?.recipe?.kind === 'text' &&
    latest.recipe.markdown !== latest.content
  )
    return [...answer.slice(0, -1), { ...latest, recipe: undefined }];
  return answer;
}

function hasProposal(frame: WorkbenchFrame) {
  return !!(frame.props?.title && frame.props.steps?.length);
}

/** The browser's saved state remains visible until the model's proposal is ready. */
export function resultPlan(snapshot: WorkbenchSnapshot) {
  const frame = snapshot.frame;
  if (snapshot.cursor === null || !frame) return null;
  const plan =
    frame.status === 'complete' && hasProposal(frame)
      ? frame.props
      : frame.application.plan;
  return plan?.title && plan.steps
    ? { title: plan.title, steps: [...plan.steps] }
    : null;
}

function isTextChunk(frame: WorkbenchFrame) {
  return (
    frame.kind === 'event' &&
    isRecord(frame.payload) &&
    frame.payload['type'] === 'TEXT_MESSAGE_CONTENT' &&
    !!frame.json
  );
}

function sendsToolResult(frame: WorkbenchFrame) {
  if (frame.kind !== 'request' || !isRecord(frame.payload)) return false;
  const input = frame.payload['input'];
  if (!isRecord(input) || !Array.isArray(input['messages'])) return false;
  const message: unknown = input['messages'].at(-1);
  return isRecord(message) && message['role'] === 'tool';
}

function toolSteps({ frames, complete, framework, add }: TurnEvidence) {
  const call = frames.find(
    ({ frame }) =>
      frame.kind === 'event' &&
      isRecord(frame.payload) &&
      frame.payload['type'] === 'TOOL_CALL_START' &&
      frame.payload['toolCallName'] === 'readContext',
  );
  const tool = frames.find(
    ({ frame }) =>
      frame.kind === 'tool' &&
      isRecord(frame.payload) &&
      frame.payload['name'] === 'readContext',
  );
  add(
    call,
    'call',
    'Model',
    'Calls readContext()',
    'The model asks the browser for the current plan and revision.',
  );
  const saved = tool?.frame.application.plan;
  if (tool) {
    add(
      tool,
      'handler',
      'Browser',
      saved ? 'Returns the accepted plan' : 'Returns an empty plan',
      `The tool reads revision ${tool.frame.application.revision} without changing it.`,
    );
    add(
      frames.find(
        ({ index, frame }) => index > tool.index && sendsToolResult(frame),
      ),
      'continuation',
      'Hashbrown',
      'Sends the result to the model',
      'Hashbrown includes the tool result in the next request.',
    );
  }
  add(
    frames.find(
      ({ frame }) => isTextChunk(frame) && /"SummaryCard"\s*:/.test(frame.json),
    ),
    'component',
    'Model',
    'Streams a plan',
    'The model streams JSON for the exposed SummaryCard component.',
  );
  const parsed = frames
    .filter(
      ({ frame }) => frame.kind === 'parsed' && frame.props?.steps?.length,
    )
    .at(-1);
  add(
    parsed,
    'schema',
    'Hashbrown',
    'Parses SummaryCard props',
    'Hashbrown resolves the title and steps against the component schema.',
  );
  if (!complete) return;
  if (!hasProposal(complete.frame)) {
    add(
      complete,
      'schema',
      'Hashbrown',
      'No plan to render',
      'The response ended without a plan title and steps.',
    );
    return;
  }
  const steps = complete.frame.props?.steps;
  const shorter =
    saved?.steps[0] === steps?.[0] &&
    saved?.steps[1] &&
    steps?.[1] &&
    steps[1].length < saved.steps[1].length;
  add(
    complete,
    'plan',
    'Renderer',
    shorter ? 'Renders the shorter step' : 'Renders the plan',
    `${framework} renders the proposed plan. Saving it requires a separate user action.`,
  );
}

/** Read the same reference nodes as Prose, excluding code, examples and unrelated definitions. */
function footnote(markdown: string, id?: string) {
  if (!markdown.includes('[^')) return;
  const state = finish(push(create(), markdown));
  const reference = state.nodes.find(
    (node) => node.kind === 'citation-reference' && (!id || node.refId === id),
  );
  if (reference?.kind !== 'citation-reference') return;
  const document = resolve(state);
  const definition =
    document?.type === 'document'
      ? document.citations.get(reference.refId)
      : undefined;
  const link = definition?.children.find(
    (child) => child.type === 'link' || child.type === 'autolink',
  );
  return { marker: '[^' + reference.refId + ']', url: link?.url };
}

function proseSteps({ frames, complete, framework, add }: TurnEvidence) {
  const chunks = frames.filter(({ frame }) => isTextChunk(frame));
  const heading = chunks.find(({ frame }) => /^#{1,6} .+\n/.test(frame.json));
  const first = heading ?? chunks[0];
  const parsed = frames.filter(
    ({ frame }) => frame.kind === 'parsed' && frame.recipe?.kind === 'text',
  );
  const text = parsed.at(-1)?.frame.recipe;
  const markdown =
    text?.kind === 'text' ? text.markdown : chunks.at(-1)?.frame.json;
  add(
    first,
    'markdown',
    'Model',
    heading ? 'Streams a heading' : 'Streams Markdown',
    'The model sends Markdown as text, one chunk at a time.',
  );
  add(
    parsed.find(({ index }) => index > (first?.index ?? -1)),
    'parse',
    'Hashbrown',
    heading ? 'Parses the heading' : 'Parses the text',
    'Prose parses the growing message before the stream finishes.',
  );
  // Leave incremental parsing to Prose while streaming. Verify reference
  // nodes once the answer is complete, never for each partial token.
  if (!complete || !markdown) return;
  const citation = frames
    .filter(
      ({ index, frame }) =>
        index > complete.index && frame.kind === 'choose' && frame.citation,
    )
    .at(-1);
  const note = footnote(markdown, citation?.frame.citation?.id);
  if (note) {
    const marker = chunks.find(({ frame }) => frame.json.includes(note.marker));
    const body =
      marker && parsed.filter(({ index }) => index < marker.index).at(-1);
    add(
      body,
      'render',
      'Renderer',
      /^1\. /m.test(body?.frame.json ?? '')
        ? 'Renders the numbered list'
        : 'Renders the reply',
      `${framework} displays the formatted text as it arrives.`,
    );
    add(
      marker,
      'marker',
      'Model',
      'Adds a footnote',
      'The model includes a reference marker in the answer.',
      note.marker,
    );
    if (note.url)
      add(
        parsed.at(-1),
        'definition',
        'Hashbrown',
        'Matches the footnote to its URL',
        'Prose connects the reference marker to its definition.',
        note.marker + ':',
      );
  }
  add(
    citation ?? complete,
    citation ? 'citation' : 'render',
    'Renderer',
    citation ? 'Shows an inline citation' : 'Renders the answer',
    citation
      ? 'The reader selected this reference. A citation does not verify the answer.'
      : framework + ' renders the completed Markdown response.',
    citation ? note?.marker : undefined,
  );
}

/** Map a turn's actual evidence to chronologically ordered teaching points. */
export function resultSteps(
  events: readonly WorkbenchFrame[],
  turn: number,
  lesson: ResultLesson,
  framework: string,
  turns: readonly number[] = resultTurns(events),
): readonly ResultStep[] {
  const frames: TurnFrame[] = [];
  events.forEach((frame, index) => {
    if (
      frame.turn === turn ||
      (frame.turn === 0 &&
        turn === turns[0] &&
        lesson !== 'tools' &&
        lesson !== 'prose')
    )
      frames.push({ frame, index });
  });
  const steps: ResultStep[] = [];
  const add: AddStep = (
    item,
    focus,
    actor,
    title,
    explanation,
    marker,
    detail,
  ) => {
    if (item && item.index > (steps.at(-1)?.index ?? -1))
      steps.push({
        index: item.index,
        focus,
        actor: actor === 'Renderer' ? framework : actor,
        title,
        explanation,
        ...(marker ? { marker } : {}),
        ...(detail ? { detail } : {}),
      });
  };
  const complete = frames.find(
    ({ frame }) => frame.kind === 'complete' && frame.status === 'complete',
  );
  const evidence = { frames, complete, framework, add };
  switch (lesson) {
    case 'tool-grouping':
    case 'subagents':
    case 'http-retries':
      releaseSteps(lesson, evidence);
      break;
    case 'tools':
      toolSteps(evidence);
      break;
    case 'prose':
      proseSteps(evidence);
      break;
    case 'agent-decisions':
    case 'json-parser':
    case 'natural-forms':
    case 'message-history':
    case 'save-text-conversations':
    case 'shared-state':
    case 'activities':
    case 'interrupts':
    case 'local-models':
    case 'javascript-runtime':
    case 'server-threads':
    case 'public-endpoint':
    case 'production-recovery':
      advancedSteps(lesson, evidence);
      break;
    default:
      coreSteps(lesson, evidence);
  }
  const last = frames.at(-1);
  if (last?.frame.status === 'error' || last?.frame.status === 'cancelled') {
    const cancelled = last.frame.status === 'cancelled';
    add(
      last,
      cancelled ? 'cancel' : 'error',
      'Hashbrown',
      cancelled ? 'Request cancelled' : 'Request failed',
      'Any partial output remains available for inspection.',
    );
  }
  if (!steps.length && last?.frame.status === 'loading') {
    add(
      last,
      'prompt',
      'Hashbrown',
      'Sends your prompt',
      lesson === 'tool-grouping' ||
        lesson === 'subagents' ||
        lesson === 'http-retries'
        ? 'Waiting for the scripted response.'
        : 'Waiting for the first response from the model.',
    );
  }
  // An SDK can publish its initial state before a user or server action.
  if (!steps.length && turn !== 0)
    add(
      last,
      'prompt',
      'Browser',
      'Recorded state',
      'Inspect the available events for this turn.',
    );
  return steps;
}
