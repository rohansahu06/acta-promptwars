import { useId } from 'react';

export type ActaLogoVariant = 'dark' | 'light' | 'mono-dark' | 'mono-light' | 'favicon';

export type ActaExportPreset =
  | 'primary-dark'
  | 'primary-light'
  | 'icon-dark'
  | 'icon-light'
  | 'app-icon'
  | 'favicon';

// Precision 1:2 geometric triad paths centered at (32, 32) on a 64x64 grid
export const ACTA_PATHS = {
  // Left ascending structural arm + apex
  leftArm: 'M 9 55 L 32 9 L 37 19 L 19 55 Z',
  // Right descending execution wing with precision 3u diagonal channel
  rightWing: 'M 38.5 22 L 55 55 L 45 55 L 33.5 32 Z',
  // Central upward decision & execution keystone
  coreVector: 'M 32 35 L 42 55 L 32 49 L 22 55 Z',
} as const;

// Optically reinforced geometry for 16x16 and 32x32 favicon legibility
export const ACTA_FAVICON_PATHS = {
  leftArm: 'M 7 56 L 32 7 L 37.5 18 L 18 56 Z',
  rightWing: 'M 39.5 22 L 57 56 L 46 56 L 33.5 31 Z',
  coreVector: 'M 32 35 L 42.5 56 L 32 49.5 L 21.5 56 Z',
} as const;

export const ACTA_PALETTE = {
  obsidian: '#0B0D11',
  charcoal: '#13161C',
  electricBlue: '#3B82F6',
  cobalt: '#2563EB',
  violet: '#7C3AED',
  deepViolet: '#6D28D9',
  silver: '#E2E8F0',
  white: '#FFFFFF',
} as const;

function getVariantColors(variant: ActaLogoVariant) {
  switch (variant) {
    case 'light':
      return {
        arm: ACTA_PALETTE.obsidian,
        wing: ACTA_PALETTE.cobalt,
        coreStart: ACTA_PALETTE.cobalt,
        coreEnd: ACTA_PALETTE.deepViolet,
        wordmark: ACTA_PALETTE.obsidian,
      };
    case 'mono-dark':
      return {
        arm: ACTA_PALETTE.white,
        wing: ACTA_PALETTE.white,
        coreStart: ACTA_PALETTE.white,
        coreEnd: ACTA_PALETTE.white,
        wordmark: ACTA_PALETTE.white,
      };
    case 'mono-light':
      return {
        arm: ACTA_PALETTE.obsidian,
        wing: ACTA_PALETTE.obsidian,
        coreStart: ACTA_PALETTE.obsidian,
        coreEnd: ACTA_PALETTE.obsidian,
        wordmark: ACTA_PALETTE.obsidian,
      };
    case 'favicon':
    case 'dark':
    default:
      return {
        arm: ACTA_PALETTE.white,
        wing: ACTA_PALETTE.electricBlue,
        coreStart: ACTA_PALETTE.electricBlue,
        coreEnd: ACTA_PALETTE.violet,
        wordmark: ACTA_PALETTE.white,
      };
  }
}

export function ActaMark({
  variant = 'dark',
  size = 32,
  className = '',
  title = 'ACTA symbol',
}: {
  variant?: ActaLogoVariant;
  size?: number;
  className?: string;
  title?: string;
}) {
  const gradId = useId().replace(/:/g, '');
  const colors = getVariantColors(variant);
  const paths = variant === 'favicon' ? ACTA_FAVICON_PATHS : ACTA_PATHS;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      aria-label={title}
      className={className}
    >
      <defs>
        <linearGradient
          id={`acta-core-${gradId}`}
          x1="22"
          y1="55"
          x2="42"
          y2="35"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor={colors.coreStart} />
          <stop offset="100%" stopColor={colors.coreEnd} />
        </linearGradient>
      </defs>
      <path d={paths.leftArm} fill={colors.arm} />
      <path d={paths.rightWing} fill={colors.wing} />
      <path d={paths.coreVector} fill={`url(#acta-core-${gradId})`} />
    </svg>
  );
}

