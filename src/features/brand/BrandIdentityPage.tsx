import { useState } from 'react';
import { Check, Copy, Download } from 'lucide-react';
import {
  ACTA_PALETTE,
  ACTA_PATHS,
  ActaAppIcon,
  ActaMark,
  ActaWordmark,
  buildActaSvgString,
  downloadActaPng,
  downloadActaSvg,
  type ActaExportPreset,
} from '../../components/brand/ActaLogo';

type StageSurface = 'dark' | 'light' | 'transparent';

interface VariationSpec {
  id: ActaExportPreset;
  title: string;
  usage: string;
  surface: 'dark' | 'light' | 'neutral';
  pngSize: [number, number];
  renderPreview: () => React.ReactNode;
}

const COLOR_SWATCHES = [
  {
    name: 'Obsidian Canvas',
    hex: ACTA_PALETTE.obsidian,
    rgb: '11, 13, 17',
    role: 'Primary dark background & light-mode wordmark ink',
    lightText: true,
  },
  {
    name: 'Charcoal Surface',
    hex: ACTA_PALETTE.charcoal,
    rgb: '19, 22, 28',
    role: 'Elevated panels, workspaces & structural containers',
    lightText: true,
  },
  {
    name: 'Electric Blue',
    hex: ACTA_PALETTE.electricBlue,
    rgb: '59, 130, 246',
    role: 'Primary autonomous execution accent on dark surfaces',
    lightText: true,
  },
  {
    name: 'Cobalt Action',
    hex: ACTA_PALETTE.cobalt,
    rgb: '37, 99, 235',
    role: 'High-contrast accent for light backgrounds & primary CTAs',
    lightText: true,
  },
  {
    name: 'Precision Violet',
    hex: ACTA_PALETTE.violet,
    rgb: '124, 58, 237',
    role: 'Secondary vector accent inside the decision keystone',
    lightText: true,
  },
  {
    name: 'Crisp Silver',
    hex: ACTA_PALETTE.silver,
    rgb: '226, 232, 240',
    role: 'Secondary typography & hairline dividers on light canvases',
    lightText: false,
  },
  {
    name: 'Pure White',
    hex: ACTA_PALETTE.white,
    rgb: '255, 255, 255',
    role: 'Primary wordmark, apex facet & light-mode canvas',
    lightText: false,
  },
];

const VARIATIONS: VariationSpec[] = [
  {
    id: 'primary-dark',
    title: 'Primary Logo · Dark',
    usage: 'Default horizontal lockup for dark interfaces, hero headers, and dark decks',
    surface: 'dark',
    pngSize: [1024, 320],
    renderPreview: () => <ActaWordmark variant="dark" size={40} />,
  },
  {
    id: 'primary-light',
    title: 'Primary Logo · Light',
    usage: 'High-contrast lockup for white documents, print collateral, and light themes',
    surface: 'light',
    pngSize: [1024, 320],
    renderPreview: () => <ActaWordmark variant="light" size={40} />,
  },
  {
    id: 'icon-dark',
    title: 'Icon Mark · Dark',
    usage: 'Standalone geometric symbol for compact headers, avatars, and dark badges',
    surface: 'dark',
    pngSize: [512, 512],
    renderPreview: () => <ActaMark variant="dark" size={56} />,
  },
  {
    id: 'icon-light',
    title: 'Icon Mark · Light',
    usage: 'Standalone symbol calibrated for crisp contrast on white or light surfaces',
    surface: 'light',
    pngSize: [512, 512],
    renderPreview: () => <ActaMark variant="light" size={56} />,
  },
  {
    id: 'app-icon',
    title: 'App Icon · Square',
    usage: 'Android, iOS, macOS, and Windows application launcher icon (512×512)',
    surface: 'neutral',
    pngSize: [512, 512],
    renderPreview: () => <ActaAppIcon size={80} />,
  },
  {
    id: 'favicon',
    title: 'Favicon · Simplified',
    usage: 'Optically thickened channels engineered for 16×16 and 32×32 browser tabs',
    surface: 'dark',
    pngSize: [32, 32],
    renderPreview: () => (
      <div className="flex items-center gap-5">
        <div className="flex flex-col items-center gap-1.5">
          <ActaMark variant="favicon" size={32} />
          <span className="font-mono text-[10px] tabular-nums text-zinc-400">32px</span>
        </div>
        <div className="flex flex-col items-center gap-1.5">
          <ActaMark variant="favicon" size={16} />
          <span className="font-mono text-[10px] tabular-nums text-zinc-400">16px</span>
        </div>
      </div>
    ),
  },
];

