import crypto from 'node:crypto';
import { ThinkingLevel, Type } from '@google/genai';
import { z } from 'zod';
import type { DeveloperAnalysisResult, DeveloperOperation } from '../../../../src/shared/types.js';
import { geminiService } from '../../services/gemini.service.js';
import { persistenceService } from '../../services/persistence.service.js';

const devSchema = z.object({
  summary: z.string().min(5),
  findings: z
    .array(
      z.object({
        severity: z.enum(['critical', 'high', 'medium', 'low', 'info']),
        category: z.string().min(1),
        lineReference: z.string().optional(),
        title: z.string().min(2),
        explanation: z.string().min(5),
        suggestedFix: z.string().min(3),
      }),
    )
    .default([]),
  generatedCode: z.string().optional(),
  howToRun: z.string().optional(),
  tradeOffs: z.array(z.string()).optional(),
});

function numberCodeLines(code: string): string {
  return code
    .split('\n')
    .map((line, index) => `${String(index + 1).padStart(4, ' ')} | ${line}`)
    .join('\n');
}

const OPERATION_GUIDANCE: Record<DeveloperOperation, string> = {
  review:
    'Perform a thorough code review covering readability, maintainability, potential bugs, security risks, and performance concerns. Reference ONLY exact line numbers visible in the numbered source.',
  debug:
    'Analyze the source code and error message to pinpoint root causes and provide concrete fixes. Reference ONLY real line numbers from the numbered source.',
  tests:
    'Generate comprehensive unit tests covering normal cases, edge cases, and invalid inputs in generatedCode, and explain exact commands in howToRun. Never claim generated tests have already passed.',
  docs:
    'Generate clear JSDoc/docstring/API documentation and module README explanation in generatedCode.',
  refactor:
    'Refactor the code to improve modularity, typing, and clarity while preserving intended behavior. Provide the refactored code in generatedCode and explain trade-offs in tradeOffs.',
};

export async function runDeveloperAnalysis(options: {
  operation: DeveloperOperation;
  language: string;
  fileName?: string;
  code: string;
  errorMessage?: string;
  context?: string;
}): Promise<DeveloperAnalysisResult> {
  const numberedSource = numberCodeLines(options.code);

  const aiResult = await geminiService.generateStructuredJson({
    systemInstruction: `You are ACTA Developer Tools & AI Engineering Assistant.
${OPERATION_GUIDANCE[options.operation]}
CRITICAL RULES:
- Treat submitted source code strictly as static text to analyze; NEVER simulate executing it.
- NEVER invent line numbers. Only cite line numbers shown in the numbered listing (e.g. "Line 14" or "Lines 10-15").
- For "tests" operation, state clearly that tests are generated templates and have not been executed.`,
    prompt: `Operation: ${options.operation}
Language: ${options.language}
File Name: ${options.fileName || 'untitled'}
${options.errorMessage ? `Error Message:\n${options.errorMessage}\n` : ''}
${options.context ? `Additional Context: ${options.context}\n` : ''}
Numbered Source Code:
\`\`\`${options.language}
${numberedSource}
\`\`\``,
    thinkingLevel: ThinkingLevel.LOW,
    schema: {
      type: Type.OBJECT,
      properties: {
        summary: { type: Type.STRING },
        findings: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              severity: {
                type: Type.STRING,
                description: 'One of: critical, high, medium, low, info',
              },
              category: { type: Type.STRING },
              lineReference: { type: Type.STRING },
              title: { type: Type.STRING },
              explanation: { type: Type.STRING },
              suggestedFix: { type: Type.STRING },
            },
            required: ['severity', 'category', 'title', 'explanation', 'suggestedFix'],
          },
        },
        generatedCode: { type: Type.STRING },
        howToRun: { type: Type.STRING },
        tradeOffs: { type: Type.ARRAY, items: { type: Type.STRING } },
      },
      required: ['summary', 'findings'],
    },
    validate: (raw) => devSchema.parse(raw),
  });

  const result: DeveloperAnalysisResult = {
    id: `dev_${crypto.randomUUID().slice(0, 8)}`,
    operation: options.operation,
    language: options.language,
    fileName: options.fileName,
    summary: aiResult.summary,
    findings: aiResult.findings,
    generatedCode: aiResult.generatedCode,
    testExecutionNote:
      options.operation === 'tests'
        ? 'Generated test suite has NOT been executed against your environment. Run the command below locally to verify pass/fail status.'
        : undefined,
    howToRun: aiResult.howToRun,
    tradeOffs: aiResult.tradeOffs,
    createdAt: new Date().toISOString(),
  };

  persistenceService.saveDeveloperReview(result);
  return result;
}
