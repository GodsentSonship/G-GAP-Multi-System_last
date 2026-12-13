import React, { useMemo, useRef, useState } from 'react';
import { Building2, Camera, Check, FileText, GitBranch, Printer, Trash2, Upload } from 'lucide-react';
import {
  GHANA_REGIONS,
  getDistrictsForRegion,
  isGhanaianNationality,
} from '../lib/ghanaLocations';
import type { Business, FormQuestionItem, FormQuestionSection } from '../types/ggap';

// ============================================================================
// SAFE RICH-TEXT RENDERER (Allowlist DOMParser -> React nodes, zero raw HTML)
// ============================================================================

const SAFE_COLOR_RE = /^(#[0-9a-f]{3,6}|rgb\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*\)|[a-z]{3,20})$/i;

function extractSafeStyle(el: HTMLElement): React.CSSProperties | undefined {
  const style: React.CSSProperties = {};
  const color = el.style?.color || el.getAttribute('color') || '';
  if (color && SAFE_COLOR_RE.test(color.trim())) {
    style.color = color.trim();
  }
  const fontFamily = el.style?.fontFamily || el.getAttribute('face') || '';
  if (fontFamily) {
    if (/serif/i.test(fontFamily) && !/sans/i.test(fontFamily)) {
      style.fontFamily = 'Lora, Georgia, serif';
    } else if (/mono/i.test(fontFamily)) {
      style.fontFamily = 'JetBrains Mono, monospace';
    }
  }
  const sizeAttr = el.getAttribute('size');
  if (sizeAttr === '2') style.fontSize = '0.8125rem';
  else if (sizeAttr === '3') style.fontSize = '0.9375rem';
  else if (sizeAttr === '4') style.fontSize = '1.125rem';
  else if (sizeAttr === '5' || sizeAttr === '6') style.fontSize = '1.3125rem';

  const fw = el.style?.fontWeight;
  if (fw === 'bold' || fw === '600' || fw === '700') style.fontWeight = 700;
  if (el.style?.fontStyle === 'italic') style.fontStyle = 'italic';
  if (el.style?.textDecoration?.includes('underline')) style.textDecoration = 'underline';

  return Object.keys(style).length > 0 ? style : undefined;
}

function domNodeToReact(node: ChildNode, key: string): React.ReactNode {
  if (node.nodeType === Node.TEXT_NODE) {
    return node.textContent;
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return null;
  const el = node as HTMLElement;
  const tag = el.tagName.toLowerCase();
  if (
    [
      'script',
      'iframe',
      'object',
      'embed',
      'style',
      'link',
      'meta',
      'svg',
      'math',
      'form',
      'textarea',
      'template',
      'title',
      'noscript',
      'xmp',
      'base',
    ].includes(tag)
  ) {
    return null;
  }
  const children = Array.from(el.childNodes).map((child, i) => domNodeToReact(child, `${key}-${i}`));
  const style = extractSafeStyle(el);

  switch (tag) {
    case 'br':
      return <br key={key} />;
    case 'b':
    case 'strong':
      return (
        <strong key={key} style={style} className="font-semibold text-foreground">
          {children}
        </strong>
      );
    case 'i':
    case 'em':
      return (
        <em key={key} style={style}>
          {children}
        </em>
      );
    case 'u':
      return (
        <u key={key} style={style}>
          {children}
        </u>
      );
    case 'ul':
      return (
        <ul key={key} className="list-disc pl-5 space-y-1.5 my-2 marker:text-[#111815]">
          {children}
        </ul>
      );
    case 'ol':
      return (
        <ol key={key} className="list-decimal pl-5 space-y-1.5 my-2">
          {children}
        </ol>
      );
    case 'li':
      return (
        <li key={key} style={style} className="leading-[1.6]">
          {children}
        </li>
      );
    case 'h1':
    case 'h2':
      return (
        <h3 key={key} style={style} className="text-[16px] font-bold text-[#111815] mt-4 mb-1.5">
          {children}
        </h3>
      );
    case 'h3':
    case 'h4':
      return (
        <h4 key={key} style={style} className="text-[15px] font-bold text-[#111815] mt-3.5 mb-1">
          {children}
        </h4>
      );
    case 'p':
    case 'div':
      return (
        <p key={key} style={style} className="my-2 leading-[1.6]">
          {children}
        </p>
      );
    case 'span':
    case 'font':
      return (
        <span key={key} style={style}>
          {children}
        </span>
      );
    default:
      return <React.Fragment key={key}>{children}</React.Fragment>;
  }
}

export function SafeRichTextBlock({
  content,
  className = 'text-[15px] text-[#1a1f1c] leading-[1.6]',
}: {
  content: string;
  className?: string;
}) {
  const nodes = useMemo(() => {
    const trimmed = (content || '').trim();
    if (!trimmed) return null;
    if (!trimmed.includes('<')) {
      const lines = trimmed.split('\n');
      const out: React.ReactNode[] = [];
      let bulletBuf: string[] = [];
      const flushBullets = (keyPrefix: number) => {
        if (bulletBuf.length === 0) return;
        out.push(
          <ul key={`ul-${keyPrefix}`} className="list-disc pl-5 space-y-1.5 my-2 marker:text-[#111815]">
            {bulletBuf.map((b, bi) => (
              <li key={bi} className="leading-[1.6]">
                {b}
              </li>
            ))}
          </ul>
        );
        bulletBuf = [];
      };
      lines.forEach((rawLine, idx) => {
        const line = rawLine.trim();
        const bulletMatch = /^[•\-*]\s+(.+)$/.exec(line);
        if (bulletMatch) {
          bulletBuf.push(bulletMatch[1]);
        } else {
          flushBullets(idx);
          if (!line) {
            out.push(<div key={`sp-${idx}`} className="h-2" />);
          } else {
            out.push(
              <p key={`p-${idx}`} className="my-1.5 leading-[1.6]">
                {rawLine}
              </p>
            );
          }
        }
      });
      flushBullets(lines.length);
      return out;
    }
    if (typeof DOMParser === 'undefined') {
      return trimmed.replace(/<[^>]+>/g, '');
    }
    const parser = new DOMParser();
    const doc = parser.parseFromString(trimmed, 'text/html');
    return Array.from(doc.body.childNodes).map((n, i) => domNodeToReact(n, `rt-${i}`));
  }, [content]);

  if (!nodes) return null;
  return <div className={className}>{nodes}</div>;
}

// ============================================================================
// PASSPORT-SIZED PHOTO UPLOADER (Resizes cleanly to 360x450 JPEG)
// ============================================================================

async function compressPassportImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read photo file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Unsupported image format. Please upload JPG, PNG or WebP.'));
      img.onload = () => {
        const maxW = 420;
        const maxH = 540;
        let { width, height } = img;
        const scale = Math.min(maxW / width, maxH / height, 1);
        width = Math.max(1, Math.round(width * scale));
        height = Math.max(1, Math.round(height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Could not process image.'));
          return;
        }
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', 0.85));
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

export function PassportPhotoUploader({
  value,
  onChange,
  required = true,
  onError,
}: {
  value: string;
  onChange: (dataUrl: string) => void;
  required?: boolean;
  onError?: (msg: string) => void;
}) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [processing, setProcessing] = useState(false);

  async function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!/^image\/(jpeg|jpg|png|webp)$/i.test(file.type)) {
      onError?.('Please select a JPG, PNG, or WebP passport photo.');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      onError?.('Photo file is too large (max 10MB before auto-resize).');
      return;
    }
    setProcessing(true);
    try {
      const dataUrl = await compressPassportImage(file);
      onChange(dataUrl);
    } catch (err) {
      onError?.(err instanceof Error ? err.message : 'Failed to process photo.');
    } finally {
      setProcessing(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  }

  return (
    <div className="rounded-md border border-border bg-muted/25 p-4 flex flex-col sm:flex-row items-start sm:items-center gap-4">
      {/* 35x45mm passport ratio frame */}
      <div className="relative h-32 w-26 shrink-0 overflow-hidden rounded-sm border-2 border-dashed border-border bg-card flex flex-col items-center justify-center text-center">
        {value ? (
          <img
            src={value}
            alt="Applicant passport preview"
            className="size-full object-cover object-top"
          />
        ) : (
          <div className="p-2 space-y-1 text-muted-foreground">
            <Camera className="size-6 mx-auto opacity-60" />
            <p className="text-[10px] font-medium leading-tight">Passport Photo</p>
            <p className="text-[9px] opacity-75">35 × 45 mm</p>
          </div>
        )}
      </div>

      <div className="space-y-2 min-w-0 flex-1">
        <div>
          <p className="text-sm font-semibold text-foreground">
            Passport-sized photograph {required ? <span className="text-destructive">*</span> : null}
          </p>
          <p className="text-xs text-muted-foreground mt-0.5 leading-relaxed">
            Upload a recent clear head-and-shoulders photo on a plain background (JPG, PNG, or WebP).
            Large phone photos are automatically resized.
          </p>
        </div>

        <input
          ref={inputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          onChange={(e) => void handleFile(e)}
          className="hidden"
        />

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={processing}
            onClick={() => inputRef.current?.click()}
            className="inline-flex h-9 items-center gap-1.5 rounded-sm border border-border bg-card px-3.5 text-xs font-semibold text-foreground hover:bg-secondary cursor-pointer disabled:opacity-60"
          >
            <Upload className="size-3.5" />
            {processing ? 'Processing photo…' : value ? 'Change photo' : 'Upload passport photo'}
          </button>
          {value && (
            <button
              type="button"
              onClick={() => onChange('')}
              className="inline-flex h-9 items-center gap-1 rounded-sm px-2.5 text-xs font-medium text-destructive hover:bg-destructive/10 cursor-pointer"
            >
              <Trash2 className="size-3.5" />
              Remove
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// STANDALONE APPLICATION FORM SHEET PRIMITIVES (Matches G'GAP Public Form UI)
// ============================================================================

export const SHEET_INPUT_CLASS =
  'h-11 w-full rounded-lg border border-[#cfd8d2] bg-white px-3.5 text-[15px] text-[#111815] placeholder:text-[#8b9690] focus:outline-none focus:border-[#0b5d36] focus:ring-2 focus:ring-[#0b5d36]/15 transition-colors';

export const SHEET_TEXTAREA_CLASS =
  'w-full rounded-lg border border-[#cfd8d2] bg-white p-3.5 text-[15px] text-[#111815] placeholder:text-[#8b9690] focus:outline-none focus:border-[#0b5d36] focus:ring-2 focus:ring-[#0b5d36]/15 transition-colors';

export function PublicFormSheetLayout({
  children,
  footer,
}: {
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  return (
    <div className="min-h-screen bg-[#f2f6f3] text-[#111815] py-5 sm:py-9 px-3.5 sm:px-6">
      <div className="mx-auto max-w-[660px] space-y-4">
        {children}
        {footer && <div className="pt-2 pb-6 text-center">{footer}</div>}
      </div>
    </div>
  );
}

export function PublicFormHeroCard({
  business,
  logoUrl,
  formKindLabel,
  title,
  chips,
  children,
}: {
  business?: Business;
  logoUrl?: string;
  formKindLabel: string;
  title: string;
  chips: Array<{ icon: React.ReactNode; label: string }>;
  children?: React.ReactNode;
}) {
  const bizName = (business?.name || "G'GAP BUSINESS ENTERPRISE").toUpperCase();
  const isPrinting = business?.industry === 'printing_press' || /print/i.test(bizName);
  const resolvedLogo = logoUrl || business?.logoUrl;

  return (
    <article className="rounded-2xl border border-[#dce4df] bg-white shadow-[0_1px_3px_rgba(11,93,54,0.06)] overflow-hidden">
      {/* Deep emerald top accent strip */}
      <div className="h-2.5 w-full bg-[#0b5d36]" />

      {/* Header block */}
      <div className="p-6 sm:p-8 space-y-4">
        {/* Rounded-square logo tile */}
        <div className="size-20 rounded-2xl border border-[#dce4df] bg-white p-2 flex items-center justify-center shadow-[0_1px_2px_rgba(0,0,0,0.04)] overflow-hidden">
          {resolvedLogo ? (
            <img
              src={resolvedLogo}
              alt={`${business?.name || "G'GAP"} logo`}
              className="size-full object-contain rounded-xl"
            />
          ) : (
            <div className="size-full rounded-full bg-gradient-to-br from-[#c81d6f] to-[#7c185c] flex flex-col items-center justify-center text-white p-1.5">
              {isPrinting ? (
                <Printer className="size-7 stroke-[2]" />
              ) : (
                <Building2 className="size-7 stroke-[2]" />
              )}
              <span className="text-[7px] font-extrabold tracking-tight leading-none mt-0.5">
                G&apos;GAP
              </span>
            </div>
          )}
        </div>

        {/* Tracked green eyebrow + bold title */}
        <div className="space-y-1.5">
          <p className="text-[12px] sm:text-[13px] font-bold uppercase tracking-[0.14em] text-[#0b5d36] leading-snug">
            {bizName} &middot; {formKindLabel}
          </p>
          <h1 className="text-[28px] sm:text-[32px] font-bold text-[#111815] tracking-tight leading-[1.18]">
            {title}
          </h1>
        </div>

        {/* Metadata chips */}
        {chips.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 pt-0.5">
            {chips.map((chip, idx) => (
              <span
                key={idx}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#d6ded9] bg-[#f4f7f5] px-3.5 py-1.5 text-[13px] font-medium text-[#36413b]"
              >
                <span className="text-[#4a5750] flex items-center">{chip.icon}</span>
                {chip.label}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Vacancy / programme description body */}
      {children && (
        <div className="border-t border-[#e5ebe7] px-6 py-6 sm:px-8 sm:py-7 space-y-4 text-[15px] text-[#1a1f1c] leading-[1.6]">
          {children}
        </div>
      )}
    </article>
  );
}

export function PublicFormRequiredNotice() {
  return (
    <div className="rounded-xl border border-[#b9d4c4] bg-[#eaf2ec] px-5 py-4 text-[14.5px] leading-[1.55] text-[#1d2b22]">
      Answer every question marked{' '}
      <span className="font-bold text-[#dc2626]">*</span>; questions you may skip are
      marked &ldquo;optional&rdquo;. Where a question does not apply to you, write
      &ldquo;None&rdquo;.
    </div>
  );
}

export function PublicFormSectionCard({
  number,
  title,
  note,
  children,
}: {
  number: number;
  title: string;
  note?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-2xl border border-[#dce4df] bg-white p-5 sm:p-7 shadow-[0_1px_3px_rgba(11,93,54,0.05)] space-y-5">
      <div className="flex items-center gap-3">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-[#0b5d36] text-sm font-bold text-white tabular-nums">
          {number}
        </span>
        <div className="min-w-0">
          <h2 className="text-[18px] font-bold text-[#111815] leading-snug">{title}</h2>
          {note && <p className="mt-0.5 text-xs text-[#5d6b63]">{note}</p>}
        </div>
      </div>
      <div className="space-y-4">{children}</div>
    </section>
  );
}

export function parseMultiSelectAnswer(raw: string | undefined): string[] {
  if (!raw) return [];
  return raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

export function withGhanaLocationQuestions(
  sections: FormQuestionSection[]
): FormQuestionSection[] {
  if (!sections || sections.length === 0) return sections;
  const hasRegionQuestion = sections.some((sec) =>
    sec.questions.some((q) => q.answerType === 'ghana_region')
  );
  if (hasRegionQuestion) return sections;

  let inserted = false;
  return sections.map((sec) => {
    if (inserted) return sec;
    const natIdx = sec.questions.findIndex((q) => /\bnationality\b/i.test(q.prompt));
    if (natIdx === -1) return sec;
    inserted = true;
    const nextQuestions = [...sec.questions];
    nextQuestions.splice(
      natIdx + 1,
      0,
      {
        id: `${sec.questions[natIdx].id}-gh-region`,
        prompt: 'Region',
        answerType: 'ghana_region',
        required: true,
        ghanaianOnly: true,
      },
      {
        id: `${sec.questions[natIdx].id}-gh-district`,
        prompt: 'District',
        answerType: 'ghana_district',
        required: true,
        ghanaianOnly: true,
      }
    );
    return { ...sec, questions: nextQuestions };
  });
}

export function evaluateVisibleQuestions(
  rawSections: FormQuestionSection[],
  answers: Record<string, string>
): {
  resolvedSections: FormQuestionSection[];
  skippedQuestionIds: Set<string>;
  visibleSections: FormQuestionSection[];
  triggeredSkips: Record<string, number>;
  missingRequired: { section: string; question: FormQuestionItem }[];
  regionByDistrictId: Record<string, string>;
  districtIdsByRegionId: Record<string, string[]>;
} {
  const sections = withGhanaLocationQuestions(rawSections || []);
  const flat: { secIdx: number; section: FormQuestionSection; question: FormQuestionItem; flatIdx: number }[] = [];
  const questionFlatIdx = new Map<string, number>();

  sections.forEach((sec, secIdx) => {
    sec.questions.forEach((q) => {
      const flatIdx = flat.length;
      questionFlatIdx.set(q.id, flatIdx);
      flat.push({ secIdx, section: sec, question: q, flatIdx });
    });
  });

  // Track nearest preceding Nationality & Ghana Region questions for dependent filtering
  const nationalityQ = flat.find((f) => /\bnationality\b/i.test(f.question.prompt))?.question;
  const regionByDistrictId: Record<string, string> = {};
  const districtIdsByRegionId: Record<string, string[]> = {};
  let latestRegionQuestionId: string | null = null;
  for (const item of flat) {
    if (item.question.answerType === 'ghana_region') {
      latestRegionQuestionId = item.question.id;
      if (!districtIdsByRegionId[item.question.id]) {
        districtIdsByRegionId[item.question.id] = [];
      }
    } else if (item.question.answerType === 'ghana_district' && latestRegionQuestionId) {
      regionByDistrictId[item.question.id] = latestRegionQuestionId;
      districtIdsByRegionId[latestRegionQuestionId].push(item.question.id);
    }
  }
  const fallbackRegionQ = flat.find((f) => f.question.answerType === 'ghana_region')?.question;
  if (fallbackRegionQ) {
    for (const item of flat) {
      if (item.question.answerType === 'ghana_district' && !regionByDistrictId[item.question.id]) {
        regionByDistrictId[item.question.id] = fallbackRegionQ.id;
        if (!districtIdsByRegionId[fallbackRegionQ.id]) districtIdsByRegionId[fallbackRegionQ.id] = [];
        districtIdsByRegionId[fallbackRegionQ.id].push(item.question.id);
      }
    }
  }

  const skippedQuestionIds = new Set<string>();
  const triggeredSkips: Record<string, number> = {};

  for (let i = 0; i < flat.length; i++) {
    const { question } = flat[i];
    if (skippedQuestionIds.has(question.id)) continue;

    if (
      (question.ghanaianOnly ||
        question.answerType === 'ghana_region' ||
        question.answerType === 'ghana_district') &&
      nationalityQ &&
      !isGhanaianNationality(answers[nationalityQ.id])
    ) {
      skippedQuestionIds.add(question.id);
      continue;
    }

    const rules = question.skipRules || [];
    if (rules.length === 0) continue;

    const rawAns = (answers[question.id] || '').trim();
    if (!rawAns) continue;

    const normAns = rawAns.toLowerCase();
    const selectedParts = parseMultiSelectAnswer(rawAns).map((s) => s.toLowerCase());

    for (const rule of rules) {
      const targetVal = (rule.whenAnswer || '').trim().toLowerCase();
      if (!targetVal || !rule.jumpToTarget) continue;

      const mode = rule.matchType || 'equals';
      let matched = false;
      if (question.answerType === 'multi_select') {
        if (mode === 'not_equals') {
          matched = selectedParts.length > 0 && !selectedParts.includes(targetVal);
        } else {
          matched = selectedParts.includes(targetVal);
        }
      } else if (mode === 'includes') {
        matched = normAns.includes(targetVal);
      } else if (mode === 'not_equals') {
        matched = normAns !== '' && normAns !== targetVal;
      } else {
        matched = normAns === targetVal;
      }

      if (!matched) continue;

      let targetFlatIdx: number | undefined;
      if (rule.jumpToTarget === 'end') {
        targetFlatIdx = flat.length;
      } else if (rule.jumpToTarget.startsWith('sec:')) {
        const secId = rule.jumpToTarget.slice(4);
        const targetSecIdx = sections.findIndex((s) => s.id === secId);
        const firstInSec = flat.find((f) => f.section.id === secId && f.flatIdx > i);
        if (firstInSec) {
          targetFlatIdx = firstInSec.flatIdx;
        } else if (targetSecIdx !== -1) {
          const nextAfterSec = flat.find((f) => f.secIdx > targetSecIdx && f.flatIdx > i);
          targetFlatIdx = nextAfterSec ? nextAfterSec.flatIdx : flat.length;
        }
      } else if (rule.jumpToTarget.startsWith('q:')) {
        const qId = rule.jumpToTarget.slice(2);
        const foundIdx = questionFlatIdx.get(qId);
        if (foundIdx !== undefined && foundIdx > i) {
          targetFlatIdx = foundIdx;
        }
      }

      if (targetFlatIdx !== undefined && targetFlatIdx > i + 1) {
        let count = 0;
        for (let j = i + 1; j < targetFlatIdx; j++) {
          if (!skippedQuestionIds.has(flat[j].question.id)) {
            skippedQuestionIds.add(flat[j].question.id);
            count += 1;
          }
        }
        if (count > 0) {
          triggeredSkips[question.id] = count;
        }
      }
      break;
    }
  }

  const visibleSections = sections
    .map((sec) => ({
      ...sec,
      questions: sec.questions.filter((q) => !skippedQuestionIds.has(q.id)),
    }))
    .filter((sec) => sec.questions.length > 0);

  const missingRequired: { section: string; question: FormQuestionItem }[] = [];
  for (const sec of visibleSections) {
    for (const q of sec.questions) {
      if (!q.required) continue;
      const ans = (answers[q.id] || '').trim();
      if (!ans) {
        missingRequired.push({ section: sec.heading, question: q });
      }
    }
  }

  return {
    resolvedSections: sections,
    skippedQuestionIds,
    visibleSections,
    triggeredSkips,
    missingRequired,
    regionByDistrictId,
    districtIdsByRegionId,
  };
}

export function buildVisibleQuestionSnapshot(
  sections: FormQuestionSection[],
  answers: Record<string, string>
): { section: string; prompt: string; answer: string }[] {
  const { visibleSections } = evaluateVisibleQuestions(sections, answers);
  return visibleSections.flatMap((sec) =>
    sec.questions.map((q) => ({
      section: sec.heading,
      prompt: q.prompt,
      answer: (answers[q.id] || '').trim(),
    }))
  );
}

// ============================================================================
// SECTIONED FORM QUESTIONS RENDERER (Public application forms)
// ============================================================================

export function SectionedQuestionsRenderer({
  sections,
  answers,
  onChange,
  startIndex = 1,
}: {
  sections: FormQuestionSection[];
  answers: Record<string, string>;
  onChange: (questionId: string, value: string) => void;
  startIndex?: number;
}) {
  const { visibleSections, triggeredSkips, regionByDistrictId, districtIdsByRegionId } = useMemo(
    () => evaluateVisibleQuestions(sections || [], answers),
    [sections, answers]
  );

  if (!sections || sections.length === 0 || visibleSections.length === 0) return null;

  return (
    <div className="space-y-4">
      {visibleSections.map((sec, sIdx) => (
        <PublicFormSectionCard
          key={sec.id}
          number={startIndex + sIdx}
          title={sec.heading}
          note={sec.note}
        >
          {sec.questions.map((q) => {
            const val = answers[q.id] || '';
            const skippedCount = triggeredSkips[q.id] || 0;
            const isLegacyTextNationality =
              q.answerType === 'text' && /\bnationality\b/i.test(q.prompt);

            return (
              <div key={q.id} className="space-y-1.5 text-[14px]">
                <label className="block space-y-1.5">
                  <span className="font-medium text-[#1a1f1c] block">
                    {q.prompt}
                    {q.required ? (
                      <span className="text-[#dc2626] font-bold ml-1">*</span>
                    ) : (
                      <span className="text-[#64746b] font-normal text-xs ml-1.5">(optional)</span>
                    )}
                  </span>

                  {q.answerType === 'textarea' ? (
                    <textarea
                      rows={3}
                      required={q.required}
                      value={val}
                      onChange={(e) => onChange(q.id, e.target.value)}
                      className={SHEET_TEXTAREA_CLASS}
                    />
                  ) : q.answerType === 'ghana_region' ? (
                    <select
                      required={q.required}
                      value={val}
                      onChange={(e) => {
                        const nextRegion = e.target.value;
                        onChange(q.id, nextRegion);
                        const linkedDistricts = districtIdsByRegionId[q.id] || [];
                        const validForNext = getDistrictsForRegion(nextRegion);
                        for (const dId of linkedDistricts) {
                          const curDist = answers[dId] || '';
                          if (curDist && !validForNext.includes(curDist)) {
                            onChange(dId, '');
                          }
                        }
                      }}
                      className={`${SHEET_INPUT_CLASS} cursor-pointer`}
                    >
                      <option value="">Select your region in Ghana…</option>
                      {GHANA_REGIONS.map((region) => (
                        <option key={region} value={region}>
                          {region} Region
                        </option>
                      ))}
                    </select>
                  ) : q.answerType === 'ghana_district' ? (() => {
                    const regionQId = regionByDistrictId[q.id];
                    const selectedRegion = regionQId ? answers[regionQId] || '' : '';
                    const districts = getDistrictsForRegion(selectedRegion);
                    return (
                      <div className="space-y-1">
                        <select
                          required={q.required}
                          disabled={!selectedRegion || districts.length === 0}
                          value={districts.includes(val) ? val : ''}
                          onChange={(e) => onChange(q.id, e.target.value)}
                          className={`${SHEET_INPUT_CLASS} cursor-pointer disabled:bg-[#f4f7f5] disabled:text-[#64746b] disabled:cursor-not-allowed`}
                        >
                          <option value="">
                            {selectedRegion
                              ? `Select a district in ${selectedRegion} Region (${districts.length})…`
                              : 'Select a region above first…'}
                          </option>
                          {districts.map((dist) => (
                            <option key={dist} value={dist}>
                              {dist}
                            </option>
                          ))}
                        </select>
                        {selectedRegion && (
                          <p className="text-[11px] text-[#0b5d36] font-medium">
                            Showing {districts.length} districts in {selectedRegion} Region.
                          </p>
                        )}
                      </div>
                    );
                  })() : q.answerType === 'select' ? (
                    <select
                      required={q.required}
                      value={val}
                      onChange={(e) => onChange(q.id, e.target.value)}
                      className={`${SHEET_INPUT_CLASS} cursor-pointer`}
                    >
                      <option value="">Select an option…</option>
                      {(q.options || []).map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  ) : q.answerType === 'multi_select' ? (
                    <div className="space-y-2 pt-0.5">
                      <div className="grid gap-2 sm:grid-cols-2">
                        {(q.options || []).map((opt) => {
                          const selectedList = parseMultiSelectAnswer(val);
                          const isChecked = selectedList.includes(opt);
                          return (
                            <label
                              key={opt}
                              className={`flex items-center gap-2.5 rounded-lg border px-3.5 py-2.5 text-[14px] cursor-pointer transition-colors ${
                                isChecked
                                  ? 'border-[#0b5d36] bg-[#eaf2ec] text-[#0b5d36] font-medium'
                                  : 'border-[#cfd8d2] bg-white text-[#111815] hover:border-[#0b5d36]/60'
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={isChecked}
                                onChange={() => {
                                  const next = isChecked
                                    ? selectedList.filter((item) => item !== opt)
                                    : [...selectedList, opt];
                                  onChange(q.id, next.join(', '));
                                }}
                                className="sr-only"
                              />
                              <span
                                className={`flex size-4.5 shrink-0 items-center justify-center rounded border transition-colors ${
                                  isChecked
                                    ? 'border-[#0b5d36] bg-[#0b5d36] text-white'
                                    : 'border-[#9aa69f] bg-white'
                                }`}
                              >
                                {isChecked && <Check className="size-3 stroke-[3]" />}
                              </span>
                              <span className="leading-snug">{opt}</span>
                            </label>
                          );
                        })}
                      </div>
                      <p className="text-[11px] text-[#5d6b63]">
                        You may select more than one answer.
                      </p>
                    </div>
                  ) : q.answerType === 'yes_no' ? (
                    <select
                      required={q.required}
                      value={val}
                      onChange={(e) => onChange(q.id, e.target.value)}
                      className={`${SHEET_INPUT_CLASS} cursor-pointer`}
                    >
                      <option value="">Select Yes or No…</option>
                      <option value="Yes">Yes</option>
                      <option value="No">No</option>
                    </select>
                  ) : q.answerType === 'file' ? (
                    <div className="flex items-center gap-3 rounded-lg border border-[#cfd8d2] bg-white px-3 py-2.5">
                      <FileText className="size-4 text-[#5d6b63] shrink-0" />
                      <input
                        type="file"
                        required={q.required && !val}
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          onChange(q.id, f ? f.name : '');
                        }}
                        className="text-xs text-[#5d6b63] file:mr-3 file:rounded-md file:border file:border-[#cfd8d2] file:bg-[#f4f7f5] file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-[#111815] cursor-pointer"
                      />
                      {val && (
                        <span className="text-xs font-medium text-[#0b5d36] truncate">{val}</span>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      <input
                        type={
                          q.answerType === 'date'
                            ? 'date'
                            : q.answerType === 'number'
                              ? 'number'
                              : q.answerType === 'email'
                                ? 'email'
                                : q.answerType === 'phone'
                                  ? 'tel'
                                  : 'text'
                        }
                        list={isLegacyTextNationality ? `${q.id}-nat-list` : undefined}
                        required={q.required}
                        value={val}
                        onChange={(e) => onChange(q.id, e.target.value)}
                        className={SHEET_INPUT_CLASS}
                      />
                      {isLegacyTextNationality && (
                        <>
                          <datalist id={`${q.id}-nat-list`}>
                            <option value="Ghanaian" />
                            <option value="Nigerian" />
                            <option value="Togolese" />
                            <option value="Ivorian" />
                            <option value="Burkinabé" />
                          </datalist>
                          {!isGhanaianNationality(val) && (
                            <button
                              type="button"
                              onClick={() => onChange(q.id, 'Ghanaian')}
                              className="inline-flex items-center rounded-md border border-[#0b5d36]/30 bg-[#eaf2ec] px-2.5 py-1 text-xs font-medium text-[#0b5d36] hover:bg-[#dcebe1] cursor-pointer"
                            >
                              Select Ghanaian (to choose Region &amp; District)
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  )}
                </label>

                {skippedCount > 0 && (
                  <p className="inline-flex items-center gap-1.5 rounded-md bg-[#eaf2ec] px-2.5 py-1 text-xs font-medium text-[#0b5d36]">
                    <GitBranch className="size-3.5" />
                    Skipped {skippedCount} follow-up question{skippedCount === 1 ? '' : 's'} based on your answer.
                  </p>
                )}
              </div>
            );
          })}
        </PublicFormSectionCard>
      ))}
    </div>
  );
}
