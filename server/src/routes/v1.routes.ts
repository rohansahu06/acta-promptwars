import crypto from 'node:crypto';
import { Router, type NextFunction, type Request, type Response } from 'express';
import type { HealthResponse } from '../../../src/shared/types.js';
import { agentOrchestrator } from '../agent/orchestrator.js';
import { AppError } from '../middleware/errorHandler.js';
import { runDeveloperAnalysis } from '../modules/developer/developer.service.js';
import {
  analyzeDatasetContent,
  computeLinearForecast,
  parseDataset,
  profileColumns,
} from '../modules/intelligence/analytics.service.js';
import {
  handleInteractionChat,
  handleInteractionDocument,
  handleInteractionVision,
} from '../modules/interaction/interaction.service.js';
import {
  analyzeDatasetSchema,
  approveSessionSchema,
  chatRequestSchema,
  developerRequestSchema,
  documentRequestSchema,
  executeGoalSchema,
  forecastDatasetSchema,
  generatePdfSchema,
  routeIntentSchema,
  uploadDatasetSchema,
  visionRequestSchema,
} from '../schemas/validation.js';
import { geminiService } from '../services/gemini.service.js';
import { buildSessionReportPdfBuffer, pdfService } from '../services/pdf.service.js';
import { persistenceService } from '../services/persistence.service.js';
import { classifyWorkspaceIntent } from '../services/routing.service.js';

function asyncHandler(
  fn: (req: Request, res: Response, next: NextFunction) => Promise<void>,
) {
  return (req: Request, res: Response, next: NextFunction) => {
    void fn(req, res, next).catch(next);
  };
}

