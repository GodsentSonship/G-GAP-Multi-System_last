import React, { useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpRight,
  Briefcase,
  Building2,
  Eye,
  EyeOff,
  Globe,
  GraduationCap,
  Image as ImageIcon,
  Info,
  MapPin,
  Megaphone,
  Phone,
  Plus,
  RotateCcw,
  Save,
  Trash2,
  Upload,
  Users,
} from 'lucide-react';
import { compressImageToAvatarDataUrl } from '../lib/catalog';
import {
  WEBSITE_PRESET_IMAGES,
  getDefaultWebsiteContent,
} from '../lib/websiteDefaults';
import type { BoardMember, GlobalSettings, WebsiteContentConfig } from '../types/ggap';

export type WebsiteEditorTab =
  | 'front'
  | 'about'
  | 'board'
  | 'contact'
  | 'careers'
  | 'advertisement'
  | 'location';

const PRESET_OPTIONS = [
  {
    label: 'Executive Office & Boardroom',
    url: WEBSITE_PRESET_IMAGES.heroOffice,
  },
  {
    label: 'Design Showroom & Samples',
    url: WEBSITE_PRESET_IMAGES.corporateShowcase,
  },
  {
    label: 'Large-Format Print Production',
    url: WEBSITE_PRESET_IMAGES.printWorkspace,
  },
];

const INTERNAL_ROUTE_OPTIONS = [
  { label: 'About Business (/about)', value: '/about' },
  { label: 'Board of Directors (/board)', value: '/board' },
  { label: 'Contact & Quote (/contact)', value: '/contact' },
  { label: 'Job Vacancies (/vacancies)', value: '/vacancies' },
  { label: 'Apprenticeship (/apprenticeship)', value: '/apprenticeship' },
  { label: 'Advertisement (/advertisement)', value: '/advertisement' },
  { label: 'Location & GPS (/location)', value: '/location' },
];

