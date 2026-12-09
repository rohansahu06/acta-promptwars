import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowUp,
  BarChart3,
  ChevronLeft,
  ChevronRight,
  Code2,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  Loader2,
  Mic,
  Paperclip,
  X,
} from 'lucide-react';
import { ActaMark } from '../../components/brand/ActaLogo';
import { AgentExecutionTimeline } from '../../components/common/AgentExecutionTimeline';
import { GeneratedPdfCard } from '../../components/common/GeneratedPdfCard';
import { MarkdownRenderer } from '../../components/common/MarkdownRenderer';
import { ErrorBanner } from '../../components/common/StatusText';
import { LiveVoiceWorkspace } from '../../components/voice/LiveVoiceWorkspace';
import { actaApi, ApiClientError } from '../../services/api';
import type {
  DatasetAnalysis,
  ExecutionSession,
  GeneratedPdfArtifact,
} from '../../shared/types';
import {
  extractFilesFromClipboard,
  formatFileSize,
  readAttachedFile,
  UNIVERSAL_FILE_ACCEPT,
  type AttachedFile,
} from '../../utils/fileAttachment';

interface HeroSlide {
  src: string;
  alt: string;
  eyebrow: string;
  title: string;
  subtitle: string;
}

const HERO_SLIDES: HeroSlide[] = [
  {
    src: '/src/assets/images/hero_futuristic_architecture_1796795224015.jpg',
    alt: 'Minimal dark architectural glass atrium illuminated by cool sapphire light',
    eyebrow: 'Autonomous Intelligence',
    title: 'Think. Decide. Execute.',
    subtitle: 'Plan multi-step objectives, verify real tool outputs, and deliver structured results.',
  },
  {
    src: '/src/assets/images/hero_modern_workspace_1796795225202.jpg',
    alt: 'Editorial executive engineering studio overlooking city lights at dusk',
    eyebrow: 'Research & Engineering',
    title: 'From inquiry to verified outcome.',
    subtitle: 'Grounded web research, code intelligence, and deterministic calculations in one thread.',
  },
  {
    src: '/src/assets/images/hero_orbital_horizon_1796795225266.jpg',
    alt: 'Earth horizon curving into deep space with crisp solar rim lighting',
    eyebrow: 'Global Context',
    title: 'Grounded answers at orbital clarity.',
    subtitle: 'Inspect live sources, statistical anomalies, and forecast models without guesswork.',
  },
  {
    src: '/src/assets/images/hero_quantum_optics_1796795226100.jpg',
    alt: 'Precision dark cobalt crystal optics refracting fine sapphire light beams',
    eyebrow: 'Multimodal Precision',
    title: 'Reason across text, data, and vision.',
    subtitle: 'Attach datasets, spreadsheets, or visual references directly into the conversation.',
  },
];

const SUGGESTION_CHIPS = [
  {
    label: 'Research a topic',
    prompt:
      'Research Cloud Run vs Cloud Functions for an API handling 2M requests per month, calculate estimated compute cost at 200ms latency, and summarize recommendations.',
    mode: 'autonomous' as const,
  },
  {
    label: 'Build an application',
    prompt:
      'Design a production-ready TypeScript REST API architecture for a task queue service with Zod validation, retries, and clean error boundaries.',
    mode: 'chat' as const,
  },
  {
    label: 'Analyze documents',
    prompt:
      'Help me structure and analyze key operational metrics, anomalies, and cost trends from my data or documents.',
    mode: 'chat' as const,
  },
  {
    label: 'Automate a workflow',
    prompt:
      'Plan an automated release verification workflow that validates dependencies, computes rollout risk windows, and generates a deployment checklist report.',
    mode: 'autonomous' as const,
  },
  {
    label: 'Generate a report',
    prompt:
      'Calculate 5-year compound growth of a $12,000 infrastructure budget growing 14% annually and produce a structured executive report.',
    mode: 'autonomous' as const,
  },
];

interface ThreadItem {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  attachmentLabel?: string;
  imagePreviewUrl?: string;
  generatedPdf?: GeneratedPdfArtifact;
  sessionId?: string;
  datasetId?: string;
  datasetAnalysis?: DatasetAnalysis;
  actionLink?: { label: string; to: string; state?: Record<string, unknown> };
  timestamp: string;
}


