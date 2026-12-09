export type AttachmentKind = 'image' | 'pdf' | 'dataset' | 'document';

export interface AttachedFile {
  kind: AttachmentKind;
  name: string;
  mimeType: string;
  base64?: string;
  previewUrl?: string;
  format?: 'csv' | 'json';
  textContent?: string;
  sizeBytes: number;
}

export const UNIVERSAL_FILE_ACCEPT =
  '.pdf,application/pdf,image/*,.csv,.json,.txt,.md,.markdown,.log,.xml,.yaml,.yml,.html,.htm,.css,.scss,.js,.ts,.tsx,.jsx,.py,.java,.c,.cpp,.go,.rs,.sql,.sh,.rtf,text/*';

const TEXT_EXTENSIONS = new Set([
  'txt',
  'md',
  'markdown',
  'log',
  'xml',
  'yaml',
  'yml',
  'html',
  'htm',
  'css',
  'scss',
  'js',
  'mjs',
  'cjs',
  'ts',
  'tsx',
  'jsx',
  'py',
  'java',
  'c',
  'cpp',
  'h',
  'hpp',
  'go',
  'rs',
  'rb',
  'php',
  'sql',
  'sh',
  'bash',
  'zsh',
  'bat',
  'ps1',
  'ini',
  'toml',
  'env',
  'conf',
  'cfg',
  'rtf',
  'tex',
  'tsv',
]);

function readAsDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(new Error('Could not read the selected file.'));
    reader.readAsDataURL(file);
  });
}

function readAsText(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(new Error('Could not read the file as text.'));
    reader.readAsText(file);
  });
}

async function readMagicHeader(file: File): Promise<string> {
  const slice = file.slice(0, 8);
  const buffer = await slice.arrayBuffer();
  return new TextDecoder('ascii', { fatal: false }).decode(buffer);
}

async function convertImageToPngBase64(file: File): Promise<{
  mimeType: 'image/png';
  base64: string;
  previewUrl: string;
}> {
  const dataUrl = await readAsDataUrl(file);
  const img = new Image();
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error('Could not decode pasted or uploaded image.'));
    img.src = dataUrl;
  });

  const canvas = document.createElement('canvas');
  canvas.width = img.naturalWidth || img.width || 1;
  canvas.height = img.naturalHeight || img.height || 1;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not prepare image canvas.');
  }
  ctx.drawImage(img, 0, 0);
  const pngDataUrl = canvas.toDataURL('image/png');
  return {
    mimeType: 'image/png',
    base64: pngDataUrl.split(',')[1] || '',
    previewUrl: pngDataUrl,
  };
}

export function extractFilesFromClipboard(clipboardData: DataTransfer | null): File[] {
  if (!clipboardData) return [];

  const collected: File[] = [];
  const seen = new Set<string>();

  const pushUnique = (file: File | null) => {
    if (!file) return;
    const key = `${file.name}:${file.size}:${file.type}`;
    if (!seen.has(key)) {
      seen.add(key);
      collected.push(file);
    }
  };

  if (clipboardData.files && clipboardData.files.length > 0) {
    for (let i = 0; i < clipboardData.files.length; i += 1) {
      pushUnique(clipboardData.files.item(i));
    }
  }

  if (clipboardData.items && clipboardData.items.length > 0) {
    for (let i = 0; i < clipboardData.items.length; i += 1) {
      const item = clipboardData.items[i];
      if (item.kind === 'file') {
        pushUnique(item.getAsFile());
      }
    }
  }

  return collected;
}

export async function readAttachedFile(file: File): Promise<AttachedFile> {
  const name = (file.name || '').trim();
  const lower = name.toLowerCase();
  const ext = lower.includes('.') ? lower.split('.').pop() || '' : '';
  const mime = (file.type || '').toLowerCase();

  // 1. Images (PNG, JPEG, WebP directly; other raster images auto-converted to PNG)
  if (mime.startsWith('image/') && mime !== 'image/svg+xml') {
    if (file.size > 4_000_000) {
      throw new Error('Image size exceeds the 4 MB limit.');
    }
    const fallbackName = name || `pasted-image-${Date.now()}.png`;
    if (mime === 'image/png' || mime === 'image/jpeg' || mime === 'image/webp') {
      const dataUrl = await readAsDataUrl(file);
      return {
        kind: 'image',
        name: fallbackName,
        mimeType: mime,
        base64: dataUrl.split(',')[1] || '',
        previewUrl: dataUrl,
        sizeBytes: file.size,
      };
    }
    const converted = await convertImageToPngBase64(file);
    return {
      kind: 'image',
      name: fallbackName,
      mimeType: converted.mimeType,
      base64: converted.base64,
      previewUrl: converted.previewUrl,
      sizeBytes: file.size,
    };
  }

  // 2. PDF detection by MIME, extension, or %PDF- header
  const header = await readMagicHeader(file);
  const isPdf =
    mime === 'application/pdf' ||
    mime === 'application/x-pdf' ||
    ext === 'pdf' ||
    header.startsWith('%PDF-');

  if (isPdf) {
    if (file.size > 12_000_000) {
      throw new Error('PDF file exceeds the 12 MB limit.');
    }
    const dataUrl = await readAsDataUrl(file);
    const base64 = dataUrl.split(',')[1] || '';
    if (!base64) {
      throw new Error('The selected PDF file appears to be empty.');
    }
    return {
      kind: 'pdf',
      name: name || `document-${Date.now()}.pdf`,
      mimeType: 'application/pdf',
      base64,
      sizeBytes: file.size,
    };
  }

  // 3. Structured Datasets (CSV / JSON)
  if (ext === 'csv' || ext === 'json' || mime === 'text/csv' || mime === 'application/json') {
    if (file.size > 1_500_000) {
      throw new Error('Dataset file exceeds the 1.5 MB limit.');
    }
    const textContent = await readAsText(file);
    if (!textContent.trim()) {
      throw new Error('The selected dataset file is empty.');
    }
    return {
      kind: 'dataset',
      name: name || `dataset-${Date.now()}.${ext === 'json' ? 'json' : 'csv'}`,
      mimeType: mime || (ext === 'json' ? 'application/json' : 'text/csv'),
      format: ext === 'json' || mime === 'application/json' ? 'json' : 'csv',
      textContent,
      sizeBytes: file.size,
    };
  }

  // 4. Plain Text, Markdown, Code, Logs, SVG source, or any readable UTF-8 file
  if (file.size > 1_500_000) {
    throw new Error('Text or document file exceeds the 1.5 MB limit.');
  }

  const isKnownText =
    mime.startsWith('text/') ||
    mime === 'application/xml' ||
    mime === 'application/javascript' ||
    mime === 'application/typescript' ||
    mime === 'image/svg+xml' ||
    TEXT_EXTENSIONS.has(ext);

  const rawText = await readAsText(file);
  const hasBinaryNullBytes = /\u0000/.test(rawText.slice(0, 4096));

  if (hasBinaryNullBytes && !isKnownText) {
    throw new Error(
      `Unsupported binary file "${name || 'file'}". Upload a PDF, image (PNG/JPEG/WebP), CSV/JSON, or readable text/code file, or copy-paste its text directly.`,
    );
  }

  if (!rawText.trim()) {
    throw new Error('The selected file appears to be empty.');
  }

  return {
    kind: 'document',
    name: name || `document-${Date.now()}.txt`,
    mimeType: mime || 'text/plain',
    textContent: rawText,
    sizeBytes: file.size,
  };
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
