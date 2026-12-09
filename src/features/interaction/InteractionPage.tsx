import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowUp,
  Bot,
  FileSpreadsheet,
  FileText,
  Loader2,
  MessageSquare,
  Mic,
  Paperclip,
  Trash2,
  X,
} from 'lucide-react';
import { GeneratedPdfCard } from '../../components/common/GeneratedPdfCard';
import { MarkdownRenderer } from '../../components/common/MarkdownRenderer';
import { ErrorBanner } from '../../components/common/StatusText';
import { LiveVoiceWorkspace } from '../../components/voice/LiveVoiceWorkspace';
import { actaApi, ApiClientError } from '../../services/api';
import type { ChatMessage } from '../../shared/types';
import {
  extractFilesFromClipboard,
  formatFileSize,
  readAttachedFile,
  UNIVERSAL_FILE_ACCEPT,
  type AttachedFile,
} from '../../utils/fileAttachment';

export function InteractionPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const navState = (location.state ?? {}) as { prefillMessage?: string; mode?: 'text' | 'voice' };

  const [activeTab, setActiveTab] = useState<'text' | 'voice'>(navState.mode ?? 'text');
  const [voiceAutoStart, setVoiceAutoStart] = useState(navState.mode === 'voice');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState(navState.prefillMessage || '');
  const [sending, setSending] = useState(false);
  const [exportingPdfId, setExportingPdfId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attachment, setAttachment] = useState<AttachedFile | null>(null);
  const [isDraggingOver, setIsDraggingOver] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (activeTab !== 'text') return;
    void actaApi
      .getChatHistory()
      .then((res) => setMessages(res.messages))
      .catch(() => {});
  }, [activeTab]);

  useEffect(() => {
    if (navState.prefillMessage) setInput(navState.prefillMessage);
    if (navState.mode) {
      setActiveTab(navState.mode);
      if (navState.mode === 'voice') setVoiceAutoStart(true);
    }
  }, [navState.prefillMessage, navState.mode]);

  async function ingestFile(file: File) {
    setError(null);
    try {
      const parsed = await readAttachedFile(file);
      setAttachment(parsed);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not read attached file.');
    }
  }

  function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    void ingestFile(file);
  }

  function handlePaste(e: React.ClipboardEvent<HTMLTextAreaElement>) {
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

  function handleDrop(e: React.DragEvent<HTMLFormElement>) {
    e.preventDefault();
    e.stopPropagation();
    setIsDraggingOver(false);
    const file = e.dataTransfer?.files?.[0];
    if (file) {
      void ingestFile(file);
    }
  }

  async function submitMessage() {
    const trimmed = input.trim();
    if (!trimmed && !attachment) {
      setError('Enter a message or attach/paste a PDF, image, dataset, or document.');
      return;
    }

    const promptText =
      trimmed ||
      (attachment?.kind === 'image'
        ? 'Analyze this image and describe the key details.'
        : attachment?.kind === 'pdf'
          ? 'Summarize this PDF document, extract key insights, and highlight important details.'
          : attachment?.kind === 'document'
            ? 'Analyze this document and summarize its key information.'
            : 'Analyze this dataset for summary metrics, anomalies, and trends.');

    setError(null);
    setSending(true);
    try {
      if (attachment?.kind === 'image' && attachment.base64) {
        const res = await actaApi.analyzeImage({
          prompt: promptText,
          mimeType: attachment.mimeType as 'image/png' | 'image/jpeg' | 'image/webp',
          imageBase64: attachment.base64,
          imageName: attachment.name,
        });
        setMessages((prev) => [...prev, res.userMessage, res.assistantMessage]);
        setAttachment(null);
      } else if (attachment?.kind === 'pdf' || attachment?.kind === 'document') {
        const res = await actaApi.analyzeDocument({
          prompt: promptText,
          fileName: attachment.name,
          mimeType: attachment.mimeType,
          fileBase64: attachment.base64,
          textContent: attachment.textContent,
        });
        setMessages((prev) => [...prev, res.userMessage, res.assistantMessage]);
        setAttachment(null);
      } else if (
        attachment?.kind === 'dataset' &&
        attachment.textContent &&
        attachment.format
      ) {
        const res = await actaApi.analyzeDataset({
          datasetName: attachment.name,
          format: attachment.format,
          content: attachment.textContent,
          includeAiInterpretation: true,
        });
        const ana = res.analysis;
        const summary = [
          ana.aiInterpretation ||
            `Analyzed **${ana.datasetName}** (${ana.rowCount} rows across ${ana.columnCount} columns).`,
          ana.aiKeyInsights.length > 0
            ? '### Key Insights\n' + ana.aiKeyInsights.map((k) => `- ${k}`).join('\n')
            : '',
        ]
          .filter(Boolean)
          .join('\n\n');

        const now = new Date().toISOString();
        setMessages((prev) => [
          ...prev,
          {
            id: `msg_u_${Date.now()}`,
            role: 'user',
            text: promptText,
            attachmentName: attachment.name,
            attachmentKind: 'dataset',
            timestamp: now,
          },
          {
            id: `msg_a_${Date.now()}`,
            role: 'assistant',
            text: summary,
            suggestedWorkspace: 'intelligence',
            timestamp: now,
          },
        ]);
        setAttachment(null);
      } else {
        const history = messages.slice(-12).map((m) => ({
          role: m.role,
          text: m.text,
        }));
        const res = await actaApi.sendChat({
          message: promptText,
          history,
        });
        setMessages((prev) => [...prev, res.userMessage, res.assistantMessage]);
      }
      setInput('');
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to send message.');
    } finally {
      setSending(false);
    }
  }

  async function handleClear() {
    await actaApi.clearChatHistory();
    setMessages([]);
  }

  async function handleExportMessagePdf(msg: ChatMessage) {
    setExportingPdfId(msg.id);
    setError(null);
    try {
      const headingMatch = /^\s*#\s+(.+)$/m.exec(msg.text);
      const title =
        headingMatch?.[1]?.replace(/\*\*/g, '').trim().slice(0, 120) || 'ACTA Assistant Report';
      const { pdf } = await actaApi.createPdf({
        title,
        subtitle: 'Generated from ACTA Interaction Workspace',
        content: msg.text,
      });
      setMessages((prev) =>
        prev.map((m) => (m.id === msg.id ? { ...m, generatedPdf: pdf } : m)),
      );
      const a = document.createElement('a');
      a.href = pdf.downloadUrl;
      a.download = pdf.fileName;
      a.click();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to export PDF.');
    } finally {
      setExportingPdfId(null);
    }
  }

  return (
    <div className="mx-auto w-full max-w-5xl space-y-6 px-4 py-8 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-xl font-semibold text-slate-950 dark:text-white">
            Multimodal Interaction
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-zinc-400">
            Switch seamlessly between Text, PDF &amp; Vision Chat and Gemini 4 Live real-time native voice.
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Interaction mode"
          className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-1 dark:border-white/[0.08] dark:bg-[#13161c]"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'text'}
            onClick={() => setActiveTab('text')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors ${
              activeTab === 'text'
                ? 'bg-white text-slate-950 shadow-sm dark:bg-[#1e2430] dark:text-white'
                : 'text-slate-600 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-200'
            }`}
          >
            <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Text, PDF &amp; Vision</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'voice'}
            onClick={() => {
              setVoiceAutoStart(true);
              setActiveTab('voice');
            }}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors ${
              activeTab === 'voice'
                ? 'bg-blue-600 text-white shadow-sm'
                : 'text-slate-600 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-200'
            }`}
          >
            <Mic className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Live Voice</span>
          </button>
        </div>
      </div>

      {activeTab === 'voice' ? (
        <LiveVoiceWorkspace compactHeader autoStart={voiceAutoStart} />
      ) : (
        <section className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-white/[0.08] dark:bg-[#13161c]">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4 dark:border-white/[0.06]">
            <p className="text-sm text-slate-600 dark:text-zinc-400">
              Text dialogue, PDF &amp; document intelligence, Gemini vision, and direct handoff to Autonomous Execution.
            </p>
            {messages.length > 0 && (
              <button
                type="button"
                onClick={handleClear}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-white/[0.08] dark:text-zinc-300 dark:hover:bg-white/[0.06]"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Clear History</span>
              </button>
            )}
          </div>

          <div className="mt-5 max-h-[460px] space-y-4 overflow-y-auto pr-1" aria-live="polite">
            {messages.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-200 p-8 text-center text-sm text-slate-500 dark:border-white/[0.08] dark:text-zinc-400">
                Paste or drop any PDF, image, CSV/JSON dataset, or text/code document below, browse files from anywhere, or switch to Live Voice.
              </div>
            ) : (
              messages.map((msg) => {
                const label = msg.attachmentName || msg.imageName;
                return (
                  <article
                    key={msg.id}
                    className={`rounded-2xl border p-4 text-sm ${
                      msg.role === 'user'
                        ? 'border-blue-200 bg-blue-50/50 dark:border-blue-500/20 dark:bg-blue-500/[0.07]'
                        : 'border-slate-200 bg-slate-50 dark:border-white/[0.07] dark:bg-[#0e1117]'
                    }`}
                  >
                    <div className="mb-2 flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-zinc-400">
                      <span className="font-semibold text-slate-800 dark:text-zinc-200">
                        {msg.role === 'user' ? 'You' : 'ACTA Assistant'}
                        {label ? ` · File: ${label}` : ''}
                      </span>
                      {msg.role === 'user' && (
                        <button
                          type="button"
                          onClick={() =>
                            navigate('/autonomous', { state: { prefillGoal: msg.text } })
                          }
                          className="inline-flex items-center gap-1 text-xs text-blue-600 hover:underline dark:text-blue-400"
                        >
                          <Bot className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Run as Autonomous Goal</span>
                        </button>
                      )}
                    </div>
                    {msg.role === 'assistant' ? (
                      <div className="space-y-3">
                        <MarkdownRenderer content={msg.text} />
                        {msg.generatedPdf ? (
                          <GeneratedPdfCard pdf={msg.generatedPdf} />
                        ) : (
                          msg.text.length > 40 && (
                            <div className="pt-1">
                              <button
                                type="button"
                                disabled={exportingPdfId === msg.id}
                                onClick={() => void handleExportMessagePdf(msg)}
                                className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-blue-600 disabled:opacity-50 dark:text-zinc-400 dark:hover:text-blue-400"
                              >
                                {exportingPdfId === msg.id ? (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                                ) : (
                                  <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                                )}
                                <span>
                                  {exportingPdfId === msg.id ? 'Creating PDF...' : 'Save as PDF'}
                                </span>
                              </button>
                            </div>
                          )
                        )}
                      </div>
                    ) : (
                      <p className="whitespace-pre-wrap leading-relaxed text-slate-800 dark:text-zinc-200">
                        {msg.text}
                      </p>
                    )}
                  </article>
                );
              })
            )}
          </div>

          {attachment && (
            <div className="mt-4 flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-white/[0.08] dark:bg-[#0e1117]">
              <div className="flex items-center gap-3 min-w-0">
                {attachment.kind === 'image' && attachment.previewUrl ? (
                  <img
                    src={attachment.previewUrl}
                    alt={`Preview of ${attachment.name}`}
                    className="h-12 w-12 rounded-lg object-cover shrink-0"
                  />
                ) : attachment.kind === 'dataset' ? (
                  <div className="flex h-12 w-12 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-500 shrink-0">
                    <FileSpreadsheet className="h-5 w-5" aria-hidden="true" />
                  </div>
                ) : (
                  <div
                    className={`flex h-12 w-12 items-center justify-center rounded-lg shrink-0 ${
                      attachment.kind === 'pdf'
                        ? 'bg-rose-500/15 text-rose-500'
                        : 'bg-blue-500/15 text-blue-500'
                    }`}
                  >
                    <FileText className="h-5 w-5" aria-hidden="true" />
                  </div>
                )}
                <div className="min-w-0 text-xs">
                  <p className="truncate font-medium text-slate-900 dark:text-white">
                    {attachment.name}
                  </p>
                  <p className="text-slate-500 dark:text-zinc-400">
                    {formatFileSize(attachment.sizeBytes)} ·{' '}
                    {attachment.kind === 'image'
                      ? 'Ready for Gemini Vision'
                      : attachment.kind === 'pdf'
                        ? 'PDF ready for Gemini Document Analysis'
                        : attachment.kind === 'document'
                          ? 'Document ready for analysis'
                          : 'Dataset ready for deterministic analysis'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setAttachment(null)}
                aria-label="Remove attached file"
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-200 dark:hover:bg-white/[0.06]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void submitMessage();
            }}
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
            onDrop={handleDrop}
            className={`mt-4 space-y-3 border-t pt-4 transition-colors ${
              isDraggingOver
                ? 'border-blue-500 bg-blue-500/[0.05] rounded-2xl p-3'
                : 'border-slate-100 dark:border-white/[0.06]'
            }`}
          >
            <label htmlFor="interaction-input" className="sr-only">
              Message, pasted content, or file question
            </label>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
              <textarea
                id="interaction-input"
                rows={2}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onPaste={handlePaste}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void submitMessage();
                  }
                }}
                placeholder={
                  isDraggingOver
                    ? 'Drop PDF, image, dataset, or document here...'
                    : attachment
                      ? `Ask Gemini anything about ${attachment.name}...`
                      : 'Ask anything, paste PDF/text/images, or browse files...'
                }
                className="flex-1 resize-none rounded-2xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm text-slate-900 focus:border-blue-500 focus:outline-none dark:border-white/[0.08] dark:bg-[#0e1117] dark:text-zinc-100"
              />
              <div className="flex items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept={UNIVERSAL_FILE_ACCEPT}
                  onChange={handleFileSelect}
                  className="sr-only"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  aria-label="Browse PDF, image, dataset, or document"
                  title="Browse PDF, image, CSV/JSON, or text/code file"
                  className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-100 dark:border-white/[0.08] dark:text-zinc-200 dark:hover:bg-white/[0.06]"
                >
                  <Paperclip className="h-4 w-4" aria-hidden="true" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setVoiceAutoStart(true);
                    setActiveTab('voice');
                  }}
                  aria-label="Switch to Gemini 4 Live Voice"
                  title="Switch to real-time Gemini 4 Live Voice"
                  className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-slate-200 px-3 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-white/[0.08] dark:text-zinc-200 dark:hover:bg-white/[0.06]"
                >
                  <Mic className="h-4 w-4 text-blue-500" aria-hidden="true" />
                  <span className="hidden sm:inline">Live Voice</span>
                </button>

                <button
                  type="submit"
                  disabled={sending || (!input.trim() && !attachment)}
                  aria-label="Send message"
                  className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-blue-600 text-white hover:bg-blue-500 disabled:opacity-60 shrink-0"
                >
                  <ArrowUp className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>
          </form>

          {error && (
            <div className="mt-4">
              <ErrorBanner message={error} onDismiss={() => setError(null)} />
            </div>
          )}
        </section>
      )}
    </div>
  );
}
