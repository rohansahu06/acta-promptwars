import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Code2 } from 'lucide-react';
import { MarkdownRenderer } from '../../components/common/MarkdownRenderer';
import { ErrorBanner } from '../../components/common/StatusText';
import { actaApi, ApiClientError } from '../../services/api';
import type { DeveloperAnalysisResult, DeveloperOperation } from '../../shared/types';

const SAMPLE_SNIPPET = `export async function fetchUserProfile(userId: string, db: any) {
  const query = "SELECT * FROM users WHERE id = '" + userId + "'";
  const rows = await db.raw(query);
  if (!rows.length) {
    return null;
  }
  return rows[0];
}`;

const OPERATIONS: Array<{ id: DeveloperOperation; label: string }> = [
  { id: 'review', label: 'Code Review' },
  { id: 'debug', label: 'Debug Error' },
  { id: 'tests', label: 'Generate Tests' },
  { id: 'docs', label: 'Generate Docs' },
  { id: 'refactor', label: 'Refactor' },
];

export function DeveloperPage() {
  const location = useLocation();
  const navState = (location.state ?? {}) as { prefillContext?: string };

  const [operation, setOperation] = useState<DeveloperOperation>('review');
  const [language, setLanguage] = useState('TypeScript');
  const [fileName, setFileName] = useState('userRepository.ts');
  const [code, setCode] = useState(SAMPLE_SNIPPET);
  const [errorMessage, setErrorMessage] = useState('');
  const [context, setContext] = useState(navState.prefillContext || '');
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<DeveloperAnalysisResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (navState.prefillContext) setContext(navState.prefillContext);
  }, [navState.prefillContext]);

  async function handleRun(e: React.FormEvent) {
    e.preventDefault();
    if (code.trim().length < 5) {
      setError('Paste at least 5 characters of source code.');
      return;
    }

    setError(null);
    setRunning(true);
    try {
      const res = await actaApi.runDeveloperTool(operation, {
        language,
        fileName: fileName.trim() || undefined,
        code,
        errorMessage: operation === 'debug' ? errorMessage.trim() || undefined : undefined,
        context: context.trim() || undefined,
      });
      setResult(res.result);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Developer analysis failed.');
    } finally {
      setRunning(false);
    }
  }

  return (
    <div className="mx-auto w-full max-w-5xl space-y-6 px-4 py-8 sm:px-6">
      <section className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-white/[0.08] dark:bg-[#13161c]">
        <div>
          <h1 className="font-display text-xl font-semibold text-slate-950 dark:text-white">
            Developer Tools &amp; AI Engineering
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-zinc-400">
            Static code review, root-cause debugging, unit test synthesis, documentation, and refactoring powered by Gemini structured schemas. User-submitted code is never executed.
          </p>
        </div>

        {/* Operation segmented tabs */}
        <div
          role="tablist"
          aria-label="Developer tool operations"
          className="mt-5 inline-flex flex-wrap gap-1 rounded-xl border border-slate-200 bg-slate-100 p-1 dark:border-white/[0.06] dark:bg-[#0d1016]"
        >
          {OPERATIONS.map((op) => (
            <button
              key={op.id}
              type="button"
              role="tab"
              aria-selected={operation === op.id}
              onClick={() => setOperation(op.id)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                operation === op.id
                  ? 'bg-white text-slate-950 shadow-sm dark:bg-[#1b202b] dark:text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-200'
              }`}
            >
              {op.label}
            </button>
          ))}
        </div>

        <form onSubmit={handleRun} className="mt-5 space-y-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label htmlFor="dev-language" className="block text-xs font-medium text-slate-600 dark:text-zinc-400">
                Language
              </label>
              <select
                id="dev-language"
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm dark:border-white/[0.08] dark:bg-[#0d1016]"
              >
                <option value="TypeScript">TypeScript</option>
                <option value="JavaScript">JavaScript</option>
                <option value="Python">Python</option>
                <option value="Go">Go</option>
                <option value="SQL">SQL</option>
              </select>
            </div>
            <div>
              <label htmlFor="dev-filename" className="block text-xs font-medium text-slate-600 dark:text-zinc-400">
                File name (optional)
              </label>
              <input
                id="dev-filename"
                type="text"
                value={fileName}
                onChange={(e) => setFileName(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm dark:border-white/[0.08] dark:bg-[#0d1016]"
              />
            </div>
            <div>
              <label htmlFor="dev-context" className="block text-xs font-medium text-slate-600 dark:text-zinc-400">
                Notes / Focus (optional)
              </label>
              <input
                id="dev-context"
                type="text"
                value={context}
                onChange={(e) => setContext(e.target.value)}
                placeholder="e.g., Check SQL injection and async handling"
                className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm dark:border-white/[0.08] dark:bg-[#0d1016]"
              />
            </div>
          </div>

          {operation === 'debug' && (
            <div>
              <label htmlFor="dev-error" className="block text-xs font-medium text-slate-600 dark:text-zinc-400">
                Error message or stack trace
              </label>
              <textarea
                id="dev-error"
                rows={2}
                value={errorMessage}
                onChange={(e) => setErrorMessage(e.target.value)}
                placeholder="Paste the exact runtime error or stack trace..."
                className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 p-3 font-mono text-xs dark:border-white/[0.08] dark:bg-[#0d1016]"
              />
            </div>
          )}

          <div>
            <label htmlFor="dev-code" className="block text-xs font-medium text-slate-600 dark:text-zinc-400">
              Source code
            </label>
            <textarea
              id="dev-code"
              rows={9}
              value={code}
              onChange={(e) => setCode(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 p-3.5 font-mono text-xs leading-relaxed text-slate-900 focus:border-blue-500 focus:outline-none dark:border-white/[0.08] dark:bg-[#0d1016] dark:text-zinc-100"
            />
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={running}
              className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-500 disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              <Code2 className="h-4 w-4" aria-hidden="true" />
              <span>{running ? 'Analyzing...' : `Run ${OPERATIONS.find((o) => o.id === operation)?.label}`}</span>
            </button>
          </div>
        </form>

        {error && (
          <div className="mt-4">
            <ErrorBanner message={error} onDismiss={() => setError(null)} />
          </div>
        )}
      </section>

      {/* Output Panel */}
      {result && (
        <section className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-white/[0.08] dark:bg-[#13161c]">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3 dark:border-white/[0.06]">
            <h2 className="font-display text-base font-semibold">
              {OPERATIONS.find((o) => o.id === result.operation)?.label} Output
            </h2>
            <span className="font-mono text-xs text-slate-500 dark:text-zinc-400">
              {result.language} · {result.fileName || 'untitled'}
            </span>
          </div>

          <div className="mt-3">
            <MarkdownRenderer content={result.summary} />
          </div>

          {result.testExecutionNote && (
            <div className="mt-3 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">
              {result.testExecutionNote}
            </div>
          )}

          {result.findings.length > 0 && (
            <div className="mt-5 space-y-3">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Findings ({result.findings.length})
              </h3>
              <ul className="divide-y divide-slate-100 dark:divide-white/[0.06]">
                {result.findings.map((f, idx) => (
                  <li key={idx} className="py-3 text-sm">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span
                        className={`font-mono font-semibold uppercase ${
                          f.severity === 'critical' || f.severity === 'high'
                            ? 'text-rose-600 dark:text-rose-400'
                            : f.severity === 'medium'
                              ? 'text-amber-600 dark:text-amber-400'
                              : 'text-blue-600 dark:text-blue-400'
                        }`}
                      >
                        {f.severity}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="text-slate-500 dark:text-zinc-400">{f.category}</span>
                      {f.lineReference && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono text-slate-600 dark:text-zinc-400">
                            {f.lineReference}
                          </span>
                        </>
                      )}
                    </div>
                    <p className="mt-1 font-medium text-slate-900 dark:text-zinc-100">{f.title}</p>
                    <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-zinc-400">
                      {f.explanation}
                    </p>
                    <p className="mt-1.5 text-xs text-emerald-700 dark:text-emerald-400">
                      Suggested fix: {f.suggestedFix}
                    </p>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {result.generatedCode && (
            <div className="mt-5 space-y-2">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Generated Output
              </h3>
              <MarkdownRenderer
                content={`\`\`\`${result.language.toLowerCase()}\n${result.generatedCode}\n\`\`\``}
              />
            </div>
          )}

          {result.howToRun && (
            <div className="mt-4 text-xs text-slate-600 dark:text-zinc-400">
              <span className="font-semibold text-slate-800 dark:text-zinc-200">How to run: </span>
              <span className="font-mono">{result.howToRun}</span>
            </div>
          )}

          {result.tradeOffs && result.tradeOffs.length > 0 && (
            <div className="mt-4">
              <h3 className="text-xs font-semibold text-slate-800 dark:text-zinc-200">
                Refactoring Trade-offs
              </h3>
              <ul className="mt-1 list-disc space-y-1 pl-5 text-xs text-slate-600 dark:text-zinc-400">
                {result.tradeOffs.map((t, i) => (
                  <li key={i}>{t}</li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
