import { createWorkbenchAgentStream } from './workbench-agent';
import { createWorkbenchWorkflowStream } from './workbench-workflows';
import { HashbrownTypeSafe } from '@hashbrownai/typesafe';
import { workbenchSelectionSchema } from '../runtime/workbench-recipes';
import { workbenchDecisionSchema } from '../runtime/workbench';
import { createWorkbenchOpenAIStream } from './workbench-openai';
import type { Express } from 'express';
import {
  createWorkbenchApp,
  type WorkbenchServerOptions,
} from './workbench-app';

/**
 * Builds the workbench app from server environment: OpenAI for chat lessons
 * (required) and TypeSafe for decision lessons (optional; they answer 503
 * without it). The local server and the hosted Vercel function share this.
 */
export function createWorkbenchAppFromEnv(
  env: NodeJS.ProcessEnv,
  options: Pick<WorkbenchServerOptions, 'staticDirectory' | 'maxActive'> = {},
): Express {
  const apiKey = env['OPENAI_API_KEY'];
  const model = env['OPENAI_MODEL'];
  if (!apiKey || !model)
    throw new Error(
      'Set OPENAI_API_KEY and OPENAI_MODEL in the server environment.',
    );

  const decisionKey = env['TYPESAFE_API_KEY'];
  const decisionModel = env['TYPESAFE_MODEL'];
  return createWorkbenchApp({
    ...options,
    decide:
      decisionKey && decisionModel
        ? (request, signal, lesson) =>
            HashbrownTypeSafe.decide({
              apiKey: decisionKey,
              model: decisionModel,
              request,
              schema:
                lesson === 'ui-selection'
                  ? workbenchSelectionSchema
                  : workbenchDecisionSchema,
              signal,
              maxRequestChars: 16_000,
            })
        : undefined,
    stream: createWorkbenchAgentStream({
      classify:
        decisionKey && decisionModel
          ? ({ request, schema, signal }) =>
              HashbrownTypeSafe.decide({
                apiKey: decisionKey,
                model: decisionModel,
                request,
                schema,
                signal,
                maxRequestChars: 16_000,
              })
          : undefined,
      delegate: createWorkbenchWorkflowStream({
        delegate: createWorkbenchOpenAIStream({ apiKey, model }),
      }),
    }),
  });
}

/** Read the loopback server port without accepting named pipes or ephemeral ports. */
export function workbenchPort(value: string | undefined): number {
  if (value === undefined) return 4370;
  const port = Number(value);
  if (!/^\d+$/.test(value) || port < 1 || port > 65535)
    throw new Error('WORKBENCH_PORT must be an integer from 1 to 65535.');
  return port;
}
