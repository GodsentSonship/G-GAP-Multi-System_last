import type { jsPDF } from 'jspdf';

export interface PreparedPdfImage {
  dataUrl: string;
  watermarkDataUrl: string;
  width: number;
  height: number;
  aspect: number; // width / height
}

async function loadImageEl(src: string): Promise<HTMLImageElement | null> {
  if (typeof window === 'undefined' || typeof Image === 'undefined') return null;
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    let done = false;
    const finish = (res: HTMLImageElement | null) => {
      if (done) return;
      done = true;
      resolve(res);
    };
    const timer = window.setTimeout(() => finish(null), 3500);
    img.onload = () => {
      window.clearTimeout(timer);
      finish(img);
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      finish(null);
    };
    img.src = src;
  });
}

/**
 * Converts a data URL or image URL into a universally PDF-safe PNG with optional
 * faded watermark variant, preserving exact aspect ratio.
 */
export async function preparePdfImageAsset(
  url?: string,
  opts?: { maxDim?: number; watermarkAlpha?: number }
): Promise<PreparedPdfImage | null> {
  const clean = (url || '').trim();
  if (!clean) return null;

  let resolvedSrc = clean;
  if (!/^data:image\//i.test(clean)) {
    try {
      const resp = await fetch(clean);
      if (resp.ok) {
        const blob = await resp.blob();
        resolvedSrc = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || ''));
          reader.onerror = () => reject(new Error('read failed'));
          reader.readAsDataURL(blob);
        });
      }
    } catch {
      // Fall through to direct Image load
    }
  }

  const img = await loadImageEl(resolvedSrc);
  if (!img || !img.naturalWidth || !img.naturalHeight) return null;

  const maxDim = opts?.maxDim ?? 640;
  const scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight));
  const cw = Math.max(1, Math.round(img.naturalWidth * scale));
  const ch = Math.max(1, Math.round(img.naturalHeight * scale));

  try {
    const canvas = document.createElement('canvas');
    canvas.width = cw;
    canvas.height = ch;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.clearRect(0, 0, cw, ch);
    ctx.drawImage(img, 0, 0, cw, ch);
    const dataUrl = canvas.toDataURL('image/png');

    const wmCanvas = document.createElement('canvas');
    wmCanvas.width = cw;
    wmCanvas.height = ch;
    const wCtx = wmCanvas.getContext('2d');
    if (!wCtx) return null;
    wCtx.clearRect(0, 0, cw, ch);
    wCtx.globalAlpha = opts?.watermarkAlpha ?? 0.07;
    wCtx.drawImage(img, 0, 0, cw, ch);
    const watermarkDataUrl = wmCanvas.toDataURL('image/png');

    return {
      dataUrl,
      watermarkDataUrl,
      width: img.naturalWidth,
      height: img.naturalHeight,
      aspect: img.naturalWidth / img.naturalHeight,
    };
  } catch {
    return null;
  }
}

/**
 * Draws the uploaded CEO signature and company stamp cleanly around an authorization block.
 */
export function drawSignatureAndStampOnPdf(
  doc: jsPDF,
  opts: {
    signature: PreparedPdfImage | null;
    stamp: PreparedPdfImage | null;
    lineCenterX: number;
    lineY: number;
    lineWidth?: number;
    sigMaxW?: number;
    sigMaxH?: number;
    stampMaxSize?: number;
  }
) {
  const {
    signature,
    stamp,
    lineCenterX,
    lineY,
    lineWidth = 52,
    sigMaxW = 40,
    sigMaxH = 15,
    stampMaxSize = 25,
  } = opts;

  if (stamp) {
    let sw = stampMaxSize;
    let sh = sw / stamp.aspect;
    if (sh > stampMaxSize) {
      sh = stampMaxSize;
      sw = sh * stamp.aspect;
    }
    try {
      doc.addImage(
        stamp.dataUrl,
        'PNG',
        lineCenterX + lineWidth * 0.14 - sw * 0.25,
        lineY - sh * 0.72,
        sw,
        sh,
        undefined,
        'FAST'
      );
    } catch {
      // Skip safely
    }
  }

  if (signature) {
    let w = sigMaxW;
    let h = w / signature.aspect;
    if (h > sigMaxH) {
      h = sigMaxH;
      w = h * signature.aspect;
    }
    try {
      doc.addImage(
        signature.dataUrl,
        'PNG',
        lineCenterX - w / 2,
        lineY - h - 1.2,
        w,
        h,
        undefined,
        'FAST'
      );
    } catch {
      // Skip safely
    }
  }
}
