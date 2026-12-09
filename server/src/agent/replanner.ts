import crypto from 'node:crypto';
import { ThinkingLevel, Type } from '@google/genai';
import { z } from 'zod';
import type { AdaptationEvent, AgentTask, ToolName } from '../../../src/shared/types.js';
import { geminiService } from '../services/gemini.service.js';
import { ALLOWED_TOOLS, isToolAllowed } from '../tools/tool.registry.js';

const replanSchema = z.object({
  recoverable: z.boolean(),
  strategy: z.string().min(3),
  action: z.enum(['retry_with_adjustment', 'switch_tool', 'skip_task']),
  adjustedDescription: z.string().optional(),
  replacementTool: z.string().optional(),
  reason: z.string().min(3),
});

export interface ReplanDecision {
  recoverable: boolean;
  action: 'retry_with_adjustment' | 'switch_tool' | 'skip_task';
  adjustedDescription?: string;
  replacementTool?: ToolName;
  adaptationEvent: AdaptationEvent;
}

export async function planFailureRecovery(options: {
  goal: string;
  task: AgentTask;
  error: string;
  canRetry: boolean;
}): Promise<ReplanDecision> {
  if (/rate limit|429|RESOURCE_EXHAUSTED/i.test(options.error)) {
    if (options.canRetry) {
      await new Promise((resolve) => setTimeout(resolve, 2500));
      return {
        recoverable: true,
        action: 'retry_with_adjustment',
        adaptationEvent: {
          id: `adp_${crypto.randomUUID().slice(0, 8)}`,
          timestamp: new Date().toISOString(),
          taskId: options.task.id,
          reason: options.error,
          strategy: 'Rate-limit cooldown before retrying task without burning extra planning quota.',
          actionTaken: `Paused briefly after rate limit and scheduled retry for ${options.task.id}.`,
        },
      };
    }
    return {
      recoverable: false,
      action: 'skip_task',
      adaptationEvent: {
        id: `adp_${crypto.randomUUID().slice(0, 8)}`,
        timestamp: new Date().toISOString(),
        taskId: options.task.id,
        reason: options.error,
        strategy: 'Graceful skip after rate-limit retries were exhausted.',
        actionTaken: `Skipped ${options.task.id} (${options.task.title}) due to upstream API quota limit.`,
      },
    };
  }

  if (!options.canRetry || !geminiService.isConfigured()) {
    return {
      recoverable: false,
      action: 'skip_task',
      adaptationEvent: {
        id: `adp_${crypto.randomUUID().slice(0, 8)}`,
        timestamp: new Date().toISOString(),
        taskId: options.task.id,
        reason: options.error,
        strategy: 'Graceful skip after unrecoverable error or retry limit.',
        actionTaken: `Marked ${options.task.id} (${options.task.title}) as SKIPPED so dependent reporting can finish safely.`,
      },
    };
  }

  try {
    const decision = await geminiService.generateStructuredJson({
      systemInstruction: `You are ACTA Stage 7 Adaptive Replanner.
A task failed during execution. Decide whether to adjust arguments/instructions, switch to another allowlisted tool (${ALLOWED_TOOLS.join(', ')}), or skip the task.
Never recommend repeating the exact same failing operation unchanged.`,
      prompt: `Goal: ${options.goal}
Failed Task (${options.task.id}): ${options.task.title}
Task Description: ${options.task.description}
Current Tool: ${options.task.requiredTool}
Actual Error: ${options.error}
Attempts Used: ${options.task.attempts}`,
      thinkingLevel: ThinkingLevel.LOW,
      schema: {
        type: Type.OBJECT,
        properties: {
          recoverable: { type: Type.BOOLEAN },
          strategy: { type: Type.STRING },
          action: {
            type: Type.STRING,
            description: 'One of: retry_with_adjustment, switch_tool, skip_task',
          },
          adjustedDescription: { type: Type.STRING },
          replacementTool: { type: Type.STRING },
          reason: { type: Type.STRING },
        },
        required: ['recoverable', 'strategy', 'action', 'reason'],
      },
      validate: (raw) => replanSchema.parse(raw),
    });

    const replacementTool =
      decision.replacementTool && isToolAllowed(decision.replacementTool)
        ? decision.replacementTool
        : undefined;

    return {
      recoverable: decision.recoverable && decision.action !== 'skip_task',
      action: decision.action,
      adjustedDescription: decision.adjustedDescription,
      replacementTool,
      adaptationEvent: {
        id: `adp_${crypto.randomUUID().slice(0, 8)}`,
        timestamp: new Date().toISOString(),
        taskId: options.task.id,
        reason: options.error,
        strategy: decision.strategy,
        actionTaken:
          decision.action === 'switch_tool' && replacementTool
            ? `Switched ${options.task.id} from ${options.task.requiredTool} to ${replacementTool}: ${decision.reason}`
            : decision.action === 'retry_with_adjustment'
              ? `Adjusted ${options.task.id} parameters: ${decision.reason}`
              : `Skipped ${options.task.id}: ${decision.reason}`,
      },
    };
  } catch {
    return {
      recoverable: false,
      action: 'skip_task',
      adaptationEvent: {
        id: `adp_${crypto.randomUUID().slice(0, 8)}`,
        timestamp: new Date().toISOString(),
        taskId: options.task.id,
        reason: options.error,
        strategy: 'Fallback safe skip because replanner call failed.',
        actionTaken: `Skipped ${options.task.id} safely.`,
      },
    };
  }
}
