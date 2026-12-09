import crypto from 'node:crypto';
import type { ChatMessage, GeneratedPdfArtifact } from '../../../../src/shared/types.js';
import { AppError } from '../../middleware/errorHandler.js';
import { detectPromptInjection } from '../../schemas/validation.js';
import { geminiService } from '../../services/gemini.service.js';
import { pdfService } from '../../services/pdf.service.js';
import { persistenceService } from '../../services/persistence.service.js';

function detectSuggestedWorkspace(text: string): ChatMessage['suggestedWorkspace'] | undefined {
  const lower = text.toLowerCase();
  if (/(plan|research|multi-step|execute|compare .* and .* report)/.test(lower)) {
    return 'autonomous';
  }
  if (/(csv|json|dataset|anomal|forecast)/.test(lower)) {
    return 'intelligence';
  }
  if (/(code review|debug|unit test|refactor)/.test(lower)) {
    return 'developer';
  }
  return undefined;
}

function isPdfGenerationRequest(message: string): boolean {
  const lower = message.toLowerCase();
  if (!/\bpdf\b/.test(lower)) return false;
  return /(generate|create|make|prepare|compile|export|download|save|build|produce|write|convert|turn|format|banao|banaye|chahiye|de\s*do|nikalo)/.test(
    lower,
  );
}

