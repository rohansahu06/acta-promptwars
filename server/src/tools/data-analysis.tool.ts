import { AppError } from '../middleware/errorHandler.js';
import { analyzeDatasetContent } from '../modules/intelligence/analytics.service.js';
import { persistenceService } from '../services/persistence.service.js';

export async function runDataAnalysisTool(args: {
  datasetId: string;
  focus?: string;
}) {
  const raw = persistenceService.getRawDataset(args.datasetId);
  if (!raw) {
    throw new AppError(
      404,
      'DATASET_NOT_FOUND',
      `No uploaded dataset found with ID "${args.datasetId}". Upload a CSV or JSON file in Intelligence & Prediction first.`,
    );
  }

  const analysis = await analyzeDatasetContent({
    datasetName: raw.datasetName,
    format: raw.format,
    content: raw.content,
    includeAiInterpretation: false,
  });

  persistenceService.saveAnalysis(analysis);

  return {
    analysisId: analysis.id,
    datasetName: analysis.datasetName,
    rowCount: analysis.rowCount,
    columnCount: analysis.columnCount,
    duplicateRowCount: analysis.duplicateRowCount,
    missingCellCount: analysis.missingCellCount,
    numericColumns: analysis.columns
      .filter((c) => c.stats)
      .map((c) => ({ name: c.name, stats: c.stats })),
    anomaliesCount: analysis.anomalies.length,
    topAnomalies: analysis.anomalies.slice(0, 3),
    trendSummary: analysis.trendSummary,
    forecastSupported: analysis.forecast.supported,
    forecastPoints: analysis.forecast.points,
    focusNote: args.focus || 'General statistical and anomaly profile.',
  };
}
