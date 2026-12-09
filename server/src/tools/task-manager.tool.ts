import type { AgentTask, ExecutionSession, ToolName } from '../../../src/shared/types.js';
import { AppError } from '../middleware/errorHandler.js';

export interface TaskManagerInput {
  action: 'add_task' | 'skip_task' | 'update_note';
  taskId?: string;
  title?: string;
  description?: string;
  requiredTool?: ToolName;
  reason?: string;
}

export function runTaskManagerTool(
  session: ExecutionSession,
  input: TaskManagerInput,
): { message: string; taskCount: number } {
  const now = new Date().toISOString();

  if (input.action === 'add_task') {
    if (!input.title || !input.description || !input.requiredTool) {
      throw new AppError(
        400,
        'INVALID_TASK_ARGS',
        'add_task requires title, description, and requiredTool.',
      );
    }
    const newId = `task-${session.tasks.length + 1}`;
    const newTask: AgentTask = {
      id: newId,
      title: input.title,
      description: input.description,
      dependencies: [],
      requiredTool: input.requiredTool,
      expectedOutput: input.reason || 'Complete adapted task objective.',
      status: 'PENDING',
      attempts: 0,
      updatedAt: now,
    };
    session.tasks.push(newTask);
    return {
      message: `Added task ${newId}: ${newTask.title}`,
      taskCount: session.tasks.length,
    };
  }

  if (input.action === 'skip_task') {
    if (!input.taskId) {
      throw new AppError(400, 'INVALID_TASK_ARGS', 'skip_task requires taskId.');
    }
    const target = session.tasks.find((t) => t.id === input.taskId);
    if (!target) {
      throw new AppError(404, 'TASK_NOT_FOUND', `Task ${input.taskId} not found.`);
    }
    target.status = 'SKIPPED';
    target.error = input.reason || 'Skipped by task manager.';
    target.updatedAt = now;
    return {
      message: `Marked ${target.id} as SKIPPED.`,
      taskCount: session.tasks.length,
    };
  }

  if (!input.taskId) {
    throw new AppError(400, 'INVALID_TASK_ARGS', 'update_note requires taskId.');
  }
  const target = session.tasks.find((t) => t.id === input.taskId);
  if (!target) {
    throw new AppError(404, 'TASK_NOT_FOUND', `Task ${input.taskId} not found.`);
  }
  target.resultSummary = input.reason || target.resultSummary;
  target.updatedAt = now;
  return {
    message: `Updated note on ${target.id}.`,
    taskCount: session.tasks.length,
  };
}
