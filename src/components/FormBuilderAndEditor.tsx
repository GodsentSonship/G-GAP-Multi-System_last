import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Bold,
  GitBranch,
  Italic,
  List,
  ListOrdered,
  Plus,
  Redo2,
  RemoveFormatting,
  RotateCcw,
  Save,
  Trash2,
  Underline,
  Undo2,
} from 'lucide-react';
import type {
  ApplicationFormConfig,
  FormAnswerType,
  FormQuestionItem,
  FormQuestionSection,
  FormSkipRule,
} from '../types/ggap';
import { GHANA_REGIONS } from '../lib/ghanaLocations';
import { ConfirmDialog } from './UiPrimitives';

const ANSWER_TYPE_OPTIONS: { value: FormAnswerType; label: string }[] = [
  { value: 'text', label: 'Short text' },
  { value: 'textarea', label: 'Long answer' },
  { value: 'date', label: 'Date' },
  { value: 'number', label: 'Number' },
  { value: 'yes_no', label: 'Yes / No' },
  { value: 'select', label: 'Dropdown (single choice)' },
  { value: 'multi_select', label: 'Multiple choice (choose many)' },
  { value: 'ghana_region', label: 'Ghana Region (16 regions)' },
  { value: 'ghana_district', label: 'Ghana District (filtered by Region)' },
  { value: 'email', label: 'Email' },
  { value: 'phone', label: 'Phone' },
  { value: 'file', label: 'File upload' },
];

const SAFE_RICHTEXT_TAGS = new Set([
  'b',
  'strong',
  'i',
  'em',
  'u',
  'ul',
  'ol',
  'li',
  'p',
  'div',
  'br',
  'span',
  'font',
  'h1',
  'h2',
  'h3',
  'h4',
  'blockquote',
]);

const DROPPED_RICHTEXT_TAGS = new Set([
  'script',
  'style',
  'svg',
  'math',
  'iframe',
  'object',
  'embed',
  'form',
  'textarea',
  'template',
  'title',
  'noscript',
  'xmp',
  'link',
  'meta',
  'base',
]);

