import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ErrorBanner, StatusText } from '../../components/common/StatusText';
import { actaApi } from '../../services/api';
import type { HistorySummary } from '../../shared/types';

export function HistoryPage() {
  const [history, setHistory] = useState<HistorySummary | null>(null);
  const [filter, setFilter] = useState<'all' | 'executions' | 'analyses' | 'developer'>('all');
  const [search, setSearch] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void actaApi
      .getHistory()
      .then(setHistory)
      .catch((err) => {
        setError(err instanceof Error ? err.message : 'Unable to load history.');
      });
  }, []);

  const query = search.trim().toLowerCase();

  return (
    <div className="mx-auto w-full max-w-5xl space-y-6 px-4 py-8 sm:px-6">
      <section className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-white/[0.08] dark:bg-[#13161c]">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-xl font-semibold text-slate-950 dark:text-white">
              Session &amp; Analysis History
            </h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-zinc-400">
              Persisted autonomous runs, dataset analyses, and developer reviews stored in the local session store.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <label htmlFor="history-search" className="sr-only">
              Filter history
            </label>
            <input
              id="history-search"
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter records..."
              className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-1.5 text-sm dark:border-white/[0.08] dark:bg-[#0d1016]"
            />
            <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-1 dark:border-white/[0.06] dark:bg-[#0d1016]">
              {(['all', 'executions', 'analyses', 'developer'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setFilter(tab)}
                  className={`rounded-lg px-3 py-1 text-xs font-medium capitalize ${
                    filter === tab
                      ? 'bg-white text-slate-950 shadow-sm dark:bg-[#1b202b] dark:text-white'
                      : 'text-slate-600 dark:text-zinc-400'
                  }`}
                >
                  {tab}
                </button>
              ))}
            </div>
          </div>
        </div>

        {error && (
          <div className="mt-4">
            <ErrorBanner message={error} onDismiss={() => setError(null)} />
          </div>
        )}
      </section>

      {(filter === 'all' || filter === 'executions') && (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-white/[0.08] dark:bg-[#13161c]">
          <h2 className="border-b border-slate-100 pb-3 font-display text-base font-semibold dark:border-white/[0.06]">
            Autonomous Executions ({history?.executions.length ?? 0})
          </h2>
          {!history || history.executions.length === 0 ? (
            <p className="py-6 text-sm text-slate-500 dark:text-zinc-400">
              No autonomous executions recorded yet.
            </p>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-white/[0.06]">
              {history.executions
                .filter((e) => !query || e.goal.toLowerCase().includes(query))
                .map((sess) => (
                  <li key={sess.id} className="flex items-center justify-between gap-4 py-3">
                    <div className="min-w-0">
                      <Link
                        to={`/?session=${encodeURIComponent(sess.id)}`}
                        className="block truncate text-sm font-medium text-slate-900 hover:text-blue-600 dark:text-zinc-100 dark:hover:text-blue-400"
                      >
                        {sess.goal}
                      </Link>
                      <p className="mt-0.5 font-mono text-xs tabular-nums text-slate-500 dark:text-zinc-400">
                        {sess.id} · {sess.tasks.length} tasks · {sess.toolExecutions.length} tool calls ·{' '}
                        {new Date(sess.createdAt).toLocaleString()}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-3">
                      <Link
                        to="/autonomous"
                        state={{ sessionId: sess.id }}
                        className="text-xs font-medium text-blue-600 hover:underline dark:text-blue-400"
                      >
                        Inspect
                      </Link>
                      <StatusText status={sess.status} />
                    </div>
                  </li>
                ))}
            </ul>
          )}
        </section>
      )}

      {(filter === 'all' || filter === 'analyses') && (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-white/[0.08] dark:bg-[#13161c]">
          <h2 className="border-b border-slate-100 pb-3 font-display text-base font-semibold dark:border-white/[0.06]">
            Dataset Analyses ({history?.analyses.length ?? 0})
          </h2>
          {!history || history.analyses.length === 0 ? (
            <p className="py-6 text-sm text-slate-500 dark:text-zinc-400">
              No dataset analyses recorded yet.
            </p>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-white/[0.06]">
              {history.analyses
                .filter((a) => !query || a.datasetName.toLowerCase().includes(query))
                .map((ana) => (
                  <li key={ana.id} className="flex items-center justify-between gap-4 py-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-slate-900 dark:text-zinc-100">
                        {ana.datasetName}
                      </p>
                      <p className="mt-0.5 font-mono text-xs tabular-nums text-slate-500 dark:text-zinc-400">
                        {ana.id} · {ana.rowCount} rows · {ana.anomalies.length} anomalies ·{' '}
                        {new Date(ana.createdAt).toLocaleString()}
                      </p>
                    </div>
                    <span className="font-mono text-xs uppercase text-slate-500 dark:text-zinc-400">
                      {ana.format}
                    </span>
                  </li>
                ))}
            </ul>
          )}
        </section>
      )}

      {(filter === 'all' || filter === 'developer') && (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-white/[0.08] dark:bg-[#13161c]">
          <h2 className="border-b border-slate-100 pb-3 font-display text-base font-semibold dark:border-white/[0.06]">
            Developer Reviews ({history?.developerReviews.length ?? 0})
          </h2>
          {!history || history.developerReviews.length === 0 ? (
            <p className="py-6 text-sm text-slate-500 dark:text-zinc-400">
              No developer engineering reviews recorded yet.
            </p>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-white/[0.06]">
              {history.developerReviews
                .filter(
                  (d) =>
                    !query ||
                    (d.fileName || '').toLowerCase().includes(query) ||
                    d.summary.toLowerCase().includes(query),
                )
                .map((rev) => (
                  <li key={rev.id} className="py-3">
                    <div className="flex items-center justify-between text-xs text-slate-500 dark:text-zinc-400">
                      <span className="font-mono font-semibold uppercase text-blue-600 dark:text-blue-400">
                        {rev.operation} · {rev.language}
                      </span>
                      <span>{new Date(rev.createdAt).toLocaleString()}</span>
                    </div>
                    <p className="mt-1 text-sm font-medium text-slate-900 dark:text-zinc-100">
                      {rev.fileName || 'Untitled snippet'}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-600 dark:text-zinc-400">{rev.summary}</p>
                  </li>
                ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}
