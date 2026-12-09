import type {
  ChatMessage,
  DatasetAnalysis,
  DeveloperAnalysisResult,
  DeveloperOperation,
  ExecutionSession,
  ForecastResult,
  GeneratedPdfArtifact,
  HealthResponse,
  HistorySummary,
  IntentRouteResult,
  SourceReference,
} from '../shared/types';

export class ApiClientError extends Error {
  public readonly status: number;
  public readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
    this.name = 'ApiClientError';
  }
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  });

  const contentType = response.headers.get('content-type') || '';
  const body = contentType.includes('application/json') ? await response.json() : null;

  if (!response.ok) {
    const code = body?.error?.code || 'REQUEST_FAILED';
    const message = body?.error?.message || `Request failed with status ${response.status}`;
    throw new ApiClientError(response.status, code, message);
  }

  return body as T;
}

export const actaApi = {
  getHealth: () => requestJson<HealthResponse>('/api/v1/health'),

  routeIntent: (input: string) =>
    requestJson<IntentRouteResult>('/api/v1/route', {
      method: 'POST',
      body: JSON.stringify({ input }),
    }),

  executeGoal: (payload: {
    goal: string;
    requireApprovalForExternalActions?: boolean;
    datasetId?: string;
  }) =>
    requestJson<{ session: ExecutionSession }>('/api/v1/agent/execute', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getSession: (sessionId: string) =>
    requestJson<{ session: ExecutionSession }>(`/api/v1/agent/${encodeURIComponent(sessionId)}`),

  getSessionReportPdfUrl: (sessionId: string, inline = false) =>
    `/api/v1/agent/${encodeURIComponent(sessionId)}/report/pdf${inline ? '?view=1' : ''}`,

  approveSession: (sessionId: string, approved: boolean, note?: string) =>
    requestJson<{ session: ExecutionSession }>(
      `/api/v1/agent/${encodeURIComponent(sessionId)}/approve`,
      {
        method: 'POST',
        body: JSON.stringify({ approved, note }),
      },
    ),

  cancelSession: (sessionId: string) =>
    requestJson<{ session: ExecutionSession }>(
      `/api/v1/agent/${encodeURIComponent(sessionId)}/cancel`,
      { method: 'POST' },
    ),

  analyzeDataset: (payload: {
    datasetName: string;
    format: 'csv' | 'json';
    content: string;
    groupColumn?: string;
    valueColumn?: string;
    includeAiInterpretation?: boolean;
  }) =>
    requestJson<{ datasetId: string; analysis: DatasetAnalysis }>('/api/v1/intelligence/analyze', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  forecastDataset: (payload: {
    datasetName: string;
    format: 'csv' | 'json';
    content: string;
    targetColumn: string;
    horizon?: number;
  }) =>
    requestJson<{ forecast: ForecastResult }>('/api/v1/intelligence/forecast', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getChatHistory: () => requestJson<{ messages: ChatMessage[] }>('/api/v1/interaction/history'),

  clearChatHistory: () =>
    requestJson<{ cleared: boolean }>('/api/v1/interaction/history', { method: 'DELETE' }),

  sendChat: (payload: {
    message: string;
    history: Array<{ role: 'user' | 'assistant'; text: string }>;
  }) =>
    requestJson<{ userMessage: ChatMessage; assistantMessage: ChatMessage }>(
      '/api/v1/interaction/chat',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
    ),

  createPdf: (payload: {
    title: string;
    subtitle?: string;
    content: string;
    fileName?: string;
    sources?: SourceReference[];
  }) =>
    requestJson<{ pdf: GeneratedPdfArtifact }>('/api/v1/documents/pdf', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  analyzeImage: (payload: {
    prompt: string;
    mimeType: 'image/png' | 'image/jpeg' | 'image/webp';
    imageBase64: string;
    imageName?: string;
  }) =>
    requestJson<{ userMessage: ChatMessage; assistantMessage: ChatMessage }>(
      '/api/v1/interaction/vision',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
    ),

  analyzeDocument: (payload: {
    prompt: string;
    fileName: string;
    mimeType: string;
    fileBase64?: string;
    textContent?: string;
  }) =>
    requestJson<{ userMessage: ChatMessage; assistantMessage: ChatMessage }>(
      '/api/v1/interaction/document',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
    ),

  runDeveloperTool: (
    operation: DeveloperOperation,
    payload: {
      language: string;
      fileName?: string;
      code: string;
      errorMessage?: string;
      context?: string;
    },
  ) =>
    requestJson<{ result: DeveloperAnalysisResult }>(`/api/v1/developer/${operation}`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getHistory: () => requestJson<HistorySummary>('/api/v1/history'),
};
