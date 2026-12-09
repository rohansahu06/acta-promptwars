import { ThinkingLevel, Type } from '@google/genai';
import { z } from 'zod';
import type { AgentTask, GoalAnalysis, ToolName } from '../../../src/shared/types.js';
import { geminiService } from '../services/gemini.service.js';
import { ALLOWED_TOOLS, isToolAllowed } from '../tools/tool.registry.js';

const goalAnalysisSchema = z.object({
  mainObjective: z.string().min(3),
  expectedOutcome: z.string().min(3),
  constraints: z.array(z.string()).default([]),
  requiredTools: z.array(z.string()).default([]),
  requiresApproval: z.boolean().default(false),
  approvalReason: z.string().optional(),
  clarificationQuestion: z.string().optional(),
});

const combinedGoalAndPlanSchema = z.object({
  goalAnalysis: goalAnalysisSchema,
  tasks: z
    .array(
      z.object({
        id: z.string().min(1),
        title: z.string().min(3),
        description: z.string().min(5),
        dependencies: z.array(z.string()).default([]),
        requiredTool: z.string(),
        expectedOutput: z.string().min(3),
      }),
    )
    .min(2)
    .max(5),
});

export async function analyzeGoal(goal: string, datasetId?: string): Promise<GoalAnalysis> {
  const result = await analyzeAndPlanGoal(goal, datasetId);
  return result.goalAnalysis;
}

export async function analyzeAndPlanGoal(
  goal: string,
  datasetId?: string,
): Promise<{ goalAnalysis: GoalAnalysis; tasks: AgentTask[] }> {
  const datasetHint = datasetId
    ? `Uploaded dataset ID "${datasetId}" is attached and can be analyzed via analyze_dataset.`
    : 'No uploaded dataset ID is attached.';

  const raw = await geminiService.generateStructuredJson({
    systemInstruction: `You are ACTA Goal Analyzer & Task Planner.
Perform two steps in one structured response:
1. Extract goalAnalysis: mainObjective, expectedOutcome, constraints, requiredTools, requiresApproval, optional approvalReason/clarificationQuestion.
2. Generate 2 to 5 concrete, sequential or dependency-linked tasks using ONLY allowlisted tools: ${ALLOWED_TOOLS.join(', ')}.
The final task should use "generate_report" after earlier tasks complete.
Task IDs must be "task-1", "task-2", etc., and dependencies may only reference earlier task IDs.
Set requiresApproval=true ONLY if the goal involves external publishing, sending external messages, modifying production systems, financial transactions, or explicitly asks for confirmation.`,
    prompt: `User Goal:\n"""\n${goal}\n"""\nContext: ${datasetHint}`,
    thinkingLevel: ThinkingLevel.LOW,
    schema: {
      type: Type.OBJECT,
      properties: {
        goalAnalysis: {
          type: Type.OBJECT,
          properties: {
            mainObjective: { type: Type.STRING },
            expectedOutcome: { type: Type.STRING },
            constraints: { type: Type.ARRAY, items: { type: Type.STRING } },
            requiredTools: { type: Type.ARRAY, items: { type: Type.STRING } },
            requiresApproval: { type: Type.BOOLEAN },
            approvalReason: { type: Type.STRING },
            clarificationQuestion: { type: Type.STRING },
          },
          required: ['mainObjective', 'expectedOutcome', 'constraints', 'requiredTools', 'requiresApproval'],
        },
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
      required: ['goalAnalysis', 'tasks'],
    },
    validate: (data) => combinedGoalAndPlanSchema.parse(data),
  });

  const filteredTools = raw.goalAnalysis.requiredTools.filter((t): t is ToolName =>
    (ALLOWED_TOOLS as readonly string[]).includes(t),
  );

  const goalAnalysis: GoalAnalysis = {
    mainObjective: raw.goalAnalysis.mainObjective,
    expectedOutcome: raw.goalAnalysis.expectedOutcome,
    constraints: raw.goalAnalysis.constraints,
    requiredTools: filteredTools.length > 0 ? filteredTools : ['web_research', 'generate_report'],
    requiresApproval: raw.goalAnalysis.requiresApproval,
    approvalReason: raw.goalAnalysis.approvalReason || undefined,
    clarificationQuestion: raw.goalAnalysis.clarificationQuestion || undefined,
  };

  const now = new Date().toISOString();
  const tasks: AgentTask[] = raw.tasks.map((t, index) => {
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

  return { goalAnalysis, tasks };
}
