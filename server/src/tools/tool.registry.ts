import crypto from 'node:crypto';
import { Type, type FunctionDeclaration } from '@google/genai';
import type {
  ExecutionSession,
  SourceReference,
  ToolExecutionRecord,
  ToolName,
} from '../../../src/shared/types.js';
import { config } from '../config/env.js';
import { AppError } from '../middleware/errorHandler.js';
import {
  analyzeDatasetToolArgsSchema,
  calculatorToolArgsSchema,
  generateReportToolArgsSchema,
  researchToolArgsSchema,
  taskManagerArgsSchema,
} from '../schemas/validation.js';
import { evaluateMathExpression } from './calculator.tool.js';
import { runDataAnalysisTool } from './data-analysis.tool.js';
import { buildFinalReport } from './report.tool.js';
import { runResearchTool } from './research.tool.js';
import { runTaskManagerTool } from './task-manager.tool.js';

export const ALLOWED_TOOLS: readonly ToolName[] = [
  'web_research',
  'calculate',
  'manage_tasks',
  'analyze_dataset',
  'generate_report',
] as const;

export const TOOL_DECLARATIONS: FunctionDeclaration[] = [
  {
    name: 'web_research',
    description:
      'Retrieve real public information from Google Search grounding for a specific factual query.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: {
          type: Type.STRING,
          description: 'Focused search query to research public facts or documentation.',
        },
      },
      required: ['query'],
    },
  },
  {
    name: 'calculate',
    description:
      'Perform deterministic mathematical calculations (arithmetic, powers ^, sqrt, round, min, max, log, percentages).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        expression: {
          type: Type.STRING,
          description: 'Mathematical expression such as "(1250 - 980) / 980 * 100" or "sqrt(144) + 25".',
        },
      },
      required: ['expression'],
    },
  },
  {
    name: 'manage_tasks',
    description:
      'Update or add internal execution tasks when adapting the plan.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        action: {
          type: Type.STRING,
          description: 'One of: add_task, skip_task, update_note',
        },
        taskId: {
          type: Type.STRING,
          description: 'Existing task ID for skip_task or update_note.',
        },
        title: {
          type: Type.STRING,
          description: 'Short title when action is add_task.',
        },
        description: {
          type: Type.STRING,
          description: 'Task description when action is add_task.',
        },
        requiredTool: {
          type: Type.STRING,
          description: 'Tool name when action is add_task.',
        },
        reason: {
          type: Type.STRING,
          description: 'Reason or updated note.',
        },
      },
      required: ['action'],
    },
  },
  {
    name: 'analyze_dataset',
    description:
      'Run deterministic statistical profiling, anomaly detection, and trend forecasting on an uploaded dataset ID.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        datasetId: {
          type: Type.STRING,
          description: 'ID of an uploaded dataset.',
        },
        focus: {
          type: Type.STRING,
          description: 'Optional focus aspect such as anomalies or forecast.',
        },
      },
      required: ['datasetId'],
    },
  },
  {
    name: 'generate_report',
    description:
      'Compile the structured final execution report from verified completed/failed tasks and actual tool outputs.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        executiveSummary: {
          type: Type.STRING,
          description: 'Concise summary grounded strictly in observed execution outcomes.',
        },
        findings: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: 'Verified findings directly observed from tool results.',
        },
        limitations: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: 'Any real errors, missing data, or scope limitations encountered.',
        },
      },
      required: ['executiveSummary'],
    },
  },
];

function withTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new AppError(504, 'TOOL_TIMEOUT', `Tool "${label}" timed out after ${timeoutMs}ms.`));
    }, timeoutMs);
    promise
      .then((val) => {
        clearTimeout(timer);
        resolve(val);
      })
      .catch((err) => {
        clearTimeout(timer);
        reject(err);
      });
  });
}

export function isToolAllowed(name: string): name is ToolName {
  return (ALLOWED_TOOLS as readonly string[]).includes(name);
}

export function validateToolArgs(toolName: ToolName, rawArgs: Record<string, unknown>): Record<string, unknown> {
  switch (toolName) {
    case 'web_research':
      return researchToolArgsSchema.parse(rawArgs);
    case 'calculate':
      return calculatorToolArgsSchema.parse(rawArgs);
    case 'manage_tasks':
      return taskManagerArgsSchema.parse(rawArgs);
    case 'analyze_dataset':
      return analyzeDatasetToolArgsSchema.parse(rawArgs);
    case 'generate_report':
      return generateReportToolArgsSchema.parse(rawArgs);
  }
}

