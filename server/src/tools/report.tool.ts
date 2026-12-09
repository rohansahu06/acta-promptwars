import type {
  ExecutionSession,
  FinalExecutionReport,
  SourceReference,
  ToolName,
} from '../../../src/shared/types.js';

export function buildFinalReport(
  session: ExecutionSession,
  overrides?: {
    executiveSummary?: string;
    findings?: string[];
    limitations?: string[];
  },
): FinalExecutionReport {
  const completedTasks = session.tasks
    .filter((t) => t.status === 'COMPLETED')
    .map((t) => ({
      id: t.id,
      title: t.title,
      resultSummary: t.resultSummary || 'Completed successfully.',
    }));

  const failedTasks = session.tasks
    .filter((t) => t.status === 'FAILED')
    .map((t) => ({
      id: t.id,
      title: t.title,
      error: t.error || 'Execution failed.',
    }));

  const skippedTasks = session.tasks
    .filter((t) => t.status === 'SKIPPED')
    .map((t) => ({
      id: t.id,
      title: t.title,
      reason: t.error || 'Skipped due to upstream failure or adaptation.',
    }));

  const toolsUsed = Array.from(
    new Set(
      session.toolExecutions
        .filter((e) => e.status === 'SUCCESS')
        .map((e) => e.toolName),
    ),
  ) as ToolName[];

  const sourceMap = new Map<string, SourceReference>();
  for (const exec of session.toolExecutions) {
    for (const src of exec.sources ?? []) {
      if (!sourceMap.has(src.uri)) {
        sourceMap.set(src.uri, src);
      }
    }
  }

  let outcome: FinalExecutionReport['outcome'] = 'FAILED';
  if (completedTasks.length > 0 && failedTasks.length === 0 && skippedTasks.length === 0) {
    outcome = 'SUCCESS';
  } else if (completedTasks.length > 0) {
    outcome = 'PARTIAL';
  }

  const defaultSummary =
    outcome === 'SUCCESS'
      ? `All ${completedTasks.length} planned tasks completed using ${toolsUsed.length} tool(s).`
      : outcome === 'PARTIAL'
        ? `${completedTasks.length} task(s) completed, ${failedTasks.length} failed, and ${skippedTasks.length} skipped.`
        : `Execution ended without completing planned tasks (${failedTasks.length} failed).`;

  const derivedFindings =
    overrides?.findings && overrides.findings.length > 0
      ? overrides.findings
      : completedTasks.map((t) => `${t.title}: ${t.resultSummary}`);

  const derivedLimitations = [...(overrides?.limitations ?? [])];
  if (failedTasks.length > 0) {
    derivedLimitations.push(`${failedTasks.length} task(s) could not be completed after bounded retries.`);
  }
  if (session.adaptations.length > 0) {
    derivedLimitations.push(`Plan was adapted ${session.adaptations.length} time(s) during execution.`);
  }

  return {
    sessionId: session.id,
    originalGoal: session.goal,
    outcome,
    executiveSummary: overrides?.executiveSummary || defaultSummary,
    completedTasks,
    failedTasks,
    skippedTasks,
    toolsUsed,
    findings: derivedFindings,
    sources: Array.from(sourceMap.values()),
    limitations: derivedLimitations,
    generatedAt: new Date().toISOString(),
  };
}