function formatReportAsMarkdown(session: ExecutionSession): string {
  const r = session.report;
  if (!r) return '';
  const parts: string[] = [r.executiveSummary];
  if (r.findings.length > 0) {
    parts.push('### Key Findings\n' + r.findings.map((f) => `- ${f}`).join('\n'));
  }
  if (r.limitations.length > 0) {
    parts.push('### Limitations & Notes\n' + r.limitations.map((l) => `- ${l}`).join('\n'));
  }
  return parts.join('\n\n');
}

function downloadSessionReport(session: ExecutionSession) {
  if (!session.report) return;
  const r = session.report;
  const lines = [
    `# ACTA Report — ${r.sessionId}`,
    '',
    `**Goal:** ${r.originalGoal}`,
    `**Outcome:** ${r.outcome}`,
    `**Generated:** ${r.generatedAt}`,
    '',
    '## Executive Summary',
    r.executiveSummary,
    '',
    '## Key Findings',
    ...(r.findings.length > 0 ? r.findings.map((f) => `- ${f}`) : ['- None']),
    '',
    '## Grounded Sources',
    ...(r.sources.length > 0 ? r.sources.map((s) => `- [${s.title}](${s.uri})`) : ['- None']),
    '',
    '## Limitations',
    ...(r.limitations.length > 0 ? r.limitations.map((l) => `- ${l}`) : ['- None']),
  ];
  const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `acta-report-${r.sessionId}.md`;
  a.click();
  URL.revokeObjectURL(url);
}

