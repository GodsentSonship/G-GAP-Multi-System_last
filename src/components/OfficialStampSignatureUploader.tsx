import React, { useRef, useState } from 'react';
import { FileSignature, ShieldCheck, Stamp, Trash2, Upload } from 'lucide-react';

async function fileToNormalizedPngDataUrl(file: File, maxDim = 700): Promise<string> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not read the selected image file.'));
      el.src = objectUrl;
    });
    const natW = img.naturalWidth || 400;
    const natH = img.naturalHeight || 400;
    const scale = Math.min(1, maxDim / Math.max(natW, natH));
    const cw = Math.max(1, Math.round(natW * scale));
    const ch = Math.max(1, Math.round(natH * scale));
    const canvas = document.createElement('canvas');
    canvas.width = cw;
    canvas.height = ch;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Image processing is not supported in this browser.');
    ctx.clearRect(0, 0, cw, ch);
    ctx.drawImage(img, 0, 0, cw, ch);
    return canvas.toDataURL('image/png');
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

function AssetSlot({
  label,
  hint,
  value,
  disabled,
  icon,
  previewClass,
  onChange,
  onError,
}: {
  label: string;
  hint: string;
  value: string;
  disabled: boolean;
  icon: React.ReactNode;
  previewClass: string;
  onChange: (next: string) => void;
  onError: (msg: string) => void;
}) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!/^image\/(png|jpeg|jpg|webp|svg\+xml)$/i.test(file.type)) {
      onError('Please upload a PNG, JPG, WebP, or SVG image.');
      e.target.value = '';
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      onError('Image file must be 10MB or smaller.');
      e.target.value = '';
      return;
    }
    setBusy(true);
    try {
      const png = await fileToNormalizedPngDataUrl(file, 720);
      onChange(png);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to process image.');
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  }

  return (
    <div className="rounded-lg border border-border bg-card p-3.5 space-y-3">
      <div className="flex items-start gap-3">
        <div
          className={`shrink-0 rounded-lg border border-dashed border-border bg-white p-2 flex items-center justify-center overflow-hidden ${previewClass}`}
        >
          {value ? (
            <img src={value} alt={label} className="size-full object-contain" />
          ) : (
            <div className="text-muted-foreground/45">{icon}</div>
          )}
        </div>
        <div className="min-w-0 flex-1 space-y-1">
          <p className="text-sm font-semibold text-foreground">{label}</p>
          <p className="text-xs text-muted-foreground leading-relaxed">{hint}</p>
        </div>
      </div>

      <input
        ref={inputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/svg+xml"
        disabled={disabled || busy}
        onChange={(e) => void handleFile(e)}
        className="hidden"
      />
      {!disabled && (
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => inputRef.current?.click()}
            className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border bg-background px-3 text-xs font-semibold text-foreground hover:bg-secondary cursor-pointer disabled:opacity-60"
          >
            <Upload className="size-3.5" />
            {busy ? 'Processing…' : value ? `Replace` : `Upload`}
          </button>
          {value && (
            <button
              type="button"
              onClick={() => onChange('')}
              className="inline-flex h-8 items-center gap-1 rounded-md px-2 text-xs font-medium text-destructive hover:bg-destructive/10 cursor-pointer"
            >
              <Trash2 className="size-3.5" />
              Remove
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export function OfficialSignatureStampSection({
  signatureUrl,
  stampUrl,
  signatoryName,
  signatoryTitle,
  canEdit,
  onChange,
  onError,
  scopeLabel = 'this business',
}: {
  signatureUrl: string;
  stampUrl: string;
  signatoryName: string;
  signatoryTitle: string;
  canEdit: boolean;
  onChange: (patch: {
    signatureUrl?: string;
    stampUrl?: string;
    signatoryName?: string;
    signatoryTitle?: string;
  }) => void;
  onError: (msg: string) => void;
  scopeLabel?: string;
}) {
  return (
    <div className="rounded-xl border border-primary/25 bg-primary/[0.03] p-4 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold text-foreground flex items-center gap-1.5">
            <ShieldCheck className="size-4 text-primary" />
            CEO Signature &amp; Official Company Stamp
          </h3>
          <p className="text-xs text-muted-foreground mt-0.5 leading-relaxed">
            Automatically printed on all invoices, quotations, payment receipts, offer letters,
            appointment letters, and admission letters for {scopeLabel}. Transparent PNG images work best.
          </p>
        </div>
        {!canEdit && (
          <span className="inline-flex items-center rounded-md border border-amber-300 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200">
            CEO Only
          </span>
        )}
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        <AssetSlot
          label="CEO Signature"
          hint="Signed on transparent or white background. Appears above the Authorized Signatory line."
          value={signatureUrl}
          disabled={!canEdit}
          icon={<FileSignature className="size-8" />}
          previewClass="w-28 h-16"
          onChange={(next) => onChange({ signatureUrl: next })}
          onError={onError}
        />
        <AssetSlot
          label="Company Stamp / Seal"
          hint="Official round or rectangular rubber stamp. Appears beside the signature on official PDFs."
          value={stampUrl}
          disabled={!canEdit}
          icon={<Stamp className="size-8" />}
          previewClass="w-20 h-20"
          onChange={(next) => onChange({ stampUrl: next })}
          onError={onError}
        />
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block space-y-1 text-xs">
          <span className="font-semibold text-foreground">Signatory Name</span>
          <input
            disabled={!canEdit}
            value={signatoryName}
            placeholder="e.g. Kwame Mensah"
            onChange={(e) => onChange({ signatoryName: e.target.value })}
            className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm disabled:opacity-60"
          />
        </label>
        <label className="block space-y-1 text-xs">
          <span className="font-semibold text-foreground">Signatory Title</span>
          <input
            disabled={!canEdit}
            value={signatoryTitle}
            placeholder="e.g. Chief Executive Officer"
            onChange={(e) => onChange({ signatoryTitle: e.target.value })}
            className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm disabled:opacity-60"
          />
        </label>
      </div>
    </div>
  );
}