const SAFE_CSS_COLOR_RE = /^(#[0-9a-f]{3,6}|rgb\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*\)|[a-z]{3,20})$/i;
const SAFE_FONT_FAMILY_RE = /^[a-z0-9\s,"'-]{1,64}$/i;

function escapeHtmlAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function escapeHtmlText(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function extractSafeInlineAttributes(el: HTMLElement): {
  stylePairs: [string, string][];
  fontAttrs: [string, string][];
} {
  const stylePairs: [string, string][] = [];
  const fontAttrs: [string, string][] = [];

  const color = el.style?.color?.trim() || '';
  if (color && SAFE_CSS_COLOR_RE.test(color)) {
    stylePairs.push(['color', color]);
  }
  const fontFamily = el.style?.fontFamily?.trim() || '';
  if (fontFamily && SAFE_FONT_FAMILY_RE.test(fontFamily)) {
    stylePairs.push(['font-family', fontFamily]);
  }
  const fontWeight = el.style?.fontWeight?.trim() || '';
  if (['bold', 'normal', '400', '500', '600', '700'].includes(fontWeight)) {
    stylePairs.push(['font-weight', fontWeight]);
  }
  const fontStyle = el.style?.fontStyle?.trim() || '';
  if (fontStyle === 'italic' || fontStyle === 'normal') {
    stylePairs.push(['font-style', fontStyle]);
  }
  const textDecoration = el.style?.textDecoration?.trim() || '';
  if (textDecoration.includes('underline')) {
    stylePairs.push(['text-decoration', 'underline']);
  }

  if (el.tagName.toLowerCase() === 'font') {
    const attrColor = el.getAttribute('color')?.trim() || '';
    if (attrColor && SAFE_CSS_COLOR_RE.test(attrColor)) {
      fontAttrs.push(['color', attrColor]);
    }
    const attrFace = el.getAttribute('face')?.trim() || '';
    if (attrFace && SAFE_FONT_FAMILY_RE.test(attrFace)) {
      fontAttrs.push(['face', attrFace]);
    }
    const attrSize = el.getAttribute('size')?.trim() || '';
    if (/^[1-7]$/.test(attrSize)) {
      fontAttrs.push(['size', attrSize]);
    }
  }

  return { stylePairs, fontAttrs };
}

function serializeCleanDomNode(node: ChildNode): string {
  if (node.nodeType === Node.TEXT_NODE) {
    return escapeHtmlText(node.textContent || '');
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return '';
  const el = node as HTMLElement;
  const tag = el.tagName.toLowerCase();
  if (DROPPED_RICHTEXT_TAGS.has(tag)) return '';
  const inner = Array.from(el.childNodes).map(serializeCleanDomNode).join('');
  if (!SAFE_RICHTEXT_TAGS.has(tag)) {
    return inner;
  }
  if (tag === 'br') return '<br>';

  const { stylePairs, fontAttrs } = extractSafeInlineAttributes(el);
  const attrs: string[] = [];
  for (const [k, v] of fontAttrs) {
    attrs.push(`${k}="${escapeHtmlAttr(v)}"`);
  }
  if (stylePairs.length > 0) {
    attrs.push(`style="${escapeHtmlAttr(stylePairs.map(([k, v]) => `${k}: ${v}`).join('; '))}"`);
  }
  const attrStr = attrs.length > 0 ? ` ${attrs.join(' ')}` : '';
  return `<${tag}${attrStr}>${inner}</${tag}>`;
}

function appendSanitizedDomNode(source: ChildNode, targetParent: Node): void {
  if (source.nodeType === Node.TEXT_NODE) {
    targetParent.appendChild(document.createTextNode(source.textContent || ''));
    return;
  }
  if (source.nodeType !== Node.ELEMENT_NODE) return;
  const el = source as HTMLElement;
  const tag = el.tagName.toLowerCase();
  if (DROPPED_RICHTEXT_TAGS.has(tag)) return;

  if (!SAFE_RICHTEXT_TAGS.has(tag)) {
    for (const child of Array.from(el.childNodes)) {
      appendSanitizedDomNode(child, targetParent);
    }
    return;
  }

  const cleanEl = document.createElement(tag);
  if (tag !== 'br') {
    const { stylePairs, fontAttrs } = extractSafeInlineAttributes(el);
    for (const [k, v] of fontAttrs) {
      cleanEl.setAttribute(k, v);
    }
    if (stylePairs.length > 0) {
      cleanEl.setAttribute('style', stylePairs.map(([k, v]) => `${k}: ${v}`).join('; '));
    }
    for (const child of Array.from(el.childNodes)) {
      appendSanitizedDomNode(child, cleanEl);
    }
  }
  targetParent.appendChild(cleanEl);
}

function buildSanitizedFragment(rawHtml: string): DocumentFragment {
  const fragment = document.createDocumentFragment();
  if (!rawHtml) return fragment;
  const normalized = rawHtml.includes('<')
    ? rawHtml
    : rawHtml
        .split('\n')
        .map((line) => escapeHtmlText(line))
        .join('<br>');
  if (typeof DOMParser === 'undefined') {
    fragment.appendChild(document.createTextNode(rawHtml));
    return fragment;
  }
  const parsed = new DOMParser().parseFromString(normalized, 'text/html');
  for (const child of Array.from(parsed.body.childNodes)) {
    appendSanitizedDomNode(child, fragment);
  }
  return fragment;
}

export function stripUnsafeHtml(raw: string): string {
  if (!raw) return '';
  if (typeof DOMParser === 'undefined') {
    return escapeHtmlText(raw);
  }
  const parsed = new DOMParser().parseFromString(raw, 'text/html');
  return Array.from(parsed.body.childNodes).map(serializeCleanDomNode).join('');
}

export function stripHtmlToLines(raw: string): string[] {
  if (!raw) return [];
  const withBreaks = raw
    .replace(/<\s*br\s*\/?>/gi, '\n')
    .replace(/<\/\s*(p|div|li|h[1-6])\s*>/gi, '\n')
    .replace(/<\s*li[^>]*>/gi, '- ')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'");
  return withBreaks
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
}

// ============================================================================
// RICH TEXT EDITOR (Matches Edit vacancy screenshot toolbar)
// ============================================================================

export function RichTextEditor({
  value,
  onChange,
  placeholder = 'Write formatted description here...',
  minHeight = 'min-h-[180px]',
}: {
  value: string;
  onChange: (html: string) => void;
  placeholder?: string;
  minHeight?: string;
}) {
  const editorRef = useRef<HTMLDivElement | null>(null);
  const lastHtmlRef = useRef<string>('');
  const [fontStyle, setFontStyle] = useState('');
  const [fontSize, setFontSize] = useState('');
  const [textColor, setTextColor] = useState('#111827');

  useEffect(() => {
    const el = editorRef.current;
    if (!el) return;
    const safe = stripUnsafeHtml(value || '');
    const currentSafe = stripUnsafeHtml(
      Array.from(el.childNodes).map(serializeCleanDomNode).join('')
    );
    if (safe !== lastHtmlRef.current && currentSafe !== safe) {
      el.replaceChildren(buildSanitizedFragment(safe));
      lastHtmlRef.current = safe;
    }
  }, [value]);

  const emitChange = () => {
    const el = editorRef.current;
    if (!el) return;
    const cleaned = Array.from(el.childNodes).map(serializeCleanDomNode).join('');
    lastHtmlRef.current = cleaned;
    onChange(cleaned);
  };

  const exec = (cmd: string, arg?: string) => {
    editorRef.current?.focus();
    try {
      document.execCommand(cmd, false, arg);
    } catch {
      // ignore unsupported browser command
    }
    emitChange();
  };

  return (
    <div className="rounded-md border border-border bg-background overflow-hidden focus-within:ring-2 focus-within:ring-primary/25 focus-within:border-primary">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-1 border-b border-border bg-muted/35 px-2 py-1.5">
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => exec('bold')}
          title="Bold"
          className="inline-flex size-8 items-center justify-center rounded-sm text-foreground hover:bg-secondary cursor-pointer"
        >
          <Bold className="size-3.5" />
        </button>
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => exec('italic')}
          title="Italic"
          className="inline-flex size-8 items-center justify-center rounded-sm text-foreground hover:bg-secondary cursor-pointer"
        >
          <Italic className="size-3.5" />
        </button>
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => exec('underline')}
          title="Underline"
          className="inline-flex size-8 items-center justify-center rounded-sm text-foreground hover:bg-secondary cursor-pointer"
        >
          <Underline className="size-3.5" />
        </button>

        <span className="mx-0.5 h-5 w-px bg-border" aria-hidden="true" />

        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => exec('insertUnorderedList')}
          title="Bullet list"
          className="inline-flex size-8 items-center justify-center rounded-sm text-foreground hover:bg-secondary cursor-pointer"
        >
          <List className="size-3.5" />
        </button>
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => exec('insertOrderedList')}
          title="Numbered list"
          className="inline-flex size-8 items-center justify-center rounded-sm text-foreground hover:bg-secondary cursor-pointer"
        >
          <ListOrdered className="size-3.5" />
        </button>
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => exec('removeFormat')}
          title="Clear formatting"
          className="inline-flex size-8 items-center justify-center rounded-sm text-foreground hover:bg-secondary cursor-pointer"
        >
          <RemoveFormatting className="size-3.5" />
        </button>

        <span className="mx-0.5 h-5 w-px bg-border" aria-hidden="true" />

        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => exec('undo')}
          title="Undo"
          className="inline-flex size-8 items-center justify-center rounded-sm text-foreground hover:bg-secondary cursor-pointer"
        >
          <Undo2 className="size-3.5" />
        </button>
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => exec('redo')}
          title="Redo"
          className="inline-flex size-8 items-center justify-center rounded-sm text-foreground hover:bg-secondary cursor-pointer"
        >
          <Redo2 className="size-3.5" />
        </button>

        <span className="mx-0.5 h-5 w-px bg-border" aria-hidden="true" />

        <select
          aria-label="Font style"
          value={fontStyle}
          onChange={(e) => {
            const val = e.target.value;
            setFontStyle(val);
            if (val) exec('fontName', val);
          }}
          className="h-8 rounded-sm border border-border bg-card px-2 text-xs text-foreground cursor-pointer"
        >
          <option value="">Font style</option>
          <option value="Manrope, sans-serif">Sans-serif</option>
          <option value="Lora, Georgia, serif">Serif</option>
          <option value="JetBrains Mono, monospace">Monospace</option>
        </select>

        <select
          aria-label="Text size"
          value={fontSize}
          onChange={(e) => {
            const val = e.target.value;
            setFontSize(val);
            if (val) exec('fontSize', val);
          }}
          className="h-8 rounded-sm border border-border bg-card px-2 text-xs text-foreground cursor-pointer"
        >
          <option value="">Size</option>
          <option value="2">Small</option>
          <option value="3">Normal</option>
          <option value="4">Large</option>
          <option value="5">Heading</option>
        </select>

        <label
          title="Text color"
          className="inline-flex size-8 items-center justify-center rounded-sm border border-border bg-card p-1 cursor-pointer"
        >
          <input
            type="color"
            value={textColor}
            onChange={(e) => {
              setTextColor(e.target.value);
              exec('foreColor', e.target.value);
            }}
            className="size-full cursor-pointer border-0 bg-transparent p-0"
          />
        </label>
      </div>

      {/* Editable canvas */}
      <div
        ref={editorRef}
        contentEditable
        suppressContentEditableWarning
        onInput={emitChange}
        onBlur={emitChange}
        data-placeholder={placeholder}
        className={`${minHeight} max-h-[340px] overflow-y-auto px-3.5 py-3 text-sm leading-relaxed text-foreground focus:outline-none [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5 empty:before:content-[attr(data-placeholder)] empty:before:text-muted-foreground`}
      />
    </div>
  );
}

