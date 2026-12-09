import crypto from 'node:crypto';
import { ThinkingLevel, Type } from '@google/genai';
import { z } from 'zod';
import type {
  AnomalyRecord,
  ColumnProfile,
  DatasetAnalysis,
  ForecastPoint,
  ForecastResult,
  GroupedSummary,
  NumericStats,
} from '../../../../src/shared/types.js';
import { AppError } from '../../middleware/errorHandler.js';
import { geminiService } from '../../services/gemini.service.js';

const MAX_ROWS = 5000;
const MAX_COLUMNS = 50;

export function parseCsv(content: string): Array<Record<string, unknown>> {
  const lines = parseCsvLines(content.trim());
  if (lines.length < 2) {
    throw new AppError(400, 'INVALID_CSV', 'CSV must contain a header row and at least one data row.');
  }

  const headers = lines[0].map((h, idx) => h.trim() || `column_${idx + 1}`);
  if (headers.length > MAX_COLUMNS) {
    throw new AppError(400, 'TOO_MANY_COLUMNS', `Dataset exceeds maximum of ${MAX_COLUMNS} columns.`);
  }

  const rows: Array<Record<string, unknown>> = [];
  for (let i = 1; i < lines.length && rows.length < MAX_ROWS; i += 1) {
    const cells = lines[i];
    if (cells.length === 1 && cells[0].trim() === '') {
      continue;
    }
    const row: Record<string, unknown> = {};
    for (let c = 0; c < headers.length; c += 1) {
      row[headers[c]] = coerceValue((cells[c] ?? '').trim());
    }
    rows.push(row);
  }

  if (rows.length === 0) {
    throw new AppError(400, 'EMPTY_DATASET', 'CSV contains no valid data rows.');
  }
  return rows;
}

function parseCsvLines(text: string): string[][] {
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentField = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        currentField += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        currentField += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      currentRow.push(currentField);
      currentField = '';
    } else if (ch === '\r' && next === '\n') {
      currentRow.push(currentField);
      rows.push(currentRow);
      currentRow = [];
      currentField = '';
      i += 1;
    } else if (ch === '\n' || ch === '\r') {
      currentRow.push(currentField);
      rows.push(currentRow);
      currentRow = [];
      currentField = '';
    } else {
      currentField += ch;
    }
  }

  if (currentField.length > 0 || currentRow.length > 0) {
    currentRow.push(currentField);
    rows.push(currentRow);
  }
  return rows;
}

export function parseJsonDataset(content: string): Array<Record<string, unknown>> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(content);
  } catch {
    throw new AppError(400, 'INVALID_JSON_DATASET', 'JSON dataset is not valid JSON.');
  }

  let arrayData: unknown[];
  if (Array.isArray(parsed)) {
    arrayData = parsed;
  } else if (
    parsed &&
    typeof parsed === 'object' &&
    Array.isArray((parsed as Record<string, unknown>).records)
  ) {
    arrayData = (parsed as Record<string, unknown>).records as unknown[];
  } else if (
    parsed &&
    typeof parsed === 'object' &&
    Array.isArray((parsed as Record<string, unknown>).data)
  ) {
    arrayData = (parsed as Record<string, unknown>).data as unknown[];
  } else {
    throw new AppError(
      400,
      'INVALID_JSON_SHAPE',
      'JSON dataset must be an array of objects (or an object with a data/records array).',
    );
  }

  const objects = arrayData
    .slice(0, MAX_ROWS)
    .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object' && !Array.isArray(item));

  if (objects.length === 0) {
    throw new AppError(400, 'EMPTY_DATASET', 'JSON dataset contains no record objects.');
  }

  const allKeys = new Set<string>();
  for (const obj of objects) {
    for (const key of Object.keys(obj)) {
      allKeys.add(key);
      if (allKeys.size > MAX_COLUMNS) {
        throw new AppError(400, 'TOO_MANY_COLUMNS', `Dataset exceeds maximum of ${MAX_COLUMNS} columns.`);
      }
    }
  }

  return objects;
}

function coerceValue(raw: string): unknown {
  if (raw === '' || raw.toLowerCase() === 'null' || raw.toLowerCase() === 'na' || raw.toLowerCase() === 'n/a') {
    return null;
  }
  if (raw.toLowerCase() === 'true') return true;
  if (raw.toLowerCase() === 'false') return false;
  const cleaned = raw.replace(/[$,]/g, '');
  if (/^-?\d+(\.\d+)?$/.test(cleaned)) {
    const num = Number(cleaned);
    if (Number.isFinite(num)) return num;
  }
  return raw;
}