function extractPdfTitle(markdown: string, fallbackPrompt: string): string {
  const headingMatch = /^\s*#\s+(.+)$/m.exec(markdown);
  if (headingMatch?.[1]) {
    return headingMatch[1].replace(/\*\*/g, '').trim().slice(0, 140);
  }
  const cleaned = fallbackPrompt
    .replace(/\b(please|can you|generate|create|make|prepare|ak|ek|a|pdf|report|of|for|about|with|on)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (cleaned.length >= 4) {
    return cleaned.charAt(0).toUpperCase() + cleaned.slice(1, 100);
  }
  return 'ACTA Executive Report';
}

export async function handleInteractionChat(options: {
  message: string;
  history: Array<{ role: 'user' | 'assistant'; text: string }>;
}): Promise<{ userMessage: ChatMessage; assistantMessage: ChatMessage }> {
  const injection = detectPromptInjection(options.message);
  if (injection.flagged) {
    throw new AppError(
      400,
      'PROMPT_INJECTION_BLOCKED',
      'Message contains disallowed instruction-override directives.',
    );
  }

  const wantsPdf = isPdfGenerationRequest(options.message);

  const systemInstruction = wantsPdf
    ? 'You are ACTA Document & Report Author. The user requested a real downloadable PDF. Write the COMPLETE, professionally structured document content in clean Markdown starting with a `# Document Title` heading, clear sections (`##`), key insights, tables if helpful, and verified source URLs if known. Write in English (or the user-requested script; prefer clean Latin/English headings if unspecified). CRITICAL: NEVER output fake external file-download URLs (such as docdroid, orimi, cloudconvert, sandbox paths, or dalle JSON) and NEVER tell the user to copy-paste into Google Docs/Word — ACTA automatically compiles your Markdown directly into a real downloadable PDF file attached to this reply.'
    : 'You are ACTA Human-AI Interaction Assistant. Provide clear, direct, structured, accurate responses. CRITICAL: NEVER invent fake download URLs (e.g., docdroid, orimi, or sandbox links) and never claim to have executed external actions unless executed via ACTA tools.';

  const replyText = await geminiService.generateChatReply({
    history: options.history,
    message: options.message,
    systemInstruction,
  });

  let generatedPdf: GeneratedPdfArtifact | undefined;
  if (wantsPdf && replyText.trim().length > 20) {
    const title = extractPdfTitle(replyText, options.message);
    const created = await pdfService.createPdf({
      title,
      subtitle: 'Prepared by ACTA Document Engine',
      content: replyText,
    });
    generatedPdf = created.artifact;
  }

  const now = new Date().toISOString();
  const userMessage: ChatMessage = {
    id: `msg_${crypto.randomUUID().slice(0, 8)}`,
    role: 'user',
    text: options.message,
    suggestedWorkspace: wantsPdf ? undefined : detectSuggestedWorkspace(options.message),
    timestamp: now,
  };

  const assistantMessage: ChatMessage = {
    id: `msg_${crypto.randomUUID().slice(0, 8)}`,
    role: 'assistant',
    text: replyText,
    ...(generatedPdf ? { generatedPdf } : {}),
    suggestedWorkspace: wantsPdf ? undefined : detectSuggestedWorkspace(options.message),
    timestamp: new Date().toISOString(),
  };

  persistenceService.appendChatMessages([userMessage, assistantMessage]);
  return { userMessage, assistantMessage };
}

export async function handleInteractionVision(options: {
  prompt: string;
  mimeType: string;
  imageBase64: string;
  imageName?: string;
}): Promise<{ userMessage: ChatMessage; assistantMessage: ChatMessage }> {
  const injection = detectPromptInjection(options.prompt);
  if (injection.flagged) {
    throw new AppError(
      400,
      'PROMPT_INJECTION_BLOCKED',
      'Prompt contains disallowed instruction-override directives.',
    );
  }

  const normalizedBase64 = options.imageBase64.replace(/\s+/g, '');
  const replyText = await geminiService.analyzeImage({
    prompt: options.prompt,
    mimeType: options.mimeType,
    imageBase64: normalizedBase64,
    systemInstruction:
      'You are ACTA Multimodal Vision Analyst. Describe ONLY what is genuinely visible in the uploaded image and answer the user question accurately. State clearly if any detail is unreadable or ambiguous.',
  });

  const userMessage: ChatMessage = {
    id: `msg_${crypto.randomUUID().slice(0, 8)}`,
    role: 'user',
    text: options.prompt,
    imageName: options.imageName || 'uploaded-image',
    timestamp: new Date().toISOString(),
  };

  const assistantMessage: ChatMessage = {
    id: `msg_${crypto.randomUUID().slice(0, 8)}`,
    role: 'assistant',
    text: replyText,
    timestamp: new Date().toISOString(),
  };

  persistenceService.appendChatMessages([userMessage, assistantMessage]);
  return { userMessage, assistantMessage };
}

export async function handleInteractionDocument(options: {
  prompt: string;
  fileName: string;
  mimeType: string;
  fileBase64?: string;
  textContent?: string;
}): Promise<{ userMessage: ChatMessage; assistantMessage: ChatMessage }> {
  const injection = detectPromptInjection(options.prompt);
  if (injection.flagged) {
    throw new AppError(
      400,
      'PROMPT_INJECTION_BLOCKED',
      'Prompt contains disallowed instruction-override directives.',
    );
  }

  const normalizedBase64 = options.fileBase64?.replace(/\s+/g, '');
  const isPdf =
    options.mimeType === 'application/pdf' ||
    options.fileName.toLowerCase().endsWith('.pdf');

  const replyText = await geminiService.analyzeDocument({
    prompt: options.prompt,
    fileName: options.fileName,
    mimeType: isPdf ? 'application/pdf' : options.mimeType,
    fileBase64: normalizedBase64,
    textContent: options.textContent,
    systemInstruction:
      'You are ACTA Document Intelligence Analyst. Read the attached PDF or text document thoroughly and answer the user request accurately using only verifiable details from the document. Format key takeaways, tables, or citations clearly. If any section is unreadable or missing, state that explicitly.',
  });

  const userMessage: ChatMessage = {
    id: `msg_${crypto.randomUUID().slice(0, 8)}`,
    role: 'user',
    text: options.prompt,
    attachmentName: options.fileName,
    attachmentKind: isPdf ? 'pdf' : 'document',
    timestamp: new Date().toISOString(),
  };

  const assistantMessage: ChatMessage = {
    id: `msg_${crypto.randomUUID().slice(0, 8)}`,
    role: 'assistant',
    text: replyText,
    timestamp: new Date().toISOString(),
  };

  persistenceService.appendChatMessages([userMessage, assistantMessage]);
  return { userMessage, assistantMessage };
}
