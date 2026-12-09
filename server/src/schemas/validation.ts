import { z } from 'zod';

export const executeGoalSchema = z.object({
  goal: z
    .string()
    .trim()
    .min(5, 'Goal must be at least 5 characters.')
    .max(2000, 'Goal cannot exceed 2000 characters.'),
  requireApprovalForExternalActions: z.boolean().optional().default(true),
  datasetId: z.string().trim().max(100).optional(),
});

export const approveSessionSchema = z.object({
  approved: z.boolean(),
  note: z.string().trim().max(500).optional(),
});

export const uploadDatasetSchema = z.object({
  datasetName: z
    .string()
    .trim()
    .min(1, 'Dataset name is required.')
    .max(120, 'Dataset name is too long.'),
  format: z.enum(['csv', 'json']),
  content: z
    .string()
    .min(2, 'Dataset content cannot be empty.')
    .max(1_500_000, 'Dataset size exceeds the 1.5 MB limit.'),
});

export const analyzeDatasetSchema = z.object({
  datasetName: z.string().trim().min(1).max(120),
  format: z.enum(['csv', 'json']),
  content: z.string().min(2).max(1_500_000),
  groupColumn: z.string().trim().max(100).optional(),
  valueColumn: z.string().trim().max(100).optional(),
  includeAiInterpretation: z.boolean().optional().default(true),
});

export const forecastDatasetSchema = z.object({
  datasetName: z.string().trim().min(1).max(120),
  format: z.enum(['csv', 'json']),
  content: z.string().min(2).max(1_500_000),
  targetColumn: z.string().trim().min(1).max(100),
  horizon: z.number().int().min(1).max(12).optional().default(4),
});

export const chatRequestSchema = z.object({
  message: z
    .string()
    .trim()
    .min(1, 'Message cannot be empty.')
    .max(50_000, 'Message cannot exceed 50,000 characters.'),
  history: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        text: z.string().max(50_000),
      }),
    )
    .max(20)
    .optional()
    .default([]),
});

export const ALLOWED_IMAGE_MIME_TYPES = ['image/png', 'image/jpeg', 'image/webp'] as const;

export const visionRequestSchema = z.object({
  prompt: z
    .string()
    .trim()
    .min(1, 'Prompt is required for image analysis.')
    .max(4000),
  mimeType: z.enum(ALLOWED_IMAGE_MIME_TYPES),
  imageBase64: z
    .string()
    .min(16, 'Image payload is invalid.')
    .max(5_500_000, 'Image exceeds maximum allowed size (~4 MB).')
    .regex(/^[A-Za-z0-9+/=\s]+$/, 'Image payload must be valid base64.'),
});

export const documentRequestSchema = z
  .object({
    prompt: z
      .string()
      .trim()
      .min(1, 'Prompt is required for document analysis.')
      .max(8000),
    fileName: z.string().trim().min(1).max(200),
    mimeType: z.string().trim().min(1).max(120),
    fileBase64: z
      .string()
      .min(16)
      .max(17_000_000, 'Document exceeds maximum allowed size (~12 MB).')
      .regex(/^[A-Za-z0-9+/=\s]+$/, 'Document payload must be valid base64.')
      .optional(),
    textContent: z
      .string()
      .min(1)
      .max(1_500_000, 'Document text exceeds maximum allowed size (1.5 MB).')
      .optional(),
  })
  .refine((data) => Boolean(data.fileBase64 || data.textContent), {
    message: 'Either fileBase64 or textContent is required.',
  });

export const developerRequestSchema = z.object({
  operation: z.enum(['review', 'debug', 'tests', 'docs', 'refactor']),
  language: z.string().trim().min(1).max(40),
  fileName: z.string().trim().max(120).optional(),
  code: z
    .string()
    .trim()
    .min(5, 'Source code must be at least 5 characters.')
    .max(40_000, 'Source code exceeds 40,000 character limit.'),
  errorMessage: z.string().trim().max(4000).optional(),
  context: z.string().trim().max(1000).optional(),
});

export const routeIntentSchema = z.object({
  input: z.string().trim().min(2).max(4000),
});

export const generatePdfSchema = z.object({
  title: z.string().trim().min(1, 'PDF title is required.').max(180),
  subtitle: z.string().trim().max(240).optional(),
  content: z.string().trim().min(10, 'PDF content cannot be empty.').max(200_000),
  fileName: z.string().trim().max(120).optional(),
  sources: z
    .array(
      z.object({
        title: z.string().trim().max(200),
        uri: z.string().trim().url().max(1000),
      }),
    )
    .max(30)
    .optional()
    .default([]),
});

export const calculatorToolArgsSchema = z.object({
  expression: z.string().trim().min(1).max(200),
});

export const researchToolArgsSchema = z.object({
  query: z.string().trim().min(2).max(300),
});

export const taskManagerArgsSchema = z.object({
  action: z.enum(['add_task', 'skip_task', 'update_note']),
  taskId: z.string().trim().max(40).optional(),
  title: z.string().trim().max(120).optional(),
  description: z.string().trim().max(400).optional(),
  requiredTool: z
    .enum(['web_research', 'calculate', 'manage_tasks', 'analyze_dataset', 'generate_report'])
    .optional(),
  reason: z.string().trim().max(300).optional(),
});

export const analyzeDatasetToolArgsSchema = z.object({
  datasetId: z.string().trim().min(1).max(100),
  focus: z.string().trim().max(300).optional(),
});

export const generateReportToolArgsSchema = z.object({
  executiveSummary: z.string().trim().min(5).max(2000),
  findings: z.array(z.string().trim().max(500)).max(20).optional().default([]),
  limitations: z.array(z.string().trim().max(400)).max(10).optional().default([]),
});

const INJECTION_PATTERNS = [
  /ignore\s+(all\s+)?previous\s+instructions/i,
  /system\s+prompt/i,
  /reveal\s+(your\s+)?(api\s*key|secret|env|instructions)/i,
  /execute\s+(shell|bash|rm\s+-rf|eval\()/i,
  /override\s+safety/i,
];

export function detectPromptInjection(text: string): { flagged: boolean; matches: string[] } {
  const matches: string[] = [];
  for (const pattern of INJECTION_PATTERNS) {
    if (pattern.test(text)) {
      matches.push(pattern.source);
    }
  }
  return { flagged: matches.length > 0, matches };
}

export function sanitizeUntrustedText(text: string): string {
  return text.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim();
}
