import { useState } from 'react';
import { Download, ExternalLink, Eye, EyeOff, FileText } from 'lucide-react';
import type { GeneratedPdfArtifact } from '../../shared/types';
import { formatFileSize } from '../../utils/fileAttachment';

export function GeneratedPdfCard({ pdf }: { pdf: GeneratedPdfArtifact }) {
  const [previewOpen, setPreviewOpen] = useState(false);

  return (
    <div className="rounded-2xl border border-blue-500/25 bg-blue-500/[0.05] p-4 dark:border-blue-400/25 dark:bg-blue-500/[0.07]">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-rose-500/15 text-rose-600 dark:text-rose-400">
            <FileText className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-slate-950 dark:text-white">
              {pdf.title}
            </p>
            <p className="font-mono text-[11px] text-slate-500 dark:text-zinc-400">
              {pdf.fileName} · {formatFileSize(pdf.sizeBytes)} · Ready
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setPreviewOpen((prev) => !prev)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-white/[0.1] dark:bg-[#13161c] dark:text-zinc-200 dark:hover:bg-white/[0.06]"
          >
            {previewOpen ? (
              <>
                <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Hide Preview</span>
              </>
            ) : (
              <>
                <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Preview</span>
              </>
            )}
          </button>

          <a
            href={pdf.viewUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-white/[0.1] dark:bg-[#13161c] dark:text-zinc-200 dark:hover:bg-white/[0.06]"
          >
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Open</span>
          </a>

          <a
            href={pdf.downloadUrl}
            download={pdf.fileName}
            className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-blue-500"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Download PDF</span>
          </a>
        </div>
      </div>

      {previewOpen && (
        <div className="mt-3 overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-white/[0.08] dark:bg-[#0d1016]">
          <iframe
            src={pdf.viewUrl}
            title={`PDF preview: ${pdf.title}`}
            className="h-[420px] w-full"
          />
        </div>
      )}
    </div>
  );
}
