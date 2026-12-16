import type OpenAI from 'openai';

type StreamingRequest = OpenAI.Responses.ResponseCreateParamsStreaming;

/** Control tool availability in the live probe so its second turn must answer. */
export function replayOptions(
  request: StreamingRequest,
  turn: 'lookup' | 'answer',
): StreamingRequest {
  return turn === 'lookup'
    ? { ...request, tool_choice: 'required', parallel_tool_calls: true }
    : { ...request, tool_choice: 'none' };
}