export function HomeExperience({ resetSignal }: { resetSignal: number }) {
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const sessionParam = searchParams.get('session');

  const [slideIndex, setSlideIndex] = useState(0);
  const [failedImages, setFailedImages] = useState<Record<number, boolean>>({});
  const [input, setInput] = useState('');
  const [mode, setMode] = useState<'auto' | 'autonomous' | 'chat'>('auto');
  const [attachment, setAttachment] = useState<AttachedFile | null>(null);
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const [thread, setThread] = useState<ThreadItem[]>([]);
  const [sessionsById, setSessionsById] = useState<Record<string, ExecutionSession>>({});
  const [submitting, setSubmitting] = useState(false);
  const [exportingPdfId, setExportingPdfId] = useState<string | null>(null);
  const [liveVoiceOpen, setLiveVoiceOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const threadEndRef = useRef<HTMLDivElement | null>(null);

  const inConversation = thread.length > 0;

  // Auto-advance hero carousel on home screen
  useEffect(() => {
    if (inConversation) return;
    const timer = setInterval(() => {
      setSlideIndex((prev) => (prev + 1) % HERO_SLIDES.length);
    }, 6500);
    return () => clearInterval(timer);
  }, [inConversation]);

  // Reset to clean hero home when New Chat is clicked
  useEffect(() => {
    if (resetSignal === 0) return;
    setThread([]);
    setSessionsById({});
    setInput('');
    setAttachment(null);
    setError(null);
    if (searchParams.has('session')) {
      setSearchParams({}, { replace: true });
    }
  }, [resetSignal]);

  // Handle New Chat navigation state
  useEffect(() => {
    const state = location.state as { resetHome?: number } | null;
    if (state?.resetHome && !sessionParam) {
      setThread([]);
      setSessionsById({});
      setInput('');
      setAttachment(null);
      setError(null);
    }
  }, [location.state, sessionParam]);

  // Load session when /?session=<id> is selected from sidebar
  useEffect(() => {
    if (!sessionParam) return;
    let active = true;
    void actaApi
      .getSession(sessionParam)
      .then(({ session }) => {
        if (!active) return;
        setSessionsById((prev) => ({ ...prev, [session.id]: session }));
        setThread([
          {
            id: `u-${session.id}`,
            role: 'user',
            text: session.goal,
            timestamp: session.createdAt,
          },
          {
            id: `a-${session.id}`,
            role: 'assistant',
            text: session.report
              ? formatReportAsMarkdown(session)
              : session.currentDecision || 'Execution session loaded.',
            sessionId: session.id,
            timestamp: session.updatedAt,
          },
        ]);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Could not load selected session.');
      });
    return () => {
      active = false;
    };
  }, [sessionParam]);

  // Active polling for any running execution sessions in the conversation
  const activeSessionIds = useMemo(
    () =>
      Object.values(sessionsById)
        .filter((s) => ['UNDERSTANDING', 'PLANNING', 'RUNNING'].includes(s.status))
        .map((s) => s.id),
    [sessionsById],
  );

  useEffect(() => {
    if (activeSessionIds.length === 0) return;
    const timer = setInterval(() => {
      for (const id of activeSessionIds) {
        void actaApi
          .getSession(id)
          .then(({ session }) => {
            setSessionsById((prev) => ({ ...prev, [session.id]: session }));
            if (session.report) {
              setThread((prev) =>
                prev.map((item) =>
                  item.sessionId === session.id
                    ? { ...item, text: formatReportAsMarkdown(session) }
                    : item,
                ),
              );
            } else if (session.status === 'FAILED' || session.status === 'CANCELLED') {
              setThread((prev) =>
                prev.map((item) =>
                  item.sessionId === session.id
                    ? {
                        ...item,
                        text:
                          session.error ||
                          (session.status === 'CANCELLED'
                            ? 'Execution was stopped before completion.'
                            : 'Execution stopped with an error.'),
                      }
                    : item,
                ),
              );
            }
          })
          .catch(() => {});
      }
    }, 900);
    return () => clearInterval(timer);
  }, [activeSessionIds]);

  useEffect(() => {
    if (inConversation) {
      threadEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [thread.length, inConversation]);


  async function ingestFile(file: File) {
    setError(null);
    try {
      const parsed = await readAttachedFile(file);
      setAttachment(parsed);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to read the selected file.');
    }
  }

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    void ingestFile(file);
  }

  function handleComposerPaste(e: React.ClipboardEvent<HTMLTextAreaElement>) {
    const files = extractFilesFromClipboard(e.clipboardData);
    if (files.length > 0) {
      e.preventDefault();
      void ingestFile(files[0]);
      return;
    }

    const pastedText = e.clipboardData?.getData('text/plain') || '';
    if (pastedText.length > 45_000) {
      e.preventDefault();
      setError(null);
      setAttachment({
        kind: 'document',
        name: `pasted-text-${new Date().toISOString().slice(11, 19).replace(/:/g, '-')}.txt`,
        mimeType: 'text/plain',
        textContent: pastedText,
        sizeBytes: new Blob([pastedText]).size,
      });
    }
  }

  function handleComposerDrop(e: React.DragEvent<HTMLDivElement>) {
    e.preventDefault();
    e.stopPropagation();
    setIsDraggingOver(false);
    const file = e.dataTransfer?.files?.[0];
    if (file) {
      void ingestFile(file);
    }
  }

  async function submitPrompt(
    rawText: string,
    overrideMode?: 'auto' | 'autonomous' | 'chat',
  ) {
    const text = rawText.trim();
    const activeAttachment = attachment;
    if (!text && !activeAttachment) return;

    const promptText =
      text ||
      (activeAttachment?.kind === 'image'
        ? 'Analyze this image and describe the key details.'
        : activeAttachment?.kind === 'pdf'
          ? 'Summarize this PDF document, extract key insights, and highlight important details.'
          : activeAttachment?.kind === 'document'
            ? 'Analyze this document and summarize its key information.'
            : 'Analyze this dataset for summary metrics, anomalies, and trends.');

    setError(null);
    setSubmitting(true);
    setInput('');
    setAttachment(null);

    const userItem: ThreadItem = {
      id: `user-${Date.now()}`,
      role: 'user',
      text: promptText,
      attachmentLabel: activeAttachment?.name,
      imagePreviewUrl: activeAttachment?.previewUrl,
      timestamp: new Date().toISOString(),
    };
    setThread((prev) => [...prev, userItem]);

    try {
      // 1. Image Attachment -> Gemini Vision
      if (activeAttachment?.kind === 'image' && activeAttachment.base64) {
        const res = await actaApi.analyzeImage({
          prompt: promptText,
          mimeType: activeAttachment.mimeType as 'image/png' | 'image/jpeg' | 'image/webp',
          imageBase64: activeAttachment.base64,
          imageName: activeAttachment.name,
        });
        setThread((prev) => [
          ...prev,
          {
            id: res.assistantMessage.id,
            role: 'assistant',
            text: res.assistantMessage.text,
            timestamp: res.assistantMessage.timestamp,
          },
        ]);
        return;
      }

      // 2. PDF or Text/Code Document Attachment -> Gemini Document Intelligence
      if (activeAttachment?.kind === 'pdf' || activeAttachment?.kind === 'document') {
        const res = await actaApi.analyzeDocument({
          prompt: promptText,
          fileName: activeAttachment.name,
          mimeType: activeAttachment.mimeType,
          fileBase64: activeAttachment.base64,
          textContent: activeAttachment.textContent,
        });
        setThread((prev) => [
          ...prev,
          {
            id: res.assistantMessage.id,
            role: 'assistant',
            text: res.assistantMessage.text,
            timestamp: res.assistantMessage.timestamp,
          },
        ]);
        return;
      }

      // 3. CSV / JSON Attachment -> Deterministic Data Intelligence + AI Summary
      if (
        activeAttachment?.kind === 'dataset' &&
        activeAttachment.textContent &&
        activeAttachment.format
      ) {
        const res = await actaApi.analyzeDataset({
          datasetName: activeAttachment.name,
          format: activeAttachment.format,
          content: activeAttachment.textContent,
          includeAiInterpretation: true,
        });
        const ana = res.analysis;
        const summaryText = [
          ana.aiInterpretation ||
            `Analyzed **${ana.datasetName}** (${ana.rowCount} rows across ${ana.columnCount} columns).`,
          ana.aiKeyInsights.length > 0
            ? '### Key Insights\n' + ana.aiKeyInsights.map((k) => `- ${k}`).join('\n')
            : '',
        ]
          .filter(Boolean)
          .join('\n\n');

        setThread((prev) => [
          ...prev,
          {
            id: `ana-${ana.id}`,
            role: 'assistant',
            text: summaryText,
            datasetId: res.datasetId,
            datasetAnalysis: ana,
            actionLink: {
              label: 'Open Interactive Charts',
              to: '/intelligence',
            },
            timestamp: ana.createdAt,
          },
        ]);
        return;
      }

      // 4. Determine execution mode
      const effectiveMode = overrideMode ?? mode;
      let target: 'autonomous' | 'chat' | 'developer' | 'intelligence' =
        effectiveMode === 'autonomous'
          ? 'autonomous'
          : effectiveMode === 'chat'
            ? 'chat'
            : 'chat';

      let routeReason: string | undefined;
      if (effectiveMode === 'auto') {
        if (promptText.length > 1950) {
          target = 'chat';
        } else {
          const routed = await actaApi.routeIntent(promptText.slice(0, 3500));
          if (routed.workspace === 'autonomous') {
            target = 'autonomous';
          } else if (routed.workspace === 'developer') {
            target = 'developer';
            routeReason = routed.reason;
          } else if (routed.workspace === 'intelligence') {
            target = 'intelligence';
            routeReason = routed.reason;
          } else {
            target = 'chat';
          }
        }
      }

      if (target === 'autonomous') {
        const { session } = await actaApi.executeGoal({
          goal: promptText,
          requireApprovalForExternalActions: true,
        });
        setSessionsById((prev) => ({ ...prev, [session.id]: session }));
        setThread((prev) => [
          ...prev,
          {
            id: `sess-${session.id}`,
            role: 'assistant',
            text: 'Planning and executing your objective. Expand execution details below to follow each step.',
            sessionId: session.id,
            timestamp: session.createdAt,
          },
        ]);
        return;
      }

      // Conversational chat (and helpful guidance for developer / intelligence requests)
      const chatHistory = thread
        .filter((m) => !m.sessionId)
        .slice(-10)
        .map((m) => ({ role: m.role, text: m.text }));

      const res = await actaApi.sendChat({
        message: promptText,
        history: chatHistory,
      });

      const actionLink =
        target === 'developer'
          ? {
              label: 'Open in Developer Studio',
              to: '/developer',
              state: { prefillContext: promptText },
            }
          : target === 'intelligence'
            ? {
                label: 'Open Data Intelligence Studio',
                to: '/intelligence',
              }
            : undefined;

      setThread((prev) => [
        ...prev,
        {
          id: res.assistantMessage.id,
          role: 'assistant',
          text: routeReason
            ? `${res.assistantMessage.text}`
            : res.assistantMessage.text,
          generatedPdf: res.assistantMessage.generatedPdf,
          actionLink,
          timestamp: res.assistantMessage.timestamp,
        },
      ]);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : 'Unable to process your request right now.',
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSessionApproval(sessionId: string, approved: boolean) {
    try {
      const { session } = await actaApi.approveSession(sessionId, approved);
      setSessionsById((prev) => ({ ...prev, [session.id]: session }));
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Approval update failed.');
    }
  }

  async function handleSessionCancel(sessionId: string) {
    try {
      const { session } = await actaApi.cancelSession(sessionId);
      setSessionsById((prev) => ({ ...prev, [session.id]: session }));
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to stop execution.');
    }
  }

  async function handleExportItemPdf(item: ThreadItem) {
    setExportingPdfId(item.id);
    setError(null);
    try {
      const headingMatch = /^\s*#\s+(.+)$/m.exec(item.text);
      const title =
        headingMatch?.[1]?.replace(/\*\*/g, '').trim().slice(0, 120) || 'ACTA Assistant Report';
      const { pdf } = await actaApi.createPdf({
        title,
        subtitle: 'Generated from ACTA Conversation',
        content: item.text,
      });
      setThread((prev) =>
        prev.map((m) => (m.id === item.id ? { ...m, generatedPdf: pdf } : m)),
      );
      const a = document.createElement('a');
      a.href = pdf.downloadUrl;
      a.download = pdf.fileName;
      a.click();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to generate PDF.');
    } finally {
      setExportingPdfId(null);
    }
  }

  const currentSlide = HERO_SLIDES[slideIndex];

  const composerForm = (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void submitPrompt(input);
      }}
      className="w-full"
    >
      {/* Attached Preview */}
      {attachment && (
        <div className="mb-2.5 flex items-center justify-between rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 dark:border-white/[0.08] dark:bg-[#151922]">
          <div className="flex items-center gap-3 min-w-0">
            {attachment.kind === 'image' && attachment.previewUrl ? (
              <img
                src={attachment.previewUrl}
                alt={`Preview of ${attachment.name}`}
                className="h-10 w-10 rounded-lg object-cover shrink-0"
              />
            ) : attachment.kind === 'dataset' ? (
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-500 shrink-0">
                <FileSpreadsheet className="h-5 w-5" aria-hidden="true" />
              </div>
            ) : (
              <div
                className={`flex h-10 w-10 items-center justify-center rounded-lg shrink-0 ${
                  attachment.kind === 'pdf'
                    ? 'bg-rose-500/15 text-rose-500'
                    : 'bg-blue-500/15 text-blue-500'
                }`}
              >
                <FileText className="h-5 w-5" aria-hidden="true" />
              </div>
            )}
            <div className="min-w-0 text-xs">
              <p className="truncate font-medium text-slate-900 dark:text-zinc-100">
                {attachment.name}
              </p>
              <p className="text-slate-500 dark:text-zinc-400">
                {formatFileSize(attachment.sizeBytes)} ·{' '}
                {attachment.kind === 'image'
                  ? 'Image ready for Gemini Vision'
                  : attachment.kind === 'pdf'
                    ? 'PDF ready for Gemini Document Analysis'
                    : attachment.kind === 'document'
                      ? 'Document ready for AI analysis'
                      : 'Dataset ready for deterministic analysis'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setAttachment(null)}
            aria-label="Remove attachment"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-200/70 dark:text-zinc-400 dark:hover:bg-white/[0.08]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Main ChatGPT-Style Rounded Composer (Supports Paste + Drag & Drop + File Browse) */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setIsDraggingOver(true);
        }}
        onDragLeave={(e) => {
          e.preventDefault();
          if (!e.currentTarget.contains(e.relatedTarget as Node)) {
            setIsDraggingOver(false);
          }
        }}
        onDrop={handleComposerDrop}
        className={`rounded-3xl border p-3 shadow-sm transition-all ${
          isDraggingOver
            ? 'border-blue-500 bg-blue-500/[0.06] ring-2 ring-blue-500/25'
            : 'border-slate-200 bg-slate-50/90 focus-within:border-blue-500/60 focus-within:ring-2 focus-within:ring-blue-500/15 hover:border-slate-300 dark:border-white/[0.1] dark:bg-[#151820] dark:shadow-black/30 dark:hover:border-white/[0.16]'
        }`}
      >
        <label htmlFor="acta-main-composer" className="sr-only">
          What would you like ACTA to accomplish?
        </label>
        <textarea
          id="acta-main-composer"
          rows={inConversation ? 2 : 3}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onPaste={handleComposerPaste}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              void submitPrompt(input);
            }
          }}
          placeholder={
            isDraggingOver
              ? 'Drop PDF, image, dataset, or document here...'
              : 'What would you like ACTA to accomplish? (Paste or drop PDFs, images, text, or datasets)'
          }
          className="w-full resize-none bg-transparent px-2.5 pt-1 text-sm leading-relaxed text-slate-900 placeholder:text-slate-400 focus:outline-none sm:text-base dark:text-zinc-100 dark:placeholder:text-zinc-500"
        />

        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 px-1">
          <div className="flex items-center gap-1.5">
            {/* File Attachment */}
            <input
              ref={fileInputRef}
              type="file"
              accept={UNIVERSAL_FILE_ACCEPT}
              onChange={handleFileChange}
              className="sr-only"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              aria-label="Attach PDF, image, dataset, or document"
              title="Browse or paste PDF, image, CSV/JSON, or text/code document"
              className="inline-flex h-8 w-8 items-center justify-center rounded-xl text-slate-500 transition-colors hover:bg-slate-200/70 hover:text-slate-900 dark:text-zinc-400 dark:hover:bg-white/[0.08] dark:hover:text-zinc-100"
            >
              <Paperclip className="h-4 w-4" aria-hidden="true" />
            </button>

            {/* Gemini 4 Live Voice Button */}
            <button
              type="button"
              onClick={() => setLiveVoiceOpen(true)}
              aria-label="Open Gemini 4 Live Voice Assistant"
              title="Start real-time Gemini 4 Live voice conversation"
              className="inline-flex h-8 items-center gap-1.5 rounded-xl px-2.5 text-xs font-medium text-slate-600 transition-colors hover:bg-blue-500/10 hover:text-blue-600 dark:text-zinc-300 dark:hover:bg-blue-500/15 dark:hover:text-blue-400"
            >
              <Mic className="h-4 w-4 text-blue-500" aria-hidden="true" />
              <span className="hidden sm:inline">Live Voice</span>
            </button>

            {/* Compact Execution Mode Switcher */}
            <div
              role="group"
              aria-label="Response mode"
              className="ml-1 inline-flex items-center rounded-xl border border-slate-200 bg-white p-0.5 text-xs dark:border-white/[0.08] dark:bg-[#0e1117]"
            >
              {(['auto', 'autonomous', 'chat'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMode(m)}
                  className={`rounded-lg px-2.5 py-1 text-xs font-medium capitalize transition-colors ${
                    mode === m
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-600 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-200'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting || (!input.trim() && !attachment)}
            aria-label="Send request"
            className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-blue-600 text-white transition-all hover:bg-blue-500 disabled:opacity-40"
          >
            {submitting ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <ArrowUp className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>
    </form>
  );

  // =====================================================================
  // STATE 1: HERO HOME SCREEN
  // =====================================================================
  if (!inConversation) {
    return (
      <div className="mx-auto flex min-h-[calc(100vh-3.5rem)] w-full max-w-5xl flex-col justify-center px-4 py-8 sm:px-6 lg:py-10">
        {/* Cinematic Hero Carousel */}
        <section
          aria-label="Featured capabilities gallery"
          className="relative overflow-hidden rounded-3xl border border-slate-200 bg-[#0d1017] shadow-2xl shadow-black/30 dark:border-white/[0.08]"
        >
          <div className="relative aspect-[16/9] max-h-[380px] w-full overflow-hidden">
            <AnimatePresence mode="wait">
              <motion.div
                key={currentSlide.src}
                initial={{ opacity: 0, scale: 1.02 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.65, ease: 'easeOut' }}
                className="absolute inset-0"
              >
                {!failedImages[slideIndex] ? (
                  <img
                    src={currentSlide.src}
                    alt={currentSlide.alt}
                    onError={() =>
                      setFailedImages((prev) => ({ ...prev, [slideIndex]: true }))
                    }
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="h-full w-full bg-gradient-to-br from-[#101624] via-[#131c2e] to-[#0b0d11]" />
                )}
              </motion.div>
            </AnimatePresence>

            {/* Editorial Readability Gradient */}
            <div
              className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0b0d11] via-[#0b0d11]/45 to-black/15"
              aria-hidden="true"
            />

            {/* Slide Controls */}
            <div className="absolute right-4 top-4 z-10 flex items-center gap-1.5">
              <button
                type="button"
                onClick={() =>
                  setSlideIndex((prev) => (prev - 1 + HERO_SLIDES.length) % HERO_SLIDES.length)
                }
                aria-label="Previous hero image"
                className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-white/15 bg-black/40 text-zinc-200 backdrop-blur-sm transition-colors hover:bg-black/65"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setSlideIndex((prev) => (prev + 1) % HERO_SLIDES.length)}
                aria-label="Next hero image"
                className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-white/15 bg-black/40 text-zinc-200 backdrop-blur-sm transition-colors hover:bg-black/65"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>

            {/* Editorial Overlay Copy */}
            <div className="absolute inset-x-0 bottom-0 z-10 flex flex-col justify-end p-6 sm:p-8">
              <p className="text-xs font-medium tracking-wider text-blue-400 uppercase">
                {currentSlide.eyebrow}
              </p>
              <h1 className="mt-1.5 font-display text-2xl font-bold tracking-tight text-white sm:text-4xl">
                {currentSlide.title}
              </h1>
              <div className="mt-2 flex flex-wrap items-end justify-between gap-4">
                <p className="max-w-xl text-sm text-zinc-300">{currentSlide.subtitle}</p>
                <div className="flex items-center gap-1.5" role="tablist" aria-label="Hero slides">
                  {HERO_SLIDES.map((s, idx) => (
                    <button
                      key={s.src}
                      type="button"
                      role="tab"
                      aria-selected={idx === slideIndex}
                      aria-label={`Show slide ${idx + 1}`}
                      onClick={() => setSlideIndex(idx)}
                      className={`h-1.5 rounded-full transition-all ${
                        idx === slideIndex ? 'w-6 bg-blue-500' : 'w-1.5 bg-white/35 hover:bg-white/60'
                      }`}
                    />
                  ))}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Main ChatGPT-Style Composer */}
        <section className="mx-auto mt-7 w-full max-w-3xl">
          {composerForm}

          {error && (
            <div className="mt-3">
              <ErrorBanner message={error} onDismiss={() => setError(null)} />
            </div>
          )}

          {/* 5 Compact Suggestion Chips */}
          <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
            {SUGGESTION_CHIPS.map((chip) => (
              <button
                key={chip.label}
                type="button"
                onClick={() => {
                  setMode(chip.mode);
                  setInput(chip.prompt);
                  void submitPrompt(chip.prompt, chip.mode);
                }}
                className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 transition-all hover:border-blue-500/50 hover:text-slate-950 dark:border-white/[0.08] dark:bg-[#13161c] dark:text-zinc-300 dark:hover:border-blue-500/50 dark:hover:text-white"
              >
                {chip.label}
              </button>
            ))}
          </div>
        </section>

        {liveVoiceOpen && (
          <div
            className="fixed inset-0 z-50 overflow-y-auto bg-black/80 p-4 backdrop-blur-sm sm:p-6"
            role="dialog"
            aria-modal="true"
            aria-label="Gemini 4 Live Voice Assistant"
          >
            <div className="mx-auto max-w-5xl py-4">
              <LiveVoiceWorkspace autoStart onClose={() => setLiveVoiceOpen(false)} />
            </div>
          </div>
        )}
      </div>
    );
  }

  // =====================================================================
  // STATE 2: CENTERED CONVERSATIONAL EXPERIENCE
  // =====================================================================
  return (
    <div className="flex min-h-[calc(100vh-3.5rem)] flex-col">
      {/* Centered Readable Column */}
      <div className="mx-auto w-full max-w-3xl flex-1 space-y-6 px-4 py-6 sm:px-6" aria-live="polite">
        {thread.map((item) => {
          const session = item.sessionId ? sessionsById[item.sessionId] : undefined;

          if (item.role === 'user') {
            return (
              <div key={item.id} className="flex justify-end">
                <div className="max-w-[85%] rounded-2xl border border-slate-200 bg-slate-100 px-4 py-3 text-sm text-slate-900 dark:border-white/[0.08] dark:bg-[#1a1f29] dark:text-zinc-100">
                  {item.imagePreviewUrl && (
                    <img
                      src={item.imagePreviewUrl}
                      alt={item.attachmentLabel || 'Uploaded image'}
                      className="mb-2.5 max-h-48 rounded-xl object-cover"
                    />
                  )}
                  {item.attachmentLabel && !item.imagePreviewUrl && (
                    <p className="mb-1.5 inline-flex items-center gap-1.5 font-mono text-xs text-blue-600 dark:text-blue-400">
                      {/\.(csv|json)$/i.test(item.attachmentLabel) ? (
                        <FileSpreadsheet className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      <span>{item.attachmentLabel}</span>
                    </p>
                  )}
                  <p className="whitespace-pre-wrap leading-relaxed">{item.text}</p>
                </div>
              </div>
            );
          }

          return (
            <article key={item.id} className="flex items-start gap-3.5">
              <div
                aria-hidden="true"
                className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#0B0D11] ring-1 ring-slate-200 dark:ring-white/10"
              >
                <ActaMark variant="dark" size={18} />
              </div>
              <div className="min-w-0 flex-1 space-y-4">
                {/* Understandable 6-step Agent Execution Timeline */}
                {session && (
                  <AgentExecutionTimeline
                    session={session}
                    onApprove={(approved) => void handleSessionApproval(session.id, approved)}
                    onCancel={() => void handleSessionCancel(session.id)}
                  />
                )}

                {/* Dataset Metrics Snapshot if CSV/JSON was attached */}
                {item.datasetAnalysis && (
                  <div className="grid grid-cols-2 gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-4 sm:grid-cols-4 dark:border-white/[0.08] dark:bg-[#13161c]">
                    <div>
                      <p className="text-[11px] text-slate-500 dark:text-zinc-400">Rows</p>
                      <p className="font-mono text-lg font-semibold tabular-nums">
                        {item.datasetAnalysis.rowCount}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] text-slate-500 dark:text-zinc-400">Columns</p>
                      <p className="font-mono text-lg font-semibold tabular-nums">
                        {item.datasetAnalysis.columnCount}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] text-slate-500 dark:text-zinc-400">Missing</p>
                      <p className="font-mono text-lg font-semibold tabular-nums">
                        {item.datasetAnalysis.missingCellCount}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] text-slate-500 dark:text-zinc-400">Anomalies</p>
                      <p className="font-mono text-lg font-semibold tabular-nums">
                        {item.datasetAnalysis.anomalies.length}
                      </p>
                    </div>
                  </div>
                )}

                {/* Main Markdown Response */}
                {(!session || session.report || ['FAILED', 'CANCELLED'].includes(session.status)) && (
                  <MarkdownRenderer content={item.text} />
                )}

                {/* Generated PDF Download & Preview Card */}
                {item.generatedPdf && <GeneratedPdfCard pdf={item.generatedPdf} />}

                {/* Sources & Action Strip */}
                <div className="flex flex-wrap items-center gap-3 pt-1">
                  {session?.report && (
                    <>
                      <a
                        href={actaApi.getSessionReportPdfUrl(session.id)}
                        download={`acta-report-${session.id}.pdf`}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-blue-500"
                      >
                        <Download className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Download PDF</span>
                      </a>
                      <button
                        type="button"
                        onClick={() => downloadSessionReport(session)}
                        className="inline-flex items-center gap-1.5 text-xs text-blue-600 hover:underline dark:text-blue-400"
                      >
                        <Download className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Export Markdown</span>
                      </button>
                    </>
                  )}

                  {!session && !item.generatedPdf && item.text.length > 40 && (
                    <button
                      type="button"
                      disabled={exportingPdfId === item.id}
                      onClick={() => void handleExportItemPdf(item)}
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-blue-600 disabled:opacity-50 dark:text-zinc-400 dark:hover:text-blue-400"
                    >
                      {exportingPdfId === item.id ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      <span>{exportingPdfId === item.id ? 'Creating PDF...' : 'Save as PDF'}</span>
                    </button>
                  )}

                  {item.actionLink && (
                    <Link
                      to={item.actionLink.to}
                      state={item.actionLink.state}
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-600 hover:underline dark:text-blue-400"
                    >
                      {item.actionLink.to === '/intelligence' ? (
                        <BarChart3 className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        <Code2 className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      <span>{item.actionLink.label}</span>
                    </Link>
                  )}

                  {session?.report &&
                    session.report.sources.slice(0, 3).map((src) => (
                      <a
                        key={src.uri}
                        href={src.uri}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-blue-500 dark:text-zinc-400"
                      >
                        <span className="max-w-[160px] truncate">{src.title}</span>
                        <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                      </a>
                    ))}
                </div>
              </div>
            </article>
          );
        })}

        {submitting && (
          <div className="flex items-center gap-3 text-sm text-slate-500 dark:text-zinc-400">
            <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-blue-600/20 text-blue-500">
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            </div>
            <span>ACTA is processing your request...</span>
          </div>
        )}

        <div ref={threadEndRef} />
      </div>

      {/* Bottom Pinned Composer */}
      <div className="sticky bottom-0 z-20 border-t border-slate-200/70 bg-white/90 px-4 py-4 backdrop-blur-md dark:border-white/[0.06] dark:bg-[#0b0d11]/90 sm:px-6">
        <div className="mx-auto w-full max-w-3xl">
          {error && (
            <div className="mb-3">
              <ErrorBanner message={error} onDismiss={() => setError(null)} />
            </div>
          )}
          {composerForm}
        </div>
      </div>

      {liveVoiceOpen && (
        <div
          className="fixed inset-0 z-50 overflow-y-auto bg-black/80 p-4 backdrop-blur-sm sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-label="Gemini 4 Live Voice Assistant"
        >
          <div className="mx-auto max-w-5xl py-4">
            <LiveVoiceWorkspace autoStart onClose={() => setLiveVoiceOpen(false)} />
          </div>
        </div>
      )}
    </div>
  );
}