export async function executeValidatedTool(options: {
  session: ExecutionSession;
  taskId: string;
  toolName: string;
  rawArgs: Record<string, unknown>;
}): Promise<ToolExecutionRecord> {
  const startedAt = Date.now();
  const id = `exec_${crypto.randomUUID().slice(0, 8)}`;

  if (!isToolAllowed(options.toolName)) {
    return {
      id,
      taskId: options.taskId,
      toolName: 'manage_tasks',
      action: `Blocked unallowlisted tool "${options.toolName}"`,
      args: options.rawArgs,
      status: 'DENIED',
      outputSummary: 'Tool rejected by backend allowlist policy.',
      error: `Tool "${options.toolName}" is not in the strict allowlist.`,
      durationMs: Date.now() - startedAt,
      timestamp: new Date().toISOString(),
    };
  }

  let validatedArgs: Record<string, unknown>;
  try {
    validatedArgs = validateToolArgs(options.toolName, options.rawArgs);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Invalid tool arguments';
    return {
      id,
      taskId: options.taskId,
      toolName: options.toolName,
      action: `Rejected invalid arguments for ${options.toolName}`,
      args: options.rawArgs,
      status: 'FAILED',
      outputSummary: 'Argument validation failed.',
      error: msg,
      durationMs: Date.now() - startedAt,
      timestamp: new Date().toISOString(),
    };
  }

  try {
    let rawOutput: unknown;
    let outputSummary = '';
    let sources: SourceReference[] | undefined;
    let action = '';

    if (options.toolName === 'calculate') {
      const expr = validatedArgs.expression as string;
      action = `Evaluate "${expr}"`;
      const result = evaluateMathExpression(expr);
      rawOutput = { expression: expr, result };
      outputSummary = `${expr} = ${result}`;
    } else if (options.toolName === 'web_research') {
      const query = validatedArgs.query as string;
      action = `Search "${query}"`;
      const res = await withTimeout(runResearchTool(query), config.toolTimeoutMs, 'web_research');
      rawOutput = res;
      sources = res.sources;
      outputSummary =
        res.evidenceSummary.length > 260
          ? `${res.evidenceSummary.slice(0, 260)}...`
          : res.evidenceSummary;
    } else if (options.toolName === 'manage_tasks') {
      const parsed = taskManagerArgsSchema.parse(validatedArgs);
      action = `Task action: ${parsed.action}`;
      const res = runTaskManagerTool(options.session, parsed);
      rawOutput = res;
      outputSummary = res.message;
    } else if (options.toolName === 'analyze_dataset') {
      const datasetId = validatedArgs.datasetId as string;
      const focus = validatedArgs.focus as string | undefined;
      action = `Analyze dataset ${datasetId}`;
      const res = await withTimeout(
        runDataAnalysisTool({ datasetId, focus }),
        config.toolTimeoutMs,
        'analyze_dataset',
      );
      rawOutput = res;
      outputSummary = `Analyzed ${res.datasetName}: ${res.rowCount} rows, ${res.anomaliesCount} anomalies.`;
    } else {
      const parsed = generateReportToolArgsSchema.parse(validatedArgs);
      action = 'Compile final execution report';
      const report = buildFinalReport(options.session, parsed);
      options.session.report = report;
      rawOutput = report;
      outputSummary = `Report generated with outcome ${report.outcome}.`;
    }

    return {
      id,
      taskId: options.taskId,
      toolName: options.toolName,
      action,
      args: validatedArgs,
      status: 'SUCCESS',
      outputSummary,
      rawOutput,
      ...(sources ? { sources } : {}),
      durationMs: Date.now() - startedAt,
      timestamp: new Date().toISOString(),
    };
  } catch (err) {
    const errorMsg = err instanceof Error ? err.message : 'Tool execution error';
    return {
      id,
      taskId: options.taskId,
      toolName: options.toolName,
      action: `Execute ${options.toolName}`,
      args: validatedArgs,
      status: 'FAILED',
      outputSummary: 'Tool execution failed.',
      error: errorMsg,
      durationMs: Date.now() - startedAt,
      timestamp: new Date().toISOString(),
    };
  }
}