export function createV1Router(): Router {
  const router = Router();

  router.get('/health', (_req, res) => {
    const payload: HealthResponse = {
      status: 'ok',
      service: 'ACTA Backend API',
      timestamp: new Date().toISOString(),
      geminiConfigured: geminiService.isConfigured(),
      model: geminiService.getModelName(),
      persistenceMode: 'local-json-store',
    };
    res.json(payload);
  });

  router.post(
    '/route',
    asyncHandler(async (req, res) => {
      const parsed = routeIntentSchema.parse(req.body);
      const result = await classifyWorkspaceIntent(parsed.input);
      res.json(result);
    }),
  );

  // Workspace 1: Autonomous Execution
  router.post(
    '/agent/execute',
    asyncHandler(async (req, res) => {
      const parsed = executeGoalSchema.parse(req.body);
      const session = await agentOrchestrator.startExecution({
        goal: parsed.goal,
        requireApprovalForExternalActions: parsed.requireApprovalForExternalActions,
        datasetId: parsed.datasetId,
      });
      res.status(201).json({ session });
    }),
  );

  router.get('/agent/:sessionId', (req, res, next) => {
    const session = persistenceService.getExecution(req.params.sessionId);
    if (!session) {
      next(new AppError(404, 'SESSION_NOT_FOUND', `Execution session "${req.params.sessionId}" not found.`));
      return;
    }
    res.json({ session });
  });

  router.post(
    '/agent/:sessionId/approve',
    asyncHandler(async (req, res) => {
      const parsed = approveSessionSchema.parse(req.body);
      const session = await agentOrchestrator.approveAndResume(
        req.params.sessionId,
        parsed.approved,
        parsed.note,
      );
      res.json({ session });
    }),
  );

  router.post('/agent/:sessionId/cancel', (req, res, next) => {
    try {
      const session = agentOrchestrator.cancelSession(req.params.sessionId);
      res.json({ session });
    } catch (err) {
      next(err);
    }
  });

  router.get('/agent/:sessionId/report', (req, res, next) => {
    const session = persistenceService.getExecution(req.params.sessionId);
    if (!session) {
      next(new AppError(404, 'SESSION_NOT_FOUND', `Execution session "${req.params.sessionId}" not found.`));
      return;
    }
    if (!session.report) {
      next(new AppError(409, 'REPORT_NOT_READY', 'Execution report is not generated yet.'));
      return;
    }
    res.json({ report: session.report });
  });

  router.get(
    '/agent/:sessionId/report/pdf',
    asyncHandler(async (req, res, next) => {
      const session = persistenceService.getExecution(req.params.sessionId);
      if (!session) {
        next(new AppError(404, 'SESSION_NOT_FOUND', `Execution session "${req.params.sessionId}" not found.`));
        return;
      }
      if (!session.report) {
        next(new AppError(409, 'REPORT_NOT_READY', 'Execution report is not generated yet.'));
        return;
      }
      const { fileName, buffer } = await buildSessionReportPdfBuffer(session);
      const inline = req.query.view === '1' || req.query.inline === '1';
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader(
        'Content-Disposition',
        `${inline ? 'inline' : 'attachment'}; filename="${fileName}"`,
      );
      res.setHeader('Content-Length', String(buffer.length));
      res.send(buffer);
    }),
  );

  // Workspace 2: Intelligence & Prediction
  router.post('/intelligence/upload', (req, res, next) => {
    try {
      const parsed = uploadDatasetSchema.parse(req.body);
      const rows = parseDataset(parsed.format, parsed.content);
      const { columns, missingCellCount, duplicateRowCount } = profileColumns(rows);
      const datasetId = `ds_${crypto.randomUUID().slice(0, 8)}`;

      persistenceService.saveRawDataset({
        id: datasetId,
        datasetName: parsed.datasetName,
        format: parsed.format,
        content: parsed.content,
        createdAt: new Date().toISOString(),
      });

      res.status(201).json({
        datasetId,
        datasetName: parsed.datasetName,
        format: parsed.format,
        rowCount: rows.length,
        columnCount: columns.length,
        missingCellCount,
        duplicateRowCount,
        columns,
        previewRows: rows.slice(0, 10),
      });
    } catch (err) {
      next(err);
    }
  });

  router.post(
    '/intelligence/analyze',
    asyncHandler(async (req, res) => {
      const parsed = analyzeDatasetSchema.parse(req.body);
      const datasetId = `ds_${crypto.randomUUID().slice(0, 8)}`;
      persistenceService.saveRawDataset({
        id: datasetId,
        datasetName: parsed.datasetName,
        format: parsed.format,
        content: parsed.content,
        createdAt: new Date().toISOString(),
      });

      const analysis = await analyzeDatasetContent({
        datasetName: parsed.datasetName,
        format: parsed.format,
        content: parsed.content,
        groupColumn: parsed.groupColumn,
        valueColumn: parsed.valueColumn,
        includeAiInterpretation: parsed.includeAiInterpretation,
      });

      persistenceService.saveAnalysis(analysis);
      res.json({ datasetId, analysis });
    }),
  );

  router.post('/intelligence/forecast', (req, res, next) => {
    try {
      const parsed = forecastDatasetSchema.parse(req.body);
      const rows = parseDataset(parsed.format, parsed.content);
      const forecast = computeLinearForecast(rows, parsed.targetColumn, parsed.horizon);
      res.json({ forecast });
    } catch (err) {
      next(err);
    }
  });

  // Workspace 3: Human-AI Interaction
  router.get('/interaction/history', (_req, res) => {
    res.json({ messages: persistenceService.listChatMessages() });
  });

  router.delete('/interaction/history', (_req, res) => {
    persistenceService.clearChatMessages();
    res.json({ cleared: true });
  });

  router.post(
    '/interaction/chat',
    asyncHandler(async (req, res) => {
      const parsed = chatRequestSchema.parse(req.body);
      const result = await handleInteractionChat({
        message: parsed.message,
        history: parsed.history,
      });
      res.json(result);
    }),
  );

  router.post(
    '/interaction/vision',
    asyncHandler(async (req, res) => {
      const parsed = visionRequestSchema.parse(req.body);
      const result = await handleInteractionVision({
        prompt: parsed.prompt,
        mimeType: parsed.mimeType,
        imageBase64: parsed.imageBase64,
        imageName: typeof req.body?.imageName === 'string' ? req.body.imageName : undefined,
      });
      res.json(result);
    }),
  );

  router.post(
    '/interaction/document',
    asyncHandler(async (req, res) => {
      const parsed = documentRequestSchema.parse(req.body);
      const result = await handleInteractionDocument({
        prompt: parsed.prompt,
        fileName: parsed.fileName,
        mimeType: parsed.mimeType,
        fileBase64: parsed.fileBase64,
        textContent: parsed.textContent,
      });
      res.json(result);
    }),
  );

  // Document & PDF Generation / Serving
  router.post(
    '/documents/pdf',
    asyncHandler(async (req, res) => {
      const parsed = generatePdfSchema.parse(req.body);
      const { artifact } = await pdfService.createPdf({
        title: parsed.title,
        subtitle: parsed.subtitle,
        content: parsed.content,
        fileName: parsed.fileName,
        sources: parsed.sources,
      });
      res.status(201).json({ pdf: artifact });
    }),
  );

  router.get('/documents/pdf/:pdfId', (req, res, next) => {
    const found = pdfService.getPdf(req.params.pdfId);
    if (!found) {
      next(new AppError(404, 'PDF_NOT_FOUND', 'Generated PDF document could not be found or has expired.'));
      return;
    }
    const inline = req.query.view === '1' || req.query.inline === '1';
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `${inline ? 'inline' : 'attachment'}; filename="${found.meta.fileName}"`,
    );
    res.setHeader('Content-Length', String(found.buffer.length));
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.send(found.buffer);
  });

  // Workspace 4: Developer Tools & AI Engineering
  const devOperations = ['review', 'debug', 'tests', 'docs', 'refactor'] as const;
  for (const op of devOperations) {
    router.post(
      `/developer/${op}`,
      asyncHandler(async (req, res) => {
        const parsed = developerRequestSchema.parse({
          ...req.body,
          operation: op,
        });
        const result = await runDeveloperAnalysis(parsed);
        res.json({ result });
      }),
    );
  }

  // History & Overview Telemetry
  router.get('/history', (_req, res) => {
    res.json(persistenceService.getHistorySummary());
  });

  return router;
}
