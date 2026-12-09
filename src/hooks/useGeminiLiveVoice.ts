import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  DeveloperAnalysisResult,
  ExecutionSession,
  GeneratedPdfArtifact,
  LiveAssistantPhase,
  LiveTranscriptItem,
  LiveVoiceName,
  SourceReference,
} from '../shared/types';

const TARGET_INPUT_SAMPLE_RATE = 16000;
const OUTPUT_SAMPLE_RATE = 24000;
const WAVEFORM_BARS = 24;

export type MicPermissionState = 'prompt' | 'granted' | 'denied' | 'unsupported';
export type ConnectionQuality = 'offline' | 'connecting' | 'excellent' | 'good' | 'fair';

/**
 * Box-filtered downsampler to 16kHz mono so voice consonants remain clear
 * regardless of whether the hardware runs at 44.1kHz, 48kHz, or 96kHz.
 */
function downsampleTo16k(input: Float32Array, sourceRate: number): Float32Array {
  if (sourceRate === TARGET_INPUT_SAMPLE_RATE) return input;
  const ratio = sourceRate / TARGET_INPUT_SAMPLE_RATE;
  const outputLength = Math.max(1, Math.floor(input.length / ratio));
  const result = new Float32Array(outputLength);

  if (ratio > 1) {
    for (let i = 0; i < outputLength; i += 1) {
      const start = Math.floor(i * ratio);
      const end = Math.min(input.length, Math.max(start + 1, Math.floor((i + 1) * ratio)));
      let sum = 0;
      for (let j = start; j < end; j += 1) {
        sum += input[j];
      }
      result[i] = sum / (end - start);
    }
    return result;
  }

  for (let i = 0; i < outputLength; i += 1) {
    const pos = i * ratio;
    const idx = Math.floor(pos);
    const frac = pos - idx;
    const s0 = input[idx] ?? 0;
    const s1 = input[Math.min(idx + 1, input.length - 1)] ?? s0;
    result[i] = s0 + (s1 - s0) * frac;
  }
  return result;
}

