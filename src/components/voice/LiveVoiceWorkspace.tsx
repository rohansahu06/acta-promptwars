import { useEffect, useRef, useState } from 'react';
import {
  ArrowUp,
  Download,
  ExternalLink,
  Hand,
  Loader2,
  Mic,
  MicOff,
  Paperclip,
  PhoneOff,
  Sparkles,
  Volume2,
  X,
} from 'lucide-react';
import { useGeminiLiveVoice } from '../../hooks/useGeminiLiveVoice';
import { actaApi } from '../../services/api';
import type { ExecutionSession, LiveVoiceName } from '../../shared/types';
import {
  extractFilesFromClipboard,
  readAttachedFile,
  UNIVERSAL_FILE_ACCEPT,
} from '../../utils/fileAttachment';
import { AgentExecutionTimeline } from '../common/AgentExecutionTimeline';
import { GeneratedPdfCard } from '../common/GeneratedPdfCard';
import { MarkdownRenderer } from '../common/MarkdownRenderer';
import { ErrorBanner } from '../common/StatusText';

const VOICE_PROFILES: Array<{ id: LiveVoiceName; label: string; tone: string }> = [
  { id: 'Zephyr', label: 'Zephyr', tone: 'Warm & Natural' },
  { id: 'Kore', label: 'Kore', tone: 'Calm & Clear' },
  { id: 'Puck', label: 'Puck', tone: 'Conversational' },
  { id: 'Charon', label: 'Charon', tone: 'Deep & Steady' },
  { id: 'Fenrir', label: 'Fenrir', tone: 'Grounded' },
];

interface LiveVoiceWorkspaceProps {
  onClose?: () => void;
  compactHeader?: boolean;
  autoStart?: boolean;
}

function downloadVoiceReport(session: ExecutionSession) {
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
  a.download = `acta-voice-report-${r.sessionId}.md`;
  a.click();
  URL.revokeObjectURL(url);
}