function ImagePickerField({
  label,
  value,
  disabled,
  onChange,
  onError,
}: {
  label: string;
  value: string;
  disabled?: boolean;
  onChange: (nextUrl: string) => void;
  onError: (msg: string) => void;
}) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusy(true);
    try {
      const dataUrl = await compressImageToAvatarDataUrl(file, 1400, 0.84);
      onChange(dataUrl);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to process image.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="rounded-lg border border-border bg-muted/20 p-3.5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
          <ImageIcon className="size-3.5 text-primary" />
          {label}
        </span>
        {!disabled && (
          <div className="flex items-center gap-2">
            <input
              ref={inputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={(e) => void handleUpload(e)}
              className="hidden"
            />
            <button
              type="button"
              disabled={busy}
              onClick={() => inputRef.current?.click()}
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border bg-background px-2.5 text-xs font-medium hover:bg-secondary cursor-pointer disabled:opacity-50"
            >
              <Upload className="size-3.5" />
              {busy ? 'Processing…' : 'Upload custom photo'}
            </button>
          </div>
        )}
      </div>

      <div className="grid gap-2.5 sm:grid-cols-3">
        {PRESET_OPTIONS.map((opt) => {
          const active = value === opt.url;
          return (
            <button
              key={opt.url}
              type="button"
              disabled={disabled}
              onClick={() => onChange(opt.url)}
              className={`group overflow-hidden rounded-md border text-left transition-all cursor-pointer disabled:opacity-60 ${
                active
                  ? 'border-primary ring-2 ring-primary/30 bg-primary/5'
                  : 'border-border bg-background hover:border-primary/40'
              }`}
            >
              <img
                src={opt.url}
                alt={opt.label}
                referrerPolicy="no-referrer"
                className="h-20 w-full object-cover"
              />
              <div className="px-2.5 py-1.5 text-[11px] font-medium truncate">
                {opt.label}
              </div>
            </button>
          );
        })}
      </div>

      {value && !PRESET_OPTIONS.some((p) => p.url === value) && (
        <div className="flex items-center gap-3 rounded-md border border-primary/30 bg-background p-2">
          <img
            src={value}
            alt="Custom upload preview"
            className="h-14 w-24 shrink-0 rounded object-cover border border-border"
          />
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold text-foreground">Custom uploaded banner</p>
            <p className="text-[11px] text-muted-foreground">Active for this section</p>
          </div>
          {!disabled && (
            <button
              type="button"
              onClick={() => onChange(WEBSITE_PRESET_IMAGES.heroOffice)}
              className="text-xs font-medium text-destructive hover:underline px-2 cursor-pointer"
            >
              Revert to preset
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export function WebsiteEditorPanel({
  website,
  settings,
  boardMembers,
  canEdit,
  onChangeWebsite,
  onChangeCoreSettings,
  onSaveSettings,
  onSaveBoardMembers,
  saving,
  toast,
}: {
  website: WebsiteContentConfig;
  settings: Pick<
    GlobalSettings,
    'groupName' | 'tagline' | 'heroEyebrow' | 'heroIntro' | 'sharedPurpose' | 'footerText' | 'phone' | 'email' | 'address' | 'ghanaPostGps'
  >;
  boardMembers: BoardMember[];
  canEdit: boolean;
  onChangeWebsite: (next: WebsiteContentConfig) => void;
  onChangeCoreSettings: (patch: Partial<GlobalSettings>) => void;
  onSaveSettings: (overrideWebsite?: WebsiteContentConfig) => Promise<void>;
  onSaveBoardMembers: (members: BoardMember[]) => Promise<void>;
  saving: boolean;
  toast: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}) {
  const [subTab, setSubTab] = useState<WebsiteEditorTab>('front');
  const [boardDraft, setBoardDraft] = useState<BoardMember[]>(boardMembers);
  const [boardDirty, setBoardDirty] = useState(false);
  const [savingBoard, setSavingBoard] = useState(false);

  React.useEffect(() => {
    if (!boardDirty) {
      setBoardDraft(boardMembers);
    }
  }, [boardMembers, boardDirty]);

  const inputClass =
    'h-10 w-full rounded-md border border-input bg-background px-3 text-sm disabled:opacity-60';
  const areaClass =
    'w-full rounded-md border border-input bg-background p-3 text-sm leading-relaxed disabled:opacity-60';

  const tabs: { id: WebsiteEditorTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'front', label: 'Front Page (Home)', icon: Globe },
    { id: 'about', label: 'About Business', icon: Building2 },
    { id: 'board', label: 'Board of Directors', icon: Users },
    { id: 'contact', label: 'Contact', icon: Phone },
    { id: 'careers', label: 'Vacancies & Apprenticeship', icon: Briefcase },
    { id: 'advertisement', label: 'Advertisement', icon: Megaphone },
    { id: 'location', label: 'Location', icon: MapPin },
  ];

  function resetCurrentTabDefaults() {
    const def = getDefaultWebsiteContent();
    const next: WebsiteContentConfig = { ...website };
    if (subTab === 'front') next.frontPage = def.frontPage;
    if (subTab === 'about') next.aboutPage = def.aboutPage;
    if (subTab === 'board') next.boardPage = def.boardPage;
    if (subTab === 'contact') next.contactPage = def.contactPage;
    if (subTab === 'careers') {
      next.vacanciesPage = def.vacanciesPage;
      next.apprenticeshipPage = def.apprenticeshipPage;
    }
    if (subTab === 'advertisement') next.advertisementPage = def.advertisementPage;
    if (subTab === 'location') next.locationPage = def.locationPage;
    onChangeWebsite(next);
    toast('Default copy loaded for this tab — click Save Website Changes to publish.', 'info');
  }

  async function handleBoardPhoto(memberId: string, file?: File) {
    if (!file) return;
    try {
      const dataUrl = await compressImageToAvatarDataUrl(file, 480, 0.85);
      setBoardDraft((prev) =>
        prev.map((m) => (m.id === memberId ? { ...m, photoUrl: dataUrl } : m))
      );
      setBoardDirty(true);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to process photo.', 'error');
    }
  }

  function moveBoardMember(index: number, dir: -1 | 1) {
    const target = index + dir;
    if (target < 0 || target >= boardDraft.length) return;
    const copy = [...boardDraft];
    const [item] = copy.splice(index, 1);
    copy.splice(target, 0, item);
    setBoardDraft(copy);
    setBoardDirty(true);
  }

  async function saveBoardAndPage() {
    setSavingBoard(true);
    try {
      await onSaveBoardMembers(boardDraft);
      await onSaveSettings();
      setBoardDirty(false);
    } finally {
      setSavingBoard(false);
    }
  }

  async function handleAdvertImageUpload(advertId: string, file?: File) {
    if (!file) return;
    try {
      const dataUrl = await compressImageToAvatarDataUrl(file, 1200, 0.84);
      onChangeWebsite({
        ...website,
        advertisementPage: {
          ...website.advertisementPage,
          adverts: website.advertisementPage.adverts.map((ad) =>
            ad.id === advertId ? { ...ad, imageUrl: dataUrl } : ad
          ),
        },
      });
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to process advert photo.', 'error');
    }
  }

  return (
    <div className="rounded-xl border border-border bg-card overflow-hidden">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-muted/25 px-5 py-4">
        <div>
          <h2 className="text-base font-semibold text-foreground">
            Public Website Page &amp; Tab Manager
          </h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            Edit the front page hero, imagery, highlights, and every tab that visitors see on the corporate website.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <a
            href={
              subTab === 'front'
                ? '/'
                : subTab === 'careers'
                  ? '/vacancies'
                  : `/${subTab}`
            }
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-9 items-center gap-1.5 rounded-md border border-border bg-background px-3 text-xs font-medium hover:bg-secondary whitespace-nowrap shrink-0"
          >
            Preview tab
            <ArrowUpRight className="size-3.5" />
          </a>
          {canEdit && (
            <>
              <button
                type="button"
                onClick={resetCurrentTabDefaults}
                className="inline-flex h-9 items-center gap-1.5 rounded-md border border-border bg-background px-3 text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-secondary whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RotateCcw className="size-3.5" />
                Reset tab defaults
              </button>
              <button
                type="button"
                disabled={saving || savingBoard}
                onClick={() => void (subTab === 'board' ? saveBoardAndPage() : onSaveSettings())}
                className="inline-flex h-9 items-center gap-1.5 rounded-md bg-primary px-4 text-xs font-semibold text-primary-foreground hover:bg-primary/90 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
              >
                <Save className="size-3.5" />
                {saving || savingBoard ? 'Publishing…' : 'Save & Publish Website'}
              </button>
            </>
          )}
        </div>
      </div>

      {/* Horizontal Tab Selector */}
      <div className="flex overflow-x-auto border-b border-border bg-background px-3 pt-2 gap-1">
        {tabs.map((t) => {
          const active = subTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className={`inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 border-b-2 px-3 py-2.5 text-xs font-medium transition-colors cursor-pointer ${
                active
                  ? 'border-primary text-primary font-semibold'
                  : 'border-transparent text-muted-foreground hover:text-foreground'
              }`}
            >
              <t.icon className="size-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* Tab Body */}
      <div className="p-5 sm:p-6 space-y-6">
        {subTab === 'front' && (
          <div className="space-y-6">
            {/* Hero Section */}
            <section className="space-y-4">
              <div className="border-b border-border pb-2">
                <h3 className="text-sm font-semibold text-foreground">1. Front Page Hero Banner</h3>
                <p className="text-xs text-muted-foreground">
                  First impression shown above the fold when visitors open your homepage.
                </p>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block space-y-1 text-sm">
                  <span className="font-medium">Hero Eyebrow</span>
                  <input
                    disabled={!canEdit}
                    value={settings.heroEyebrow}
                    onChange={(e) => onChangeCoreSettings({ heroEyebrow: e.target.value })}
                    className={inputClass}
                  />
                </label>
                <label className="block space-y-1 text-sm">
                  <span className="font-medium">Hero Main Headline</span>
                  <input
                    disabled={!canEdit}
                    value={website.frontPage.heroHeadline}
                    onChange={(e) =>
                      onChangeWebsite({
                        ...website,
                        frontPage: { ...website.frontPage, heroHeadline: e.target.value },
                      })
                    }
                    className={inputClass}
                  />
                </label>
              </div>
              <label className="block space-y-1 text-sm">
                <span className="font-medium">Hero Subtitle / Introduction</span>
                <textarea
                  rows={2}
                  disabled={!canEdit}
                  value={settings.heroIntro}
                  onChange={(e) => onChangeCoreSettings({ heroIntro: e.target.value })}
                  className={areaClass}
                />
              </label>

              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <label className="block space-y-1 text-sm">
                  <span className="font-medium">Primary Button Text</span>
                  <input
                    disabled={!canEdit}
                    value={website.frontPage.heroPrimaryCtaLabel}
                    onChange={(e) =>
                      onChangeWebsite({
                        ...website,
                        frontPage: { ...website.frontPage, heroPrimaryCtaLabel: e.target.value },
                      })
                    }
                    className={inputClass}
                  />
                </label>
                <label className="block space-y-1 text-sm">
                  <span className="font-medium">Primary Button Tab</span>
                  <select
                    disabled={!canEdit}
                    value={website.frontPage.heroPrimaryCtaPath}
                    onChange={(e) =>
                      onChangeWebsite({
                        ...website,
                        frontPage: { ...website.frontPage, heroPrimaryCtaPath: e.target.value },
                      })
                    }
                    className={inputClass}
                  >
                    {INTERNAL_ROUTE_OPTIONS.map((r) => (
                      <option key={r.value} value={r.value}>
                        {r.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block space-y-1 text-sm">
                  <span className="font-medium">Secondary Button Text</span>
                  <input
                    disabled={!canEdit}
                    value={website.frontPage.heroSecondaryCtaLabel}
                    onChange={(e) =>
                      onChangeWebsite({
                        ...website,
                        frontPage: { ...website.frontPage, heroSecondaryCtaLabel: e.target.value },
                      })
                    }
                    className={inputClass}
                  />
                </label>
                <label className="block space-y-1 text-sm">
                  <span className="font-medium">Secondary Button Tab</span>
                  <select
                    disabled={!canEdit}
                    value={website.frontPage.heroSecondaryCtaPath}
                    onChange={(e) =>
                      onChangeWebsite({
                        ...website,
                        frontPage: { ...website.frontPage, heroSecondaryCtaPath: e.target.value },
                      })
                    }
                    className={inputClass}
                  >
                    {INTERNAL_ROUTE_OPTIONS.map((r) => (
                      <option key={r.value} value={r.value}>
                        {r.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <ImagePickerField
                label="Hero Background Photo"
                value={website.frontPage.heroImageUrl}
                disabled={!canEdit}
                onChange={(url) =>
                  onChangeWebsite({
                    ...website,
                    frontPage: { ...website.frontPage, heroImageUrl: url },
                  })
                }
                onError={(m) => toast(m, 'error')}
              />
            </section>

            {/* Front Page Strategic Pillars */}
            <section className="space-y-3 border-t border-border pt-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-foreground">2. Front Page Navigation Pillars (01 – 03)</h3>
                  <p className="text-xs text-muted-foreground">
                    Featured cards directly beneath the hero banner linking visitors to key sections.
                  </p>
                </div>
                {canEdit && website.frontPage.pillars.length < 4 && (
                  <button
                    type="button"
                    onClick={() =>
                      onChangeWebsite({
                        ...website,
                        frontPage: {
                          ...website.frontPage,
                          pillars: [
                            ...website.frontPage.pillars,
                            {
                              num: String(website.frontPage.pillars.length + 1).padStart(2, '0'),
                              title: 'New Highlight',
                              description: 'Describe what visitors will find on this page.',
                              linkLabel: 'Explore',
                              linkTo: '/about',
                            },
                          ],
                        },
                      })
                    }
                    className="inline-flex h-8 items-center gap-1 rounded-md border border-border px-2.5 text-xs font-medium hover:bg-secondary cursor-pointer"
                  >
                    <Plus className="size-3.5" /> Add pillar
                  </button>
                )}
              </div>
              <div className="grid gap-3 md:grid-cols-3">
                {website.frontPage.pillars.map((pillar, idx) => (
                  <div key={idx} className="rounded-lg border border-border bg-muted/15 p-3.5 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <input
                        disabled={!canEdit}
                        value={pillar.num}
                        onChange={(e) => {
                          const pillars = [...website.frontPage.pillars];
                          pillars[idx] = { ...pillars[idx], num: e.target.value };
                          onChangeWebsite({
                            ...website,
                            frontPage: { ...website.frontPage, pillars },
                          });
                        }}
                        className="h-8 w-16 rounded border border-input bg-background px-2 text-xs font-mono font-bold"
                      />
                      {canEdit && website.frontPage.pillars.length > 1 && (
                        <button
                          type="button"
                          onClick={() => {
                            const pillars = website.frontPage.pillars.filter((_, i) => i !== idx);
                            onChangeWebsite({
                              ...website,
                              frontPage: { ...website.frontPage, pillars },
                            });
                          }}
                          className="text-xs text-destructive hover:underline cursor-pointer"
                        >
                          Remove
                        </button>
                      )}
                    </div>
                    <input
                      disabled={!canEdit}
                      value={pillar.title}
                      placeholder="Pillar title"
                      onChange={(e) => {
                        const pillars = [...website.frontPage.pillars];
                        pillars[idx] = { ...pillars[idx], title: e.target.value };
                        onChangeWebsite({
                          ...website,
                          frontPage: { ...website.frontPage, pillars },
                        });
                      }}
                      className={inputClass}
                    />
                    <textarea
                      rows={2}
                      disabled={!canEdit}
                      value={pillar.description}
                      placeholder="Short summary"
                      onChange={(e) => {
                        const pillars = [...website.frontPage.pillars];
                        pillars[idx] = { ...pillars[idx], description: e.target.value };
                        onChangeWebsite({
                          ...website,
                          frontPage: { ...website.frontPage, pillars },
                        });
                      }}
                      className={areaClass}
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        disabled={!canEdit}
                        value={pillar.linkLabel}
                        placeholder="Link text"
                        onChange={(e) => {
                          const pillars = [...website.frontPage.pillars];
                          pillars[idx] = { ...pillars[idx], linkLabel: e.target.value };
                          onChangeWebsite({
                            ...website,
                            frontPage: { ...website.frontPage, pillars },
                          });
                        }}
                        className="h-9 rounded-md border border-input bg-background px-2.5 text-xs"
                      />
                      <select
                        disabled={!canEdit}
                        value={pillar.linkTo}
                        onChange={(e) => {
                          const pillars = [...website.frontPage.pillars];
                          pillars[idx] = { ...pillars[idx], linkTo: e.target.value };
                          onChangeWebsite({
                            ...website,
                            frontPage: { ...website.frontPage, pillars },
                          });
                        }}
                        className="h-9 rounded-md border border-input bg-background px-2 text-xs"
                      >
                        {INTERNAL_ROUTE_OPTIONS.map((r) => (
                          <option key={r.value} value={r.value}>
                            {r.value}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* Who We Are & Shared Purpose */}
            <section className="space-y-4 border-t border-border pt-5">
              <div>
                <h3 className="text-sm font-semibold text-foreground">3. Who We Are &amp; Shared Purpose Split</h3>
                <p className="text-xs text-muted-foreground">
                  Editorial story block and shared purpose motto shown on the homepage.
                </p>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block space-y-1 text-sm">
                  <span className="font-medium">Section Eyebrow</span>
                  <input
                    disabled={!canEdit}
                    value={website.frontPage.purposeEyebrow}
                    onChange={(e) =>
                      onChangeWebsite({
                        ...website,
                        frontPage: { ...website.frontPage, purposeEyebrow: e.target.value },
                      })
                    }
                    className={inputClass}
                  />
                </label>
                <label className="block space-y-1 text-sm">
                  <span className="font-medium">Shared Purpose Motto</span>
                  <input
                    disabled={!canEdit}
                    value={settings.sharedPurpose}
                    onChange={(e) => onChangeCoreSettings({ sharedPurpose: e.target.value })}
                    className={inputClass}
                  />
                </label>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block space-y-1 text-sm">
                  <span className="font-medium">Section Headline</span>
                  <input
                    disabled={!canEdit}
                    value={website.frontPage.purposeHeadline}
                    onChange={(e) =>
                      onChangeWebsite({
                        ...website,
                        frontPage: { ...website.frontPage, purposeHeadline: e.target.value },
                      })
                    }
                    className={inputClass}
                  />
                </label>
                <label className="block space-y-1 text-sm">
                  <span className="font-medium">Link Button Text</span>
                  <input
                    disabled={!canEdit}
                    value={website.frontPage.purposeCtaLabel}
                    onChange={(e) =>
                      onChangeWebsite({
                        ...website,
                        frontPage: { ...website.frontPage, purposeCtaLabel: e.target.value },
                      })
                    }
                    className={inputClass}
                  />
                </label>
              </div>
              <label className="block space-y-1 text-sm">
                <span className="font-medium">Narrative Paragraph</span>
                <textarea
                  rows={3}
                  disabled={!canEdit}
                  value={website.frontPage.purposeBody}
                  onChange={(e) =>
                    onChangeWebsite({
                      ...website,
                      frontPage: { ...website.frontPage, purposeBody: e.target.value },
                    })
                  }
                  className={areaClass}
                />
              </label>
              <ImagePickerField
                label="Editorial Feature Photo"
                value={website.frontPage.purposeImageUrl}
                disabled={!canEdit}
                onChange={(url) =>
                  onChangeWebsite({
                    ...website,
                    frontPage: { ...website.frontPage, purposeImageUrl: url },
                  })
                }
                onError={(m) => toast(m, 'error')}
              />
            </section>

            {/* Key Group Highlights */}
            <section className="space-y-3 border-t border-border pt-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-foreground">4. Key Group Highlights Strip</h3>
                  <p className="text-xs text-muted-foreground">
                    Four concise capability / regional fact blocks displayed on the front page.
                  </p>
                </div>
                {canEdit && website.frontPage.stats.length < 4 && (
                  <button
                    type="button"
                    onClick={() =>
                      onChangeWebsite({
                        ...website,
                        frontPage: {
                          ...website.frontPage,
                          stats: [
                            ...website.frontPage.stats,
                            { value: 'Key Value', label: 'Fact Title', detail: 'Brief factual explanation.' },
                          ],
                        },
                      })
                    }
                    className="inline-flex h-8 items-center gap-1 rounded-md border border-border px-2.5 text-xs font-medium hover:bg-secondary cursor-pointer"
                  >
                    <Plus className="size-3.5" /> Add highlight
                  </button>
                )}
              </div>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {website.frontPage.stats.map((st, idx) => (
                  <div key={idx} className="rounded-lg border border-border bg-muted/15 p-3 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold uppercase text-muted-foreground">
                        Block #{idx + 1}
                      </span>
                      {canEdit && website.frontPage.stats.length > 1 && (
                        <button
                          type="button"
                          onClick={() =>
                            onChangeWebsite({
                              ...website,
                              frontPage: {
                                ...website.frontPage,
                                stats: website.frontPage.stats.filter((_, i) => i !== idx),
                              },
                            })
                          }
                          className="text-[11px] text-destructive hover:underline cursor-pointer"
                        >
                          Remove
                        </button>
                      )}
                    </div>
                    <input
                      disabled={!canEdit}
                      value={st.value}
                      placeholder="Headline value"
                      onChange={(e) => {
                        const stats = [...website.frontPage.stats];
                        stats[idx] = { ...stats[idx], value: e.target.value };
                        onChangeWebsite({ ...website, frontPage: { ...website.frontPage, stats } });
                      }}
                      className={inputClass}
                    />
                    <input
                      disabled={!canEdit}
                      value={st.label}
                      placeholder="Label"
                      onChange={(e) => {
                        const stats = [...website.frontPage.stats];
                        stats[idx] = { ...stats[idx], label: e.target.value };
                        onChangeWebsite({ ...website, frontPage: { ...website.frontPage, stats } });
                      }}
                      className={inputClass}
                    />
                    <textarea
                      rows={2}
                      disabled={!canEdit}
                      value={st.detail}
                      placeholder="Description"
                      onChange={(e) => {
                        const stats = [...website.frontPage.stats];
                        stats[idx] = { ...stats[idx], detail: e.target.value };
                        onChangeWebsite({ ...website, frontPage: { ...website.frontPage, stats } });
                      }}
                      className={areaClass}
                    />
                  </div>
                ))}
              </div>
            </section>

            {/* Enterprises & Opportunities Section Copy */}
            <section className="space-y-4 border-t border-border pt-5">
              <h3 className="text-sm font-semibold text-foreground">5. Businesses Portfolio &amp; Careers Banner</h3>
              <div className="grid gap-4 sm:grid-cols-3">
                <label className="block space-y-1 text-sm">
                  <span className="font-medium">Portfolio Eyebrow</span>
                  <input
                    disabled={!canEdit}
                    value={website.frontPage.businessesEyebrow}
                    onChange={(e) =>
                      onChangeWebsite({
                        ...website,
                        frontPage: { ...website.frontPage, businessesEyebrow: e.target.value },
                      })
                    }
                    className={inputClass}
                  />
                </label>
                <label className="block space-y-1 text-sm sm:col-span-2">
                  <span className="font-medium">Portfolio Headline</span>
                  <input
                    disabled={!canEdit}
                    value={website.frontPage.businessesHeadline}
                    onChange={(e) =>
                      onChangeWebsite({
                        ...website,
                        frontPage: { ...website.frontPage, businessesHeadline: e.target.value },
                      })
                    }
                    className={inputClass}
                  />
                </label>
              </div>
              <label className="block space-y-1 text-sm">
                <span className="font-medium">Portfolio Subtext</span>
                <input
                  disabled={!canEdit}
                  value={website.frontPage.businessesSubtext}
                  onChange={(e) =>
                    onChangeWebsite({
                      ...website,
                      frontPage: { ...website.frontPage, businessesSubtext: e.target.value },
                    })
                  }
                  className={inputClass}
                />
              </label>

              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block space-y-1 text-sm">
                  <span className="font-medium">Opportunities Eyebrow</span>
                  <input
                    disabled={!canEdit}
                    value={website.frontPage.opportunitiesEyebrow}
                    onChange={(e) =>
                      onChangeWebsite({
                        ...website,
                        frontPage: { ...website.frontPage, opportunitiesEyebrow: e.target.value },
                      })
                    }
                    className={inputClass}
                  />
                </label>
                <label className="block space-y-1 text-sm">
                  <span className="font-medium">Opportunities Headline</span>
                  <input
                    disabled={!canEdit}
                    value={website.frontPage.opportunitiesHeadline}
                    onChange={(e) =>
                      onChangeWebsite({
                        ...website,
                        frontPage: { ...website.frontPage, opportunitiesHeadline: e.target.value },
                      })
                    }
                    className={inputClass}
                  />
                </label>
              </div>
              <label className="block space-y-1 text-sm">
                <span className="font-medium">Opportunities Description</span>
                <textarea
                  rows={2}
                  disabled={!canEdit}
                  value={website.frontPage.opportunitiesBody}
                  onChange={(e) =>
                    onChangeWebsite({
                      ...website,
                      frontPage: { ...website.frontPage, opportunitiesBody: e.target.value },
                    })
                  }
                  className={areaClass}
                />
              </label>
            </section>
          </div>
        )}

        {subTab === 'about' && (
          <div className="space-y-6">
            <div className="grid gap-4 sm:grid-cols-3">
              <label className="block space-y-1 text-sm">
                <span className="font-medium">Banner Eyebrow</span>
                <input
                  disabled={!canEdit}
                  value={website.aboutPage.eyebrow}
                  onChange={(e) =>
                    onChangeWebsite({
                      ...website,
                      aboutPage: { ...website.aboutPage, eyebrow: e.target.value },
                    })
                  }
                  className={inputClass}
                />
              </label>
              <label className="block space-y-1 text-sm sm:col-span-2">
                <span className="font-medium">Banner Title</span>
                <input
                  disabled={!canEdit}
                  value={website.aboutPage.title}
                  onChange={(e) =>
                    onChangeWebsite({
                      ...website,
                      aboutPage: { ...website.aboutPage, title: e.target.value },
                    })
                  }
                  className={inputClass}
                />
              </label>
            </div>
            <label className="block space-y-1 text-sm">
              <span className="font-medium">Banner Description</span>
              <textarea
                rows={2}
                disabled={!canEdit}
                value={website.aboutPage.description}
                onChange={(e) =>
                  onChangeWebsite({
                    ...website,
                    aboutPage: { ...website.aboutPage, description: e.target.value },
                  })
                }
                className={areaClass}
              />
            </label>

            <div className="border-t border-border pt-5 space-y-4">
              <h3 className="text-sm font-semibold text-foreground">Company Story &amp; Imagery</h3>
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block space-y-1 text-sm">
                  <span className="font-medium">Story Eyebrow</span>
                  <input
                    disabled={!canEdit}
                    value={website.aboutPage.storyEyebrow}
                    onChange={(e) =>
                      onChangeWebsite({
                        ...website,
                        aboutPage: { ...website.aboutPage, storyEyebrow: e.target.value },
                      })
                    }
                    className={inputClass}
                  />
                </label>
                <label className="block space-y-1 text-sm">
                  <span className="font-medium">Story Headline</span>
                  <input
                    disabled={!canEdit}
                    value={website.aboutPage.storyHeadline}
                    onChange={(e) =>
                      onChangeWebsite({
                        ...website,
                        aboutPage: { ...website.aboutPage, storyHeadline: e.target.value },
                      })
                    }
                    className={inputClass}
                  />
                </label>
              </div>
              <label className="block space-y-1 text-sm">
                <span className="font-medium">Story Narrative (separate paragraphs with a blank line)</span>
                <textarea
                  rows={5}
                  disabled={!canEdit}
                  value={website.aboutPage.storyBody}
                  onChange={(e) =>
                    onChangeWebsite({
                      ...website,
                      aboutPage: { ...website.aboutPage, storyBody: e.target.value },
                    })
                  }
                  className={areaClass}
                />
              </label>
              <ImagePickerField
                label="About Page Feature Photo"
                value={website.aboutPage.storyImageUrl}
                disabled={!canEdit}
                onChange={(url) =>
                  onChangeWebsite({
                    ...website,
                    aboutPage: { ...website.aboutPage, storyImageUrl: url },
                  })
                }
                onError={(m) => toast(m, 'error')}
              />
            </div>

            <div className="border-t border-border pt-5 grid gap-4 sm:grid-cols-2">
              <div className="rounded-lg border border-border bg-muted/15 p-4 space-y-2.5">
                <input
                  disabled={!canEdit}
                  value={website.aboutPage.missionTitle}
                  onChange={(e) =>
                    onChangeWebsite({
                      ...website,
                      aboutPage: { ...website.aboutPage, missionTitle: e.target.value },
                    })
                  }
                  className={inputClass}
                  placeholder="Mission Title"
                />
                <textarea
                  rows={3}
                  disabled={!canEdit}
                  value={website.aboutPage.missionBody}
                  onChange={(e) =>
                    onChangeWebsite({
                      ...website,
                      aboutPage: { ...website.aboutPage, missionBody: e.target.value },
                    })
                  }
                  className={areaClass}
                />
              </div>
              <div className="rounded-lg border border-border bg-muted/15 p-4 space-y-2.5">
                <input
                  disabled={!canEdit}
                  value={website.aboutPage.visionTitle}
                  onChange={(e) =>
                    onChangeWebsite({
                      ...website,
                      aboutPage: { ...website.aboutPage, visionTitle: e.target.value },
                    })
                  }
                  className={inputClass}
                  placeholder="Vision Title"
                />
                <textarea
                  rows={3}
                  disabled={!canEdit}
                  value={website.aboutPage.visionBody}
                  onChange={(e) =>
                    onChangeWebsite({
                      ...website,
                      aboutPage: { ...website.aboutPage, visionBody: e.target.value },
                    })
                  }
                  className={areaClass}
                />
              </div>
            </div>

            <div className="border-t border-border pt-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-sm font-semibold text-foreground">Core Values / Standards</label>
                {canEdit && website.aboutPage.values.length < 6 && (
                  <button
                    type="button"
                    onClick={() =>
                      onChangeWebsite({
                        ...website,
                        aboutPage: {
                          ...website.aboutPage,
                          values: [
                            ...website.aboutPage.values,
                            { title: 'New Core Value', description: 'Describe how this principle guides customer service.' },
                          ],
                        },
                      })
                    }
                    className="inline-flex h-8 items-center gap-1 rounded-md border border-border px-2.5 text-xs font-medium hover:bg-secondary cursor-pointer"
                  >
                    <Plus className="size-3.5" /> Add value
                  </button>
                )}
              </div>
              <input
                disabled={!canEdit}
                value={website.aboutPage.valuesHeadline}
                onChange={(e) =>
                  onChangeWebsite({
                    ...website,
                    aboutPage: { ...website.aboutPage, valuesHeadline: e.target.value },
                  })
                }
                className={inputClass}
                placeholder="Values section headline"
              />
              <div className="grid gap-3 md:grid-cols-3">
                {website.aboutPage.values.map((val, idx) => (
                  <div key={idx} className="rounded-lg border border-border bg-muted/15 p-3 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold uppercase text-muted-foreground">
                        Value #{idx + 1}
                      </span>
                      {canEdit && website.aboutPage.values.length > 1 && (
                        <button
                          type="button"
                          onClick={() =>
                            onChangeWebsite({
                              ...website,
                              aboutPage: {
                                ...website.aboutPage,
                                values: website.aboutPage.values.filter((_, i) => i !== idx),
                              },
                            })
                          }
                          className="text-[11px] text-destructive hover:underline cursor-pointer"
                        >
                          Remove
                        </button>
                      )}
                    </div>
                    <input
                      disabled={!canEdit}
                      value={val.title}
                      onChange={(e) => {
                        const values = [...website.aboutPage.values];
                        values[idx] = { ...values[idx], title: e.target.value };
                        onChangeWebsite({ ...website, aboutPage: { ...website.aboutPage, values } });
                      }}
                      className={inputClass}
                    />
                    <textarea
                      rows={3}
                      disabled={!canEdit}
                      value={val.description}
                      onChange={(e) => {
                        const values = [...website.aboutPage.values];
                        values[idx] = { ...values[idx], description: e.target.value };
                        onChangeWebsite({ ...website, aboutPage: { ...website.aboutPage, values } });
                      }}
                      className={areaClass}
                    />
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {subTab === 'board' && (
          <div className="space-y-6">
            <div className="grid gap-4 sm:grid-cols-3">
              <label className="block space-y-1 text-sm">
                <span className="font-medium">Banner Eyebrow</span>
                <input
                  disabled={!canEdit}
                  value={website.boardPage.eyebrow}
                  onChange={(e) =>
                    onChangeWebsite({
                      ...website,
                      boardPage: { ...website.boardPage, eyebrow: e.target.value },
                    })
                  }
                  className={inputClass}
                />
              </label>
              <label className="block space-y-1 text-sm sm:col-span-2">
                <span className="font-medium">Banner Title</span>
                <input
                  disabled={!canEdit}
                  value={website.boardPage.title}
                  onChange={(e) =>
                    onChangeWebsite({
                      ...website,
                      boardPage: { ...website.boardPage, title: e.target.value },
                    })
                  }
                  className={inputClass}
                />
              </label>
            </div>
            <label className="block space-y-1 text-sm">
              <span className="font-medium">Banner Description</span>
              <textarea
                rows={2}
                disabled={!canEdit}
                value={website.boardPage.description}
                onChange={(e) =>
                  onChangeWebsite({
                    ...website,
                    boardPage: { ...website.boardPage, description: e.target.value },
                  })
                }
                className={areaClass}
              />
            </label>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block space-y-1 text-sm">
                <span className="font-medium">Leadership Intro Headline</span>
                <input
                  disabled={!canEdit}
                  value={website.boardPage.introHeadline}
                  onChange={(e) =>
                    onChangeWebsite({
                      ...website,
                      boardPage: { ...website.boardPage, introHeadline: e.target.value },
                    })
                  }
                  className={inputClass}
                />
              </label>
              <label className="block space-y-1 text-sm">
                <span className="font-medium">Governance Highlight Note</span>
                <input
                  disabled={!canEdit}
                  value={website.boardPage.governanceNote}
                  onChange={(e) =>
                    onChangeWebsite({
                      ...website,
                      boardPage: { ...website.boardPage, governanceNote: e.target.value },
                    })
                  }
                  className={inputClass}
                />
              </label>
            </div>
            <label className="block space-y-1 text-sm">
              <span className="font-medium">Leadership Intro Body</span>
              <textarea
                rows={2}
                disabled={!canEdit}
                value={website.boardPage.introBody}
                onChange={(e) =>
                  onChangeWebsite({
                    ...website,
                    boardPage: { ...website.boardPage, introBody: e.target.value },
                  })
                }
                className={areaClass}
              />
            </label>

            {/* Board Members CRUD */}
            <div className="border-t border-border pt-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-foreground">
                    Board Members Displayed on Website ({boardDraft.length})
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    Add directors, upload portraits, reorder hierarchy, or update executive titles and bios.
                  </p>
                </div>
                {canEdit && (
                  <button
                    type="button"
                    onClick={() => {
                      setBoardDraft((prev) => [
                        ...prev,
                        {
                          id: `bm-${Date.now()}`,
                          name: 'New Director',
                          role: 'Board Member',
                          bio: '',
                          photoUrl: '',
                        },
                      ]);
                      setBoardDirty(true);
                    }}
                    className="inline-flex h-9 items-center gap-1.5 rounded-md bg-primary px-3 text-xs font-semibold text-primary-foreground hover:bg-primary/90 cursor-pointer"
                  >
                    <Plus className="size-3.5" /> Add Director
                  </button>
                )}
              </div>

              <div className="space-y-3">
                {boardDraft.map((m, idx) => (
                  <div
                    key={m.id}
                    className="rounded-lg border border-border bg-muted/15 p-4 space-y-3"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="flex items-center gap-3">
                        {m.photoUrl ? (
                          <img
                            src={m.photoUrl}
                            alt={m.name}
                            className="size-14 shrink-0 rounded-full object-cover border border-border"
                          />
                        ) : (
                          <div className="flex size-14 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-bold text-primary-foreground">
                            {(m.name || 'D')
                              .split(/\s+/)
                              .slice(0, 2)
                              .map((p) => p[0]?.toUpperCase() || '')
                              .join('')}
                          </div>
                        )}
                        {canEdit && (
                          <div className="flex flex-wrap items-center gap-2">
                            <label className="inline-flex h-8 items-center gap-1 rounded border border-border bg-background px-2.5 text-xs font-medium hover:bg-secondary cursor-pointer">
                              <Upload className="size-3" />
                              Portrait
                              <input
                                type="file"
                                accept="image/png,image/jpeg,image/webp"
                                className="hidden"
                                onChange={(e) => {
                                  const f = e.target.files?.[0];
                                  e.target.value = '';
                                  void handleBoardPhoto(m.id, f);
                                }}
                              />
                            </label>
                            {m.photoUrl && (
                              <button
                                type="button"
                                onClick={() => {
                                  setBoardDraft((prev) =>
                                    prev.map((x) => (x.id === m.id ? { ...x, photoUrl: '' } : x))
                                  );
                                  setBoardDirty(true);
                                }}
                                className="text-xs text-destructive hover:underline cursor-pointer"
                              >
                                Clear photo
                              </button>
                            )}
                          </div>
                        )}
                      </div>

                      {canEdit && (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => moveBoardMember(idx, -1)}
                            className="inline-flex size-8 items-center justify-center rounded border border-border bg-background hover:bg-secondary disabled:opacity-40 cursor-pointer"
                            title="Move up"
                          >
                            <ArrowUp className="size-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === boardDraft.length - 1}
                            onClick={() => moveBoardMember(idx, 1)}
                            className="inline-flex size-8 items-center justify-center rounded border border-border bg-background hover:bg-secondary disabled:opacity-40 cursor-pointer"
                            title="Move down"
                          >
                            <ArrowDown className="size-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setBoardDraft((prev) => prev.filter((x) => x.id !== m.id));
                              setBoardDirty(true);
                            }}
                            className="inline-flex size-8 items-center justify-center rounded border border-destructive/30 text-destructive hover:bg-destructive/10 cursor-pointer"
                            title="Remove director"
                          >
                            <Trash2 className="size-3.5" />
                          </button>
                        </div>
                      )}
                    </div>

                    <div className="grid gap-3 sm:grid-cols-2">
                      <label className="block space-y-1 text-xs">
                        <span className="font-medium text-muted-foreground">Full Name</span>
                        <input
                          disabled={!canEdit}
                          value={m.name}
                          onChange={(e) => {
                            setBoardDraft((prev) =>
                              prev.map((x) => (x.id === m.id ? { ...x, name: e.target.value } : x))
                            );
                            setBoardDirty(true);
                          }}
                          className={inputClass}
                        />
                      </label>
                      <label className="block space-y-1 text-xs">
                        <span className="font-medium text-muted-foreground">Title / Role</span>
                        <input
                          disabled={!canEdit}
                          value={m.role}
                          onChange={(e) => {
                            setBoardDraft((prev) =>
                              prev.map((x) => (x.id === m.id ? { ...x, role: e.target.value } : x))
                            );
                            setBoardDirty(true);
                          }}
                          className={inputClass}
                        />
                      </label>
                    </div>
                    <label className="block space-y-1 text-xs">
                      <span className="font-medium text-muted-foreground">Executive Biography</span>
                      <textarea
                        rows={2}
                        disabled={!canEdit}
                        value={m.bio}
                        onChange={(e) => {
                          setBoardDraft((prev) =>
                            prev.map((x) => (x.id === m.id ? { ...x, bio: e.target.value } : x))
                          );
                          setBoardDirty(true);
                        }}
                        className={areaClass}
                      />
                    </label>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {subTab === 'contact' && (
          <div className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-3">
              <label className="block space-y-1 text-sm">
                <span className="font-medium">Banner Eyebrow</span>
                <input
                  disabled={!canEdit}
                  value={website.contactPage.eyebrow}
                  onChange={(e) =>
                    onChangeWebsite({
                      ...website,
                      contactPage: { ...website.contactPage, eyebrow: e.target.value },
                    })
                  }
                  className={inputClass}
                />
              </label>
              <label className="block space-y-1 text-sm sm:col-span-2">
                <span className="font-medium">Banner Title</span>
                <input
                  disabled={!canEdit}
                  value={website.contactPage.title}
                  onChange={(e) =>
                    onChangeWebsite({
                      ...website,
                      contactPage: { ...website.contactPage, title: e.target.value },
                    })
                  }
                  className={inputClass}
                />
              </label>
            </div>
            <label className="block space-y-1 text-sm">
              <span className="font-medium">Banner Description</span>
              <textarea
                rows={2}
                disabled={!canEdit}
                value={website.contactPage.description}
                onChange={(e) =>
                  onChangeWebsite({
                    ...website,
                    contactPage: { ...website.contactPage, description: e.target.value },
                  })
                }
                className={areaClass}
              />
            </label>

            <div className="border-t border-border pt-5 grid gap-4 sm:grid-cols-2">
              <label className="block space-y-1 text-sm">
                <span className="font-medium">Enquiry Form Heading</span>
                <input
                  disabled={!canEdit}
                  value={website.contactPage.formHeading}
                  onChange={(e) =>
                    onChangeWebsite({
                      ...website,
                      contactPage: { ...website.contactPage, formHeading: e.target.value },
                    })
                  }
                  className={inputClass}
                />
              </label>
              <label className="block space-y-1 text-sm">
                <span className="font-medium">Working Hours Label</span>
                <input
                  disabled={!canEdit}
                  value={website.contactPage.workingHours}
                  onChange={(e) =>
                    onChangeWebsite({
                      ...website,
                      contactPage: { ...website.contactPage, workingHours: e.target.value },
                    })
                  }
                  className={inputClass}
                />
              </label>
              <label className="block space-y-1 text-sm sm:col-span-2">
                <span className="font-medium">Enquiry Form Helper Note</span>
                <input
                  disabled={!canEdit}
                  value={website.contactPage.formDescription}
                  onChange={(e) =>
                    onChangeWebsite({
                      ...website,
                      contactPage: { ...website.contactPage, formDescription: e.target.value },
                    })
                  }
                  className={inputClass}
                />
              </label>
            </div>

            <div className="border-t border-border pt-5 grid gap-4 sm:grid-cols-2">
              <label className="block space-y-1 text-sm">
                <span className="font-medium">Right Column Eyebrow</span>
                <input
                  disabled={!canEdit}
                  value={website.contactPage.officeEyebrow}
                  onChange={(e) =>
                    onChangeWebsite({
                      ...website,
                      contactPage: { ...website.contactPage, officeEyebrow: e.target.value },
                    })
                  }
                  className={inputClass}
                />
              </label>
              <label className="block space-y-1 text-sm">
                <span className="font-medium">Right Column Heading</span>
                <input
                  disabled={!canEdit}
                  value={website.contactPage.officeHeading}
                  onChange={(e) =>
                    onChangeWebsite({
                      ...website,
                      contactPage: { ...website.contactPage, officeHeading: e.target.value },
                    })
                  }
                  className={inputClass}
                />
              </label>
              <label className="block space-y-1 text-sm sm:col-span-2">
                <span className="font-medium">Right Column Description</span>
                <textarea
                  rows={2}
                  disabled={!canEdit}
                  value={website.contactPage.officeDescription}
                  onChange={(e) =>
                    onChangeWebsite({
                      ...website,
                      contactPage: { ...website.contactPage, officeDescription: e.target.value },
                    })
                  }
                  className={areaClass}
                />
              </label>
              <label className="block space-y-1 text-sm sm:col-span-2">
                <span className="font-medium">Default WhatsApp Floating Chat Message</span>
                <input
                  disabled={!canEdit}
                  value={website.contactPage.whatsappGreeting}
                  onChange={(e) =>
                    onChangeWebsite({
                      ...website,
                      contactPage: { ...website.contactPage, whatsappGreeting: e.target.value },
                    })
                  }
                  className={inputClass}
                />
              </label>
            </div>
          </div>
        )}

        {subTab === 'careers' && (
          <div className="space-y-7">
            {/* Job Vacancies Tab */}
            <section className="space-y-4">
              <div className="flex items-center gap-2 border-b border-border pb-2">
                <Briefcase className="size-4 text-primary" />
                <h3 className="text-sm font-semibold text-foreground">Job Vacancies Tab (/vacancies)</h3>
              </div>
              <div className="grid gap-4 sm:grid-cols-3">
                <label className="block space-y-1 text-sm">
                  <span className="font-medium">Banner Eyebrow</span>
                  <input
                    disabled={!canEdit}
                    value={website.vacanciesPage.eyebrow}
                    onChange={(e) =>
                      onChangeWebsite({
                        ...website,
                        vacanciesPage: { ...website.vacanciesPage, eyebrow: e.target.value },
                      })
                    }
                    className={inputClass}
                  />
                </label>
                <label className="block space-y-1 text-sm sm:col-span-2">
                  <span className="font-medium">Banner Title</span>
                  <input
                    disabled={!canEdit}
                    value={website.vacanciesPage.title}
                    onChange={(e) =>
                      onChangeWebsite({
                        ...website,
                        vacanciesPage: { ...website.vacanciesPage, title: e.target.value },
                      })
                    }
                    className={inputClass}
                  />
                </label>
              </div>
              <label className="block space-y-1 text-sm">
                <span className="font-medium">Banner Description</span>
                <textarea
                  rows={2}
                  disabled={!canEdit}
                  value={website.vacanciesPage.description}
                  onChange={(e) =>
                    onChangeWebsite({
                      ...website,
                      vacanciesPage: { ...website.vacanciesPage, description: e.target.value },
                    })
                  }
                  className={areaClass}
                />
              </label>
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block space-y-1 text-sm">
                  <span className="font-medium">Openings Section Heading</span>
                  <input
                    disabled={!canEdit}
                    value={website.vacanciesPage.openingsHeading}
                    onChange={(e) =>
                      onChangeWebsite({
                        ...website,
                        vacanciesPage: { ...website.vacanciesPage, openingsHeading: e.target.value },
                      })
                    }
                    className={inputClass}
                  />
                </label>
                <label className="block space-y-1 text-sm">
                  <span className="font-medium">Empty-State Title</span>
                  <input
                    disabled={!canEdit}
                    value={website.vacanciesPage.emptyTitle}
                    onChange={(e) =>
                      onChangeWebsite({
                        ...website,
                        vacanciesPage: { ...website.vacanciesPage, emptyTitle: e.target.value },
                      })
                    }
                    className={inputClass}
                  />
                </label>
                <label className="block space-y-1 text-sm">
                  <span className="font-medium">Openings Helper Note</span>
                  <input
                    disabled={!canEdit}
                    value={website.vacanciesPage.openingsNote}
                    onChange={(e) =>
                      onChangeWebsite({
                        ...website,
                        vacanciesPage: { ...website.vacanciesPage, openingsNote: e.target.value },
                      })
                    }
                    className={inputClass}
                  />
                </label>
                <label className="block space-y-1 text-sm">
                  <span className="font-medium">Empty-State Description</span>
                  <input
                    disabled={!canEdit}
                    value={website.vacanciesPage.emptyDescription}
                    onChange={(e) =>
                      onChangeWebsite({
                        ...website,
                        vacanciesPage: { ...website.vacanciesPage, emptyDescription: e.target.value },
                      })
                    }
                    className={inputClass}
                  />
                </label>
              </div>
              <label className="block space-y-1 text-sm">
                <span className="font-medium">Bottom Apprenticeship Callout</span>
                <input
                  disabled={!canEdit}
                  value={website.vacanciesPage.apprenticeshipCallout}
                  onChange={(e) =>
                    onChangeWebsite({
                      ...website,
                      vacanciesPage: { ...website.vacanciesPage, apprenticeshipCallout: e.target.value },
                    })
                  }
                  className={inputClass}
                />
              </label>
            </section>

            {/* Apprenticeship Tab */}
            <section className="space-y-4 border-t border-border pt-6">
              <div className="flex items-center gap-2 border-b border-border pb-2">
                <GraduationCap className="size-4 text-primary" />
                <h3 className="text-sm font-semibold text-foreground">Apprenticeship Tab (/apprenticeship)</h3>
              </div>
              <div className="grid gap-4 sm:grid-cols-3">
                <label className="block space-y-1 text-sm">
                  <span className="font-medium">Banner Eyebrow</span>
                  <input
                    disabled={!canEdit}
                    value={website.apprenticeshipPage.eyebrow}
                    onChange={(e) =>
                      onChangeWebsite({
                        ...website,
                        apprenticeshipPage: { ...website.apprenticeshipPage, eyebrow: e.target.value },
                      })
                    }
                    className={inputClass}
                  />
                </label>
                <label className="block space-y-1 text-sm sm:col-span-2">
                  <span className="font-medium">Banner Title</span>
                  <input
                    disabled={!canEdit}
                    value={website.apprenticeshipPage.title}
                    onChange={(e) =>
                      onChangeWebsite({
                        ...website,
                        apprenticeshipPage: { ...website.apprenticeshipPage, title: e.target.value },
                      })
                    }
                    className={inputClass}
                  />
                </label>
              </div>
              <label className="block space-y-1 text-sm">
                <span className="font-medium">Banner Description</span>
                <textarea
                  rows={2}
                  disabled={!canEdit}
                  value={website.apprenticeshipPage.description}
                  onChange={(e) =>
                    onChangeWebsite({
                      ...website,
                      apprenticeshipPage: { ...website.apprenticeshipPage, description: e.target.value },
                    })
                  }
                  className={areaClass}
                />
              </label>

              <ImagePickerField
                label="Apprenticeship Hero Banner Photo"
                value={website.apprenticeshipPage.heroImageUrl}
                disabled={!canEdit}
                onChange={(url) =>
                  onChangeWebsite({
                    ...website,
                    apprenticeshipPage: { ...website.apprenticeshipPage, heroImageUrl: url },
                  })
                }
                onError={(m) => toast(m, 'error')}
              />

              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block space-y-1 text-sm">
                  <span className="font-medium">Programmes Heading</span>
                  <input
                    disabled={!canEdit}
                    value={website.apprenticeshipPage.overviewHeading}
                    onChange={(e) =>
                      onChangeWebsite({
                        ...website,
                        apprenticeshipPage: { ...website.apprenticeshipPage, overviewHeading: e.target.value },
                      })
                    }
                    className={inputClass}
                  />
                </label>
                <label className="block space-y-1 text-sm">
                  <span className="font-medium">Programmes Subtext</span>
                  <input
                    disabled={!canEdit}
                    value={website.apprenticeshipPage.overviewDescription}
                    onChange={(e) =>
                      onChangeWebsite({
                        ...website,
                        apprenticeshipPage: { ...website.apprenticeshipPage, overviewDescription: e.target.value },
                      })
                    }
                    className={inputClass}
                  />
                </label>
              </div>

              <div className="grid gap-3 md:grid-cols-3">
                {website.apprenticeshipPage.highlights.map((h, idx) => (
                  <div key={idx} className="rounded-lg border border-border bg-muted/15 p-3 space-y-2">
                    <input
                      disabled={!canEdit}
                      value={h.title}
                      placeholder="Highlight title"
                      onChange={(e) => {
                        const highlights = [...website.apprenticeshipPage.highlights];
                        highlights[idx] = { ...highlights[idx], title: e.target.value };
                        onChangeWebsite({
                          ...website,
                          apprenticeshipPage: { ...website.apprenticeshipPage, highlights },
                        });
                      }}
                      className={inputClass}
                    />
                    <textarea
                      rows={2}
                      disabled={!canEdit}
                      value={h.description}
                      placeholder="Description"
                      onChange={(e) => {
                        const highlights = [...website.apprenticeshipPage.highlights];
                        highlights[idx] = { ...highlights[idx], description: e.target.value };
                        onChangeWebsite({
                          ...website,
                          apprenticeshipPage: { ...website.apprenticeshipPage, highlights },
                        });
                      }}
                      className={areaClass}
                    />
                  </div>
                ))}
              </div>
            </section>
          </div>
        )}

        {subTab === 'advertisement' && (
          <div className="space-y-6">
            <div className="grid gap-4 sm:grid-cols-3">
              <label className="block space-y-1 text-sm">
                <span className="font-medium">Banner Eyebrow</span>
                <input
                  disabled={!canEdit}
                  value={website.advertisementPage.eyebrow}
                  onChange={(e) =>
                    onChangeWebsite({
                      ...website,
                      advertisementPage: { ...website.advertisementPage, eyebrow: e.target.value },
                    })
                  }
                  className={inputClass}
                />
              </label>
              <label className="block space-y-1 text-sm sm:col-span-2">
                <span className="font-medium">Banner Title</span>
                <input
                  disabled={!canEdit}
                  value={website.advertisementPage.title}
                  onChange={(e) =>
                    onChangeWebsite({
                      ...website,
                      advertisementPage: { ...website.advertisementPage, title: e.target.value },
                    })
                  }
                  className={inputClass}
                />
              </label>
            </div>
            <label className="block space-y-1 text-sm">
              <span className="font-medium">Banner Description</span>
              <textarea
                rows={2}
                disabled={!canEdit}
                value={website.advertisementPage.description}
                onChange={(e) =>
                  onChangeWebsite({
                    ...website,
                    advertisementPage: { ...website.advertisementPage, description: e.target.value },
                  })
                }
                className={areaClass}
              />
            </label>

            <div className="border-t border-border pt-5 space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block space-y-1 text-sm">
                  <span className="font-medium">Featured Showcase Eyebrow</span>
                  <input
                    disabled={!canEdit}
                    value={website.advertisementPage.showcaseEyebrow}
                    onChange={(e) =>
                      onChangeWebsite({
                        ...website,
                        advertisementPage: { ...website.advertisementPage, showcaseEyebrow: e.target.value },
                      })
                    }
                    className={inputClass}
                  />
                </label>
                <label className="block space-y-1 text-sm">
                  <span className="font-medium">Featured Showcase Headline</span>
                  <input
                    disabled={!canEdit}
                    value={website.advertisementPage.showcaseHeadline}
                    onChange={(e) =>
                      onChangeWebsite({
                        ...website,
                        advertisementPage: { ...website.advertisementPage, showcaseHeadline: e.target.value },
                      })
                    }
                    className={inputClass}
                  />
                </label>
              </div>
              <label className="block space-y-1 text-sm">
                <span className="font-medium">Featured Showcase Summary</span>
                <textarea
                  rows={2}
                  disabled={!canEdit}
                  value={website.advertisementPage.showcaseBody}
                  onChange={(e) =>
                    onChangeWebsite({
                      ...website,
                      advertisementPage: { ...website.advertisementPage, showcaseBody: e.target.value },
                    })
                  }
                  className={areaClass}
                />
              </label>
              <ImagePickerField
                label="Showcase Feature Image"
                value={website.advertisementPage.showcaseImageUrl}
                disabled={!canEdit}
                onChange={(url) =>
                  onChangeWebsite({
                    ...website,
                    advertisementPage: { ...website.advertisementPage, showcaseImageUrl: url },
                  })
                }
                onError={(m) => toast(m, 'error')}
              />
            </div>

            <div className="border-t border-border pt-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-foreground">
                    Promotional Campaigns &amp; Service Cards ({website.advertisementPage.adverts.length})
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    Publish custom flyers, seasonal promos, or product showcases on the Advertisement tab.
                  </p>
                </div>
                {canEdit && (
                  <button
                    type="button"
                    onClick={() =>
                      onChangeWebsite({
                        ...website,
                        advertisementPage: {
                          ...website.advertisementPage,
                          adverts: [
                            ...website.advertisementPage.adverts,
                            {
                              id: `adv-${Date.now()}`,
                              title: 'New Featured Offer',
                              category: 'Special Promo',
                              summary: 'Describe the offer, sizing, or turnaround details here.',
                              priceNote: 'Custom quote available',
                              ctaLabel: 'Request a quote',
                              ctaLink: '/contact',
                              imageUrl: WEBSITE_PRESET_IMAGES.corporateShowcase,
                              active: true,
                            },
                          ],
                        },
                      })
                    }
                    className="inline-flex h-9 items-center gap-1.5 rounded-md bg-primary px-3 text-xs font-semibold text-primary-foreground hover:bg-primary/90 cursor-pointer"
                  >
                    <Plus className="size-3.5" /> Add Advertisement
                  </button>
                )}
              </div>

              <div className="space-y-3">
                {website.advertisementPage.adverts.map((ad, idx) => (
                  <div key={ad.id} className="rounded-lg border border-border bg-muted/15 p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        {ad.imageUrl && (
                          <img
                            src={ad.imageUrl}
                            alt={ad.title}
                            referrerPolicy="no-referrer"
                            className="h-12 w-16 rounded object-cover border border-border"
                          />
                        )}
                        {canEdit && (
                          <label className="inline-flex h-8 items-center gap-1 rounded border border-border bg-background px-2.5 text-xs font-medium hover:bg-secondary cursor-pointer">
                            <Upload className="size-3" /> Upload flyer/photo
                            <input
                              type="file"
                              accept="image/png,image/jpeg,image/webp"
                              className="hidden"
                              onChange={(e) => {
                                const f = e.target.files?.[0];
                                e.target.value = '';
                                void handleAdvertImageUpload(ad.id, f);
                              }}
                            />
                          </label>
                        )}
                      </div>
                      {canEdit && (
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              const adverts = [...website.advertisementPage.adverts];
                              adverts[idx] = { ...adverts[idx], active: !ad.active };
                              onChangeWebsite({
                                ...website,
                                advertisementPage: { ...website.advertisementPage, adverts },
                              });
                            }}
                            className={`inline-flex h-8 items-center gap-1 rounded border px-2.5 text-xs font-medium cursor-pointer ${
                              ad.active
                                ? 'border-emerald-600/30 bg-emerald-500/10 text-emerald-700'
                                : 'border-border bg-background text-muted-foreground'
                            }`}
                          >
                            {ad.active ? <Eye className="size-3.5" /> : <EyeOff className="size-3.5" />}
                            {ad.active ? 'Visible' : 'Hidden'}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              onChangeWebsite({
                                ...website,
                                advertisementPage: {
                                  ...website.advertisementPage,
                                  adverts: website.advertisementPage.adverts.filter((x) => x.id !== ad.id),
                                },
                              })
                            }
                            className="inline-flex size-8 items-center justify-center rounded border border-destructive/30 text-destructive hover:bg-destructive/10 cursor-pointer"
                            title="Delete advert"
                          >
                            <Trash2 className="size-3.5" />
                          </button>
                        </div>
                      )}
                    </div>

                    <div className="grid gap-3 sm:grid-cols-3">
                      <input
                        disabled={!canEdit}
                        value={ad.title}
                        placeholder="Offer / service title"
                        onChange={(e) => {
                          const adverts = [...website.advertisementPage.adverts];
                          adverts[idx] = { ...adverts[idx], title: e.target.value };
                          onChangeWebsite({
                            ...website,
                            advertisementPage: { ...website.advertisementPage, adverts },
                          });
                        }}
                        className={inputClass}
                      />
                      <input
                        disabled={!canEdit}
                        value={ad.category}
                        placeholder="Category"
                        onChange={(e) => {
                          const adverts = [...website.advertisementPage.adverts];
                          adverts[idx] = { ...adverts[idx], category: e.target.value };
                          onChangeWebsite({
                            ...website,
                            advertisementPage: { ...website.advertisementPage, adverts },
                          });
                        }}
                        className={inputClass}
                      />
                      <input
                        disabled={!canEdit}
                        value={ad.priceNote || ''}
                        placeholder="Price or rate note"
                        onChange={(e) => {
                          const adverts = [...website.advertisementPage.adverts];
                          adverts[idx] = { ...adverts[idx], priceNote: e.target.value };
                          onChangeWebsite({
                            ...website,
                            advertisementPage: { ...website.advertisementPage, adverts },
                          });
                        }}
                        className={inputClass}
                      />
                    </div>
                    <textarea
                      rows={2}
                      disabled={!canEdit}
                      value={ad.summary}
                      placeholder="Detailed promotional description"
                      onChange={(e) => {
                        const adverts = [...website.advertisementPage.adverts];
                        adverts[idx] = { ...adverts[idx], summary: e.target.value };
                        onChangeWebsite({
                          ...website,
                          advertisementPage: { ...website.advertisementPage, adverts },
                        });
                      }}
                      className={areaClass}
                    />
                    <div className="grid gap-3 sm:grid-cols-2">
                      <input
                        disabled={!canEdit}
                        value={ad.ctaLabel}
                        placeholder="CTA button text"
                        onChange={(e) => {
                          const adverts = [...website.advertisementPage.adverts];
                          adverts[idx] = { ...adverts[idx], ctaLabel: e.target.value };
                          onChangeWebsite({
                            ...website,
                            advertisementPage: { ...website.advertisementPage, adverts },
                          });
                        }}
                        className={inputClass}
                      />
                      <select
                        disabled={!canEdit}
                        value={ad.ctaLink}
                        onChange={(e) => {
                          const adverts = [...website.advertisementPage.adverts];
                          adverts[idx] = { ...adverts[idx], ctaLink: e.target.value };
                          onChangeWebsite({
                            ...website,
                            advertisementPage: { ...website.advertisementPage, adverts },
                          });
                        }}
                        className={inputClass}
                      >
                        {INTERNAL_ROUTE_OPTIONS.map((r) => (
                          <option key={r.value} value={r.value}>
                            {r.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {subTab === 'location' && (
          <div className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-3">
              <label className="block space-y-1 text-sm">
                <span className="font-medium">Banner Eyebrow</span>
                <input
                  disabled={!canEdit}
                  value={website.locationPage.eyebrow}
                  onChange={(e) =>
                    onChangeWebsite({
                      ...website,
                      locationPage: { ...website.locationPage, eyebrow: e.target.value },
                    })
                  }
                  className={inputClass}
                />
              </label>
              <label className="block space-y-1 text-sm sm:col-span-2">
                <span className="font-medium">Banner Title</span>
                <input
                  disabled={!canEdit}
                  value={website.locationPage.title}
                  onChange={(e) =>
                    onChangeWebsite({
                      ...website,
                      locationPage: { ...website.locationPage, title: e.target.value },
                    })
                  }
                  className={inputClass}
                />
              </label>
            </div>
            <label className="block space-y-1 text-sm">
              <span className="font-medium">Banner Description</span>
              <textarea
                rows={2}
                disabled={!canEdit}
                value={website.locationPage.description}
                onChange={(e) =>
                  onChangeWebsite({
                    ...website,
                    locationPage: { ...website.locationPage, description: e.target.value },
                  })
                }
                className={areaClass}
              />
            </label>

            <div className="border-t border-border pt-5 grid gap-4 sm:grid-cols-2">
              <label className="block space-y-1 text-sm">
                <span className="font-medium">Headquarters Section Eyebrow</span>
                <input
                  disabled={!canEdit}
                  value={website.locationPage.hqEyebrow}
                  onChange={(e) =>
                    onChangeWebsite({
                      ...website,
                      locationPage: { ...website.locationPage, hqEyebrow: e.target.value },
                    })
                  }
                  className={inputClass}
                />
              </label>
              <label className="block space-y-1 text-sm">
                <span className="font-medium">Headquarters Section Title</span>
                <input
                  disabled={!canEdit}
                  value={website.locationPage.hqTitle}
                  onChange={(e) =>
                    onChangeWebsite({
                      ...website,
                      locationPage: { ...website.locationPage, hqTitle: e.target.value },
                    })
                  }
                  className={inputClass}
                />
              </label>
              <label className="block space-y-1 text-sm">
                <span className="font-medium">Nearest Landmarks</span>
                <input
                  disabled={!canEdit}
                  value={website.locationPage.landmarks}
                  onChange={(e) =>
                    onChangeWebsite({
                      ...website,
                      locationPage: { ...website.locationPage, landmarks: e.target.value },
                    })
                  }
                  className={inputClass}
                />
              </label>
              <label className="block space-y-1 text-sm">
                <span className="font-medium">Opening Hours</span>
                <input
                  disabled={!canEdit}
                  value={website.locationPage.openingHours}
                  onChange={(e) =>
                    onChangeWebsite({
                      ...website,
                      locationPage: { ...website.locationPage, openingHours: e.target.value },
                    })
                  }
                  className={inputClass}
                />
              </label>
            </div>
            <label className="block space-y-1 text-sm">
              <span className="font-medium">Visitor Directions Note</span>
              <textarea
                rows={2}
                disabled={!canEdit}
                value={website.locationPage.directionsNote}
                onChange={(e) =>
                  onChangeWebsite({
                    ...website,
                    locationPage: { ...website.locationPage, directionsNote: e.target.value },
                  })
                }
                className={areaClass}
              />
            </label>
            <label className="block space-y-1 text-sm">
              <span className="font-medium">Google Maps Directions Link (https://...)</span>
              <input
                type="url"
                disabled={!canEdit}
                value={website.locationPage.mapUrl}
                onChange={(e) =>
                  onChangeWebsite({
                    ...website,
                    locationPage: { ...website.locationPage, mapUrl: e.target.value },
                  })
                }
                placeholder="https://maps.google.com/?q=Ekumfi+Essarkyir+Ghana"
                className={inputClass}
              />
            </label>

            <div className="rounded-lg border border-border bg-muted/20 p-3 text-xs text-muted-foreground flex items-start gap-2">
              <Info className="size-4 text-primary shrink-0 mt-0.5" />
              <span>
                Active branch addresses, phone numbers, and Ghana Post GPS codes are also synced automatically from your Branches setup.
              </span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