function floatToPcm16Base64(floatSamples: Float32Array): string {
  const int16 = new Int16Array(floatSamples.length);
  for (let i = 0; i < floatSamples.length; i += 1) {
    const clamped = Math.max(-1, Math.min(1, floatSamples[i]));
    int16[i] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
  }
  const bytes = new Uint8Array(int16.buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

function base64Pcm16ToFloat32(base64: string): Float32Array {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  const int16 = new Int16Array(bytes.buffer);
  const float32 = new Float32Array(int16.length);
  for (let i = 0; i < int16.length; i += 1) {
    float32[i] = int16[i] / 0x8000;
  }
  return float32;
}

const WORKLET_PROCESSOR_SOURCE = `
class ActaMicProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this._bufferSize = Math.max(1024, Math.round(sampleRate * 0.08));
    this._buffer = new Float32Array(this._bufferSize);
    this._offset = 0;
  }
  process(inputs) {
    const input = inputs[0];
    if (!input || !input[0]) return true;
    const channel = input[0];
    let idx = 0;
    while (idx < channel.length) {
      const remaining = this._bufferSize - this._offset;
      const copyCount = Math.min(remaining, channel.length - idx);
      this._buffer.set(channel.subarray(idx, idx + copyCount), this._offset);
      this._offset += copyCount;
      idx += copyCount;
      if (this._offset >= this._bufferSize) {
        const chunk = this._buffer.slice();
        this.port.postMessage(chunk, [chunk.buffer]);
        this._offset = 0;
      }
    }
    return true;
  }
}
registerProcessor('acta-mic-processor', ActaMicProcessor);
`;

function createOutputAudioContext(): AudioContext {
  try {
    return new AudioContext({ sampleRate: OUTPUT_SAMPLE_RATE });
  } catch {
    return new AudioContext();
  }
}

export function useGeminiLiveVoice(initialVoice: LiveVoiceName = 'Zephyr') {
  const [voiceName, setVoiceName] = useState<LiveVoiceName>(initialVoice);
  const [phase, setPhase] = useState<LiveAssistantPhase>('idle');
  const [connected, setConnected] = useState(false);
  const [muted, setMuted] = useState(false);
  const [micPermission, setMicPermission] = useState<MicPermissionState>(() =>
    typeof navigator !== 'undefined' && typeof navigator.mediaDevices?.getUserMedia === 'function'
      ? 'prompt'
      : 'unsupported',
  );
  const [latencyMs, setLatencyMs] = useState<number | null>(null);
  const [micLevel, setMicLevel] = useState(0);
  const [micWarning, setMicWarning] = useState<string | null>(null);
  const [waveform, setWaveform] = useState<number[]>(() => Array(WAVEFORM_BARS).fill(0.12));
  const [transcripts, setTranscripts] = useState<LiveTranscriptItem[]>([]);
  const [activeSession, setActiveSession] = useState<ExecutionSession | null>(null);
  const [sources, setSources] = useState<SourceReference[]>([]);
  const [developerResult, setDeveloperResult] = useState<DeveloperAnalysisResult | null>(null);
  const [generatedPdfs, setGeneratedPdfs] = useState<GeneratedPdfArtifact[]>([]);
  const [error, setError] = useState<string | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const outputCtxRef = useRef<AudioContext | null>(null);
  const sourceNodeRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const workletNodeRef = useRef<AudioWorkletNode | null>(null);
  const workletBlobUrlRef = useRef<string | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const silentGainRef = useRef<GainNode | null>(null);
  const outputAnalyserRef = useRef<AnalyserNode | null>(null);
  const activeSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const nextStartTimeRef = useRef<number>(0);
  const rafRef = useRef<number | null>(null);
  const pingTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const interruptedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const sessionSeqRef = useRef(0);
  const connectedRef = useRef(false);
  const mutedRef = useRef(false);
  const micLevelRef = useRef(0);
  const zeroSignalCountRef = useRef(0);
  const hasNonZeroSignalRef = useRef(false);
  const phaseRef = useRef<LiveAssistantPhase>('idle');
  const intentionalCloseRef = useRef(false);
  const reconnectAttemptRef = useRef(0);
  const lastTranscriptRoleRef = useRef<'user' | 'assistant' | null>(null);
  const dropStaleAssistantAudioRef = useRef(false);

  // Inspect microphone permission state when supported
  useEffect(() => {
    if (
      typeof navigator === 'undefined' ||
      typeof navigator.mediaDevices?.getUserMedia !== 'function'
    ) {
      setMicPermission('unsupported');
      return;
    }
    if (typeof navigator.permissions?.query !== 'function') return;

    let mounted = true;
    let statusRef: PermissionStatus | null = null;
    void navigator.permissions
      .query({ name: 'microphone' as PermissionName })
      .then((status) => {
        if (!mounted) return;
        statusRef = status;
        setMicPermission(status.state as MicPermissionState);
        status.onchange = () => {
          if (mounted) {
            setMicPermission(status.state as MicPermissionState);
          }
        };
      })
      .catch(() => {
        // Permissions query unsupported on some browsers (e.g., Safari)
      });

    return () => {
      mounted = false;
      if (statusRef) {
        statusRef.onchange = null;
      }
    };
  }, []);

  const setPhaseSafe = useCallback((next: LiveAssistantPhase) => {
    phaseRef.current = next;
    setPhase(next);
  }, []);

  const clearInterruptedTimer = useCallback(() => {
    if (interruptedTimerRef.current) {
      clearTimeout(interruptedTimerRef.current);
      interruptedTimerRef.current = null;
    }
  }, []);

  const stopPlayback = useCallback(
    (showInterruptedPhase = false) => {
      clearInterruptedTimer();

      for (const node of activeSourcesRef.current) {
        try {
          node.onended = null;
          node.stop();
          node.disconnect();
        } catch {
          // Ignore already stopped audio nodes
        }
      }
      activeSourcesRef.current.clear();

      if (outputCtxRef.current) {
        nextStartTimeRef.current = outputCtxRef.current.currentTime;
      } else {
        nextStartTimeRef.current = 0;
      }

      if (showInterruptedPhase) {
        setPhaseSafe('interrupted');
        interruptedTimerRef.current = setTimeout(() => {
          if (phaseRef.current === 'interrupted') {
            setPhaseSafe('listening');
          }
        }, 750);
      } else if (phaseRef.current === 'speaking') {
        setPhaseSafe('listening');
      }
    },
    [clearInterruptedTimer, setPhaseSafe],
  );

  const cleanupResources = useCallback(() => {
    clearInterruptedTimer();

    if (reconnectTimerRef.current) {
      clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }

    if (pingTimerRef.current) {
      clearInterval(pingTimerRef.current);
      pingTimerRef.current = null;
    }

    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }

    stopPlayback(false);

    if (workletNodeRef.current) {
      try {
        workletNodeRef.current.port.onmessage = null;
        workletNodeRef.current.disconnect();
      } catch {
        // Ignore disconnect error
      }
      workletNodeRef.current = null;
    }

    if (workletBlobUrlRef.current) {
      URL.revokeObjectURL(workletBlobUrlRef.current);
      workletBlobUrlRef.current = null;
    }

    if (processorRef.current) {
      try {
        processorRef.current.onaudioprocess = null;
        processorRef.current.disconnect();
      } catch {
        // Ignore disconnect error
      }
      processorRef.current = null;
    }

    if (sourceNodeRef.current) {
      try {
        sourceNodeRef.current.disconnect();
      } catch {
        // Ignore disconnect error
      }
      sourceNodeRef.current = null;
    }

    if (silentGainRef.current) {
      try {
        silentGainRef.current.disconnect();
      } catch {
        // Ignore disconnect error
      }
      silentGainRef.current = null;
    }

    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.onended = null;
        track.onmute = null;
        track.onunmute = null;
        track.stop();
      }
      streamRef.current = null;
    }

    if (inputCtxRef.current) {
      void inputCtxRef.current.close().catch(() => {});
      inputCtxRef.current = null;
    }

    if (outputCtxRef.current) {
      void outputCtxRef.current.close().catch(() => {});
      outputCtxRef.current = null;
      outputAnalyserRef.current = null;
    }

    if (wsRef.current) {
      try {
        wsRef.current.onopen = null;
        wsRef.current.onmessage = null;
        wsRef.current.onerror = null;
        wsRef.current.onclose = null;
        if (wsRef.current.readyState === WebSocket.OPEN) {
          wsRef.current.send(JSON.stringify({ type: 'close' }));
        }
        wsRef.current.close();
      } catch {
        // Ignore close errors
      }
      wsRef.current = null;
    }

    connectedRef.current = false;
    micLevelRef.current = 0;
    zeroSignalCountRef.current = 0;
    hasNonZeroSignalRef.current = false;
    dropStaleAssistantAudioRef.current = false;
    setConnected(false);
    setLatencyMs(null);
    setMicLevel(0);
    setMicWarning(null);
    setWaveform(Array(WAVEFORM_BARS).fill(0.12));
  }, [clearInterruptedTimer, stopPlayback]);

  const appendTranscriptChunk = useCallback((role: 'user' | 'assistant', chunk: string) => {
    const text = chunk;
    if (!text) return;

    setTranscripts((prev) => {
      const last = prev[prev.length - 1];
      if (last && last.role === role && lastTranscriptRoleRef.current === role) {
        const needsSpace =
          last.text.length > 0 &&
          !/\s$/.test(last.text) &&
          !/^[\s.,!?;:'")]/.test(text);
        const updated = {
          ...last,
          text: `${last.text}${needsSpace ? ' ' : ''}${text}`,
        };
        return [...prev.slice(0, -1), updated];
      }

      lastTranscriptRoleRef.current = role;
      return [
        ...prev,
        {
          id: `tr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          role,
          text: text.trimStart(),
          timestamp: new Date().toISOString(),
        },
      ];
    });
  }, []);

  const schedulePcmPlayback = useCallback(
    (base64Pcm: string) => {
      if (dropStaleAssistantAudioRef.current) return;
      const ctx = outputCtxRef.current;
      const analyser = outputAnalyserRef.current;
      if (!ctx || !analyser) return;

      if (ctx.state === 'suspended') {
        void ctx.resume();
      }

      const samples = base64Pcm16ToFloat32(base64Pcm);
      if (samples.length === 0) return;

      const buffer = ctx.createBuffer(1, samples.length, OUTPUT_SAMPLE_RATE);
      buffer.getChannelData(0).set(samples);

      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(analyser);

      const startAt = Math.max(ctx.currentTime + 0.015, nextStartTimeRef.current);
      nextStartTimeRef.current = startAt + buffer.duration;

      clearInterruptedTimer();
      activeSourcesRef.current.add(source);
      setPhaseSafe('speaking');

      source.onended = () => {
        activeSourcesRef.current.delete(source);
        if (activeSourcesRef.current.size === 0 && phaseRef.current === 'speaking') {
          setPhaseSafe('listening');
        }
      };

      source.start(startAt);
    },
    [clearInterruptedTimer, setPhaseSafe],
  );

  const startWaveformLoop = useCallback((mySeq: number) => {
    let lastUiTick = 0;
    const freqData = new Uint8Array(32);

    const step = (now: number) => {
      if (sessionSeqRef.current !== mySeq) return;
      if (now - lastUiTick > 45) {
        lastUiTick = now;
        const bars: number[] = [];
        setMicLevel(mutedRef.current ? 0 : Math.min(1, micLevelRef.current * 6.5));

        if (phaseRef.current === 'speaking' && outputAnalyserRef.current) {
          outputAnalyserRef.current.getByteFrequencyData(freqData);
          for (let i = 0; i < WAVEFORM_BARS; i += 1) {
            const val = freqData[i % freqData.length] / 255;
            bars.push(Math.max(0.12, Math.min(1, 0.14 + val * 0.95)));
          }
        } else if (
          (phaseRef.current === 'listening' || phaseRef.current === 'interrupted') &&
          !mutedRef.current
        ) {
          const energy = Math.min(1, micLevelRef.current * 6.2);
          for (let i = 0; i < WAVEFORM_BARS; i += 1) {
            const centerWeight = 1 - Math.abs(i - WAVEFORM_BARS / 2) / (WAVEFORM_BARS / 2);
            const ripple = 0.72 + 0.28 * Math.sin(now * 0.012 + i * 0.7);
            bars.push(Math.max(0.1, Math.min(1, 0.1 + energy * centerWeight * ripple)));
          }
        } else if (
          phaseRef.current === 'thinking' ||
          phaseRef.current === 'connecting' ||
          phaseRef.current === 'reconnecting'
        ) {
          for (let i = 0; i < WAVEFORM_BARS; i += 1) {
            const wave = 0.25 + 0.2 * Math.sin(now * 0.008 + i * 0.45);
            bars.push(wave);
          }
        } else {
          for (let i = 0; i < WAVEFORM_BARS; i += 1) {
            bars.push(0.1);
          }
        }

        setWaveform(bars);
      }
      rafRef.current = requestAnimationFrame(step);
    };

    rafRef.current = requestAnimationFrame(step);
  }, []);

  const connectSession = useCallback(
    async (selectedVoice: LiveVoiceName = voiceName) => {
      const mySeq = ++sessionSeqRef.current;
      cleanupResources();
      intentionalCloseRef.current = false;
      setError(null);
      setMicWarning(null);
      setPhaseSafe(reconnectAttemptRef.current > 0 ? 'reconnecting' : 'connecting');

      if (typeof navigator.mediaDevices?.getUserMedia !== 'function') {
        setMicPermission('unsupported');
        setError('Microphone access is not supported in this browser.');
        setPhaseSafe('error');
        return;
      }

      // Construct AudioContexts synchronously inside the user-click gesture
      // before awaiting getUserMedia so browser autoplay/capture policies stay unlocked.
      let inputCtx: AudioContext;
      let outputCtx: AudioContext;
      try {
        inputCtx = new AudioContext();
        outputCtx = createOutputAudioContext();
        inputCtxRef.current = inputCtx;
        outputCtxRef.current = outputCtx;
        void inputCtx.resume().catch(() => {});
        void outputCtx.resume().catch(() => {});
      } catch {
        setError('Web Audio API is unavailable in this browser.');
        setPhaseSafe('error');
        return;
      }

      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
            channelCount: 1,
          },
        });
      } catch (err) {
        if (sessionSeqRef.current !== mySeq) return;
        void inputCtx.close().catch(() => {});
        void outputCtx.close().catch(() => {});
        inputCtxRef.current = null;
        outputCtxRef.current = null;

        const isDenied = err instanceof DOMException && err.name === 'NotAllowedError';
        if (isDenied) {
          setMicPermission('denied');
        }
        setError(
          isDenied
            ? 'Microphone permission denied. Allow microphone access in your browser site settings and retry.'
            : 'Unable to access microphone hardware. Verify an audio input device is connected.',
        );
        setPhaseSafe('error');
        return;
      }

      if (sessionSeqRef.current !== mySeq) {
        for (const track of stream.getTracks()) track.stop();
        return;
      }

      setMicPermission('granted');
      streamRef.current = stream;

      const audioTrack = stream.getAudioTracks()[0];
      if (audioTrack) {
        audioTrack.enabled = !mutedRef.current;
        if (audioTrack.muted) {
          setMicWarning(
            'Your microphone track is currently muted at the operating system or headset level.',
          );
        }
        audioTrack.onmute = () => {
          if (sessionSeqRef.current === mySeq) {
            setMicWarning(
              'Microphone input was muted by your device or browser. Check your mic switch or input device.',
            );
          }
        };
        audioTrack.onunmute = () => {
          if (sessionSeqRef.current === mySeq) {
            setMicWarning(null);
          }
        };
        audioTrack.onended = () => {
          if (sessionSeqRef.current === mySeq && !intentionalCloseRef.current) {
            setError('Microphone disconnected during session. Reconnect your mic and retry.');
            setPhaseSafe('error');
          }
        };
      }

      await Promise.all([
        inputCtx.state === 'suspended' ? inputCtx.resume().catch(() => {}) : Promise.resolve(),
        outputCtx.state === 'suspended' ? outputCtx.resume().catch(() => {}) : Promise.resolve(),
      ]);

      if (sessionSeqRef.current !== mySeq) {
        for (const track of stream.getTracks()) track.stop();
        return;
      }

      const analyser = outputCtx.createAnalyser();
      analyser.fftSize = 64;
      analyser.connect(outputCtx.destination);

      outputAnalyserRef.current = analyser;
      nextStartTimeRef.current = outputCtx.currentTime;

      const source = inputCtx.createMediaStreamSource(stream);
      const silentGain = inputCtx.createGain();
      // Keep an ultra-quiet non-zero gain (-100dB) so Chromium never optimizes away the capture graph
      silentGain.gain.value = 0.00001;
      sourceNodeRef.current = source;
      silentGainRef.current = silentGain;

      const wsProtocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = `${wsProtocol}//${window.location.host}/api/v1/live?voice=${encodeURIComponent(selectedVoice)}`;
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      const handleCapturedAudioChunk = (inputData: Float32Array) => {
        if (sessionSeqRef.current !== mySeq) return;
        let sumSq = 0;
        for (let i = 0; i < inputData.length; i += 1) {
          sumSq += inputData[i] * inputData[i];
        }
        const rms = Math.sqrt(sumSq / inputData.length);
        micLevelRef.current = rms;

        if (!mutedRef.current && connectedRef.current) {
          if (rms > 0.00002) {
            hasNonZeroSignalRef.current = true;
            zeroSignalCountRef.current = 0;
            setMicWarning((prev) =>
              prev && prev.includes('No audio signal') ? null : prev,
            );
          } else if (!hasNonZeroSignalRef.current) {
            zeroSignalCountRef.current += 1;
            // ~80ms per chunk => ~75 chunks ≈ 6 seconds of pure dead zeros
            if (zeroSignalCountRef.current === 75) {
              setMicWarning(
                'No audio signal detected from microphone. Check your system input device or browser mic selector.',
              );
            }
          }
        }

        if (mutedRef.current || !connectedRef.current || ws.readyState !== WebSocket.OPEN) {
          return;
        }

        const resampled = downsampleTo16k(inputData, inputCtx.sampleRate);
        const base64 = floatToPcm16Base64(resampled);
        ws.send(JSON.stringify({ type: 'audio', data: base64 }));
      };

      // Prefer modern AudioWorkletNode for reliable real-time capture, with ScriptProcessor fallback
      let workletAttached = false;
      if (typeof AudioWorkletNode !== 'undefined' && inputCtx.audioWorklet) {
        try {
          const blob = new Blob([WORKLET_PROCESSOR_SOURCE], { type: 'application/javascript' });
          const blobUrl = URL.createObjectURL(blob);
          workletBlobUrlRef.current = blobUrl;
          await inputCtx.audioWorklet.addModule(blobUrl);

          if (sessionSeqRef.current !== mySeq) return;

          const workletNode = new AudioWorkletNode(inputCtx, 'acta-mic-processor', {
            numberOfInputs: 1,
            numberOfOutputs: 1,
            channelCount: 1,
          });
          workletNode.port.onmessage = (event: MessageEvent<Float32Array>) => {
            if (event.data instanceof Float32Array) {
              handleCapturedAudioChunk(event.data);
            }
          };
          source.connect(workletNode);
          workletNode.connect(silentGain);
          silentGain.connect(inputCtx.destination);
          workletNodeRef.current = workletNode;
          workletAttached = true;
        } catch {
          if (workletBlobUrlRef.current) {
            URL.revokeObjectURL(workletBlobUrlRef.current);
            workletBlobUrlRef.current = null;
          }
          workletAttached = false;
        }
      }

      if (!workletAttached) {
        const processor = inputCtx.createScriptProcessor(2048, 1, 1);
        processor.onaudioprocess = (ev) => {
          handleCapturedAudioChunk(ev.inputBuffer.getChannelData(0));
        };
        source.connect(processor);
        processor.connect(silentGain);
        silentGain.connect(inputCtx.destination);
        processorRef.current = processor;
      }

      startWaveformLoop(mySeq);

      ws.onopen = () => {
        if (sessionSeqRef.current !== mySeq) return;
        ws.send(JSON.stringify({ type: 'ping', ts: Date.now() }));
        pingTimerRef.current = setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'ping', ts: Date.now() }));
          }
        }, 10_000);
      };

      ws.onmessage = (event) => {
        if (sessionSeqRef.current !== mySeq) return;
        try {
          const msg = JSON.parse(event.data as string) as {
            type: string;
            status?: string;
            data?: string;
            ts?: number;
            role?: 'user' | 'assistant';
            text?: string;
            message?: string;
            session?: ExecutionSession;
            sources?: SourceReference[];
            result?: DeveloperAnalysisResult;
            pdf?: GeneratedPdfArtifact;
          };

          if (msg.type === 'pong' && typeof msg.ts === 'number') {
            setLatencyMs(Math.max(1, Date.now() - msg.ts));
          } else if (msg.type === 'connection') {
            if (msg.status === 'connected') {
              reconnectAttemptRef.current = 0;
              dropStaleAssistantAudioRef.current = false;
              connectedRef.current = true;
              setConnected(true);
              setPhaseSafe('listening');
              if (inputCtx.state === 'suspended') {
                void inputCtx.resume().catch(() => {});
              }
              if (outputCtx.state === 'suspended') {
                void outputCtx.resume().catch(() => {});
              }
            } else if (msg.status === 'disconnected' && !intentionalCloseRef.current) {
              connectedRef.current = false;
              setConnected(false);
            }
          } else if (msg.type === 'audio' && msg.data) {
            schedulePcmPlayback(msg.data);
          } else if (msg.type === 'interrupted') {
            dropStaleAssistantAudioRef.current = false;
            stopPlayback(true);
            lastTranscriptRoleRef.current = null;
          } else if (msg.type === 'turn_complete') {
            dropStaleAssistantAudioRef.current = false;
            lastTranscriptRoleRef.current = null;
            if (activeSourcesRef.current.size === 0 && phaseRef.current !== 'interrupted') {
              setPhaseSafe('listening');
            }
          } else if (msg.type === 'tool_cancelled') {
            if (activeSourcesRef.current.size === 0 && phaseRef.current === 'thinking') {
              setPhaseSafe('listening');
            }
          } else if (msg.type === 'interaction_status') {
            if (msg.status === 'in_progress' && activeSourcesRef.current.size === 0) {
              dropStaleAssistantAudioRef.current = false;
              setPhaseSafe('thinking');
            } else if (
              msg.status === 'idle' &&
              activeSourcesRef.current.size === 0 &&
              phaseRef.current !== 'interrupted'
            ) {
              setPhaseSafe('listening');
            }
          } else if (msg.type === 'transcript' && msg.role && msg.text) {
            if (msg.role === 'user') {
              dropStaleAssistantAudioRef.current = false;
            }
            appendTranscriptChunk(msg.role, msg.text);
          } else if (msg.type === 'agent_session' && msg.session) {
            setActiveSession(msg.session);
          } else if (msg.type === 'sources' && Array.isArray(msg.sources)) {
            setSources(msg.sources);
          } else if (msg.type === 'developer_result' && msg.result) {
            setDeveloperResult(msg.result);
          } else if (msg.type === 'pdf_artifact' && msg.pdf) {
            setGeneratedPdfs((prev) => [msg.pdf!, ...prev.slice(0, 9)]);
          } else if (msg.type === 'error' && msg.message) {
            setError(msg.message);
          }
        } catch {
          // Ignore malformed WS frame
        }
      };

      ws.onerror = () => {
        if (sessionSeqRef.current !== mySeq || intentionalCloseRef.current) return;
        setError('Live voice connection interrupted.');
      };

      ws.onclose = () => {
        if (sessionSeqRef.current !== mySeq) return;
        connectedRef.current = false;
        setConnected(false);
        setLatencyMs(null);

        if (!intentionalCloseRef.current && reconnectAttemptRef.current < 2) {
          const attempt = reconnectAttemptRef.current + 1;
          reconnectAttemptRef.current = attempt;
          const backoffMs = attempt === 1 ? 1000 : 2500;
          setPhaseSafe('reconnecting');
          reconnectTimerRef.current = setTimeout(() => {
            if (!intentionalCloseRef.current && sessionSeqRef.current === mySeq) {
              void connectSession(selectedVoice);
            }
          }, backoffMs);
          return;
        }
        if (!intentionalCloseRef.current) {
          cleanupResources();
          setPhaseSafe('idle');
        }
      };
    },
    [
      appendTranscriptChunk,
      cleanupResources,
      schedulePcmPlayback,
      setPhaseSafe,
      startWaveformLoop,
      stopPlayback,
      voiceName,
    ],
  );

  const endConversation = useCallback(() => {
    sessionSeqRef.current += 1;
    intentionalCloseRef.current = true;
    reconnectAttemptRef.current = 0;
    cleanupResources();
    setPhaseSafe('idle');
  }, [cleanupResources, setPhaseSafe]);

  const toggleMute = useCallback(() => {
    const next = !mutedRef.current;
    mutedRef.current = next;
    setMuted(next);
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.enabled = !next;
      }
    }
    if (next && wsRef.current?.readyState === WebSocket.OPEN && connectedRef.current) {
      wsRef.current.send(JSON.stringify({ type: 'audio_stream_end' }));
    }
  }, []);

  const interruptPlayback = useCallback(() => {
    dropStaleAssistantAudioRef.current = true;
    stopPlayback(true);
    lastTranscriptRoleRef.current = null;
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'interrupt' }));
    }
  }, [stopPlayback]);

  const sendTextCue = useCallback((text: string) => {
    const trimmed = text.trim();
    if (!trimmed || wsRef.current?.readyState !== WebSocket.OPEN) return;
    dropStaleAssistantAudioRef.current = false;
    lastTranscriptRoleRef.current = null;
    setTranscripts((prev) => [
      ...prev,
      {
        id: `tr-u-${Date.now()}`,
        role: 'user',
        text: trimmed,
        timestamp: new Date().toISOString(),
      },
    ]);
    wsRef.current.send(JSON.stringify({ type: 'text', text: trimmed }));
  }, []);

  const approveAgentSession = useCallback((sessionId: string, approved: boolean) => {
    if (wsRef.current?.readyState !== WebSocket.OPEN) return;
    wsRef.current.send(JSON.stringify({ type: 'approve_session', sessionId, approved }));
  }, []);

  const cancelAgentSession = useCallback((sessionId: string) => {
    if (wsRef.current?.readyState !== WebSocket.OPEN) return;
    wsRef.current.send(JSON.stringify({ type: 'cancel_session', sessionId }));
  }, []);

  const changeVoice = useCallback(
    (nextVoice: LiveVoiceName) => {
      setVoiceName(nextVoice);
      if (connected || phaseRef.current === 'connecting' || phaseRef.current === 'reconnecting') {
        reconnectAttemptRef.current = 0;
        void connectSession(nextVoice);
      }
    },
    [connectSession, connected],
  );

  useEffect(() => {
    return () => {
      sessionSeqRef.current += 1;
      intentionalCloseRef.current = true;
      cleanupResources();
    };
  }, [cleanupResources]);

  const connectionQuality: ConnectionQuality = !connected
    ? phase === 'connecting' || phase === 'reconnecting'
      ? 'connecting'
      : 'offline'
    : latencyMs === null
      ? 'good'
      : latencyMs <= 160
        ? 'excellent'
        : latencyMs <= 380
          ? 'good'
          : 'fair';

  return {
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
    clearError: () => setError(null),
    clearTranscripts: () => setTranscripts([]),
    startConversation: () => {
      reconnectAttemptRef.current = 0;
      return connectSession(voiceName);
    },
    endConversation,
    toggleMute,
    interruptPlayback,
    sendTextCue,
    approveAgentSession,
    cancelAgentSession,
  };
}
