import { describe, expect, it } from 'vitest';
import {
  analyzeDatasetContent,
  computeLinearForecast,
  computeNumericStats,
  detectAnomalies,
  parseCsv,
  parseJsonDataset,
  profileColumns,
} from '../server/src/modules/intelligence/analytics.service.js';

const SAMPLE_CSV = `day,region,revenue
1,north,100
2,north,120
3,south,140
4,south,160
5,north,180
6,north,950
7,south,220
8,south,240`;

describe('Intelligence & Prediction Engine', () => {
  it('parses CSV and detects duplicates and missing values', () => {
    const csvWithIssues = `name,score\nalice,10\nalice,10\nbob,`;
    const rows = parseCsv(csvWithIssues);
    expect(rows).toHaveLength(3);
    const profiled = profileColumns(rows);
    expect(profiled.duplicateRowCount).toBe(1);
    expect(profiled.missingCellCount).toBe(1);
  });

  it('parses JSON array datasets and computes exact statistics', () => {
    const rows = parseJsonDataset(
      JSON.stringify([
        { metric: 10 },
        { metric: 20 },
        { metric: 30 },
        { metric: 40 },
      ]),
    );
    expect(rows).toHaveLength(4);
    const stats = computeNumericStats([10, 20, 30, 40]);
    expect(stats.sum).toBe(100);
    expect(stats.mean).toBe(25);
    expect(stats.median).toBe(25);
    expect(stats.min).toBe(10);
    expect(stats.max).toBe(40);
  });

  it('detects statistical z-score anomalies', () => {
    const rows = parseCsv(SAMPLE_CSV);
    const { columns } = profileColumns(rows);
    const anomalies = detectAnomalies(rows, columns);
    expect(anomalies.length).toBeGreaterThan(0);
    expect(anomalies[0].column).toBe('revenue');
    expect(anomalies[0].value).toBe(950);
  });

  it('produces OLS forecast with limitations and refuses tiny datasets', async () => {
    const tinyForecast = computeLinearForecast([{ x: 1 }, { x: 2 }, { x: 3 }], 'x', 3);
    expect(tinyForecast.supported).toBe(false);
    expect(tinyForecast.reasonIfUnsupported).toMatch(/minimum 5/i);

    const analysis = await analyzeDatasetContent({
      datasetName: 'sales.csv',
      format: 'csv',
      content: SAMPLE_CSV,
      includeAiInterpretation: false,
    });
    expect(analysis.forecast.supported).toBe(true);
    expect(analysis.forecast.points).toHaveLength(4);
    expect(analysis.forecast.limitations.length).toBeGreaterThan(0);
    expect(analysis.groupedSummary?.groupColumn).toBe('region');
  });
});
