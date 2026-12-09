export type WorkspaceId =
  | 'overview'
  | 'autonomous'
  | 'intelligence'
  | 'interaction'
  | 'developer'
  | 'history'
  | 'voice';

export type LiveVoiceName = 'Zephyr' | 'Kore' | 'Puck' | 'Charon' | 'Fenrir';

export type LiveAssistantPhase =
  | 'idle'
  | 'connecting'
  | 'listening'
  | 'thinking'
  | 'speaking'
  | 'interrupted'
  | 'reconnecting'
  | 'error';

export interface LiveTranscriptItem {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: string;
}

export type TaskStatus =
  | 'PENDING'
  | 'RUNNING'
  | 'COMPLETED'
  | 'FAILED'
  | 'SKIPPED'
  | 'AWAITING_APPROVAL';

export type SessionStatus =
  | 'UNDERSTANDING'
  | 'PLANNING'
  | 'RUNNING'
  | 'AWAITING_APPROVAL'
  | 'COMPLETED'
  | 'PARTIAL'
  | 'FAILED'
  | 'CANCELLED';

export type ToolName =
  | 'web_research'
  | 'calculate'
  | 'manage_tasks'
  | 'analyze_dataset'
  | 'generate_report';

export interface SourceReference {
  title: string;
  uri: string;
}

export interface AgentTask {
  id: string;
  title: string;
  description: string;
  dependencies: string[];
  requiredTool: ToolName;
  expectedOutput: string;
  status: TaskStatus;
  attempts: number;
  resultSummary?: string;
  error?: string;
  updatedAt: string;
}

export interface ToolExecutionRecord {
  id: string;
  taskId: string;
  toolName: ToolName;
  action: string;
  args: Record<string, unknown>;
  status: 'SUCCESS' | 'FAILED' | 'DENIED';
  outputSummary: string;
  rawOutput?: unknown;
  sources?: SourceReference[];
  error?: string;
  durationMs: number;
  timestamp: string;
}

export interface AdaptationEvent {
  id: string;
  timestamp: string;
  taskId: string;
  reason: string;
  strategy: string;
  actionTaken: string;
}

export interface GoalAnalysis {
  mainObjective: string;
  expectedOutcome: string;
  constraints: string[];
  requiredTools: ToolName[];
  requiresApproval: boolean;
  approvalReason?: string;
  clarificationQuestion?: string;
}

export interface FinalExecutionReport {
  sessionId: string;
  originalGoal: string;
  outcome: 'SUCCESS' | 'PARTIAL' | 'FAILED';
  executiveSummary: string;
  completedTasks: Array<{ id: string; title: string; resultSummary: string }>;
  failedTasks: Array<{ id: string; title: string; error: string }>;
  skippedTasks: Array<{ id: string; title: string; reason: string }>;
  toolsUsed: ToolName[];
  findings: string[];
  sources: SourceReference[];
  limitations: string[];
  generatedAt: string;
}

export interface PendingApproval {
  taskId: string;
  toolName: ToolName;
  actionDescription: string;
  args: Record<string, unknown>;
  reason: string;
}

export interface ExecutionSession {
  id: string;
  goal: string;
  status: SessionStatus;
  goalAnalysis?: GoalAnalysis;
  tasks: AgentTask[];
  toolExecutions: ToolExecutionRecord[];
  adaptations: AdaptationEvent[];
  currentDecision?: string;
  pendingApproval?: PendingApproval;
  report?: FinalExecutionReport;
  error?: string;
  stepCount: number;
  maxSteps: number;
  createdAt: string;
  updatedAt: string;
}

export interface NumericStats {
  count: number;
  sum: number;
  mean: number;
  median: number;
  min: number;
  max: number;
  stdDev: number;
}

export interface ColumnProfile {
  name: string;
  type: 'numeric' | 'categorical' | 'date' | 'boolean' | 'mixed';
  nonNullCount: number;
  missingCount: number;
  uniqueCount: number;
  stats?: NumericStats;
}

export interface AnomalyRecord {
  rowIndex: number;
  column: string;
  value: number;
  zScore: number;
  reason: string;
}

export interface ForecastPoint {
  step: number;
  label: string;
  value: number;
  lowerBound: number;
  upperBound: number;
}

export interface ForecastResult {
  supported: boolean;
  method: string;
  targetColumn?: string;
  slope?: number;
  rSquared?: number;
  points: ForecastPoint[];
  limitations: string[];
  reasonIfUnsupported?: string;
}

export interface GroupedSummary {
  groupColumn: string;
  valueColumn: string;
  groups: Array<{
    group: string;
    count: number;
    sum: number;
    mean: number;
  }>;
}

export interface DatasetAnalysis {
  id: string;
  datasetName: string;
  format: 'csv' | 'json';
  rowCount: number;
  columnCount: number;
  duplicateRowCount: number;
  missingCellCount: number;
  columns: ColumnProfile[];
  previewRows: Array<Record<string, unknown>>;
  groupedSummary?: GroupedSummary;
  anomalies: AnomalyRecord[];
  trendSummary?: string;
  forecast: ForecastResult;
  aiInterpretation?: string;
  aiKeyInsights: string[];
  createdAt: string;
}

export interface GeneratedPdfArtifact {
  id: string;
  title: string;
  fileName: string;
  downloadUrl: string;
  viewUrl: string;
  sizeBytes: number;
  createdAt: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  source?: 'text' | 'voice';
  imageName?: string;
  attachmentName?: string;
  attachmentKind?: 'image' | 'pdf' | 'document' | 'dataset';
  generatedPdf?: GeneratedPdfArtifact;
  suggestedWorkspace?: 'autonomous' | 'intelligence' | 'developer';
  timestamp: string;
}

export type DeveloperOperation = 'review' | 'debug' | 'tests' | 'docs' | 'refactor';

export interface CodeFinding {
  severity: 'critical' | 'high' | 'medium' | 'low' | 'info';
  category: string;
  lineReference?: string;
  title: string;
  explanation: string;
  suggestedFix: string;
}

export interface DeveloperAnalysisResult {
  id: string;
  operation: DeveloperOperation;
  language: string;
  fileName?: string;
  summary: string;
  findings: CodeFinding[];
  generatedCode?: string;
  testExecutionNote?: string;
  howToRun?: string;
  tradeOffs?: string[];
  createdAt: string;
}

export interface IntentRouteResult {
  workspace: 'autonomous' | 'intelligence' | 'interaction' | 'developer' | 'clarify';
  confidence: 'high' | 'medium' | 'low';
  reason: string;
  clarificationQuestion?: string;
}

export interface HistorySummary {
  executions: ExecutionSession[];
  analyses: DatasetAnalysis[];
  developerReviews: DeveloperAnalysisResult[];
  stats: {
    totalExecutions: number;
    completedExecutions: number;
    partialExecutions: number;
    totalToolCalls: number;
    totalAnalyses: number;
    totalDeveloperReviews: number;
  };
}

export interface HealthResponse {
  status: 'ok';
  service: string;
  timestamp: string;
  geminiConfigured: boolean;
  model: string;
  persistenceMode: 'local-json-store';
}