export function LiveVoiceWorkspace({
  onClose,
  compactHeader = false,
  autoStart = false,
}: LiveVoiceWorkspaceProps) {
  const {
    voiceName,
    changeVoice,
    phase,
    connected,
    muted,
    micPermission,
    micLevel,
    micWarning,
    latencyMs,
    connectionQuality,
    waveform,
    transcripts,
    activeSession,
    sources,
    developerResult,
    generatedPdfs,
    error,
    clearError,
    startConversation,
    endConversation,
    toggleMute,
    interruptPlayback,
    sendTextCue,
    approveAgentSession,
    cancelAgentSession,
  } = useGeminiLiveVoice('Zephyr');

  const [textCue, setTextCue] = useState('');
  const [uploadingContext, setUploadingContext] = useState(false);
  const [contextError, setContextError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const transcriptEndRef = useRef<HTMLDivElement | null>(null);
  const autoStartedRef = useRef(false);

  useEffect(() => {
    if (autoStart && !autoStartedRef.current) {
      autoStartedRef.current = true;
      void startConversation();
    }
  }, [autoStart, startConversation]);

  useEffect(() => {
    transcriptEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [transcripts.length]);

  // Accessible keyboard shortcuts: Escape interrupts playback, M toggles mute outside text inputs
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'SELECT';

      if (e.key === 'Escape' && phase === 'speaking') {
        e.preventDefault();
        interruptPlayback();
      } else if (!isTyping && (e.key === 'm' || e.key === 'M') && connected) {
        e.preventDefault();
        toggleMute();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [connected, interruptPlayback, phase, toggleMute]);

  async function injectFileIntoLiveVoice(file: File) {
    setContextError(null);
    setUploadingContext(true);
    try {
      const parsed = await readAttachedFile(file);
      if (parsed.kind === 'image' && parsed.base64) {
        const res = await actaApi.analyzeImage({
          prompt:
            'Briefly extract and describe the full visual content so it can be discussed in voice.',
          mimeType: parsed.mimeType as 'image/png' | 'image/jpeg' | 'image/webp',
          imageBase64: parsed.base64,
          imageName: parsed.name,
        });
        sendTextCue(`[Shared Image: ${parsed.name}]\n${res.assistantMessage.text}`);
      } else if (parsed.kind === 'pdf' || parsed.kind === 'document') {
        const res = await actaApi.analyzeDocument({
          prompt:
            'Extract the main topics, key facts, and summary of this document concisely for a live voice discussion.',
          fileName: parsed.name,
          mimeType: parsed.mimeType,
          fileBase64: parsed.base64,
          textContent: parsed.textContent,
        });
        sendTextCue(`[Shared Document: ${parsed.name}]\n${res.assistantMessage.text}`);
      } else if (parsed.kind === 'dataset' && parsed.textContent) {
        sendTextCue(
          `[Shared Dataset: ${parsed.name}]\n${parsed.textContent.slice(0, 6000)}`,
        );
      }
    } catch (err) {
      setContextError(err instanceof Error ? err.message : 'Unable to attach file to live voice.');
    } finally {
      setUploadingContext(false);
    }
  }

  const phaseLabel =
    phase === 'connecting'
      ? 'Connecting to Gemini 4 Live...'
      : phase === 'reconnecting'
        ? 'Reconnecting audio stream...'
        : phase === 'interrupted'
          ? 'Interrupted — listening to you'
          : phase === 'listening'
            ? muted
              ? 'Microphone muted'
              : 'Listening naturally — speak anytime'
            : phase === 'thinking'
              ? 'Processing & running tools...'
              : phase === 'speaking'
                ? 'ACTA is speaking — speak anytime to interrupt'
                : phase === 'error'
                  ? 'Connection or microphone unavailable'
                  : 'Ready for real-time conversation';

  const qualityLabel =
    connectionQuality === 'excellent' || connectionQuality === 'good'
      ? latencyMs !== null
        ? `${latencyMs}ms · Stable`
        : 'Connected'
      : connectionQuality === 'fair'
        ? latencyMs !== null
          ? `${latencyMs}ms · Fair`
          : 'Fair connection'
        : connectionQuality === 'connecting'
          ? 'Syncing'
          : null;

  return (
    <div className="space-y-6">
      {/* Main Voice Stage Card */}
      <section className="relative overflow-hidden rounded-3xl border border-slate-200 bg-white p-6 dark:border-white/[0.08] dark:bg-[#11151d] sm:p-8">
        {/* Top Bar: Connection + Quality + Voice Selector */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4 dark:border-white/[0.06]">
          <div className="flex items-center gap-3">
            <span
              aria-hidden="true"
              className={`h-2.5 w-2.5 rounded-full ${
                connected
                  ? phase === 'speaking'
                    ? 'bg-blue-400'
                    : phase === 'interrupted'
                      ? 'bg-amber-400'
                      : 'bg-emerald-500'
                  : phase === 'connecting' || phase === 'reconnecting'
                    ? 'bg-amber-400'
                    : phase === 'error'
                      ? 'bg-rose-500'
                      : 'bg-slate-400 dark:bg-zinc-600'
              }`}
            />
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-base font-semibold text-slate-950 dark:text-white">
                  ACTA Live Voice
                </h2>
                {qualityLabel && (
                  <span className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-zinc-400">
                    · {qualityLabel}
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500 dark:text-zinc-400" aria-live="polite">
                {phaseLabel} · English · हिंदी · Hinglish
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <label htmlFor="live-voice-select" className="sr-only">
              Voice identity
            </label>
            <select
              id="live-voice-select"
              value={voiceName}
              onChange={(e) => changeVoice(e.target.value as LiveVoiceName)}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:border-white/[0.09] dark:bg-[#181d27] dark:text-zinc-200"
            >
              {VOICE_PROFILES.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.label} · {v.tone}
                </option>
              ))}
            </select>

            {onClose && !compactHeader && (
              <button
                type="button"
                onClick={() => {
                  endConversation();
                  onClose();
                }}
                aria-label="Close live voice drawer"
                className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-slate-200 text-slate-500 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:border-white/[0.08] dark:text-zinc-400 dark:hover:bg-white/[0.06]"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>

        {/* Microphone Permission or Silent-Input Notice */}
        {(micPermission === 'denied' || micPermission === 'unsupported' || micWarning) && (
          <div
            role="status"
            className="mt-4 rounded-xl border border-amber-500/35 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-800 dark:text-amber-200"
          >
            {micPermission === 'denied'
              ? 'Microphone access is blocked for this site. Enable microphone permission in your browser lock icon menu, then click Start Live Conversation.'
              : micPermission === 'unsupported'
                ? 'Live microphone capture is unavailable in this browser environment.'
                : micWarning}
          </div>
        )}

        {/* Central Animated Voice Orb & Live Audio Waveform */}
        <div className="flex flex-col items-center py-8 text-center">
          <div className="relative flex h-36 w-36 items-center justify-center">
            <div
              aria-hidden="true"
              className={`absolute inset-0 rounded-full transition-all duration-300 ${
                phase === 'speaking'
                  ? 'scale-110 bg-blue-500/20 ring-2 ring-blue-400/60'
                  : phase === 'interrupted'
                    ? 'scale-105 bg-amber-500/20 ring-2 ring-amber-400/60'
                    : phase === 'listening' && !muted
                      ? 'scale-105 bg-emerald-500/10 ring-2 ring-emerald-400/40'
                      : phase === 'thinking'
                        ? 'scale-105 bg-indigo-500/15 ring-2 ring-indigo-400/50'
                        : 'bg-slate-200/50 ring-1 ring-slate-300 dark:bg-white/[0.03] dark:ring-white/[0.1]'
              }`}
            />

            <button
              type="button"
              onClick={connected ? toggleMute : () => void startConversation()}
              aria-label={
                connected
                  ? muted
                    ? 'Unmute microphone'
                    : 'Mute microphone'
                  : 'Start live voice conversation'
              }
              className={`relative z-10 flex h-24 w-24 items-center justify-center rounded-full shadow-lg transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 focus-visible:ring-offset-2 focus-visible:ring-offset-[#11151d] ${
                !connected
                  ? 'bg-blue-600 text-white hover:scale-105 hover:bg-blue-500'
                  : muted
                    ? 'bg-slate-200 text-slate-700 dark:bg-[#1e2430] dark:text-zinc-400'
                    : phase === 'interrupted'
                      ? 'bg-amber-600 text-white'
                      : phase === 'speaking'
                        ? 'bg-blue-600 text-white'
                        : 'bg-emerald-600 text-white hover:bg-emerald-500'
              }`}
            >
              {phase === 'connecting' || phase === 'reconnecting' ? (
                <Loader2 className="h-8 w-8 animate-spin" aria-hidden="true" />
              ) : phase === 'thinking' ? (
                <Sparkles className="h-8 w-8 animate-pulse" aria-hidden="true" />
              ) : phase === 'interrupted' ? (
                <Hand className="h-8 w-8" aria-hidden="true" />
              ) : phase === 'speaking' ? (
                <Volume2 className="h-8 w-8" aria-hidden="true" />
              ) : muted ? (
                <MicOff className="h-8 w-8" aria-hidden="true" />
              ) : (
                <Mic className="h-8 w-8" aria-hidden="true" />
              )}
            </button>
          </div>

          {/* 24-Bar Real-Time Audio Waveform */}
          <div
            aria-label="Real-time audio waveform"
            className="mt-6 flex h-12 items-center justify-center gap-1"
          >
            {waveform.map((height, idx) => (
              <span
                key={idx}
                className={`w-1.5 rounded-full transition-[height,background-color] duration-75 ${
                  phase === 'speaking'
                    ? 'bg-blue-500'
                    : phase === 'interrupted'
                      ? 'bg-amber-400'
                      : phase === 'listening' && !muted
                        ? 'bg-emerald-500'
                        : phase === 'thinking'
                          ? 'bg-indigo-400'
                          : 'bg-slate-300 dark:bg-zinc-700'
                }`}
                style={{ height: `${Math.round(height * 46)}px` }}
              />
            ))}
          </div>

          {connected && !muted && (
            <div className="mt-2 flex items-center justify-center gap-2 text-[11px] text-slate-500 dark:text-zinc-400">
              <span
                className={`h-1.5 w-1.5 rounded-full transition-colors ${
                  micLevel > 0.04 ? 'bg-emerald-500' : 'bg-slate-400 dark:bg-zinc-600'
                }`}
              />
              <span>
                {phase === 'speaking'
                  ? 'Speak anytime to interrupt'
                  : micLevel > 0.04
                    ? 'Voice detected'
                    : 'Mic active — listening'}
              </span>
            </div>
          )}

          {/* Primary Action Controls */}
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            {!connected && phase !== 'connecting' && phase !== 'reconnecting' ? (
              <button
                type="button"
                onClick={() => void startConversation()}
                className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
              >
                <Mic className="h-4 w-4" aria-hidden="true" />
                <span>Start Live Conversation</span>
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={toggleMute}
                  title="Keyboard shortcut: M"
                  className={`inline-flex items-center gap-2 rounded-xl border px-4 py-2 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                    muted
                      ? 'border-amber-500/50 bg-amber-500/10 text-amber-600 dark:text-amber-300'
                      : 'border-slate-200 bg-slate-50 text-slate-800 hover:bg-slate-100 dark:border-white/[0.1] dark:bg-[#171b24] dark:text-zinc-200 dark:hover:bg-[#1e2430]'
                  }`}
                >
                  {muted ? (
                    <>
                      <MicOff className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Unmute (M)</span>
                    </>
                  ) : (
                    <>
                      <Mic className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Mute (M)</span>
                    </>
                  )}
                </button>

                {phase === 'speaking' && (
                  <button
                    type="button"
                    onClick={interruptPlayback}
                    title="Keyboard shortcut: Esc"
                    className="inline-flex items-center gap-2 rounded-xl border border-blue-500/40 bg-blue-500/10 px-4 py-2 text-xs font-semibold text-blue-600 hover:bg-blue-500/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:text-blue-300"
                  >
                    <Hand className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Interrupt (Esc)</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={endConversation}
                  className="inline-flex items-center gap-2 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-2 text-xs font-semibold text-rose-600 hover:bg-rose-500/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 dark:text-rose-300"
                >
                  <PhoneOff className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>End Conversation</span>
                </button>
              </>
            )}
          </div>
        </div>

        {/* Optional Quick Text or File Input During Live Session */}
        {connected && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendTextCue(textCue);
              setTextCue('');
            }}
            onDragOver={(e) => {
              e.preventDefault();
              e.stopPropagation();
            }}
            onDrop={(e) => {
              e.preventDefault();
              const file = e.dataTransfer?.files?.[0];
              if (file) void injectFileIntoLiveVoice(file);
            }}
            className="mx-auto mt-2 flex max-w-xl items-center gap-2 border-t border-slate-100 pt-4 dark:border-white/[0.06]"
          >
            <input
              ref={fileInputRef}
              type="file"
              accept={UNIVERSAL_FILE_ACCEPT}
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (file) void injectFileIntoLiveVoice(file);
              }}
              className="sr-only"
            />
            <button
              type="button"
              disabled={uploadingContext}
              onClick={() => fileInputRef.current?.click()}
              aria-label="Share PDF, image, or document into live voice"
              title="Share PDF, image, or document into live voice"
              className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-100 disabled:opacity-50 dark:border-white/[0.08] dark:text-zinc-300 dark:hover:bg-white/[0.06]"
            >
              {uploadingContext ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Paperclip className="h-3.5 w-3.5" aria-hidden="true" />
              )}
            </button>
            <label htmlFor="live-text-cue" className="sr-only">
              Send text, pasted PDF, or file context to active voice session
            </label>
            <input
              id="live-text-cue"
              type="text"
              value={textCue}
              onChange={(e) => setTextCue(e.target.value)}
              onPaste={(e) => {
                const files = extractFilesFromClipboard(e.clipboardData);
                if (files.length > 0) {
                  e.preventDefault();
                  void injectFileIntoLiveVoice(files[0]);
                }
              }}
              placeholder={
                uploadingContext
                  ? 'Reading attached file for voice discussion...'
                  : 'Paste a PDF/image, drop a file, or send a follow-up note...'
              }
              className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none dark:border-white/[0.08] dark:bg-[#0d1016] dark:text-zinc-100 dark:placeholder:text-zinc-500"
            />
            <button
              type="submit"
              disabled={!textCue.trim() || uploadingContext}
              aria-label="Send note to live voice session"
              className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-blue-600 text-white hover:bg-blue-500 disabled:opacity-40"
            >
              <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </form>
        )}

        {(error || contextError) && (
          <div className="mt-4">
            <ErrorBanner
              message={contextError || error || ''}
              onDismiss={() => {
                setContextError(null);
                clearError();
              }}
            />
          </div>
        )}
      </section>

      {/* Live Transcription & Connected Agent Execution */}
      <div className="grid gap-6 lg:grid-cols-2">
        {/* Real-Time Transcription */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-white/[0.08] dark:bg-[#13161c]">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-white/[0.06]">
            <div>
              <h3 className="font-display text-sm font-semibold text-slate-950 dark:text-white">
                Live Transcription
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                Synced with ACTA shared conversation memory
              </p>
            </div>
            <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-zinc-400">
              {transcripts.length} turn{transcripts.length === 1 ? '' : 's'}
            </span>
          </div>

          <div className="mt-4 max-h-[340px] space-y-3 overflow-y-auto pr-1" aria-live="polite">
            {transcripts.length === 0 ? (
              <p className="py-8 text-center text-xs text-slate-500 dark:text-zinc-500">
                Start speaking in English, Hindi, or Hinglish. Live transcription will stream here automatically.
              </p>
            ) : (
              transcripts.map((item) => (
                <div
                  key={item.id}
                  className={`rounded-xl border px-3.5 py-2.5 text-sm ${
                    item.role === 'user'
                      ? 'border-blue-200 bg-blue-50/50 dark:border-blue-500/20 dark:bg-blue-500/[0.07]'
                      : 'border-slate-200 bg-slate-50 dark:border-white/[0.06] dark:bg-[#0e1117]'
                  }`}
                >
                  <p className="text-[11px] font-semibold text-slate-500 dark:text-zinc-400">
                    {item.role === 'user' ? 'You' : 'ACTA'}
                  </p>
                  <p className="mt-1 leading-relaxed text-slate-900 dark:text-zinc-100">
                    {item.text}
                  </p>
                </div>
              ))
            )}
            <div ref={transcriptEndRef} />
          </div>

          {sources.length > 0 && (
            <div className="mt-4 border-t border-slate-100 pt-3 dark:border-white/[0.06]">
              <p className="mb-2 text-xs font-semibold text-slate-700 dark:text-zinc-300">
                Verified Sources Cited
              </p>
              <div className="flex flex-wrap gap-2">
                {sources.map((src) => (
                  <a
                    key={src.uri}
                    href={src.uri}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs text-blue-600 hover:underline dark:border-white/[0.08] dark:bg-[#0d1016] dark:text-blue-400"
                  >
                    <span className="max-w-[180px] truncate">{src.title}</span>
                    <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                  </a>
                ))}
              </div>
            </div>
          )}
        </section>

        {/* Agent Activity, Generated PDFs & Tool Output Triggered Through Voice */}
        <section className="space-y-4">
          {generatedPdfs.map((pdf) => (
            <GeneratedPdfCard key={pdf.id} pdf={pdf} />
          ))}

          {activeSession ? (
            <div className="space-y-4">
              <AgentExecutionTimeline
                session={activeSession}
                onApprove={(approved) => approveAgentSession(activeSession.id, approved)}
                onCancel={() => cancelAgentSession(activeSession.id)}
              />
              {activeSession.report && (
                <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-white/[0.08] dark:bg-[#13161c]">
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-display text-sm font-semibold text-slate-950 dark:text-white">
                      Verified Execution Summary
                    </h3>
                    <div className="flex items-center gap-3">
                      <a
                        href={actaApi.getSessionReportPdfUrl(activeSession.id)}
                        download={`acta-report-${activeSession.id}.pdf`}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-blue-500"
                      >
                        <Download className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Download PDF</span>
                      </a>
                      <button
                        type="button"
                        onClick={() => downloadVoiceReport(activeSession)}
                        className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-600 hover:underline dark:text-blue-400"
                      >
                        <Download className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Export Report</span>
                      </button>
                    </div>
                  </div>
                  <MarkdownRenderer content={activeSession.report.executiveSummary} />
                </div>
              )}
            </div>
          ) : developerResult ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-white/[0.08] dark:bg-[#13161c]">
              <h3 className="mb-2 font-display text-sm font-semibold text-slate-950 dark:text-white">
                Developer Engineering Output
              </h3>
              <MarkdownRenderer content={developerResult.summary} />
              {developerResult.generatedCode && (
                <MarkdownRenderer
                  content={`\`\`\`${developerResult.language.toLowerCase()}\n${developerResult.generatedCode}\n\`\`\``}
                />
              )}
            </div>
          ) : generatedPdfs.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white/50 p-8 text-center dark:border-white/[0.08] dark:bg-[#13161c]/50">
              <p className="text-sm font-medium text-slate-700 dark:text-zinc-300">
                Voice-Triggered Agent Execution &amp; PDFs
              </p>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-500 dark:text-zinc-400">
                Ask ACTA to research a topic, generate a PDF document, run calculations, or execute a multi-step workflow. Live outputs appear here in real time.
              </p>
            </div>
          ) : null}
        </section>
      </div>
    </div>
  );
}
