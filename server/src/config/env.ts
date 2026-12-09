export interface AppConfig {
  port: number;
  nodeEnv: string;
  geminiApiKey: string;
  geminiModel: string;
  allowedOrigins: string[];
  maxAgentSteps: number;
  maxTaskRetries: number;
  toolTimeoutMs: number;
  geminiTimeoutMs: number;
  dataDir: string;
}

const UNSUPPORTED_OR_DEPRECATED_MODELS = new Set([
  'gemini-1.5-flash',
  'gemini-1.5-pro',
  'gemini-pro',
  'gemini-2.0-flash',
  'gemini-2.0-pro',
  'gemini-2.0-flash-thinking',
  'gemini-3.8-flash',
]);

function resolveGeminiModel(rawModel: string | undefined): string {
  const candidate = (rawModel ?? '').trim();
  if (!candidate || UNSUPPORTED_OR_DEPRECATED_MODELS.has(candidate)) {
    return 'gemini-4-hydrogen';
  }
  return candidate;
}

export function loadConfig(): AppConfig {
  const port = Number(process.env.PORT ?? 3000);
  const allowedOrigins = (process.env.ALLOWED_ORIGIN ?? '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  return {
    port: Number.isFinite(port) && port > 0 ? port : 3000,
    nodeEnv: process.env.NODE_ENV ?? 'development',
    geminiApiKey: (process.env.GEMINI_API_KEY ?? '').trim(),
    geminiModel: resolveGeminiModel(process.env.GEMINI_MODEL),
    allowedOrigins,
    maxAgentSteps: 12,
    maxTaskRetries: 2,
    toolTimeoutMs: 15_000,
    geminiTimeoutMs: 35_000,
    dataDir: process.env.ACTA_DATA_DIR ?? '.data',
  };
}

export const config = loadConfig();
