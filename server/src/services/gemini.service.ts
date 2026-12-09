import {
  GoogleGenAI,
  ThinkingLevel,
  type Content,
  type FunctionDeclaration,
  type GenerateContentResponse,
  type Schema,
} from '@google/genai';
import { config } from '../config/env.js';
import { AppError } from '../middleware/errorHandler.js';
import { logEvent } from '../utils/logger.js';
import type { SourceReference } from '../../../src/shared/types.js';

export interface GeminiJsonOptions<T> {
  prompt: string;
  systemInstruction?: string;
  schema: Schema;
  thinkingLevel?: ThinkingLevel;
  validate?: (raw: unknown) => T;
}

export interface GeminiFunctionTurnResult {
  text: string;
  functionCalls: Array<{
    id: string;
    name: string;
    args: Record<string, unknown>;
  }>;
  modelContent?: Content;
}

export interface GeminiSearchResult {
  summary: string;
  sources: SourceReference[];
  groundingUsed: boolean;
}

class GeminiService {
  private client: GoogleGenAI | null = null;

  private getClient(): GoogleGenAI {
    const apiKey = config.geminiApiKey || process.env.GEMINI_API_KEY?.trim() || '';
    if (!apiKey) {
      throw new AppError(
        503,
        'GEMINI_NOT_CONFIGURED',
        'GEMINI_API_KEY is not configured on the server. Add it in Settings > Secrets to enable AI execution.',
      );
    }
    if (!this.client) {
      this.client = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });
    }
    return this.client;
  }

  public isConfigured(): boolean {
    return Boolean(config.geminiApiKey || process.env.GEMINI_API_KEY?.trim());
  }

  public getModelName(): string {
    return config.geminiModel;
  }

  private async withTimeout<T>(operationName: string, fn: () => Promise<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        reject(
          new AppError(
            504,
            'GEMINI_TIMEOUT',
            `Gemini request timed out after ${config.geminiTimeoutMs}ms during ${operationName}.`,
          ),
        );
      }, config.geminiTimeoutMs);

      fn()
        .then((res) => {
          clearTimeout(timer);
          resolve(res);
        })
        .catch((err) => {
          clearTimeout(timer);
          reject(err);
        });
    });
  }

  private extractRetryDelayMs(message: string): number | null {
    const match = /retry(?:\s+in|\s*Delay["':\s]*)(\d+(?:\.\d+)?)\s*s/i.exec(message);
    if (!match) return null;
    const sec = Number(match[1]);
    if (!Number.isFinite(sec) || sec <= 0) return null;
    return Math.min(Math.ceil(sec * 1000), 12_000);
  }

  private async withRetry<T>(
    operationName: string,
    fn: (modelName: string) => Promise<T>,
    allowFallbackModel = true,
  ): Promise<T> {
    const primaryModel = config.geminiModel;
    const fallbackModel = 'gemini-3.1-flash-lite';
    const modelsToTry =
      allowFallbackModel && primaryModel !== fallbackModel
        ? [primaryModel, primaryModel, fallbackModel]
        : [primaryModel, primaryModel];

    let lastError: unknown;

    for (let idx = 0; idx < modelsToTry.length; idx += 1) {
      const modelName = modelsToTry[idx];
      try {
        return await this.withTimeout(operationName, () => fn(modelName));
      } catch (err) {
        lastError = err;
        const message = err instanceof Error ? err.message : String(err);
        const isRateLimit = /429|RESOURCE_EXHAUSTED/i.test(message);
        const isTransient =
          isRateLimit || /503|UNAVAILABLE|ECONNRESET|ETIMEDOUT|GEMINI_TIMEOUT/i.test(message);

        if (isTransient && idx < modelsToTry.length - 1) {
          const parsedDelay = isRateLimit ? this.extractRetryDelayMs(message) : null;
          const delayMs = parsedDelay ?? (isRateLimit ? 1800 * (idx + 1) : 700 * (idx + 1));
          logEvent('WARNING', 'gemini_retry', {
            operationName,
            attempt: idx + 1,
            modelName,
            nextModel: modelsToTry[idx + 1],
            delayMs,
          });
          await new Promise((resolve) => setTimeout(resolve, delayMs));
          continue;
        }
        break;
      }
    }

    throw this.mapGeminiError(lastError, operationName);
  }

  private mapGeminiError(err: unknown, operationName: string): AppError {
    if (err instanceof AppError) {
      return err;
    }
    const message = err instanceof Error ? err.message : String(err);
    logEvent('ERROR', 'gemini_api_failure', { operationName, message });

    if (/API_KEY_INVALID|PERMISSION_DENIED|403|401/i.test(message)) {
      return new AppError(
        502,
        'GEMINI_AUTH_ERROR',
        'Gemini API authentication failed. Verify GEMINI_API_KEY in Settings > Secrets.',
      );
    }
    if (/RESOURCE_EXHAUSTED|429/i.test(message)) {
      return new AppError(
        429,
        'GEMINI_RATE_LIMIT',
        'Gemini API rate limit reached. Wait 30-60 seconds or attach a higher-tier key in Settings > Secrets, then retry.',
      );
    }
    if (/NOT_FOUND|404/i.test(message)) {
      return new AppError(
        502,
        'GEMINI_MODEL_NOT_FOUND',
        `Configured Gemini model (${config.geminiModel}) was not found or is unavailable.`,
      );
    }
    return new AppError(502, 'GEMINI_UPSTREAM_ERROR', `Gemini request failed during ${operationName}: ${message}`);
  }

  private buildThinkingConfig(modelName: string, level?: ThinkingLevel) {
    if (!level || modelName === 'gemini-3.1-flash-lite') return {};
    return { thinkingConfig: { thinkingLevel: level } };
  }

  public async generateStructuredJson<T>(options: GeminiJsonOptions<T>): Promise<T> {
    const ai = this.getClient();
    const response: GenerateContentResponse = await this.withRetry('generateStructuredJson', (modelName) =>
      ai.models.generateContent({
        model: modelName,
        contents: options.prompt,
        config: {
          ...(options.systemInstruction ? { systemInstruction: options.systemInstruction } : {}),
          responseMimeType: 'application/json',
          responseSchema: options.schema,
          ...this.buildThinkingConfig(modelName, options.thinkingLevel),
        },
      }),
    );

    const rawText = (response.text ?? '').trim();
    if (!rawText) {
      throw new AppError(502, 'EMPTY_MODEL_RESPONSE', 'Gemini returned an empty structured response.');
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(rawText);
    } catch {
      throw new AppError(502, 'INVALID_MODEL_JSON', 'Gemini returned malformed JSON that failed parsing.');
    }

    return options.validate ? options.validate(parsed) : (parsed as T);
  }

  public async generateText(options: {
    prompt: string;
    systemInstruction?: string;
    thinkingLevel?: ThinkingLevel;
  }): Promise<string> {
    const ai = this.getClient();
    const response = await this.withRetry('generateText', (modelName) =>
      ai.models.generateContent({
        model: modelName,
        contents: options.prompt,
        config: {
          ...(options.systemInstruction ? { systemInstruction: options.systemInstruction } : {}),
          ...this.buildThinkingConfig(modelName, options.thinkingLevel),
        },
      }),
    );

    const text = (response.text ?? '').trim();
    if (!text) {
      throw new AppError(502, 'EMPTY_MODEL_RESPONSE', 'Gemini returned an empty response.');
    }
    return text;
  }

  public async runFunctionCallingTurn(options: {
    contents: Content[];
    systemInstruction: string;
    functionDeclarations: FunctionDeclaration[];
  }): Promise<GeminiFunctionTurnResult> {
    const ai = this.getClient();
    const response = await this.withRetry('runFunctionCallingTurn', (modelName) =>
      ai.models.generateContent({
        model: modelName,
        contents: options.contents,
        config: {
          systemInstruction: options.systemInstruction,
          tools: [{ functionDeclarations: options.functionDeclarations }],
          ...this.buildThinkingConfig(modelName, ThinkingLevel.LOW),
        },
      }),
    );

    const calls = (response.functionCalls ?? []).map((fc, index) => ({
      id: fc.id ?? `call_${Date.now()}_${index}`,
      name: fc.name ?? '',
      args: (fc.args && typeof fc.args === 'object' ? fc.args : {}) as Record<string, unknown>,
    }));

    return {
      text: (response.text ?? '').trim(),
      functionCalls: calls,
      modelContent: response.candidates?.[0]?.content,
    };
  }

  public async searchWithGrounding(query: string): Promise<GeminiSearchResult> {
    const ai = this.getClient();
    const response = await this.withRetry(
      'searchWithGrounding',
      (modelName) =>
        ai.models.generateContent({
          model: modelName,
          contents: `Research the following query using Google Search grounding. Provide factual, concise findings and clearly separate observed facts from uncertainty:\n\nQuery: ${query}`,
          config: {
            tools: [{ googleSearch: {} }],
          },
        }),
      false,
    );

    const text = (response.text ?? '').trim();
    const chunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
    const seen = new Set<string>();
    const sources: SourceReference[] = [];

    for (const chunk of chunks) {
      const uri = chunk?.web?.uri;
      const title = chunk?.web?.title;
      if (uri && !seen.has(uri)) {
        seen.add(uri);
        sources.push({
          title: title || uri,
          uri,
        });
      }
    }

    return {
      summary: text || 'No grounded summary was returned.',
      sources,
      groundingUsed: sources.length > 0,
    };
  }

  public async generateChatReply(options: {
    history: Array<{ role: 'user' | 'assistant'; text: string }>;
    message: string;
    systemInstruction: string;
  }): Promise<string> {
    const ai = this.getClient();
    const contents: Content[] = [
      ...options.history.map((item) => ({
        role: item.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: item.text }],
      })),
      { role: 'user', parts: [{ text: options.message }] },
    ];

    const response = await this.withRetry('generateChatReply', (modelName) =>
      ai.models.generateContent({
        model: modelName,
        contents,
        config: {
          systemInstruction: options.systemInstruction,
          ...this.buildThinkingConfig(modelName, ThinkingLevel.LOW),
        },
      }),
    );

    const text = (response.text ?? '').trim();
    if (!text) {
      throw new AppError(502, 'EMPTY_MODEL_RESPONSE', 'Gemini returned an empty chat reply.');
    }
    return text;
  }

  public async analyzeImage(options: {
    prompt: string;
    mimeType: string;
    imageBase64: string;
    systemInstruction: string;
  }): Promise<string> {
    const ai = this.getClient();
    const response = await this.withRetry('analyzeImage', (modelName) =>
      ai.models.generateContent({
        model: modelName,
        contents: {
          parts: [
            {
              inlineData: {
                mimeType: options.mimeType,
                data: options.imageBase64,
              },
            },
            { text: options.prompt },
          ],
        },
        config: {
          systemInstruction: options.systemInstruction,
          ...this.buildThinkingConfig(modelName, ThinkingLevel.LOW),
        },
      }),
    );

    const text = (response.text ?? '').trim();
    if (!text) {
      throw new AppError(502, 'EMPTY_MODEL_RESPONSE', 'Gemini returned an empty visual observation.');
    }
    return text;
  }

  public async analyzeDocument(options: {
    prompt: string;
    fileName: string;
    mimeType: string;
    fileBase64?: string;
    textContent?: string;
    systemInstruction: string;
  }): Promise<string> {
    const ai = this.getClient();
    const parts = options.fileBase64
      ? [
          {
            inlineData: {
              mimeType: options.mimeType,
              data: options.fileBase64,
            },
          },
          { text: `Document filename: ${options.fileName}\n\nUser request: ${options.prompt}` },
        ]
      : [
          {
            text: `Attached document (${options.fileName}, ${options.mimeType}):\n\n---\n${options.textContent ?? ''}\n---\n\nUser request: ${options.prompt}`,
          },
        ];

    const response = await this.withRetry('analyzeDocument', (modelName) =>
      ai.models.generateContent({
        model: modelName,
        contents: { parts },
        config: {
          systemInstruction: options.systemInstruction,
          ...this.buildThinkingConfig(modelName, ThinkingLevel.LOW),
        },
      }),
    );

    const text = (response.text ?? '').trim();
    if (!text) {
      throw new AppError(502, 'EMPTY_MODEL_RESPONSE', 'Gemini returned an empty document analysis.');
    }
    return text;
  }
}

export const geminiService = new GeminiService();
