import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, BarChart3, Bot, Download, Upload } from 'lucide-react';
import { ErrorBanner } from '../../components/common/StatusText';
import { actaApi, ApiClientError } from '../../services/api';
import type { DatasetAnalysis } from '../../shared/types';

const SAMPLE_CSV = `month,region,requests_k,latency_ms,cost_usd
2026-01,us-central1,410,142,184
2026-02,us-central1,445,148,198
2026-03,us-central1,490,145,215
2026-04,asia-south1,520,151,231
2026-05,asia-south1,565,156,249
2026-06,europe-west1,610,162,271
2026-07,us-central1,655,159,289
2026-08,us-central1,1180,295,540
2026-09,asia-south1,720,164,316
2026-10,europe-west1,765,167,338`;

function exportAnalysisJson(analysis: DatasetAnalysis) {
  const blob = new Blob([JSON.stringify(analysis, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `acta-analysis-${analysis.id}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

export function IntelligencePage() {
  const navigate = useNavigate();
  const [datasetName, setDatasetName] = useState('cloud-telemetry-2026.csv');
  const [format, setFormat] = useState<'csv' | 'json'>('csv');
  const [content, setContent] = useState(SAMPLE_CSV);
  const [analyzing, setAnalyzing] = useState(false);
  const [analysis, setAnalysis] = useState<DatasetAnalysis | null>(null);
  const [datasetId, setDatasetId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 1_500_000) {
      setError('File exceeds the 1.5 MB limit.');
      return;
    }
    const detectedFormat: 'csv' | 'json' = file.name.toLowerCase().endsWith('.json')
      ? 'json'
      : 'csv';
    setDatasetName(file.name);
    setFormat(detectedFormat);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setContent(reader.result);
        setError(null);
      }
    };
    reader.readAsText(file);
  }

  async function handleAnalyze(e: React.FormEvent) {
    e.preventDefault();
    if (!content.trim()) {
      setError('Provide CSV or JSON dataset content before running analysis.');
      return;
    }
    setError(null);
    setAnalyzing(true);
    try {
      const res = await actaApi.analyzeDataset({
        datasetName: datasetName.trim() || 'uploaded-dataset',
        format,
        content,
        includeAiInterpretation: true,
      });
      setDatasetId(res.datasetId);
      setAnalysis(res.analysis);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Dataset analysis failed.');
    } finally {
      setAnalyzing(false);
    }
  }

  const maxGroupSum =
    analysis?.groupedSummary?.groups.reduce((m, g) => Math.max(m, g.sum), 0) || 1;

  const forecastPoints = analysis?.forecast.supported ? analysis.forecast.points : [];
  const forecastMax =
    forecastPoints.reduce((m, p) => Math.max(m, p.upperBound, p.value), 0) || 1;
  const forecastMin =
    forecastPoints.reduce((m, p) => Math.min(m, p.lowerBound, p.value), forecastMax) || 0;
  const forecastRange = Math.max(forecastMax - forecastMin, 1);

  return (
    <div className="mx-auto w-full max-w-5xl space-y-6 px-4 py-8 sm:px-6">
      {/* Dataset Upload & Configuration */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-white/[0.08] dark:bg-[#13161c]">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="font-display text-xl font-semibold text-slate-950 dark:text-white">
              Dataset Intelligence &amp; Prediction
            </h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-zinc-400">
              All metrics, missing/duplicate counts, z-score anomalies, and OLS trend forecasts are computed deterministically on the backend before Gemini interprets them.
            </p>
          </div>
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-white/[0.08] dark:bg-[#0d1016] dark:text-zinc-200 dark:hover:bg-white/[0.06]">
            <Upload className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Upload CSV / JSON</span>
            <input
              type="file"
              accept=".csv,.json,text/csv,application/json"
              onChange={handleFileChange}
              className="sr-only"
            />
          </label>
        </div>

        <form onSubmit={handleAnalyze} className="mt-5 space-y-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label htmlFor="dataset-name" className="block text-xs font-medium text-slate-600 dark:text-zinc-400">
                Dataset name
              </label>
              <input
                id="dataset-name"
                type="text"
                value={datasetName}
                onChange={(e) => setDatasetName(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm dark:border-white/[0.08] dark:bg-[#0d1016]"
              />
            </div>
            <div>
              <label htmlFor="dataset-format" className="block text-xs font-medium text-slate-600 dark:text-zinc-400">
                Format
              </label>
              <select
                id="dataset-format"
                value={format}
                onChange={(e) => setFormat(e.target.value as 'csv' | 'json')}
                className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm dark:border-white/[0.08] dark:bg-[#0d1016]"
              >
                <option value="csv">CSV</option>
                <option value="json">JSON</option>
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="dataset-content" className="block text-xs font-medium text-slate-600 dark:text-zinc-400">
              Dataset payload (sample pre-loaded; replace or upload your own)
            </label>
            <textarea
              id="dataset-content"
              rows={6}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 p-3.5 font-mono text-xs text-slate-900 focus:border-blue-500 focus:outline-none dark:border-white/[0.08] dark:bg-[#0d1016] dark:text-zinc-100"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => {
                setDatasetName('cloud-telemetry-2026.csv');
                setFormat('csv');
                setContent(SAMPLE_CSV);
              }}
              className="text-xs font-medium text-blue-600 hover:underline dark:text-blue-400"
            >
              Reset to sample telemetry CSV
            </button>

            <button
              type="submit"
              disabled={analyzing}
              className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-500 disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              <BarChart3 className="h-4 w-4" aria-hidden="true" />
              <span>{analyzing ? 'Analyzing...' : 'Run Analysis'}</span>
            </button>
          </div>
        </form>

        {error && (
          <div className="mt-4">
            <ErrorBanner message={error} onDismiss={() => setError(null)} />
          </div>
        )}
      </section>

      {/* Analysis Results */}
      {analysis && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="text-sm text-slate-600 dark:text-zinc-400">
              <span className="font-semibold text-slate-900 dark:text-white">{analysis.datasetName}</span>
              {' · '}
              <span className="font-mono text-xs">{analysis.id}</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {datasetId && (
                <button
                  type="button"
                  onClick={() =>
                    navigate('/autonomous', {
                      state: {
                        datasetId,
                        prefillGoal: `Analyze dataset ${datasetId} (${analysis.datasetName}) for anomalies and forecast insights, calculate summary ratios, and produce an executive report.`,
                      },
                    })
                  }
                  className="inline-flex items-center gap-1.5 rounded-xl border border-blue-500/40 px-3.5 py-2 text-xs font-semibold text-blue-600 hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-blue-500/10"
                >
                  <Bot className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Send to Autonomous Agent</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => exportAnalysisJson(analysis)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-white/[0.08] dark:text-zinc-200 dark:hover:bg-white/[0.06]"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Download JSON Report</span>
              </button>
            </div>
          </div>

          <section className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-white/[0.08] dark:bg-[#13161c]">
              <p className="text-xs text-slate-500 dark:text-zinc-400">Rows</p>
              <p className="mt-1 font-mono text-2xl font-semibold tabular-nums">{analysis.rowCount}</p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-white/[0.08] dark:bg-[#13161c]">
              <p className="text-xs text-slate-500 dark:text-zinc-400">Columns</p>
              <p className="mt-1 font-mono text-2xl font-semibold tabular-nums">{analysis.columnCount}</p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-white/[0.08] dark:bg-[#13161c]">
              <p className="text-xs text-slate-500 dark:text-zinc-400">Missing Cells</p>
              <p className="mt-1 font-mono text-2xl font-semibold tabular-nums">{analysis.missingCellCount}</p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-white/[0.08] dark:bg-[#13161c]">
              <p className="text-xs text-slate-500 dark:text-zinc-400">Duplicate Rows · Anomalies</p>
              <p className="mt-1 font-mono text-2xl font-semibold tabular-nums">
                {analysis.duplicateRowCount} · {analysis.anomalies.length}
              </p>
            </div>
          </section>

          {/* Charts: Grouped Bar Chart + OLS Forecast Chart */}
          <div className="grid gap-6 lg:grid-cols-2">
            <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-white/[0.08] dark:bg-[#13161c]">
              <h2 className="font-display text-base font-semibold">
                {analysis.groupedSummary
                  ? `Grouped Sum: ${analysis.groupedSummary.valueColumn} by ${analysis.groupedSummary.groupColumn}`
                  : 'Numeric Column Means'}
              </h2>
              <div className="mt-4 space-y-3">
                {analysis.groupedSummary ? (
                  analysis.groupedSummary.groups.map((g) => (
                    <div key={g.group} className="space-y-1">
                      <div className="flex justify-between text-xs">
                        <span className="font-medium text-slate-800 dark:text-zinc-200">{g.group}</span>
                        <span className="font-mono tabular-nums text-slate-600 dark:text-zinc-400">
                          sum {g.sum} · mean {g.mean} ({g.count})
                        </span>
                      </div>
                      <div className="h-2.5 w-full overflow-hidden rounded-sm bg-slate-100 dark:bg-white/[0.06]">
                        <div
                          className="h-full bg-blue-600 dark:bg-blue-500"
                          style={{ width: `${Math.max(4, (g.sum / maxGroupSum) * 100)}%` }}
                        />
                      </div>
                    </div>
                  ))
                ) : (
                  analysis.columns
                    .filter((c) => c.stats)
                    .map((col) => (
                      <div key={col.name} className="flex justify-between border-b border-slate-100 py-2 text-xs dark:border-white/[0.06]">
                        <span className="font-mono font-medium">{col.name}</span>
                        <span className="font-mono tabular-nums text-slate-600 dark:text-zinc-400">
                          mean {col.stats?.mean} · min {col.stats?.min} · max {col.stats?.max}
                        </span>
                      </div>
                    ))
                )}
              </div>
            </section>

            {/* Forecast Visualization */}
            <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-white/[0.08] dark:bg-[#13161c]">
              <h2 className="font-display text-base font-semibold">Trend &amp; OLS Forecast</h2>
              <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400">
                {analysis.forecast.method}
                {analysis.forecast.targetColumn ? ` · Target: ${analysis.forecast.targetColumn}` : ''}
              </p>

              {analysis.forecast.supported && forecastPoints.length > 0 ? (
                <div className="mt-4 space-y-4">
                  <svg
                    viewBox="0 0 360 120"
                    className="h-32 w-full rounded-xl border border-slate-100 bg-slate-50 p-2 dark:border-white/[0.06] dark:bg-[#0d1016]"
                    role="img"
                    aria-label="Linear forecast points with 95% confidence bounds"
                  >
                    {forecastPoints.map((pt, idx) => {
                      const x = 45 + idx * 85;
                      const yVal = 100 - ((pt.value - forecastMin) / forecastRange) * 75;
                      const yLow = 100 - ((pt.lowerBound - forecastMin) / forecastRange) * 75;
                      const yHigh = 100 - ((pt.upperBound - forecastMin) / forecastRange) * 75;
                      return (
                        <g key={pt.label}>
                          <line
                            x1={x}
                            y1={Math.max(8, yHigh)}
                            x2={x}
                            y2={Math.min(104, yLow)}
                            stroke="#60a5fa"
                            strokeOpacity="0.45"
                            strokeWidth="6"
                          />
                          <circle cx={x} cy={yVal} r="4.5" fill="#3b82f6" />
                          <text
                            x={x}
                            y="115"
                            textAnchor="middle"
                            className="fill-slate-500 text-[9px]"
                          >
                            {pt.label}
                          </text>
                        </g>
                      );
                    })}
                  </svg>

                  <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
                    {forecastPoints.map((pt) => (
                      <div
                        key={pt.label}
                        className="rounded-xl border border-slate-200 p-2 dark:border-white/[0.08]"
                      >
                        <p className="font-mono text-slate-500 dark:text-zinc-400">{pt.label}</p>
                        <p className="font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                          {pt.value}
                        </p>
                        <p className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-zinc-400">
                          [{pt.lowerBound}, {pt.upperBound}]
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <p className="mt-4 text-sm text-amber-700 dark:text-amber-300">
                  {analysis.forecast.reasonIfUnsupported || 'Forecast unavailable for this dataset.'}
                </p>
              )}

              <ul className="mt-4 list-disc space-y-1 pl-5 text-xs text-slate-600 dark:text-zinc-400">
                {analysis.forecast.limitations.map((lim, i) => (
                  <li key={i}>{lim}</li>
                ))}
              </ul>
            </section>
          </div>

          {/* Gemini Evidence-Based Insights + Anomalies */}
          <div className="grid gap-6 lg:grid-cols-2">
            <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-white/[0.08] dark:bg-[#13161c]">
              <h2 className="font-display text-base font-semibold">Gemini Evidence Interpretation</h2>
              <p className="mt-2 text-sm leading-relaxed text-slate-700 dark:text-zinc-300">
                {analysis.aiInterpretation ||
                  'AI interpretation unavailable; deterministic metrics above remain complete.'}
              </p>
              {analysis.aiKeyInsights.length > 0 && (
                <ul className="mt-3 list-disc space-y-1.5 pl-5 text-sm text-slate-700 dark:text-zinc-300">
                  {analysis.aiKeyInsights.map((insight, i) => (
                    <li key={i}>{insight}</li>
                  ))}
                </ul>
              )}
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-white/[0.08] dark:bg-[#13161c]">
              <h2 className="font-display text-base font-semibold">
                Detected Anomalies (|z| ≥ 2.2)
              </h2>
              {analysis.anomalies.length === 0 ? (
                <p className="mt-3 text-sm text-slate-500 dark:text-zinc-400">
                  No statistical outliers exceeded the 2.2 standard-deviation threshold.
                </p>
              ) : (
                <ul className="mt-3 divide-y divide-slate-100 dark:divide-white/[0.06]">
                  {analysis.anomalies.map((anom, idx) => (
                    <li key={idx} className="flex items-start gap-2.5 py-2.5 text-xs">
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500" aria-hidden="true" />
                      <div>
                        <p className="font-mono font-medium text-slate-900 dark:text-zinc-100">
                          Row {anom.rowIndex} · {anom.column} = {anom.value} (z = {anom.zScore})
                        </p>
                        <p className="text-slate-600 dark:text-zinc-400">{anom.reason}</p>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>

          {/* Column Statistics Table */}
          <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-white/[0.08] dark:bg-[#13161c]">
            <h2 className="font-display text-base font-semibold">Column Statistical Profile</h2>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 text-slate-500 dark:border-white/[0.08] dark:text-zinc-400">
                  <tr>
                    <th className="py-2 pr-4 font-medium">Column</th>
                    <th className="py-2 pr-4 font-medium">Type</th>
                    <th className="py-2 pr-4 text-right font-medium">Missing</th>
                    <th className="py-2 pr-4 text-right font-medium">Unique</th>
                    <th className="py-2 pr-4 text-right font-medium">Mean</th>
                    <th className="py-2 pr-4 text-right font-medium">Median</th>
                    <th className="py-2 text-right font-medium">Min / Max</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06]">
                  {analysis.columns.map((col) => (
                    <tr key={col.name} className="hover:bg-slate-50 dark:hover:bg-white/[0.02]">
                      <td className="py-2 pr-4 font-mono font-medium">{col.name}</td>
                      <td className="py-2 pr-4 text-slate-500 dark:text-zinc-400">{col.type}</td>
                      <td className="py-2 pr-4 text-right font-mono tabular-nums">{col.missingCount}</td>
                      <td className="py-2 pr-4 text-right font-mono tabular-nums">{col.uniqueCount}</td>
                      <td className="py-2 pr-4 text-right font-mono tabular-nums">
                        {col.stats ? col.stats.mean : '—'}
                      </td>
                      <td className="py-2 pr-4 text-right font-mono tabular-nums">
                        {col.stats ? col.stats.median : '—'}
                      </td>
                      <td className="py-2 text-right font-mono tabular-nums">
                        {col.stats ? `${col.stats.min} / ${col.stats.max}` : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Data Preview Table */}
          <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-white/[0.08] dark:bg-[#13161c]">
            <h2 className="font-display text-base font-semibold">
              Dataset Preview (First {analysis.previewRows.length} Rows)
            </h2>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 text-slate-500 dark:border-white/[0.08] dark:text-zinc-400">
                  <tr>
                    {analysis.columns.map((col) => (
                      <th key={col.name} className="py-2 pr-4 font-mono font-medium">
                        {col.name}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06]">
                  {analysis.previewRows.map((row, rIdx) => (
                    <tr key={rIdx}>
                      {analysis.columns.map((col) => (
                        <td key={col.name} className="py-2 pr-4 font-mono tabular-nums text-slate-700 dark:text-zinc-300">
                          {row[col.name] === null || row[col.name] === undefined
                            ? 'null'
                            : String(row[col.name])}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