export function ActaWordmark({
  variant = 'dark',
  size = 36,
  showSubtitle = false,
  className = '',
}: {
  variant?: 'dark' | 'light';
  size?: number;
  showSubtitle?: boolean;
  className?: string;
}) {
  const textColor = variant === 'light' ? 'text-[#0B0D11]' : 'text-white';
  const subColor = variant === 'light' ? 'text-slate-600' : 'text-zinc-400';
  const fontSize = Math.round(size * 0.68);

  return (
    <div className={`inline-flex items-center gap-3 select-none ${className}`}>
      <ActaMark variant={variant} size={size} />
      <div className="flex flex-col leading-none">
        <span
          className={`font-display font-bold tracking-[0.18em] ${textColor}`}
          style={{ fontSize: `${fontSize}px`, lineHeight: 1 }}
        >
          ACTA
        </span>
        {showSubtitle && (
          <span className={`mt-1.5 text-[11px] font-medium tracking-wide ${subColor}`}>
            Autonomous Intelligence &amp; Execution Platform
          </span>
        )}
      </div>
    </div>
  );
}

export function ActaAppIcon({
  size = 96,
  className = '',
}: {
  size?: number;
  className?: string;
}) {
  const gradId = useId().replace(/:/g, '');
  const markSize = Math.round(size * 0.62);

  return (
    <div
      style={{ width: size, height: size, borderRadius: Math.round(size * 0.22) }}
      className={`relative inline-flex items-center justify-center overflow-hidden bg-[#0B0D11] ring-1 ring-white/15 shadow-lg ${className}`}
      aria-label="ACTA App Icon"
    >
      <svg
        width={size}
        height={size}
        viewBox="0 0 128 128"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="absolute inset-0"
        aria-hidden="true"
      >
        <defs>
          <radialGradient id={`app-bg-${gradId}`} cx="50%" cy="18%" r="78%">
            <stop offset="0%" stopColor="#1D4ED8" stopOpacity="0.28" />
            <stop offset="55%" stopColor="#7C3AED" stopOpacity="0.1" />
            <stop offset="100%" stopColor="#0B0D11" stopOpacity="0" />
          </radialGradient>
        </defs>
        <rect width="128" height="128" fill="#0B0D11" />
        <rect width="128" height="128" fill={`url(#app-bg-${gradId})`} />
        <rect
          x="1"
          y="1"
          width="126"
          height="126"
          rx="27"
          stroke="white"
          strokeOpacity="0.12"
          strokeWidth="2"
        />
      </svg>
      <ActaMark variant="dark" size={markSize} className="relative z-10" />
    </div>
  );
}