// ============================================================================
// SECTIONED FORM QUESTIONS BUILDER (Matches screenshots 1 & 2)
// ============================================================================

function cloneSections(sections: FormQuestionSection[]): FormQuestionSection[] {
  return sections.map((s) => ({
    ...s,
    questions: s.questions.map((q) => ({
      ...q,
      options: q.options ? [...q.options] : undefined,
      skipRules: q.skipRules ? q.skipRules.map((r) => ({ ...r })) : undefined,
    })),
  }));
}

function ChoicesCommaInput({
  options,
  placeholder,
  onCommit,
}: {
  options: string[];
  placeholder: string;
  onCommit: (next: string[]) => void;
}) {
  const joined = options.join(', ');
  const [text, setText] = useState(joined);
  const focusedRef = useRef(false);

  useEffect(() => {
    if (!focusedRef.current) {
      setText(joined);
    }
  }, [joined]);

  return (
    <input
      value={text}
      placeholder={placeholder}
      onFocus={() => {
        focusedRef.current = true;
      }}
      onBlur={() => {
        focusedRef.current = false;
        const parsed = text
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
        setText(parsed.join(', '));
        onCommit(parsed);
      }}
      onChange={(e) => {
        const val = e.target.value;
        setText(val);
        onCommit(
          val
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)
        );
      }}
      className="h-9 w-full rounded-sm border border-border bg-card px-3 text-xs text-foreground"
    />
  );
}

