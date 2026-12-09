import type { AgentTask, ToolExecutionRecord } from '../../../src/shared/types.js';

export interface EvaluationOutcome {
  succeeded: boolean;
  reason: string;
  shouldRetry: boolean;
}

export function evaluateToolOutcome(
  task: AgentTask,
  execution: ToolExecutionRecord,
  maxRetries: number,
): EvaluationOutcome {
  if (execution.status === 'DENIED') {
    return {
      succeeded: false,
      reason: execution.error || 'Tool call denied by backend security policy.',
      shouldRetry: task.attempts < maxRetries,
    };
  }

  if (execution.status === 'FAILED') {
    const isUnrecoverable =
      /GEMINI_NOT_CONFIGURED|GEMINI_AUTH_ERROR|DATASET_NOT_FOUND/i.test(execution.error || '');
    return {
      succeeded: false,
      reason: execution.error || 'Tool execution failed.',
      shouldRetry: !isUnrecoverable && task.attempts < maxRetries,
    };
  }

  if (!execution.outputSummary || execution.outputSummary.trim().length < 2) {
    return {
      succeeded: false,
      reason: 'Tool returned an empty output summary.',
      shouldRetry: task.attempts < maxRetries,
    };
  }

  return {
    succeeded: true,
    reason: `Task "${task.title}" satisfied expected output via ${execution.toolName}.`,
    shouldRetry: false,
  };
}
