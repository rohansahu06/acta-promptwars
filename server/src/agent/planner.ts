import { ThinkingLevel, Type } from '@google/genai';
import { z } from 'zod';
import type { AgentTask, GoalAnalysis, ToolName } from '../../../src/shared/types.js';
import { geminiService } from '../services/gemini.service.js';
import { ALLOWED_TOOLS, isToolAllowed } from '../tools/tool.registry.js';

const plannedTaskSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(3),
  description: z.string().min(5),
  dependencies: z.array(z.string()).default([]),
  requiredTool: z.string(),
  expectedOutput: z.string().min(3),
});

const planResponseSchema = z.object({
  tasks: z.array(plannedTaskSchema).min(2).max(6),
});

export async function generateExecutionPlan(options: {
  goal: string;
  goalAnalysis: GoalAnalysis;
  datasetId?: string;
}): Promise<AgentTask[]> {
  const now = new Date().toISOString();

  const rawPlan = await geminiService.generateStructuredJson({
    systemInstruction: `You are ACTA Stage 2 Task Planner.
Convert the user goal into 2 to 5 concrete, sequential or dependency-linked tasks.
Every task MUST use one of these allowlisted tools: ${ALLOWED_TOOLS.join(', ')}.
The final task should typically use "generate_report" after earlier research/calculation/analysis tasks complete.
Task IDs must be "task-1", "task-2", etc. Dependencies must only reference earlier task IDs to avoid cycles.`,
    prompt: `Goal: ${options.goal}
Objective: ${options.goalAnalysis.mainObjective}
Expected Outcome: ${options.goalAnalysis.expectedOutcome}
Constraints: ${options.goalAnalysis.constraints.join('; ') || 'None'}
Dataset ID: ${options.datasetId || 'None'}`,
    thinkingLevel: ThinkingLevel.LOW,
    schema: {
      type: Type.OBJECT,
      properties: {
        tasks: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              id: { type: Type.STRING },
              title: { type: Type.STRING },
              description: { type: Type.STRING },
              dependencies: { type: Type.ARRAY, items: { type: Type.STRING } },
              requiredTool: { type: Type.STRING },
              expectedOutput: { type: Type.STRING },
            },
            required: ['id', 'title', 'description', 'dependencies', 'requiredTool', 'expectedOutput'],
          },
        },
      },
      required: ['tasks'],
    },
    validate: (data) => planResponseSchema.parse(data),
  });

  const normalizedTasks: AgentTask[] = rawPlan.tasks.map((t, index) => {
    const id = `task-${index + 1}`;
    const validTool: ToolName = isToolAllowed(t.requiredTool) ? t.requiredTool : 'web_research';
    const validDeps = t.dependencies.filter((dep) => {
      const depMatch = /^task-(\d+)$/.exec(dep);
      return Boolean(depMatch && Number(depMatch[1]) >= 1 && Number(depMatch[1]) < index + 1);
    });

    return {
      id,
      title: t.title,
      description: t.description,
      dependencies: validDeps,
      requiredTool: validTool,
      expectedOutput: t.expectedOutput,
      status: 'PENDING',
      attempts: 0,
      updatedAt: now,
    };
  });

  return normalizedTasks;
}
