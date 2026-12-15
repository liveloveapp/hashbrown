import type { RunAgentInput } from '@ag-ui/core';
import type { ChatRequest, Ollama } from 'ollama';
import type { ActivityCallback } from '@hashbrownai/core';

/**
 * Hashbrown extensions accepted alongside a standard AG-UI run input.
 *
 * @public
 */
export interface OllamaHashbrownRunAgentInput extends RunAgentInput {
  /** Hashbrown semantics layered onto the standard AG-UI run input. */
  /**
   * AG-UI's pass-through extension point. Hashbrown's generation semantics
   * travel in `forwardedProps.hashbrown`.
   */
  forwardedProps?: {
    hashbrown?: {
      /** JSON Schema used for native structured output. */
      responseSchema?: object;
      /** Whether the run is expected to produce generative UI output. */
      ui?: boolean;
    };
  } & Record<string, unknown>;
}

/**
 * Options for streaming an AG-UI run from Ollama.
 *
 * @public
 */
export interface OllamaTextStreamOptions {
  /** Preconfigured Ollama SDK client for advanced transport settings. */
  client?: Ollama;
  /** Ollama host URL used when creating a client for this run. */
  host?: string;
  /** Model selected by the server for this endpoint. */
  model: string;
  /** Standard AG-UI run input plus optional Hashbrown semantics. */
  input: OllamaHashbrownRunAgentInput;
  /** Cancels the provider request when the HTTP request is abandoned. */
  signal?: AbortSignal;
  /**
   * Sends AG-UI activity events alongside the model's output. The callback
   * starts after `RUN_STARTED`, its events merge with the model's in arrival
   * order, and the run's terminal event waits until it settles. A thrown
   * error ends the run with `RUN_ERROR`. See `ActivityCallback` in `@hashbrownai/core`.
   */
  activities?: ActivityCallback;
  /** Customize the Ollama request after AG-UI input has been mapped. */
  transformRequestOptions?: (
    options: ChatRequest & { stream: true },
  ) =>
    (ChatRequest & { stream: true }) | Promise<ChatRequest & { stream: true }>;
}
