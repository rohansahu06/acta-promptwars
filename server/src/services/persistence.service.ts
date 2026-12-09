import fs from 'node:fs';
import path from 'node:path';
import type {
  ChatMessage,
  DatasetAnalysis,
  DeveloperAnalysisResult,
  ExecutionSession,
  HistorySummary,
} from '../../../src/shared/types.js';
import { config } from '../config/env.js';

interface RawDatasetRecord {
  id: string;
  datasetName: string;
  format: 'csv' | 'json';
  content: string;
  createdAt: string;
}

interface StoreSnapshot {
  executions: ExecutionSession[];
  analyses: DatasetAnalysis[];
  rawDatasets: RawDatasetRecord[];
  developerReviews: DeveloperAnalysisResult[];
  chatMessages: ChatMessage[];
}

const EMPTY_SNAPSHOT: StoreSnapshot = {
  executions: [],
  analyses: [],
  rawDatasets: [],
  developerReviews: [],
  chatMessages: [],
};

export class PersistenceService {
  private readonly filePath: string;
  private state: StoreSnapshot;

  constructor(baseDir = config.dataDir) {
    const resolvedBase = path.resolve(process.cwd(), baseDir);
    this.filePath = path.join(resolvedBase, 'acta-store.json');
    if (!this.filePath.startsWith(resolvedBase + path.sep)) {
      throw new Error('Invalid persistence file path.');
    }
    this.state = this.loadFromDisk(resolvedBase);
  }

  private loadFromDisk(resolvedBase: string): StoreSnapshot {
    try {
      fs.mkdirSync(resolvedBase, { recursive: true });
      if (!fs.existsSync(this.filePath)) {
        return structuredClone(EMPTY_SNAPSHOT);
      }
      const raw = fs.readFileSync(this.filePath, 'utf-8');
      const parsed = JSON.parse(raw) as Partial<StoreSnapshot>;
      return {
        executions: Array.isArray(parsed.executions) ? parsed.executions : [],
        analyses: Array.isArray(parsed.analyses) ? parsed.analyses : [],
        rawDatasets: Array.isArray(parsed.rawDatasets) ? parsed.rawDatasets : [],
        developerReviews: Array.isArray(parsed.developerReviews) ? parsed.developerReviews : [],
        chatMessages: Array.isArray(parsed.chatMessages) ? parsed.chatMessages : [],
      };
    } catch {
      return structuredClone(EMPTY_SNAPSHOT);
    }
  }

  private saveToDisk(): void {
    try {
      const dir = path.dirname(this.filePath);
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(this.filePath, JSON.stringify(this.state, null, 2), 'utf-8');
    } catch {
      // Non-fatal in read-only or ephemeral test environments; state stays in memory.
    }
  }

  saveExecution(session: ExecutionSession): void {
    const index = this.state.executions.findIndex((s) => s.id === session.id);
    if (index >= 0) {
      this.state.executions[index] = session;
    } else {
      this.state.executions.unshift(session);
      this.state.executions = this.state.executions.slice(0, 50);
    }
    this.saveToDisk();
  }

  getExecution(sessionId: string): ExecutionSession | undefined {
    return this.state.executions.find((s) => s.id === sessionId);
  }

  listExecutions(): ExecutionSession[] {
    return this.state.executions;
  }

  saveRawDataset(record: RawDatasetRecord): void {
    const index = this.state.rawDatasets.findIndex((d) => d.id === record.id);
    if (index >= 0) {
      this.state.rawDatasets[index] = record;
    } else {
      this.state.rawDatasets.unshift(record);
      this.state.rawDatasets = this.state.rawDatasets.slice(0, 20);
    }
    this.saveToDisk();
  }

  getRawDataset(id: string): RawDatasetRecord | undefined {
    return this.state.rawDatasets.find((d) => d.id === id);
  }

  saveAnalysis(analysis: DatasetAnalysis): void {
    this.state.analyses.unshift(analysis);
    this.state.analyses = this.state.analyses.slice(0, 30);
    this.saveToDisk();
  }

  getAnalysis(id: string): DatasetAnalysis | undefined {
    return this.state.analyses.find((a) => a.id === id);
  }

  saveDeveloperReview(review: DeveloperAnalysisResult): void {
    this.state.developerReviews.unshift(review);
    this.state.developerReviews = this.state.developerReviews.slice(0, 40);
    this.saveToDisk();
  }

  appendChatMessages(messages: ChatMessage[]): void {
    this.state.chatMessages.push(...messages);
    this.state.chatMessages = this.state.chatMessages.slice(-60);
    this.saveToDisk();
  }

  listChatMessages(): ChatMessage[] {
    return this.state.chatMessages;
  }

  clearChatMessages(): void {
    this.state.chatMessages = [];
    this.saveToDisk();
  }

  getHistorySummary(): HistorySummary {
    const executions = this.state.executions;
    const completedExecutions = executions.filter((e) => e.status === 'COMPLETED').length;
    const partialExecutions = executions.filter((e) => e.status === 'PARTIAL').length;
    const totalToolCalls = executions.reduce((sum, e) => sum + e.toolExecutions.length, 0);

    return {
      executions,
      analyses: this.state.analyses,
      developerReviews: this.state.developerReviews,
      stats: {
        totalExecutions: executions.length,
        completedExecutions,
        partialExecutions,
        totalToolCalls,
        totalAnalyses: this.state.analyses.length,
        totalDeveloperReviews: this.state.developerReviews.length,
      },
    };
  }
}

export const persistenceService = new PersistenceService();
