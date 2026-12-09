import { useEffect, useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Download, ExternalLink, Play, RefreshCw, Square, Wrench } from 'lucide-react';
import { AgentExecutionTimeline } from '../../components/common/AgentExecutionTimeline';
import { MarkdownRenderer } from '../../components/common/MarkdownRenderer';
import { ErrorBanner, StatusText } from '../../components/common/StatusText';
import { actaApi, ApiClientError } from '../../services/api';
import type { ExecutionSession } from '../../shared/types';

const EXAMPLE_GOALS = [
  'Research Cloud Run pricing vs Cloud Functions for an API handling 2M requests/month, calculate estimated monthly compute cost for 200ms average duration, and produce a structured comparison report.',
  'Research the core features of the @google/genai TypeScript SDK, compare structured JSON output vs function calling, and compile an engineering summary report.',
  'Calculate compound growth of a $12,000 infrastructure budget growing 14% annually over 5 years, verify the yearly breakdown, and summarize findings in a final report.',
];

function downloadReportMarkdown(session: ExecutionSession) {
  if (!session.report) return;
  const r = session.report;
  const lines = [
    `# ACTA Execution Report — ${r.sessionId}`,
    '',
    `**Original Goal:** ${r.originalGoal}`,
    `**Outcome:** ${r.outcome}`,
    `**Generated At:** ${r.generatedAt}`,
    '',
    '## Executive Summary',
    r.executiveSummary,
    '',
    '## Completed Tasks',
    ...(r.completedTasks.length > 0
      ? r.completedTasks.map((t) => `- **${t.id} (${t.title}):** ${t.resultSummary}`)
      : ['- None']),
    '',
    '## Failed Tasks',
    ...(r.failedTasks.length > 0
      ? r.failedTasks.map((t) => `- **${t.id} (${t.title}):** ${t.error}`)
      : ['- None']),
    '',
    '## Skipped Tasks',
    ...(r.skippedTasks.length > 0
      ? r.skippedTasks.map((t) => `- **${t.id} (${t.title}):** ${t.reason}`)
      : ['- None']),
    '',
    '## Findings',
    ...(r.findings.length > 0 ? r.findings.map((f) => `- ${f}`) : ['- None']),
    '',
    '## Sources',
    ...(r.sources.length > 0 ? r.sources.map((s) => `- [${s.title}](${s.uri})`) : ['- None']),
    '',
    '## Limitations',
    ...(r.limitations.length > 0 ? r.limitations.map((l) => `- ${l}`) : ['- None']),
  ];
  const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `acta-report-${r.sessionId}.md`;
  a.click();
  URL.revokeObjectURL(url);
}

