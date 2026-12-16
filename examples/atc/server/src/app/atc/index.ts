import { createAtcAgent } from '../../b4run/agent';
import { DEFAULT_ATC_MODEL, parseReasoningEffort } from '../../run-handler';

export default createAtcAgent({
  model: process.env['OPENAI_MODEL'] ?? DEFAULT_ATC_MODEL,
  reasoningEffort: parseReasoningEffort(process.env['OPENAI_REASONING_EFFORT']),
});