export function SectionedFormQuestionsBuilder({
  scope,
  config,
  onSave,
  onRestore,
}: {
  scope: 'recruitment' | 'apprenticeship';
  config: ApplicationFormConfig | undefined;
  onSave: (sections: FormQuestionSection[]) => Promise<void>;
  onRestore: () => Promise<void>;
}) {
  const [draft, setDraft] = useState<FormQuestionSection[]>(() =>
    cloneSections(config?.sections || [])
  );
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirmRestore, setConfirmRestore] = useState(false);

  useEffect(() => {
    if (!dirty && config?.sections) {
      setDraft(cloneSections(config.sections));
    }
  }, [config?.updatedAt, config?.id, dirty]);

  const totalQuestions = useMemo(
    () => draft.reduce((sum, sec) => sum + sec.questions.length, 0),
    [draft]
  );

  const isCustomised = Boolean(config?.isCustomised);

  const headingText =
    scope === 'apprenticeship'
      ? 'Apprenticeship application questions'
      : 'Job application questions';

  const alwaysAskedText =
    scope === 'apprenticeship'
      ? 'Always asked: full name, contact number, residential address (Section A), last school attended (Section B), why they want to learn the trade, what they understand by it and prior work (Section C), passport photo and document delivery choice.'
      : 'Always asked: full name, phone, email, passport photo, residential address, SSNIT number, expected salary, intended length of service, qualifications, work experience summary, CV and why they suit the job.';

  const updateDraft = (updater: (prev: FormQuestionSection[]) => FormQuestionSection[]) => {
    setDraft((prev) => updater(prev));
    setDirty(true);
  };

  const moveSection = (idx: number, dir: -1 | 1) => {
    const next = idx + dir;
    if (next < 0 || next >= draft.length) return;
    updateDraft((prev) => {
      const copy = [...prev];
      const [item] = copy.splice(idx, 1);
      copy.splice(next, 0, item);
      return copy;
    });
  };

  const removeSection = (idx: number) => {
    updateDraft((prev) => prev.filter((_, i) => i !== idx));
  };

  const addSection = () => {
    const letter = String.fromCharCode(65 + (draft.length % 26));
    const defaultHeading =
      scope === 'apprenticeship'
        ? `Section ${letter}: New section`
        : `New section ${draft.length + 1}`;
    updateDraft((prev) => [
      ...prev,
      {
        id: `${scope}-sec-${Date.now()}`,
        heading: defaultHeading,
        note: '',
        questions: [
          {
            id: `${scope}-q-${Date.now()}`,
            prompt: '',
            answerType: 'text',
            required: false,
          },
        ],
      },
    ]);
  };

  const updateSectionField = (idx: number, patch: Partial<FormQuestionSection>) => {
    updateDraft((prev) => prev.map((s, i) => (i === idx ? { ...s, ...patch } : s)));
  };

  const addQuestion = (sIdx: number) => {
    updateDraft((prev) =>
      prev.map((s, i) =>
        i === sIdx
          ? {
              ...s,
              questions: [
                ...s.questions,
                {
                  id: `${scope}-q-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                  prompt: '',
                  answerType: 'text',
                  required: false,
                },
              ],
            }
          : s
      )
    );
  };

  const updateQuestion = (sIdx: number, qIdx: number, patch: Partial<FormQuestionItem>) => {
    updateDraft((prev) =>
      prev.map((s, i) =>
        i === sIdx
          ? {
              ...s,
              questions: s.questions.map((q, j) => (j === qIdx ? { ...q, ...patch } : q)),
            }
          : s
      )
    );
  };

  const moveQuestion = (sIdx: number, qIdx: number, dir: -1 | 1) => {
    const list = draft[sIdx]?.questions || [];
    const next = qIdx + dir;
    if (next < 0 || next >= list.length) return;
    updateDraft((prev) =>
      prev.map((s, i) => {
        if (i !== sIdx) return s;
        const copy = [...s.questions];
        const [item] = copy.splice(qIdx, 1);
        copy.splice(next, 0, item);
        return { ...s, questions: copy };
      })
    );
  };

  const removeQuestion = (sIdx: number, qIdx: number) => {
    updateDraft((prev) =>
      prev.map((s, i) =>
        i === sIdx ? { ...s, questions: s.questions.filter((_, j) => j !== qIdx) } : s
      )
    );
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSave(draft);
      setDirty(false);
    } finally {
      setSaving(false);
    }
  };

  const handleRestore = async () => {
    setSaving(true);
    try {
      await onRestore();
      setDirty(false);
      setConfirmRestore(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Header row with status tag */}
      <div className="space-y-1.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <h2 className="text-lg sm:text-xl font-bold tracking-tight text-foreground">
            {headingText}
          </h2>
          {isCustomised || dirty ? (
            <span className="rounded-xs bg-primary px-2.5 py-0.5 text-xs font-semibold text-primary-foreground">
              {dirty ? 'Unsaved changes' : 'Customised'}
            </span>
          ) : (
            <span className="rounded-xs bg-teal-50 text-teal-800 dark:bg-teal-950/60 dark:text-teal-200 px-2.5 py-0.5 text-xs font-semibold">
              Standard questions
            </span>
          )}
        </div>
        <p className="text-xs sm:text-sm text-muted-foreground tabular-nums">
          {draft.length} sections · {totalQuestions} questions. Changes apply to new applicants;
          submitted applications keep the questions they answered.
        </p>
      </div>

      {/* Action buttons: Restore standard + Save questions */}
      <div className="flex flex-wrap items-center gap-2.5">
        <button
          type="button"
          disabled={saving || (!isCustomised && !dirty)}
          onClick={() => setConfirmRestore(true)}
          className="inline-flex h-10 items-center gap-2 rounded-sm border border-border bg-card px-4 text-sm font-medium text-foreground hover:bg-secondary disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
        >
          <RotateCcw className="size-4" />
          Restore standard
        </button>
        <button
          type="button"
          disabled={saving || !dirty}
          onClick={() => void handleSave()}
          className="inline-flex h-10 items-center gap-2 rounded-sm bg-primary px-4 text-sm font-semibold text-primary-foreground hover:opacity-95 disabled:opacity-55 disabled:cursor-not-allowed cursor-pointer"
        >
          <Save className="size-4" />
          {saving ? 'Saving…' : 'Save questions'}
        </button>
      </div>

      {/* Always asked info banner */}
      <div className="rounded-sm border border-border bg-muted/30 px-4 py-3.5 text-xs sm:text-sm leading-relaxed text-muted-foreground">
        {alwaysAskedText}
      </div>

      {/* Section cards */}
      <div className="space-y-4">
        {draft.map((sec, sIdx) => (
          <div
            key={sec.id}
            className="rounded-sm border border-border bg-card p-4 sm:p-5 space-y-4"
          >
            {/* Section heading row */}
            <div className="flex items-start gap-3">
              <div className="mt-6 flex size-7 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground tabular-nums">
                {sIdx + 1}
              </div>
              <div className="flex-1 min-w-0">
                <label className="block text-xs font-semibold text-foreground mb-1">
                  Section heading
                </label>
                <div className="flex items-center gap-2">
                  <input
                    value={sec.heading}
                    onChange={(e) => updateSectionField(sIdx, { heading: e.target.value })}
                    placeholder="e.g. Section A: Personal information"
                    className="h-10 flex-1 min-w-0 rounded-sm border border-border bg-background px-3 text-sm font-medium text-foreground focus:outline-none focus:ring-2 focus:ring-primary/25 focus:border-primary"
                  />
                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      disabled={sIdx === 0}
                      onClick={() => moveSection(sIdx, -1)}
                      title="Move section up"
                      className="rounded-sm p-2 text-muted-foreground hover:bg-secondary hover:text-foreground disabled:opacity-35 cursor-pointer"
                    >
                      <ArrowUp className="size-4" />
                    </button>
                    <button
                      type="button"
                      disabled={sIdx === draft.length - 1}
                      onClick={() => moveSection(sIdx, 1)}
                      title="Move section down"
                      className="rounded-sm p-2 text-muted-foreground hover:bg-secondary hover:text-foreground disabled:opacity-35 cursor-pointer"
                    >
                      <ArrowDown className="size-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => removeSection(sIdx)}
                      title="Delete section"
                      className="rounded-sm p-2 text-destructive/80 hover:bg-destructive/10 hover:text-destructive cursor-pointer"
                    >
                      <Trash2 className="size-4" />
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* Optional note */}
            <div>
              <label className="block text-xs font-semibold text-foreground mb-1">
                Note to applicants (optional)
              </label>
              <input
                value={sec.note || ''}
                onChange={(e) => updateSectionField(sIdx, { note: e.target.value })}
                placeholder='e.g. If you have never worked before, write "None".'
                className="h-10 w-full rounded-sm border border-border bg-background px-3 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/25 focus:border-primary"
              />
            </div>

            {/* Questions inside section */}
            <div className="space-y-3">
              {sec.questions.map((q, qIdx) => (
                <div
                  key={q.id}
                  className="rounded-sm border border-border/80 bg-background/60 p-3.5 space-y-3"
                >
                  <div className="grid grid-cols-1 md:grid-cols-[1fr_200px] gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-foreground mb-1">
                        Question {qIdx + 1}
                      </label>
                      <input
                        value={q.prompt}
                        onChange={(e) =>
                          updateQuestion(sIdx, qIdx, { prompt: e.target.value })
                        }
                        placeholder="Enter question text..."
                        className="h-10 w-full rounded-sm border border-border bg-card px-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/25 focus:border-primary"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-foreground mb-1">
                        Answer type
                      </label>
                      <select
                        value={q.answerType}
                        onChange={(e) => {
                          const nextType = e.target.value as FormAnswerType;
                          updateQuestion(sIdx, qIdx, {
                            answerType: nextType,
                            ...(nextType === 'ghana_region' || nextType === 'ghana_district'
                              ? { ghanaianOnly: true }
                              : {}),
                          });
                        }}
                        className="h-10 w-full rounded-sm border border-border bg-card px-3 text-sm text-foreground cursor-pointer"
                      >
                        {ANSWER_TYPE_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {q.answerType === 'ghana_region' && (
                    <div className="rounded-sm border border-teal-500/25 bg-teal-500/5 px-3 py-2 text-[11px] text-teal-800 dark:text-teal-200">
                      Populates all 16 official regions of Ghana ({GHANA_REGIONS.slice(0, 4).join(', ')}…). Selecting a region automatically filters any Ghana District question that follows.
                    </div>
                  )}

                  {q.answerType === 'ghana_district' && (
                    <div className="rounded-sm border border-teal-500/25 bg-teal-500/5 px-3 py-2 text-[11px] text-teal-800 dark:text-teal-200">
                      Automatically populates and filters only the Districts / Municipals / Metros inside the Region chosen by the applicant above.
                    </div>
                  )}

                  {(q.answerType === 'select' || q.answerType === 'multi_select') && (
                    <div className="space-y-1.5">
                      <label className="block text-[11px] font-medium text-muted-foreground">
                        {q.answerType === 'multi_select'
                          ? 'Multiple-choice options (comma-separated — applicants can select more than one)'
                          : 'Dropdown choices (comma-separated)'}
                      </label>
                      <ChoicesCommaInput
                        options={q.options || []}
                        placeholder="e.g. Option 1, Option 2, Option 3"
                        onCommit={(opts) => updateQuestion(sIdx, qIdx, { options: opts })}
                      />
                      {(q.options || []).length > 0 && (
                        <div className="flex flex-wrap gap-1 pt-0.5">
                          {(q.options || []).map((opt, oi) => (
                            <span
                              key={`${opt}-${oi}`}
                              className="rounded-xs border border-border bg-muted/40 px-2 py-0.5 text-[11px] text-foreground"
                            >
                              {opt}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Conditional Jump / Skip Logic */}
                  {(() => {
                    const laterQuestions: { value: string; label: string; secIndex: number; flatOffset: number }[] = [];
                    const laterSections: { value: string; label: string }[] = [];
                    let seenCurrent = false;
                    let flatOffset = 0;
                    for (let ti = 0; ti < draft.length; ti++) {
                      const tSec = draft[ti];
                      if (ti > sIdx) {
                        laterSections.push({
                          value: `sec:${tSec.id}`,
                          label: `Section ${ti + 1}: ${tSec.heading || 'Untitled'}`,
                        });
                      }
                      for (let tq = 0; tq < tSec.questions.length; tq++) {
                        const targetQ = tSec.questions[tq];
                        if (ti === sIdx && tq === qIdx) {
                          seenCurrent = true;
                          flatOffset = 0;
                          continue;
                        }
                        if (seenCurrent) {
                          flatOffset += 1;
                          laterQuestions.push({
                            value: `q:${targetQ.id}`,
                            label: `S${ti + 1} Q${tq + 1}: ${
                              (targetQ.prompt || 'Untitled question').slice(0, 55)
                            }${(targetQ.prompt || '').length > 55 ? '…' : ''}`,
                            secIndex: ti,
                            flatOffset,
                          });
                        }
                      }
                    }
                    const rules = q.skipRules || [];
                    const addSkipRule = () => {
                      const defaultWhen =
                        q.answerType === 'yes_no'
                          ? 'No'
                          : (q.options && q.options[0]) || '';
                      const defaultJump =
                        laterQuestions[1]?.value ||
                        laterSections[0]?.value ||
                        laterQuestions[0]?.value ||
                        'end';
                      const nextRule: FormSkipRule = {
                        id: `rule-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                        whenAnswer: defaultWhen,
                        matchType: 'equals',
                        jumpToTarget: defaultJump,
                      };
                      updateQuestion(sIdx, qIdx, { skipRules: [...rules, nextRule] });
                    };
                    const updateRule = (rIdx: number, patch: Partial<FormSkipRule>) => {
                      updateQuestion(sIdx, qIdx, {
                        skipRules: rules.map((r, idx) => (idx === rIdx ? { ...r, ...patch } : r)),
                      });
                    };
                    const removeRule = (rIdx: number) => {
                      const next = rules.filter((_, idx) => idx !== rIdx);
                      updateQuestion(sIdx, qIdx, {
                        skipRules: next.length > 0 ? next : undefined,
                      });
                    };

                    return (
                      <div className="rounded-sm border border-border/70 bg-muted/20 p-2.5 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-foreground">
                            <GitBranch className="size-3.5 text-primary" />
                            Skip / Jump logic
                            {rules.length > 0 && (
                              <span className="rounded-xs bg-primary/10 px-1.5 py-0.5 text-[10px] font-semibold text-primary">
                                {rules.length} active
                              </span>
                            )}
                          </span>
                          <button
                            type="button"
                            onClick={addSkipRule}
                            className="inline-flex items-center gap-1 rounded-sm border border-border bg-card px-2.5 py-1 text-[11px] font-medium text-foreground hover:border-primary hover:text-primary cursor-pointer"
                          >
                            <Plus className="size-3" />
                            Add jump rule
                          </button>
                        </div>

                        {rules.length > 0 && (
                          <div className="space-y-2">
                            {rules.map((rule, rIdx) => {
                              const presetChoices =
                                q.answerType === 'yes_no'
                                  ? ['Yes', 'No']
                                  : q.answerType === 'ghana_region'
                                    ? GHANA_REGIONS
                                    : (q.answerType === 'select' || q.answerType === 'multi_select') &&
                                        (q.options || []).length > 0
                                      ? q.options || []
                                      : null;

                              return (
                                <div
                                  key={rule.id}
                                  className="grid grid-cols-1 md:grid-cols-[120px_1fr_1fr_auto] gap-2 items-center rounded-sm border border-border/70 bg-card p-2"
                                >
                                  <select
                                    value={rule.matchType || 'equals'}
                                    onChange={(e) =>
                                      updateRule(rIdx, {
                                        matchType: e.target.value as FormSkipRule['matchType'],
                                      })
                                    }
                                    className="h-8 rounded-sm border border-border bg-background px-2 text-xs"
                                  >
                                    <option value="equals">
                                      {q.answerType === 'multi_select' ? 'Includes' : 'If answer ='}
                                    </option>
                                    {q.answerType !== 'multi_select' && (
                                      <option value="includes">Contains</option>
                                    )}
                                    <option value="not_equals">
                                      {q.answerType === 'multi_select' ? 'Does not include' : 'Is not ='}
                                    </option>
                                  </select>

                                  {presetChoices ? (
                                    <select
                                      value={rule.whenAnswer}
                                      onChange={(e) =>
                                        updateRule(rIdx, { whenAnswer: e.target.value })
                                      }
                                      className="h-8 rounded-sm border border-border bg-background px-2 text-xs"
                                    >
                                      <option value="">Choose answer value…</option>
                                      {presetChoices.map((choice) => (
                                        <option key={choice} value={choice}>
                                          {choice}
                                        </option>
                                      ))}
                                    </select>
                                  ) : (
                                    <input
                                      value={rule.whenAnswer}
                                      onChange={(e) =>
                                        updateRule(rIdx, { whenAnswer: e.target.value })
                                      }
                                      placeholder="Trigger answer value..."
                                      className="h-8 rounded-sm border border-border bg-background px-2.5 text-xs"
                                    />
                                  )}

                                  <select
                                    value={rule.jumpToTarget}
                                    onChange={(e) =>
                                      updateRule(rIdx, { jumpToTarget: e.target.value })
                                    }
                                    className="h-8 rounded-sm border border-border bg-background px-2 text-xs"
                                  >
                                    <option value="">Jump to…</option>
                                    <option value="end">
                                      End of form (skip remaining questions)
                                    </option>
                                    {laterSections.length > 0 && (
                                      <optgroup label="Jump to later section">
                                        {laterSections.map((ls) => (
                                          <option key={ls.value} value={ls.value}>
                                            {ls.label}
                                          </option>
                                        ))}
                                      </optgroup>
                                    )}
                                    {laterQuestions.length > 0 && (
                                      <optgroup label="Jump to later question">
                                        {laterQuestions.map((lq) => (
                                          <option key={lq.value} value={lq.value}>
                                            {lq.label}
                                          </option>
                                        ))}
                                      </optgroup>
                                    )}
                                  </select>

                                  <button
                                    type="button"
                                    onClick={() => removeRule(rIdx)}
                                    title="Remove jump rule"
                                    className="inline-flex size-8 items-center justify-center rounded-sm text-destructive/80 hover:bg-destructive/10 hover:text-destructive cursor-pointer"
                                  >
                                    <Trash2 className="size-3.5" />
                                  </button>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })()}

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-0.5">
                    <div className="flex flex-wrap items-center gap-4">
                      <label className="inline-flex items-center gap-2 text-xs sm:text-sm text-foreground cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={q.required}
                          onChange={(e) =>
                            updateQuestion(sIdx, qIdx, { required: e.target.checked })
                          }
                          className="size-4 rounded-xs accent-primary cursor-pointer"
                        />
                        Applicants must answer
                      </label>
                      <label className="inline-flex items-center gap-2 text-xs text-muted-foreground cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={Boolean(q.ghanaianOnly)}
                          onChange={(e) =>
                            updateQuestion(sIdx, qIdx, { ghanaianOnly: e.target.checked || undefined })
                          }
                          className="size-3.5 rounded-xs accent-primary cursor-pointer"
                        />
                        Show only if Ghanaian
                      </label>
                    </div>
                    <div className="flex items-center gap-0.5">
                      <button
                        type="button"
                        disabled={qIdx === 0}
                        onClick={() => moveQuestion(sIdx, qIdx, -1)}
                        title="Move question up"
                        className="rounded-sm p-1.5 text-muted-foreground hover:bg-secondary hover:text-foreground disabled:opacity-35 cursor-pointer"
                      >
                        <ArrowUp className="size-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={qIdx === sec.questions.length - 1}
                        onClick={() => moveQuestion(sIdx, qIdx, 1)}
                        title="Move question down"
                        className="rounded-sm p-1.5 text-muted-foreground hover:bg-secondary hover:text-foreground disabled:opacity-35 cursor-pointer"
                      >
                        <ArrowDown className="size-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => removeQuestion(sIdx, qIdx)}
                        title="Delete question"
                        className="rounded-sm p-1.5 text-destructive/80 hover:bg-destructive/10 hover:text-destructive cursor-pointer"
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <div>
              <button
                type="button"
                onClick={() => addQuestion(sIdx)}
                className="inline-flex items-center gap-1.5 rounded-sm border border-dashed border-border px-3 py-1.5 text-xs font-semibold text-foreground hover:border-primary hover:text-primary hover:bg-primary/5 cursor-pointer"
              >
                <Plus className="size-3.5" />
                Add question to section
              </button>
            </div>
          </div>
        ))}
      </div>

      {/* Footer action bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <button
          type="button"
          onClick={addSection}
          className="inline-flex h-10 items-center gap-1.5 rounded-sm border border-border bg-card px-4 text-sm font-medium text-foreground hover:bg-secondary cursor-pointer"
        >
          <Plus className="size-4" />
          Add section
        </button>

        {dirty && (
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSave()}
            className="inline-flex h-10 items-center gap-2 rounded-sm bg-primary px-5 text-sm font-semibold text-primary-foreground hover:opacity-95 cursor-pointer"
          >
            <Save className="size-4" />
            {saving ? 'Saving…' : 'Save questions'}
          </button>
        )}
      </div>

      <ConfirmDialog
        open={confirmRestore}
        title="Restore standard questions?"
        message="This replaces your current sections with the default standard question set for new applicants. Previously submitted applications will keep the questions they answered."
        confirmLabel="Restore standard"
        tone="primary"
        busy={saving}
        onConfirm={() => void handleRestore()}
        onCancel={() => setConfirmRestore(false)}
      />
    </div>
  );
}
