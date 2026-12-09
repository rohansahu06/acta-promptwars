import { useState } from 'react';
import {
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Circle,
  ExternalLink,
  Loader2,
  PauseCircle,
  RefreshCw,
  ShieldAlert,
  Square,
  Wrench,
  X,
  XCircle,
} from 'lucide-react';
import type { ExecutionSession } from '../../shared/types';

interface AgentExecutionTimelineProps {
  session: ExecutionSession;
  onApprove?: (approved: boolean) => void;
  onCancel?: () => void;
  defaultExpanded?: boolean;
}

type StageState = 'completed' | 'active' | 'waiting' | 'failed' | 'pending';

interface TimelineStage {
  number: number;
  label: string;
  detail: string;
  state: StageState;
}

function buildStages(session: ExecutionSession): TimelineStage[] {
  const s = session.status;
  const totalTasks = session.tasks.length;
  const doneTasks = session.tasks.filter((t) => t.status === 'COMPLETED').length;
  const runningTask = session.tasks.find((t) => t.status === 'RUNNING');
  const toolsUsed = Array.from(new Set(session.tasks.map((t) => t.requiredTool)));
  const isTerminal = ['COMPLETED', 'PARTIAL', 'FAILED', 'CANCELLED'].includes(s);

  const stage1: StageState =
    s === 'UNDERSTANDING'
      ? 'active'
      : session.goalAnalysis || totalTasks > 0 || isTerminal
        ? 'completed'
        : 'pending';

  const stage2: StageState =
    s === 'PLANNING'
      ? 'active'
      : totalTasks > 0
        ? 'completed'
        : s === 'FAILED' || s === 'CANCELLED'
          ? 'failed'
          : 'pending';

  const stage3: StageState =
    toolsUsed.length > 0
      ? s === 'PLANNING'
        ? 'active'
        : 'completed'
      : stage2 === 'completed'
        ? 'completed'
        : 'pending';

  const stage4: StageState =
    s === 'AWAITING_APPROVAL'
      ? 'waiting'
      : s === 'RUNNING'
        ? 'active'
        : isTerminal && (doneTasks > 0 || session.toolExecutions.length > 0)
          ? s === 'FAILED' && doneTasks === 0
            ? 'failed'
            : 'completed'
          : s === 'FAILED' || s === 'CANCELLED'
            ? 'failed'
            : 'pending';

  const stage5: StageState = session.report
    ? 'completed'
    : s === 'RUNNING' && totalTasks > 0 && doneTasks === totalTasks
      ? 'active'
      : isTerminal
        ? s === 'FAILED' || s === 'CANCELLED'
          ? 'failed'
          : 'completed'
        : 'pending';

  const stage6: StageState =
    s === 'COMPLETED' || s === 'PARTIAL'
      ? 'completed'
      : s === 'FAILED' || s === 'CANCELLED'
        ? 'failed'
        : 'pending';

  return [
    {
      number: 1,
      label: 'Understanding the request',
      detail: session.goalAnalysis?.mainObjective || 'Parsing objective and constraints',
      state: stage1,
    },
    {
      number: 2,
      label: 'Planning the task',
      detail:
        totalTasks > 0
          ? `${totalTasks} structured task${totalTasks === 1 ? '' : 's'} organized with dependencies`
          : 'Decomposing objective into executable steps',
      state: stage2,
    },
    {
      number: 3,
      label: 'Selecting the appropriate tools',
      detail:
        toolsUsed.length > 0
          ? `Prepared: ${toolsUsed.join(', ')}`
          : 'Matching tasks to allowlisted backend tools',
      state: stage3,
    },
    {
      number: 4,
      label: 'Executing actions',
      detail:
        s === 'AWAITING_APPROVAL'
          ? 'Paused for user confirmation before consequential action'
          : runningTask
            ? `Running: ${runningTask.title}`
            : session.toolExecutions.length > 0
              ? `${doneTasks}/${totalTasks} tasks completed · ${session.toolExecutions.length} tool call${session.toolExecutions.length === 1 ? '' : 's'}`
              : 'Waiting to run planned tool calls',
      state: stage4,
    },
    {
      number: 5,
      label: 'Verifying results',
      detail: session.report
        ? `Validated outputs across ${session.report.completedTasks.length} completed task${session.report.completedTasks.length === 1 ? '' : 's'}`
        : session.adaptations.length > 0
          ? `${session.adaptations.length} adaptive recovery step${session.adaptations.length === 1 ? '' : 's'} verified`
          : 'Checking tool results against expected outputs',
      state: stage5,
    },
    {
      number: 6,
      label: 'Delivering the final output',
      detail:
        s === 'COMPLETED'
          ? 'Final report ready'
          : s === 'PARTIAL'
            ? 'Partial report delivered with noted limitations'
            : s === 'FAILED'
              ? session.error || 'Execution ended with errors'
              : s === 'CANCELLED'
                ? 'Execution cancelled by user'
                : 'Compiling final summary and sources',
      state: stage6,
    },
  ];
}

