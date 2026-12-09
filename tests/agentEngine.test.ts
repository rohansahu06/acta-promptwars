import { describe, expect, it } from 'vitest';
import type { AgentTask, ExecutionSession, ToolExecutionRecord } from '../src/shared/types.js';
import { planFailureRecovery } from '../server/src/agent/replanner.js';
import { evaluateToolOutcome } from '../server/src/agent/result-evaluator.js';
import { buildFinalReport } from '../server/src/tools/report.tool.js';
import { runTaskManagerTool } from '../server/src/tools/task-manager.tool.js';

function makeSession(): ExecutionSession {
  const now = new Date().toISOString();
  return {
    id: 'sess_unit',
    goal: 'Unit test workflow',
    status: 'RUNNING',
    tasks: [
      {
        id: 'task-1',
        title: 'Compute growth',
        description: 'Run math calc',
        dependencies: [],
        requiredTool: 'calculate',
        expectedOutput: 'Numeric result',
        status: 'COMPLETED',
        attempts: 1,
        resultSummary: '100 * 1.2 = 120',
        updatedAt: now,
      },
      {
        id: 'task-2',
        title: 'Fetch missing dataset',
        description: 'Analyze missing ID',
        dependencies: ['task-1'],
        requiredTool: 'analyze_dataset',
        expectedOutput: 'Dataset summary',
        status: 'FAILED',
        attempts: 2,
        error: 'DATASET_NOT_FOUND',
        updatedAt: now,
      },
    ],
    toolExecutions: [
      {
        id: 'exec-1',
        taskId: 'task-1',
        toolName: 'calculate',
        action: 'Evaluate 100 * 1.2',
        args: { expression: '100 * 1.2' },
        status: 'SUCCESS',
        outputSummary: '100 * 1.2 = 120',
        durationMs: 2,
        timestamp: now,
      },
    ],
    adaptations: [],
    stepCount: 2,
    maxSteps: 12,
    createdAt: now,
    updatedAt: now,
  };
}

describe('Agent Lifecycle, Evaluation, Replanning & Reporting', () => {
  it('evaluates success and unrecoverable failures accurately', () => {
    const task: AgentTask = {
      id: 'task-1',
      title: 'Test',
      description: 'Test',
      dependencies: [],
      requiredTool: 'calculate',
      expectedOutput: 'Number',
      status: 'RUNNING',
      attempts: 1,
      updatedAt: new Date().toISOString(),
    };
    const okExec: ToolExecutionRecord = {
      id: 'e1',
      taskId: 'task-1',
      toolName: 'calculate',
      action: 'calc',
      args: { expression: '1+1' },
      status: 'SUCCESS',
      outputSummary: '1+1 = 2',
      durationMs: 1,
      timestamp: new Date().toISOString(),
    };
    expect(evaluateToolOutcome(task, okExec, 2).succeeded).toBe(true);

    const fatalExec: ToolExecutionRecord = {
      ...okExec,
      status: 'FAILED',
      error: 'DATASET_NOT_FOUND: missing',
    };
    const evalFail = evaluateToolOutcome(task, fatalExec, 2);
    expect(evalFail.succeeded).toBe(false);
    expect(evalFail.shouldRetry).toBe(false);
  });

  it('safely skips unrecoverable failures in replanner without infinite loops', async () => {
    const session = makeSession();
    const decision = await planFailureRecovery({
      goal: session.goal,
      task: session.tasks[1],
      error: 'DATASET_NOT_FOUND',
      canRetry: false,
    });
    expect(decision.recoverable).toBe(false);
    expect(decision.action).toBe('skip_task');
    expect(decision.adaptationEvent.taskId).toBe('task-2');
  });

  it('mutates session tasks safely via task manager tool', () => {
    const session = makeSession();
    const added = runTaskManagerTool(session, {
      action: 'add_task',
      title: 'Compile report',
      description: 'Summarize findings',
      requiredTool: 'generate_report',
    });
    expect(added.taskCount).toBe(3);

    const skipped = runTaskManagerTool(session, {
      action: 'skip_task',
      taskId: 'task-3',
      reason: 'Not needed',
    });
    expect(skipped.message).toContain('SKIPPED');
    expect(session.tasks[2].status).toBe('SKIPPED');
  });

  it('distinguishes PARTIAL outcome in FinalExecutionReport', () => {
    const session = makeSession();
    const report = buildFinalReport(session);
    expect(report.outcome).toBe('PARTIAL');
    expect(report.completedTasks).toHaveLength(1);
    expect(report.failedTasks).toHaveLength(1);
    expect(report.toolsUsed).toEqual(['calculate']);
  });
});