export function BrandIdentityPage() {
  const [heroSurface, setHeroSurface] = useState<StageSurface>('dark');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [exportingId, setExportingId] = useState<string | null>(null);

  async function handleCopyText(key: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 1800);
    } catch {
      // Clipboard blocked in restricted browser context
    }
  }

  async function handlePngExport(preset: ActaExportPreset, width: number, height: number) {
    setExportingId(`${preset}-png`);
    try {
      await downloadActaPng(preset, width, height);
    } finally {
      setExportingId(null);
    }
  }

  const activePrimaryPreset: ActaExportPreset =
    heroSurface === 'light' ? 'primary-light' : 'primary-dark';

  return (
    <div className="mx-auto w-full max-w-6xl space-y-12 px-4 py-8 sm:px-6 lg:py-10">
      {/* Header & Proposition */}
      <header className="flex flex-wrap items-end justify-between gap-6 border-b border-slate-200 pb-6 dark:border-white/[0.08]">
        <div className="max-w-2xl">
          <p className="text-xs font-medium text-blue-600 dark:text-blue-400">
            Brand Identity &amp; Visual System
          </p>
          <h1 className="mt-1.5 font-display text-3xl font-bold tracking-tight text-slate-950 text-balance dark:text-white sm:text-4xl">
            ACTA — Autonomous Intelligence &amp; Execution Platform
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-slate-600 dark:text-zinc-400">
            Built around the Directed Triad geometry: an ascending structural pillar, an angled
            execution wing, and an autonomous decision keystone aligned along a strict 1:2 vector
            angle with precision negative-space channels.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => downloadActaSvg(activePrimaryPreset)}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-100 whitespace-nowrap shrink-0 dark:border-white/[0.1] dark:bg-[#141820] dark:text-zinc-100 dark:hover:bg-[#1b202b]"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Download Primary SVG</span>
          </button>
          <button
            type="button"
            onClick={() => void handlePngExport(activePrimaryPreset, 1024, 320)}
            disabled={exportingId === `${activePrimaryPreset}-png`}
            className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-500 whitespace-nowrap shrink-0 disabled:opacity-60"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Download Transparent PNG</span>
          </button>
        </div>
      </header>

      {/* Hero Brand Stage */}
      <section aria-label="Primary logo stage" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h2 className="font-display text-lg font-semibold text-slate-950 dark:text-white">
            01. Primary Lockup
          </h2>
          <div className="flex items-center gap-2">
            <div
              role="group"
              aria-label="Preview background surface"
              className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-1 dark:border-white/[0.08] dark:bg-[#13161c]"
            >
              {(
                [
                  { id: 'dark', label: 'Dark Charcoal' },
                  { id: 'light', label: 'Light Canvas' },
                  { id: 'transparent', label: 'Transparent Grid' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setHeroSurface(tab.id)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    heroSurface === tab.id
                      ? 'bg-white text-slate-950 shadow-sm dark:bg-[#1f2532] dark:text-white'
                      : 'text-slate-600 hover:text-slate-950 dark:text-zinc-400 dark:hover:text-zinc-200'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() =>
                void handleCopyText('hero-svg', buildActaSvgString(activePrimaryPreset))
              }
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 whitespace-nowrap shrink-0 dark:border-white/[0.09] dark:bg-[#13161c] dark:text-zinc-300 dark:hover:bg-white/[0.06]"
            >
              {copiedKey === 'hero-svg' ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-500" aria-hidden="true" />
                  <span>Copied SVG</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Copy SVG</span>
                </>
              )}
            </button>
          </div>
        </div>

        <div
          className={`flex min-h-[260px] items-center justify-center rounded-3xl border px-6 py-14 transition-colors ${
            heroSurface === 'dark'
              ? 'border-white/[0.08] bg-[#0B0D11]'
              : heroSurface === 'light'
                ? 'border-slate-200 bg-white'
                : 'border-slate-300 dark:border-white/[0.1] bg-[length:24px_24px] bg-[linear-gradient(45deg,#181c24_25%,transparent_25%),linear-gradient(-45deg,#181c24_25%,transparent_25%),linear-gradient(45deg,transparent_75%,#181c24_75%),linear-gradient(-45deg,transparent_75%,#181c24_75%)] bg-[position:0_0,0_12px,12px_-12px,-12px_0] bg-[#101319]'
          }`}
        >
          <ActaWordmark
            variant={heroSurface === 'light' ? 'light' : 'dark'}
            size={64}
            showSubtitle
          />
        </div>
      </section>

      {/* 02. Required Logo Variations Matrix */}
      <section aria-label="Logo variations and exports" className="space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-display text-lg font-semibold text-slate-950 dark:text-white">
            02. Logo System &amp; Export Assets
          </h2>
          <p className="text-xs text-slate-500 dark:text-zinc-400">
            Vector SVG and transparent-background PNG exports without mockup backdrops
          </p>
        </div>

        <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          {VARIATIONS.map((item) => {
            const [w, h] = item.pngSize;
            const stageClass =
              item.surface === 'dark'
                ? 'bg-[#0B0D11] border-white/[0.06]'
                : item.surface === 'light'
                  ? 'bg-white border-slate-200'
                  : 'bg-[#13161C] border-white/[0.06]';

            return (
              <article
                key={item.id}
                className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 dark:border-white/[0.08] dark:bg-[#13161C]"
              >
                <div>
                  <div
                    className={`flex h-36 items-center justify-center rounded-xl border px-4 ${stageClass}`}
                  >
                    {item.renderPreview()}
                  </div>

                  <div className="mt-4">
                    <h3 className="font-display text-sm font-semibold text-slate-950 dark:text-white">
                      {item.title}
                    </h3>
                    <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-zinc-400">
                      {item.usage}
                    </p>
                  </div>
                </div>

                <div className="mt-4 flex items-center justify-between gap-2 border-t border-slate-100 pt-3.5 dark:border-white/[0.06]">
                  <span className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-zinc-500">
                    {w}×{h} PNG · SVG
                  </span>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => downloadActaSvg(item.id)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 whitespace-nowrap shrink-0 dark:border-white/[0.08] dark:text-zinc-200 dark:hover:bg-white/[0.06]"
                    >
                      <Download className="h-3 w-3" aria-hidden="true" />
                      <span>SVG</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handlePngExport(item.id, w, h)}
                      disabled={exportingId === `${item.id}-png`}
                      className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-2.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-blue-500 whitespace-nowrap shrink-0 disabled:opacity-60"
                    >
                      <Download className="h-3 w-3" aria-hidden="true" />
                      <span>PNG</span>
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* 03. Geometric Construction & Small-Size Legibility */}
      <section aria-label="Geometric construction and scale legibility" className="space-y-4">
        <h2 className="font-display text-lg font-semibold text-slate-950 dark:text-white">
          03. Geometric Grid &amp; Small-Size Legibility
        </h2>

        <div className="grid gap-6 lg:grid-cols-2">
          {/* Vector Grid Blueprint */}
          <div className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-white/[0.08] dark:bg-[#13161C]">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-display text-sm font-semibold text-slate-950 dark:text-white">
                  64×64 Vector Construction
                </h3>
                <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400">
                  1:2 diagonal slope · 3u parallel gutters · 1x minimum clearspace margin
                </p>
              </div>
              <span className="font-mono text-xs tabular-nums text-blue-600 dark:text-blue-400">
                63.4° pitch
              </span>
            </div>

            <div className="mt-5 flex items-center justify-center rounded-xl border border-white/[0.06] bg-[#0B0D11] p-6">
              <svg
                width="220"
                height="220"
                viewBox="0 0 64 64"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
                role="img"
                aria-label="ACTA 64 by 64 construction grid"
              >
                {/* 8-unit coordinate grid */}
                {[8, 16, 24, 32, 40, 48, 56].map((pos) => (
                  <g key={pos} stroke="#3B82F6" strokeOpacity="0.16" strokeWidth="0.35">
                    <line x1={pos} y1="2" x2={pos} y2="62" />
                    <line x1="2" y1={pos} x2="62" y2={pos} />
                  </g>
                ))}
                {/* Outer bounding frame */}
                <rect
                  x="9"
                  y="9"
                  width="46"
                  height="46"
                  stroke="#7C3AED"
                  strokeOpacity="0.45"
                  strokeDasharray="1.5 1.5"
                  strokeWidth="0.45"
                />
                {/* Center axis */}
                <line
                  x1="32"
                  y1="3"
                  x2="32"
                  y2="61"
                  stroke="#3B82F6"
                  strokeOpacity="0.45"
                  strokeDasharray="1.5 1.5"
                  strokeWidth="0.45"
                />
                {/* Vector construction outlines */}
                <path d={ACTA_PATHS.leftArm} fill="#FFFFFF" fillOpacity="0.92" />
                <path d={ACTA_PATHS.rightWing} fill="#3B82F6" fillOpacity="0.92" />
                <path d={ACTA_PATHS.coreVector} fill="#7C3AED" fillOpacity="0.92" />
              </svg>
            </div>
          </div>

          {/* Optical Scale & Browser Tab Proof */}
          <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 dark:border-white/[0.08] dark:bg-[#13161C]">
            <div>
              <h3 className="font-display text-sm font-semibold text-slate-950 dark:text-white">
                Optical Scale Verification
              </h3>
              <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400">
                Symbol silhouette holds across high-DPI dashboards and 16px browser tabs
              </p>

              {/* Dark scale row */}
              <div className="mt-5 flex flex-wrap items-end justify-between gap-4 rounded-xl border border-white/[0.06] bg-[#0B0D11] px-5 py-5">
                {[64, 48, 32, 24, 16].map((sz) => (
                  <div key={sz} className="flex flex-col items-center gap-2">
                    <ActaMark variant={sz <= 32 ? 'favicon' : 'dark'} size={sz} />
                    <span className="font-mono text-[11px] tabular-nums text-zinc-400">
                      {sz}px
                    </span>
                  </div>
                ))}
              </div>

              {/* Light scale row */}
              <div className="mt-3 flex flex-wrap items-end justify-between gap-4 rounded-xl border border-slate-200 bg-white px-5 py-5">
                {[64, 48, 32, 24, 16].map((sz) => (
                  <div key={sz} className="flex flex-col items-center gap-2">
                    <ActaMark variant="light" size={sz} />
                    <span className="font-mono text-[11px] tabular-nums text-slate-500">
                      {sz}px
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Browser Tab Preview */}
            <div className="mt-4 flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 dark:border-white/[0.07] dark:bg-[#0B0D11]">
              <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-1.5 shadow-xs dark:border-white/[0.08] dark:bg-[#161B24]">
                <ActaMark variant="favicon" size={16} />
                <span className="text-xs font-medium text-slate-900 dark:text-zinc-100">
                  ACTA — Autonomous Intelligence
                </span>
              </div>
              <span className="text-xs text-slate-500 dark:text-zinc-400">
                Actual 16×16 tab rendering
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* 04. Brand Color Palette */}
      <section aria-label="Brand color palette" className="space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-display text-lg font-semibold text-slate-950 dark:text-white">
            04. Brand Color Palette
          </h2>
          <p className="text-xs text-slate-500 dark:text-zinc-400">
            Click any swatch to copy its HEX code
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {COLOR_SWATCHES.map((swatch) => (
            <button
              key={swatch.hex}
              type="button"
              onClick={() => void handleCopyText(swatch.hex, swatch.hex)}
              className="group flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white text-left transition-colors hover:border-blue-500/60 dark:border-white/[0.08] dark:bg-[#13161C]"
            >
              <div
                className="flex h-24 w-full items-end justify-between p-3.5"
                style={{ backgroundColor: swatch.hex }}
              >
                <span
                  className={`font-mono text-xs font-semibold ${
                    swatch.lightText ? 'text-white' : 'text-[#0B0D11]'
                  }`}
                >
                  {swatch.hex}
                </span>
                <span
                  className={`inline-flex items-center gap-1 text-[11px] font-medium ${
                    swatch.lightText ? 'text-white/80' : 'text-[#0B0D11]/75'
                  }`}
                >
                  {copiedKey === swatch.hex ? (
                    <>
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5 opacity-70 group-hover:opacity-100" aria-hidden="true" />
                      <span>Copy</span>
                    </>
                  )}
                </span>
              </div>

              <div className="p-4">
                <p className="font-display text-sm font-semibold text-slate-950 dark:text-white">
                  {swatch.name}
                </p>
                <p className="mt-0.5 font-mono text-[11px] tabular-nums text-slate-500 dark:text-zinc-500">
                  RGB ({swatch.rgb})
                </p>
                <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-zinc-400">
                  {swatch.role}
                </p>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* 05. Typography Specification */}
      <section aria-label="Typography specification" className="space-y-4">
        <h2 className="font-display text-lg font-semibold text-slate-950 dark:text-white">
          05. Typography System
        </h2>

        <div className="grid gap-5 md:grid-cols-3">
          <div className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-white/[0.08] dark:bg-[#13161C]">
            <p className="text-xs font-medium text-blue-600 dark:text-blue-400">
              Wordmark &amp; Display
            </p>
            <p className="mt-2 font-display text-3xl font-bold tracking-[0.16em] text-slate-950 dark:text-white">
              ACTA
            </p>
            <p className="mt-3 font-display text-sm font-semibold text-slate-900 dark:text-zinc-200">
              Plus Jakarta Sans · 600 / 700
            </p>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-zinc-400">
              Geometric sans-serif with clean open counters. Set wordmark at +0.18em letter
              spacing; headlines at -0.02em tight tracking.
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-white/[0.08] dark:bg-[#13161C]">
            <p className="text-xs font-medium text-blue-600 dark:text-blue-400">
              Interface &amp; Long-Form Prose
            </p>
            <p className="mt-2 text-xl font-medium tracking-tight text-slate-950 dark:text-white">
              Think. Decide. Execute.
            </p>
            <p className="mt-3 text-sm font-semibold text-slate-900 dark:text-zinc-200">
              Public Sans · 400 / 500 / 600
            </p>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-zinc-400">
              Neutral humanist-grotesque readability for multi-turn AI outputs, documentation, and
              dense workspace controls.
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-white/[0.08] dark:bg-[#13161C]">
            <p className="text-xs font-medium text-blue-600 dark:text-blue-400">
              Metrics, Code &amp; Execution Logs
            </p>
            <p className="mt-2 font-mono text-xl font-medium tabular-nums text-slate-950 dark:text-white">
              01 · 99.94% · 120ms
            </p>
            <p className="mt-3 font-mono text-sm font-semibold text-slate-900 dark:text-zinc-200">
              JetBrains Mono · 400 / 500
            </p>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-zinc-400">
              Paired strictly with tabular numerals (`tabular-nums`) across datasets, tool traces,
              and developer outputs.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