// Standalone vector SVG export strings (transparent background for all standalone logos)
export function buildActaSvgString(preset: ActaExportPreset): string {
  if (preset === 'app-icon') {
    return `<svg width="512" height="512" viewBox="0 0 512 512" fill="none" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <radialGradient id="actaAppGlow" cx="50%" cy="18%" r="78%">
      <stop offset="0%" stop-color="#1D4ED8" stop-opacity="0.32" />
      <stop offset="55%" stop-color="#7C3AED" stop-opacity="0.12" />
      <stop offset="100%" stop-color="#0B0D11" stop-opacity="0" />
    </radialGradient>
    <linearGradient id="actaCoreGrad" x1="22" y1="55" x2="42" y2="35" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#3B82F6" />
      <stop offset="100%" stop-color="#7C3AED" />
    </linearGradient>
  </defs>
  <rect width="512" height="512" rx="112" fill="#0B0D11" />
  <rect width="512" height="512" rx="112" fill="url(#actaAppGlow)" />
  <rect x="2" y="2" width="508" height="508" rx="110" stroke="#FFFFFF" stroke-opacity="0.12" stroke-width="4" />
  <g transform="translate(96, 96) scale(5)">
    <path d="${ACTA_PATHS.leftArm}" fill="#FFFFFF" />
    <path d="${ACTA_PATHS.rightWing}" fill="#3B82F6" />
    <path d="${ACTA_PATHS.coreVector}" fill="url(#actaCoreGrad)" />
  </g>
</svg>`;
  }

  if (preset === 'favicon') {
    return `<svg width="64" height="64" viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="actaFavGrad" x1="21.5" y1="56" x2="42.5" y2="35" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#3B82F6" />
      <stop offset="100%" stop-color="#7C3AED" />
    </linearGradient>
  </defs>
  <path d="${ACTA_FAVICON_PATHS.leftArm}" fill="#FFFFFF" />
  <path d="${ACTA_FAVICON_PATHS.rightWing}" fill="#3B82F6" />
  <path d="${ACTA_FAVICON_PATHS.coreVector}" fill="url(#actaFavGrad)" />
</svg>`;
  }

  if (preset === 'icon-dark' || preset === 'icon-light') {
    const colors = getVariantColors(preset === 'icon-light' ? 'light' : 'dark');
    return `<svg width="512" height="512" viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="actaCoreGrad" x1="22" y1="55" x2="42" y2="35" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="${colors.coreStart}" />
      <stop offset="100%" stop-color="${colors.coreEnd}" />
    </linearGradient>
  </defs>
  <path d="${ACTA_PATHS.leftArm}" fill="${colors.arm}" />
  <path d="${ACTA_PATHS.rightWing}" fill="${colors.wing}" />
  <path d="${ACTA_PATHS.coreVector}" fill="url(#actaCoreGrad)" />
</svg>`;
  }

  // Primary horizontal lockups (transparent background)
  const isLight = preset === 'primary-light';
  const colors = getVariantColors(isLight ? 'light' : 'dark');

  return `<svg width="1024" height="320" viewBox="0 0 320 100" fill="none" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="actaCoreGrad" x1="22" y1="55" x2="42" y2="35" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="${colors.coreStart}" />
      <stop offset="100%" stop-color="${colors.coreEnd}" />
    </linearGradient>
  </defs>
  <g transform="translate(14, 14) scale(1.125)">
    <path d="${ACTA_PATHS.leftArm}" fill="${colors.arm}" />
    <path d="${ACTA_PATHS.rightWing}" fill="${colors.wing}" />
    <path d="${ACTA_PATHS.coreVector}" fill="url(#actaCoreGrad)" />
  </g>
  <text x="106" y="67" fill="${colors.wordmark}" font-family="'Plus Jakarta Sans', 'Outfit', 'Avenir Next', system-ui, sans-serif" font-size="48" font-weight="700" letter-spacing="11">ACTA</text>
</svg>`;
}

export function downloadActaSvg(preset: ActaExportPreset, filename?: string): void {
  const svg = buildActaSvgString(preset);
  const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename || `acta-${preset}.svg`;
  a.click();
  URL.revokeObjectURL(url);
}

export async function downloadActaPng(
  preset: ActaExportPreset,
  width: number,
  height: number,
  filename?: string,
): Promise<void> {
  const svg = buildActaSvgString(preset);
  const svgBlob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
  const svgUrl = URL.createObjectURL(svgBlob);

  try {
    const img = new Image();
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('Could not rasterize SVG to PNG.'));
      img.src = svgUrl;
    });

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas 2D context unavailable.');
    }
    ctx.clearRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);

    const pngBlob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/png'),
    );
    if (!pngBlob) {
      throw new Error('Failed to encode PNG file.');
    }

    const pngUrl = URL.createObjectURL(pngBlob);
    const a = document.createElement('a');
    a.href = pngUrl;
    a.download = filename || `acta-${preset}-${width}x${height}.png`;
    a.click();
    URL.revokeObjectURL(pngUrl);
  } finally {
    URL.revokeObjectURL(svgUrl);
  }
}