function StageIcon({ state }: { state: StageState }) {
  switch (state) {
    case 'completed':
      return <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" aria-hidden="true" />;
    case 'active':
      return <Loader2 className="h-4 w-4 shrink-0 animate-spin text-blue-500" aria-hidden="true" />;
    case 'waiting':
      return <PauseCircle className="h-4 w-4 shrink-0 text-amber-500" aria-hidden="true" />;
    case 'failed':
      return <XCircle className="h-4 w-4 shrink-0 text-rose-500" aria-hidden="true" />;
    default:
      return (
        <Circle
          className="h-4 w-4 shrink-0 text-slate-300 dark:text-zinc-700"
          aria-hidden="true"
        />
      );
  }
}

export function AgentExecutionTimeline({
  session,
  onApprove,
  onCancel,
  defaultExpanded = false,
}: AgentExecutionTimelineProps) {
  const [detailsOpen, setDetailsOpen] = useState(defaultExpanded);
  const stages = buildStages(session);
  const isRunning = ['UNDERSTANDING', 'PLANNING', 'RUNNING'].includes(session.status);
  const sources = session.report?.sources ?? [];

  return (
    <div className="rounded-2xl border border-slate-200 bg-slate-50/80 p-4 dark:border-white/[0.08] dark:bg-[#13161c]">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 pb-3 dark:border-white/[0.06]">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-zinc-400">
            <span className="font-medium text-slate-800 dark:text-zinc-200">
              Agent Activity
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              Step {session.stepCount}/{session.maxSteps}
            </span>
            {session.adaptations.length > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400">
                  <RefreshCw className="h-3 w-3" aria-hidden="true" />
                  <span>{session.adaptations.length} adapted</span>
                </span>
              </>
            )}
          </div>
          {session.currentDecision && isRunning && (
            <p className="mt-1 truncate text-xs text-slate-600 dark:text-zinc-400">
              {session.currentDecision}
            </p>
          )}
        </div>

        <div className="flex items-center gap-2">
          {isRunning && onCancel && (
            <button
              type="button"
              onClick={onCancel}
              className="inline-flex items-center gap-1.5 rounded-lg border border-rose-300 px-2.5 py-1 text-xs font-medium text-rose-700 transition-colors hover:bg-rose-50 dark:border-rose-900/70 dark:text-rose-300 dark:hover:bg-rose-950/40"
            >
              <Square className="h-3 w-3" aria-hidden="true" />
              <span>Stop</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setDetailsOpen((prev) => !prev)}
            aria-expanded={detailsOpen}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-white/[0.08] dark:bg-[#191d26] dark:text-zinc-300 dark:hover:bg-[#212632]"
          >
            {detailsOpen ? (
              <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>Execution details</span>
          </button>
        </div>
      </div>

      {/* Inline Approval Gate */}
      {session.status === 'AWAITING_APPROVAL' && session.pendingApproval && onApprove && (
        <div
          role="region"
          aria-label="Approval required"
          className="mt-3 rounded-xl border border-amber-300 bg-amber-50 p-4 dark:border-amber-800/70 dark:bg-amber-950/30"
        >
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-xs font-semibold text-amber-900 dark:text-amber-200">
                <ShieldAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Confirmation needed: {session.pendingApproval.toolName}</span>
              </div>
              <p className="text-xs text-amber-800 dark:text-amber-300">
                {session.pendingApproval.reason}
              </p>
              <p className="text-xs text-amber-700 dark:text-amber-400">
                {session.pendingApproval.actionDescription}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={() => onApprove(false)}
                className="inline-flex items-center gap-1 rounded-lg border border-amber-400 px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100 dark:border-amber-700 dark:text-amber-200 dark:hover:bg-amber-900/50"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Decline</span>
              </button>
              <button
                type="button"
                onClick={() => onApprove(true)}
                className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-500"
              >
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Approve &amp; Continue</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 6-Step Understandable Execution Timeline */}
      <ol className="mt-3 space-y-2.5">
        {stages.map((stage) => (
          <li key={stage.number} className="flex items-start gap-2.5">
            <div className="mt-0.5">
              <StageIcon state={stage.state} />
            </div>
            <div className="min-w-0 flex-1">
              <p
                className={`text-xs font-medium ${
                  stage.state === 'pending'
                    ? 'text-slate-400 dark:text-zinc-500'
                    : 'text-slate-900 dark:text-zinc-100'
                }`}
              >
                {stage.number}. {stage.label}
              </p>
              <p className="text-xs text-slate-500 dark:text-zinc-400">{stage.detail}</p>
            </div>
          </li>
        ))}
      </ol>

      {/* Expandable Execution Details */}
      {detailsOpen && (
        <div className="mt-4 space-y-4 border-t border-slate-200/80 pt-4 dark:border-white/[0.06]">
          {/* Planned Tasks */}
          {session.tasks.length > 0 && (
            <div>
              <p className="mb-2 text-xs font-semibold text-slate-700 dark:text-zinc-300">
                Planned Tasks ({session.tasks.length})
              </p>
              <ul className="space-y-1.5">
                {session.tasks.map((task) => (
                  <li
                    key={task.id}
                    className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-white/[0.06] dark:bg-[#171b23]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-slate-800 dark:text-zinc-100">
                        {task.id}: {task.title}
                      </span>
                      <span className="font-mono text-[11px] text-slate-500 dark:text-zinc-400">
                        {task.status} · {task.requiredTool}
                      </span>
                    </div>
                    {task.resultSummary && (
                      <p className="mt-1 text-emerald-700 dark:text-emerald-400">
                        {task.resultSummary}
                      </p>
                    )}
                    {task.error && (
                      <p className="mt-1 text-rose-600 dark:text-rose-400">{task.error}</p>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Tool Executions */}
          {session.toolExecutions.length > 0 && (
            <div>
              <p className="mb-2 text-xs font-semibold text-slate-700 dark:text-zinc-300">
                Tool Executions ({session.toolExecutions.length})
              </p>
              <ul className="space-y-1.5">
                {session.toolExecutions.map((exec) => (
                  <li
                    key={exec.id}
                    className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-white/[0.06] dark:bg-[#171b23]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 font-mono font-medium text-slate-800 dark:text-zinc-200">
                        <Wrench className="h-3 w-3 text-blue-500" aria-hidden="true" />
                        <span>{exec.toolName}</span>
                      </span>
                      <span className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-zinc-400">
                        {exec.status} · {exec.durationMs}ms
                      </span>
                    </div>
                    <p className="mt-1 text-slate-600 dark:text-zinc-400">{exec.outputSummary}</p>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Adaptation Events */}
          {session.adaptations.length > 0 && (
            <div>
              <p className="mb-2 text-xs font-semibold text-amber-700 dark:text-amber-400">
                Adaptive Recovery Events ({session.adaptations.length})
              </p>
              <ul className="space-y-1.5">
                {session.adaptations.map((adp) => (
                  <li
                    key={adp.id}
                    className="rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs dark:border-amber-900/50 dark:bg-amber-950/30"
                  >
                    <p className="font-medium text-slate-900 dark:text-zinc-100">
                      {adp.taskId} · {adp.strategy}
                    </p>
                    <p className="mt-0.5 text-slate-600 dark:text-zinc-400">{adp.actionTaken}</p>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Grounded Sources */}
          {sources.length > 0 && (
            <div>
              <p className="mb-2 text-xs font-semibold text-slate-700 dark:text-zinc-300">
                Grounded Sources ({sources.length})
              </p>
              <div className="flex flex-wrap gap-2">
                {sources.map((src) => (
                  <a
                    key={src.uri}
                    href={src.uri}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs text-blue-600 hover:underline dark:border-white/[0.08] dark:bg-[#171b23] dark:text-blue-400"
                  >
                    <span className="max-w-[220px] truncate">{src.title}</span>
                    <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                  </a>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