export function parseDataset(format: 'csv' | 'json', content: string): Array<Record<string, unknown>> {
  return format === 'csv' ? parseCsv(content) : parseJsonDataset(content);
}

function round4(n: number): number {
  return Math.round(n * 10_000) / 10_000;
}

export function computeNumericStats(values: number[]): NumericStats {
  const sorted = [...values].sort((a, b) => a - b);
  const count = sorted.length;
  const sum = sorted.reduce((acc, val) => acc + val, 0);
  const mean = sum / count;
  const mid = Math.floor(count / 2);
  const median = count % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
  const variance = sorted.reduce((acc, val) => acc + (val - mean) ** 2, 0) / count;
  const stdDev = Math.sqrt(variance);

  return {
    count,
    sum: round4(sum),
    mean: round4(mean),
    median: round4(median),
    min: round4(sorted[0]),
    max: round4(sorted[count - 1]),
    stdDev: round4(stdDev),
  };
}

function isLikelyDate(value: unknown): boolean {
  if (typeof value !== 'string') return false;
  if (!/^\d{4}[-/]\d{1,2}([-/]\d{1,2})?/.test(value) && !/^\d{1,2}[-/]\d{1,2}[-/]\d{2,4}/.test(value)) {
    return false;
  }
  return !Number.isNaN(Date.parse(value));
}

export function profileColumns(rows: Array<Record<string, unknown>>): {
  columns: ColumnProfile[];
  missingCellCount: number;
  duplicateRowCount: number;
} {
  const columnNames = Array.from(new Set(rows.flatMap((row) => Object.keys(row))));
  let missingCellCount = 0;

  const rowSignatures = new Set<string>();
  let duplicateRowCount = 0;
  for (const row of rows) {
    const sig = JSON.stringify(columnNames.map((col) => row[col] ?? null));
    if (rowSignatures.has(sig)) {
      duplicateRowCount += 1;
    } else {
      rowSignatures.add(sig);
    }
  }

  const columns: ColumnProfile[] = columnNames.map((name) => {
    const values = rows.map((r) => r[name] ?? null);
    const nonNull = values.filter((v) => v !== null && v !== undefined && v !== '');
    const missingCount = values.length - nonNull.length;
    missingCellCount += missingCount;

    const uniqueValues = new Set(nonNull.map((v) => String(v)));
    const numericValues = nonNull.filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
    const boolValues = nonNull.filter((v) => typeof v === 'boolean');
    const dateValues = nonNull.filter((v) => isLikelyDate(v));

    let type: ColumnProfile['type'] = 'categorical';
    if (nonNull.length === 0) {
      type = 'categorical';
    } else if (numericValues.length === nonNull.length) {
      type = 'numeric';
    } else if (boolValues.length === nonNull.length) {
      type = 'boolean';
    } else if (dateValues.length >= nonNull.length * 0.8) {
      type = 'date';
    } else if (numericValues.length > 0 && numericValues.length < nonNull.length) {
      type = 'mixed';
    }

    return {
      name,
      type,
      nonNullCount: nonNull.length,
      missingCount,
      uniqueCount: uniqueValues.size,
      ...(numericValues.length > 0 ? { stats: computeNumericStats(numericValues) } : {}),
    };
  });

  return { columns, missingCellCount, duplicateRowCount };
}

export function detectAnomalies(
  rows: Array<Record<string, unknown>>,
  columns: ColumnProfile[],
): AnomalyRecord[] {
  const anomalies: AnomalyRecord[] = [];

  for (const col of columns) {
    if (col.type !== 'numeric' || !col.stats || col.stats.count < 4 || col.stats.stdDev === 0) {
      continue;
    }
    const { mean, stdDev } = col.stats;
    for (let i = 0; i < rows.length; i += 1) {
      const value = rows[i][col.name];
      if (typeof value !== 'number' || !Number.isFinite(value)) continue;
      const zScore = (value - mean) / stdDev;
      if (Math.abs(zScore) >= 2.2) {
        anomalies.push({
          rowIndex: i + 1,
          column: col.name,
          value: round4(value),
          zScore: round4(zScore),
          reason:
            zScore > 0
              ? `Value ${round4(value)} is ${round4(zScore)} standard deviations above mean (${mean}).`
              : `Value ${round4(value)} is ${round4(Math.abs(zScore))} standard deviations below mean (${mean}).`,
        });
      }
    }
  }

  return anomalies.sort((a, b) => Math.abs(b.zScore) - Math.abs(a.zScore)).slice(0, 15);
}

