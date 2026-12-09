import { LiveVoiceWorkspace } from '../../components/voice/LiveVoiceWorkspace';

export function VoicePage() {
  return (
    <div className="mx-auto w-full max-w-5xl space-y-6 px-4 py-8 sm:px-6">
      <div>
        <h1 className="font-display text-xl font-semibold text-slate-950 dark:text-white">
          Real-Time Voice Assistant
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-zinc-400">
          Natural bidirectional audio conversation powered by Gemini 4 Live. Speak in English, Hindi, or Hinglish, interrupt anytime, and run autonomous ACTA tasks by voice.
        </p>
      </div>
      <LiveVoiceWorkspace compactHeader />
    </div>
  );
}