export function AutonomousPage() {
  const location = useLocation();
  const navState = (location.state ?? {}) as {
    prefillGoal?: string;
    sessionId?: string;
    datasetId?: string;
  };

  const [goal, setGoal] = useState(navState.prefillGoal || '');
  const [datasetId, setDatasetId] = useState(navState.datasetId || '');
  const [requireApproval, setRequireApproval] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [session, setSession] = useState<ExecutionSession | null>(null);
  const [recentSessions, setRecentSessions] = useState<ExecutionSession[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (navState.prefillGoal) setGoal(navState.prefillGoal);
    if (navState.datasetId) setDatasetId(navState.datasetId);
    if (navState.sessionId) {
      void actaApi
        .getSession(navState.sessionId)
        .then((res) => setSession(res.session))
        .catch(() => {});
    }
  }, [navState.prefillGoal, navState.sessionId, navState.datasetId]);

  const loadHistory = async () => {
    try {
      const h = await actaApi.getHistory();
      setRecentSessions(h.executions);
    } catch {
      // Ignore background history refresh failure
    }
  };

  useEffect(() => {
    void loadHistory();
  }, []);

  const isPolling = useMemo(() => {
    if (!session) return false;
    return ['UNDERSTANDING', 'PLANNING', 'RUNNING'].includes(session.status);
  }, [session]);

  useEffect(() => {
    if (!isPolling || !session) return;
    const timer = setInterval(async () => {
      try {
        const res = await actaApi.getSession(session.id);
        setSession(res.session);
        if (!['UNDERSTANDING', 'PLANNING', 'RUNNING'].includes(res.session.status)) {
          void loadHistory();
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Lost connection while polling session.');
      }
    }, 900);
    return () => clearInterval(timer);
  }, [isPolling, session?.id]);

  async function handleExecute(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = goal.trim();
    if (trimmed.length < 5) {
      setError('Please describe your goal in at least 5 characters.');
      return;
    }

    setError(null);
    setSubmitting(true);
    try {
      const res = await actaApi.executeGoal({
        goal: trimmed,
        requireApprovalForExternalActions: requireApproval,
        ...(datasetId.trim() ? { datasetId: datasetId.trim() } : {}),
      });
      setSession(res.session);
      void loadHistory();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to launch execution.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleApproval(approved: boolean) {
    if (!session) return;
    setError(null);
    try {
      const res = await actaApi.approveSession(session.id, approved);
      setSession(res.session);
      void loadHistory();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to process approval.');
    }
  }

  async function handleCancel() {
    if (!session) return;
    setError(null);
    try {
      const res = await actaApi.cancelSession(session.id);
      setSession(res.session);
      void loadHistory();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to cancel execution.');
    }
  }

  const completedCount = session?.tasks.filter((t) => t.status === 'COMPLETED').length ?? 0;

  return (
    <div className="mx-auto w-full max-w-5xl space-y-6 px-4 py-8 sm:px-6">
      {/* Goal Input Panel */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-white/[0.08] dark:bg-[#13161c]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="font-display text-xl font-semibold text-slate-950 dark:text-white">
              Autonomous Goal Execution
            </h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-zinc-400">
              Submit a multi-step objective. ACTA plans dependencies, invokes allowlisted backend tools, evaluates real outputs, and adapts on errors.
            </p>
          </div>
          {datasetId && (
            <span className="font-mono text-xs text-blue-600 dark:text-blue-400">
              Attached dataset: {datasetId}
            </span>
          )}
        </div>

        <form onSubmit={handleExecute} className="mt-5 space-y-4">
          <div>
            <label htmlFor="autonomous-goal" className="block text-xs font-medium text-slate-600 dark:text-zinc-400">
              Goal description
            </label>
            <textarea
              id="autonomous-goal"
              rows={3}
              value={goal}
              onChange={(e) => setGoal(e.target.value)}
              placeholder="Describe the objective, constraints, calculations, or research outputs ACTA should execute..."
              className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none dark:border-white/[0.08] dark:bg-[#0d1016] dark:text-zinc-100 dark:placeholder:text-zinc-500"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4">
            <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-zinc-400">
              <input
                type="checkbox"
                checked={requireApproval}
                onChange={(e) => setRequireApproval(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
              />
              <span>Require user confirmation before consequential actions</span>
            </label>

            <div className="flex items-center gap-3">
              {isPolling && (
                <button
                  type="button"
                  onClick={handleCancel}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-rose-300 px-3.5 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50 dark:border-rose-800/70 dark:text-rose-300 dark:hover:bg-rose-950/40"
                >
                  <Square className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Stop Execution</span>
                </button>
              )}
              <button
                type="submit"
                disabled={submitting || isPolling}
                className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-500 disabled:opacity-60 whitespace-nowrap shrink-0"
              >
                <Play className="h-4 w-4" aria-hidden="true" />
                <span>{submitting ? 'Planning...' : isPolling ? 'Executing...' : 'Execute Goal'}</span>
              </button>
            </div>
          </div>
        </form>

        <div className="mt-5 border-t border-slate-100 pt-4 dark:border-white/[0.06]">
          <p className="text-xs font-medium text-slate-500 dark:text-zinc-400">Example multi-step goals</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {EXAMPLE_GOALS.map((sample, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => setGoal(sample)}
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-left text-xs text-slate-700 transition-colors hover:border-blue-500/60 hover:text-slate-900 dark:border-white/[0.08] dark:bg-[#0d1016] dark:text-zinc-300 dark:hover:text-white"
              >
                Example {idx + 1}: {sample.slice(0, 62)}...
              </button>
            ))}
          </div>
        </div>

        {error && (
          <div className="mt-4">
            <ErrorBanner message={error} onDismiss={() => setError(null)} />
          </div>
        )}
      </section>

      {/* Live Execution Workspace */}
      {session ? (
        <div className="space-y-6" aria-live="polite">
          {/* Understandable 6-step timeline + approval gate */}
          <AgentExecutionTimeline
            session={session}
            onApprove={handleApproval}
            onCancel={handleCancel}
          />

          {/* Objective & Status Header */}
          <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-white/[0.08] dark:bg-[#13161c]">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4 dark:border-white/[0.06]">
              <div className="space-y-1">
                <div className="flex items-center gap-3 text-xs text-slate-500 dark:text-zinc-400">
                  <span className="font-mono">{session.id}</span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">
                    Step {session.stepCount} of {session.maxSteps}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">
                    {completedCount}/{session.tasks.length} tasks completed
                  </span>
                </div>
                <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                  {session.goalAnalysis?.mainObjective || session.goal}
                </h2>
              </div>
              <StatusText status={session.status} />
            </div>

            <div className="mt-4 grid gap-4 md:grid-cols-2">
              <div>
                <p className="text-xs font-medium text-slate-500 dark:text-zinc-400">Current Agent Decision</p>
                <p className="mt-1 text-sm text-slate-800 dark:text-zinc-200">
                  {session.currentDecision || 'Initializing...'}
                </p>
              </div>
              <div>
                <p className="text-xs font-medium text-slate-500 dark:text-zinc-400">Expected Outcome</p>
                <p className="mt-1 text-sm text-slate-800 dark:text-zinc-200">
                  {session.goalAnalysis?.expectedOutcome || 'Pending goal analysis'}
                </p>
              </div>
            </div>
          </section>

          {/* Two-column Plan + Tool Activity */}
          <div className="grid gap-6 lg:grid-cols-2">
            {/* Execution Plan */}
            <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-white/[0.08] dark:bg-[#13161c]">
              <h3 className="border-b border-slate-100 pb-3 font-display text-base font-semibold dark:border-white/[0.06]">
                Structured Execution Plan
              </h3>
              {session.tasks.length === 0 ? (
                <p className="py-6 text-sm text-slate-500 dark:text-zinc-400">Generating tasks...</p>
              ) : (
                <ol className="divide-y divide-slate-100 dark:divide-white/[0.06]">
                  {session.tasks.map((task) => (
                    <li key={task.id} className="py-3.5">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-zinc-400">
                            <span className="font-mono font-medium text-slate-700 dark:text-zinc-300">
                              {task.id}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono">{task.requiredTool}</span>
                            {task.dependencies.length > 0 && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span>depends on {task.dependencies.join(', ')}</span>
                              </>
                            )}
                          </div>
                          <p className="mt-1 text-sm font-medium text-slate-900 dark:text-zinc-100">
                            {task.title}
                          </p>
                          <p className="mt-0.5 text-xs text-slate-600 dark:text-zinc-400">
                            {task.description}
                          </p>
                          {task.resultSummary && (
                            <p className="mt-1.5 text-xs text-emerald-700 dark:text-emerald-400">
                              Result: {task.resultSummary}
                            </p>
                          )}
                          {task.error && (
                            <p className="mt-1.5 text-xs text-rose-600 dark:text-rose-400">
                              Error: {task.error}
                            </p>
                          )}
                        </div>
                        <StatusText status={task.status} />
                      </div>
                    </li>
                  ))}
                </ol>
              )}

              {session.adaptations.length > 0 && (
                <div className="mt-4 border-t border-slate-200 pt-4 dark:border-white/[0.06]">
                  <div className="flex items-center gap-2 text-xs font-semibold text-amber-600 dark:text-amber-400">
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Adaptive Replanning Events ({session.adaptations.length})</span>
                  </div>
                  <ul className="mt-2 space-y-2">
                    {session.adaptations.map((adp) => (
                      <li
                        key={adp.id}
                        className="rounded-xl border border-amber-200 bg-amber-50/70 p-3 text-xs dark:border-amber-900/50 dark:bg-amber-950/30"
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
            </section>

            {/* Real Backend Tool Activity */}
            <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-white/[0.08] dark:bg-[#13161c]">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-white/[0.06]">
                <h3 className="font-display text-base font-semibold">Verified Tool Activity</h3>
                <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-zinc-400">
                  {session.toolExecutions.length} call(s)
                </span>
              </div>

              {session.toolExecutions.length === 0 ? (
                <div className="py-8 text-center text-sm text-slate-500 dark:text-zinc-400">
                  Waiting for validated backend tool calls...
                </div>
              ) : (
                <ul className="divide-y divide-slate-100 dark:divide-white/[0.06]">
                  {session.toolExecutions.map((exec) => (
                    <li key={exec.id} className="py-3.5">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-zinc-400">
                            <Wrench className="h-3.5 w-3.5 text-blue-500" aria-hidden="true" />
                            <span className="font-mono font-semibold text-slate-800 dark:text-zinc-200">
                              {exec.toolName}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums">{exec.durationMs}ms</span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono">{exec.taskId}</span>
                          </div>
                          <p className="mt-1 text-xs font-medium text-slate-700 dark:text-zinc-300">
                            {exec.action}
                          </p>
                          <p className="mt-1 text-xs text-slate-600 dark:text-zinc-400">
                            {exec.outputSummary}
                          </p>
                          {exec.error && (
                            <p className="mt-1 text-xs text-rose-600 dark:text-rose-400">
                              {exec.error}
                            </p>
                          )}
                          {exec.sources && exec.sources.length > 0 && (
                            <div className="mt-2 flex flex-wrap gap-3">
                              {exec.sources.slice(0, 4).map((src) => (
                                <a
                                  key={src.uri}
                                  href={src.uri}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 text-xs text-blue-600 hover:underline dark:text-blue-400"
                                >
                                  <span className="max-w-[180px] truncate">{src.title}</span>
                                  <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                                </a>
                              ))}
                            </div>
                          )}
                        </div>
                        <StatusText status={exec.status} />
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>

          {/* Final Execution Report */}
          {session.report && (
            <section className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-white/[0.08] dark:bg-[#13161c]">
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4 dark:border-white/[0.06]">
                <div>
                  <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                    Final Execution Report
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-zinc-400">
                    Outcome: {session.report.outcome} · Tools used:{' '}
                    {session.report.toolsUsed.join(', ') || 'None'}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <a
                    href={actaApi.getSessionReportPdfUrl(session.id)}
                    download={`acta-report-${session.id}.pdf`}
                    className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-500"
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Download PDF</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => downloadReportMarkdown(session)}
                    className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-white/[0.1] dark:text-zinc-200 dark:hover:bg-white/[0.06]"
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Export Markdown</span>
                  </button>
                </div>
              </div>

              <div className="mt-5 space-y-5 text-sm">
                <div>
                  <h4 className="mb-1.5 font-semibold text-slate-900 dark:text-white">Executive Summary</h4>
                  <MarkdownRenderer content={session.report.executiveSummary} />
                </div>

                {session.report.findings.length > 0 && (
                  <div>
                    <h4 className="font-semibold text-slate-900 dark:text-white">Verified Findings</h4>
                    <ul className="mt-2 list-disc space-y-1.5 pl-5 text-slate-700 dark:text-zinc-300">
                      {session.report.findings.map((finding, i) => (
                        <li key={i}>{finding}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {session.report.sources.length > 0 && (
                  <div>
                    <h4 className="font-semibold text-slate-900 dark:text-white">Grounded Sources</h4>
                    <ul className="mt-2 space-y-1">
                      {session.report.sources.map((src) => (
                        <li key={src.uri}>
                          <a
                            href={src.uri}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 text-xs text-blue-600 hover:underline dark:text-blue-400"
                          >
                            <span>{src.title}</span>
                            <ExternalLink className="h-3 w-3" aria-hidden="true" />
                          </a>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {session.report.limitations.length > 0 && (
                  <div>
                    <h4 className="font-semibold text-slate-900 dark:text-white">Limitations &amp; Notes</h4>
                    <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-slate-600 dark:text-zinc-400">
                      {session.report.limitations.map((lim, i) => (
                        <li key={i}>{lim}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </section>
          )}
        </div>
      ) : (
        <section className="rounded-2xl border border-dashed border-slate-300 bg-white/50 p-10 text-center dark:border-white/[0.1] dark:bg-[#13161c]/60">
          <p className="text-sm font-medium text-slate-700 dark:text-zinc-300">
            No active execution session selected
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400">
            Enter a goal above or pick a recent session below to inspect its plan, tool logs, and final report.
          </p>
        </section>
      )}

      {/* Recent Execution Sessions Switcher */}
      {recentSessions.length > 0 && (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-white/[0.08] dark:bg-[#13161c]">
          <h3 className="border-b border-slate-100 pb-3 font-display text-sm font-semibold dark:border-white/[0.06]">
            Previous Execution Sessions
          </h3>
          <ul className="divide-y divide-slate-100 dark:divide-white/[0.06]">
            {recentSessions.slice(0, 6).map((item) => (
              <li key={item.id} className="flex items-center justify-between gap-4 py-2.5">
                <button
                  type="button"
                  onClick={() => setSession(item)}
                  className="min-w-0 flex-1 text-left text-sm font-medium text-slate-800 hover:text-blue-600 dark:text-zinc-200 dark:hover:text-blue-400"
                >
                  <span className="block truncate">{item.goal}</span>
                </button>
                <div className="flex shrink-0 items-center gap-3">
                  <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-zinc-400">
                    {item.toolExecutions.length} tools
                  </span>
                  <StatusText status={item.status} />
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