export function computeLinearForecast(
  rows: Array<Record<string, unknown>>,
  targetColumn: string,
  horizon = 4,
): ForecastResult {
  const series: number[] = [];
  for (const row of rows) {
    const val = row[targetColumn];
    if (typeof val === 'number' && Number.isFinite(val)) {
      series.push(val);
    }
  }

  if (series.length < 5) {
    return {
      supported: false,
      method: 'Ordinary Least Squares (OLS) Linear Trend',
      targetColumn,
      points: [],
      limitations: [
        `At least 5 numeric observations are required for trend forecasting; found ${series.length}.`,
        'Insufficient sample size prevents statistically meaningful extrapolation.',
      ],
      reasonIfUnsupported: `Only ${series.length} numeric values found in "${targetColumn}" (minimum 5 required).`,
    };
  }

  const n = series.length;
  const xs = series.map((_, idx) => idx);
  const meanX = (n - 1) / 2;
  const meanY = series.reduce((a, b) => a + b, 0) / n;

  let num = 0;
  let den = 0;
  for (let i = 0; i < n; i += 1) {
    num += (xs[i] - meanX) * (series[i] - meanY);
    den += (xs[i] - meanX) ** 2;
  }

  const slope = den === 0 ? 0 : num / den;
  const intercept = meanY - slope * meanX;

  let ssRes = 0;
  let ssTot = 0;
  for (let i = 0; i < n; i += 1) {
    const predicted = intercept + slope * xs[i];
    ssRes += (series[i] - predicted) ** 2;
    ssTot += (series[i] - meanY) ** 2;
  }

  const rSquared = ssTot === 0 ? 1 : Math.max(0, 1 - ssRes / ssTot);
  const residualStd = n > 2 ? Math.sqrt(ssRes / (n - 2)) : 0;

  const points: ForecastPoint[] = [];
  for (let step = 1; step <= horizon; step += 1) {
    const xFuture = n - 1 + step;
    const predicted = intercept + slope * xFuture;
    const margin = 1.96 * residualStd * Math.sqrt(1 + 1 / n + (xFuture - meanX) ** 2 / Math.max(den, 1));
    points.push({
      step,
      label: `T+${step}`,
      value: round4(predicted),
      lowerBound: round4(predicted - margin),
      upperBound: round4(predicted + margin),
    });
  }

  const limitations = [
    'Assumes rows represent an ordered sequence with roughly uniform intervals.',
    'Linear regression cannot model seasonality, cyclical reversals, or external shocks.',
    `Goodness of fit (R²) on historical points is ${round4(rSquared)}${rSquared < 0.4 ? ' (low linear fit — treat forecast cautiously)' : ''}.`,
  ];

  return {
    supported: true,
    method: 'Ordinary Least Squares (OLS) Linear Trend with 95% Prediction Interval',
    targetColumn,
    slope: round4(slope),
    rSquared: round4(rSquared),
    points,
    limitations,
  };
}

function buildGroupedSummary(
  rows: Array<Record<string, unknown>>,
  columns: ColumnProfile[],
  requestedGroupCol?: string,
  requestedValueCol?: string,
): GroupedSummary | undefined {
  const groupCol =
    requestedGroupCol && columns.some((c) => c.name === requestedGroupCol)
      ? requestedGroupCol
      : columns.find((c) => c.type === 'categorical' && c.uniqueCount > 1 && c.uniqueCount <= 20)?.name;

  const valueCol =
    requestedValueCol && columns.some((c) => c.name === requestedValueCol && c.type === 'numeric')
      ? requestedValueCol
      : columns.find((c) => c.type === 'numeric')?.name;

  if (!groupCol || !valueCol) return undefined;

  const buckets = new Map<string, number[]>();
  for (const row of rows) {
    const key = row[groupCol];
    const val = row[valueCol];
    if (key === null || key === undefined || typeof val !== 'number' || !Number.isFinite(val)) {
      continue;
    }
    const label = String(key);
    const list = buckets.get(label) ?? [];
    list.push(val);
    buckets.set(label, list);
  }

  if (buckets.size === 0) return undefined;

  const groups = Array.from(buckets.entries())
    .map(([group, vals]) => {
      const sum = vals.reduce((a, b) => a + b, 0);
      return {
        group,
        count: vals.length,
        sum: round4(sum),
        mean: round4(sum / vals.length),
      };
    })
    .sort((a, b) => b.sum - a.sum)
    .slice(0, 12);

  return { groupColumn: groupCol, valueColumn: valueCol, groups };
}

const aiInsightsSchema = z.object({
  interpretation: z.string().min(1),
  keyInsights: z.array(z.string()).min(1).max(6),
});

export async function analyzeDatasetContent(options: {
  datasetName: string;
  format: 'csv' | 'json';
  content: string;
  groupColumn?: string;
  valueColumn?: string;
  includeAiInterpretation?: boolean;
}): Promise<DatasetAnalysis> {
  const rows = parseDataset(options.format, options.content);
  const { columns, missingCellCount, duplicateRowCount } = profileColumns(rows);
  const anomalies = detectAnomalies(rows, columns);
  const groupedSummary = buildGroupedSummary(rows, columns, options.groupColumn, options.valueColumn);

  const primaryNumeric = columns.find((c) => c.type === 'numeric');
  const forecast = primaryNumeric
    ? computeLinearForecast(rows, primaryNumeric.name, 4)
    : {
        supported: false,
        method: 'Ordinary Least Squares (OLS) Linear Trend',
        points: [],
        limitations: ['No numeric columns detected in this dataset.'],
        reasonIfUnsupported: 'Dataset contains no purely numeric columns to forecast.',
      };

  const trendSummary =
    forecast.supported && forecast.targetColumn !== undefined && forecast.slope !== undefined
      ? `${forecast.targetColumn} changes by ${forecast.slope >= 0 ? '+' : ''}${forecast.slope} per step (R² = ${forecast.rSquared}).`
      : forecast.reasonIfUnsupported;

  let aiInterpretation: string | undefined;
  let aiKeyInsights: string[] = [];

  if (options.includeAiInterpretation !== false && geminiService.isConfigured()) {
    try {
      const compactStats = columns.map((c) => ({
        name: c.name,
        type: c.type,
        missing: c.missingCount,
        unique: c.uniqueCount,
        stats: c.stats,
      }));
      const aiResult = await geminiService.generateStructuredJson<{
        interpretation: string;
        keyInsights: string[];
      }>({
        systemInstruction:
          'You are ACTA Intelligence Analyst. Interpret ONLY the exact deterministic statistics provided. Never invent numbers, columns, or facts not present in the input.',
        prompt: `Dataset "${options.datasetName}" (${rows.length} rows, ${columns.length} columns, ${duplicateRowCount} duplicate rows, ${missingCellCount} missing cells).\nColumns:\n${JSON.stringify(compactStats)}\nGrouped Summary:\n${JSON.stringify(groupedSummary ?? null)}\nAnomalies (${anomalies.length}):\n${JSON.stringify(anomalies.slice(0, 5))}\nForecast:\n${JSON.stringify(forecast)}`,
        thinkingLevel: ThinkingLevel.LOW,
        schema: {
          type: Type.OBJECT,
          properties: {
            interpretation: {
              type: Type.STRING,
              description: 'Concise evidence-grounded summary of dataset quality, trends, and anomalies.',
            },
            keyInsights: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: '3 to 5 factual, numerical insights directly grounded in the computed metrics.',
            },
          },
          required: ['interpretation', 'keyInsights'],
        },
        validate: (raw) => aiInsightsSchema.parse(raw),
      });
      aiInterpretation = aiResult.interpretation;
      aiKeyInsights = aiResult.keyInsights;
    } catch {
      aiInterpretation =
        'Deterministic calculations completed. AI interpretation was unavailable for this request.';
    }
  }

  return {
    id: `ana_${crypto.randomUUID().slice(0, 8)}`,
    datasetName: options.datasetName,
    format: options.format,
    rowCount: rows.length,
    columnCount: columns.length,
    duplicateRowCount,
    missingCellCount,
    columns,
    previewRows: rows.slice(0, 10),
    groupedSummary,
    anomalies,
    trendSummary,
    forecast,
    aiInterpretation,
    aiKeyInsights,
    createdAt: new Date().toISOString(),
  };
}
