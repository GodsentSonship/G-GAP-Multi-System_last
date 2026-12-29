import React, { useMemo, useState } from 'react';
import { downloadOfficialLetterheadPdf } from '../lib/letterheadPdf';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowRight,
  Award,
  Briefcase,
  Calendar,
  CheckCircle2,
  ClipboardList,
  Clock,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  Gift,
  GraduationCap,
  HelpCircle,
  Kanban,
  KeyRound,
  Mail,
  MapPin,
  MessageSquare,
  Pencil,
  Phone,
  Plus,
  Save,
  Search,
  Send,
  Share2,
  ShieldCheck,
  Star,
  Table2,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { api } from '../lib/api';
import { exportCsv, formatDateTime, formatMoney } from '../lib/format';
import type {
  ApprenticeshipApplication,
  ApprenticeshipFormVoucher,
  ApprenticeshipProgramme,
  ApprenticeshipStatus,
  Business,
  CustomFormQuestion,
  DefaultStaffLoginInfo,
  GlobalSettings,
  JobApplication,
  JobApplicationStatus,
  LetterTemplate,
  Vacancy,
} from '../types/ggap';

function isExpiredYmd(dateStr?: string | null): boolean {
  const m = /^(\d{4}-\d{2}-\d{2})/.exec(String(dateStr || '').trim());
  return Boolean(m && m[1] < new Date().toISOString().slice(0, 10));
}
import {
  RichTextEditor,
  SectionedFormQuestionsBuilder,
  stripHtmlToLines,
} from './FormBuilderAndEditor';
import { ConfirmDialog, EmptyState } from './UiPrimitives';

type RecruitTab = 'applicants' | 'vacancies' | 'templates' | 'questions';
type ApprenticeTab = 'dashboard' | 'applications' | 'programmes' | 'vouchers' | 'questions';

const RECRUIT_STAGES: {
  id: JobApplicationStatus;
  label: string;
  shortLabel: string;
  accent: string;
  badge: string;
}[] = [
  {
    id: 'submitted',
    label: 'APPLIED',
    shortLabel: 'Applied',
    accent: 'border-t-slate-400',
    badge: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200',
  },
  {
    id: 'shortlisted',
    label: 'SHORTLISTED',
    shortLabel: 'Shortlisted',
    accent: 'border-t-sky-500',
    badge: 'bg-sky-50 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300',
  },
  {
    id: 'interview',
    label: 'INTERVIEW',
    shortLabel: 'Interview',
    accent: 'border-t-amber-500',
    badge: 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300',
  },
  {
    id: 'offer',
    label: 'OFFER',
    shortLabel: 'Offer',
    accent: 'border-t-violet-500',
    badge: 'bg-violet-50 text-violet-700 dark:bg-violet-950/60 dark:text-violet-300',
  },
  {
    id: 'hired',
    label: 'HIRED',
    shortLabel: 'Hired',
    accent: 'border-t-emerald-600',
    badge: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300',
  },
  {
    id: 'declined',
    label: 'REJECTED',
    shortLabel: 'Rejected',
    accent: 'border-t-rose-500',
    badge: 'bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300',
  },
];

const APPRENTICE_STAGES: {
  id: ApprenticeshipStatus;
  label: string;
  color: string;
  badge: string;
  accent: string;
}[] = [
  {
    id: 'pending',
    label: 'Awaiting decision',
    color: '#d97706',
    badge: 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300',
    accent: 'border-t-amber-500',
  },
  {
    id: 'admitted',
    label: 'Admitted',
    color: '#0284c7',
    badge: 'bg-sky-50 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300',
    accent: 'border-t-sky-500',
  },
  {
    id: 'in_training',
    label: 'In training',
    color: '#0f766e',
    badge: 'bg-teal-50 text-teal-700 dark:bg-teal-950/60 dark:text-teal-300',
    accent: 'border-t-teal-600',
  },
  {
    id: 'waitlisted',
    label: 'Waitlisted',
    color: '#64748b',
    badge: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200',
    accent: 'border-t-slate-400',
  },
  {
    id: 'graduated',
    label: 'Graduated',
    color: '#15803d',
    badge: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300',
    accent: 'border-t-emerald-600',
  },
  {
    id: 'declined',
    label: 'Declined',
    color: '#e11d48',
    badge: 'bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300',
    accent: 'border-t-rose-500',
  },
];

const TEMPLATE_CATEGORIES: { value: LetterTemplate['category']; label: string }[] = [
  { value: 'interview', label: 'Interview invite' },
  { value: 'offer', label: 'Offer letter' },
  { value: 'appointment', label: 'Appointment' },
  { value: 'rejection', label: 'Regret / Rejection' },
  { value: 'admission', label: 'Admission' },
];

const QUESTION_TYPES: { value: CustomFormQuestion['fieldType']; label: string }[] = [
  { value: 'text', label: 'Short text' },
  { value: 'textarea', label: 'Long answer' },
  { value: 'yes_no', label: 'Yes / No' },
  { value: 'select', label: 'Dropdown options (single choice)' },
  { value: 'multi_select', label: 'Multiple choice (choose many)' },
  { value: 'number', label: 'Number' },
];

function fillLetterPlaceholders(
  text: string,
  values: Record<string, string>
): string {
  return text.replace(/\{\{(\w+)\}\}/g, (_, key: string) => values[key] ?? `{{${key}}}`);
}

function formatWaPhone(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('0') && digits.length === 10) return `233${digits.slice(1)}`;
  return digits;
}

function downloadLetterPdf(
  businessName: string,
  businessSubtitle: string,
  subject: string,
  body: string,
  filename: string,
  logoUrl?: string,
  opts?: {
    business?: Business | null;
    allBusinesses?: Business[];
    globalSettings?: Partial<GlobalSettings> | null;
    letterKindLabel?: string;
    referenceNo?: string;
    recipientName?: string;
    recipientLines?: string[];
  }
) {
  const fallbackBiz = opts?.business
    ? opts.business
    : ({
        id: 'biz-letter',
        name: businessName,
        address: businessSubtitle,
        logoUrl,
      } as Business);

  void downloadOfficialLetterheadPdf({
    business: fallbackBiz,
    allBusinesses: opts?.allBusinesses,
    globalSettings: opts?.globalSettings,
    letterKindLabel: opts?.letterKindLabel || 'OFFICIAL CORRESPONDENCE',
    referenceNo: opts?.referenceNo,
    recipientName: opts?.recipientName,
    recipientLines: opts?.recipientLines,
    subject,
    body,
    filename,
  });
}

function ModalShell({
  title,
  subtitle,
  onClose,
  maxWidth = 'max-w-2xl',
  children,
}: {
  title: string;
  subtitle?: string;
  onClose: () => void;
  maxWidth?: string;
  children: React.ReactNode;
}) {
  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-3 sm:p-4 overflow-y-auto"
      onClick={onClose}
    >
      <div
        className={`w-full ${maxWidth} my-auto max-h-[92vh] flex flex-col rounded-xl border border-border bg-card text-card-foreground shadow-2xl`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-border px-5 py-4">
          <div className="min-w-0">
            <h2 className="text-lg font-bold tracking-tight truncate">{title}</h2>
            {subtitle && (
              <p className="text-xs text-muted-foreground mt-0.5 truncate">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-md p-1.5 text-muted-foreground hover:bg-secondary hover:text-foreground cursor-pointer shrink-0"
          >
            <X className="size-4" />
          </button>
        </div>
        <div className="overflow-y-auto p-5">{children}</div>
      </div>
    </div>
  );
}

// ============================================================================
// RECRUITMENT ADMIN PAGE
// ============================================================================

export function RecruitmentAdminPage() {
  const { workspace, activeBusiness, user, refreshWorkspace, refreshPublic, navigate, toast } = useApp();
  const isCeo = user?.role === 'ceo';
  const canSetOfferSavings =
    user?.role === 'ceo' ||
    user?.role === 'hr_manager' ||
    user?.role === 'business_manager' ||
    user?.role === 'branch_manager';
  const bizId = activeBusiness?.id || '';
  const currency = activeBusiness?.currency || 'GHS';

  const [tab, setTab] = useState<RecruitTab>('applicants');
  const [viewMode, setViewMode] = useState<'kanban' | 'table'>('kanban');
  const [search, setSearch] = useState('');
  const [vacancyFilter, setVacancyFilter] = useState('all');
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [dragOverStage, setDragOverStage] = useState<JobApplicationStatus | null>(null);

  // Applicant modals
  const [showAddApplicant, setShowAddApplicant] = useState(false);
  const [applicantForm, setApplicantForm] = useState({
    vacancyId: '',
    fullName: '',
    phone: '',
    email: '',
    qualifications: '',
    expectedSalary: '',
    source: 'Walk-in / Direct',
    coverNote: '',
  });
  const [selectedAppId, setSelectedAppId] = useState<string | null>(null);
  const [detailTab, setDetailTab] = useState<'overview' | 'interview' | 'letter'>('overview');
  const [interviewDraft, setInterviewDraft] = useState({
    interviewDate: '',
    interviewTime: '',
    interviewLocation: '',
    interviewNotes: '',
    expectedSalary: '',
    offeredSalary: '',
    employeeSavingsDeduction: '',
  });
  const [interviewPrompt, setInterviewPrompt] = useState<{
    app: JobApplication;
    date: string;
    time: string;
    location: string;
    notes: string;
  } | null>(null);
  const [offerPrompt, setOfferPrompt] = useState<{
    app: JobApplication;
    offeredSalary: string;
    employeeSavingsDeduction: string;
    startDate: string;
  } | null>(null);
  const [reviewDraft, setReviewDraft] = useState<{
    letterId: string;
    reason: string;
  } | null>(null);
  const [reviewBusy, setReviewBusy] = useState(false);
  const [letterTemplateId, setLetterTemplateId] = useState('');
  const [letterSubject, setLetterSubject] = useState('');
  const [letterBody, setLetterBody] = useState('');
  const [letterStartDate, setLetterStartDate] = useState(
    new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10)
  );
  const [hireModalApp, setHireModalApp] = useState<JobApplication | null>(null);
  const [issuedStaffLogin, setIssuedStaffLogin] = useState<{
    name: string;
    info: DefaultStaffLoginInfo;
  } | null>(null);
  const [hireForm, setHireForm] = useState({
    jobTitle: '',
    employmentType: 'full_time' as 'full_time' | 'part_time' | 'apprentice',
    hireDate: new Date().toISOString().slice(0, 10),
    basicSalary: '1200',
    allowances: '150',
    savingsDeduction: '0',
    ssnitMember: true,
    payoutMethod: 'momo' as 'momo' | 'bank',
    momoNetwork: 'MTN MoMo',
    momoNumber: '',
    bankName: '',
    bankAccount: '',
  });

  // Vacancy modal
  const [editingVacancy, setEditingVacancy] = useState<Vacancy | null>(null);
  const [showVacancyModal, setShowVacancyModal] = useState(false);
  const [vacancyForm, setVacancyForm] = useState({
    title: '',
    branchId: '',
    department: 'None',
    location: activeBusiness?.region || 'Any / head office',
    employmentType: 'Full time',
    proposedSalary: '0',
    slots: '1',
    closingDate: '',
    status: 'open' as 'open' | 'draft' | 'closed',
    cvRequirement: 'none' as 'none' | 'optional' | 'required',
    summary: '',
    requirements: '',
  });

  // Template modal
  const [editingTemplate, setEditingTemplate] = useState<LetterTemplate | null>(null);
  const [showTemplateModal, setShowTemplateModal] = useState(false);
  const [previewTemplate, setPreviewTemplate] = useState<LetterTemplate | null>(null);
  const [templateForm, setTemplateForm] = useState({
    name: '',
    category: 'offer' as LetterTemplate['category'],
    subject: '',
    body: '',
  });

  // Question modal
  const [showQuestionModal, setShowQuestionModal] = useState(false);
  const [questionForm, setQuestionForm] = useState({
    prompt: '',
    fieldType: 'text' as CustomFormQuestion['fieldType'],
    targetId: 'all',
    optionsText: '',
    required: true,
  });

  // Confirm delete
  const [confirmDelete, setConfirmDelete] = useState<{
    kind: 'application' | 'vacancy' | 'template' | 'question';
    id: string;
    label: string;
  } | null>(null);
  const [busy, setBusy] = useState(false);

  const vacancies = useMemo(
    () => (workspace?.vacancies || []).filter((v) => v.businessId === bizId),
    [workspace?.vacancies, bizId]
  );

  const bizBranches = useMemo(
    () => (workspace?.branches || []).filter((b) => b.businessId === bizId),
    [workspace?.branches, bizId]
  );

  const bizDepartments = useMemo(
    () => (workspace?.departments || []).filter((d) => d.businessId === bizId),
    [workspace?.departments, bizId]
  );

  const recruitFormConfig = useMemo(
    () =>
      (workspace?.applicationFormConfigs || []).find(
        (c) => c.businessId === bizId && c.scope === 'recruitment'
      ),
    [workspace?.applicationFormConfigs, bizId]
  );

  const vacancyIds = useMemo(() => new Set(vacancies.map((v) => v.id)), [vacancies]);

  const applications = useMemo(() => {
    const all = workspace?.jobApplications || [];
    return all.filter((a) => !a.vacancyId || vacancyIds.has(a.vacancyId) || vacancies.length === 0);
  }, [workspace?.jobApplications, vacancyIds, vacancies.length]);

  const templates = useMemo(
    () => (workspace?.letterTemplates || []).filter((t) => t.businessId === bizId),
    [workspace?.letterTemplates, bizId]
  );

  const questions = useMemo(
    () =>
      (workspace?.customFormQuestions || [])
        .filter((q) => q.businessId === bizId && q.scope === 'recruitment')
        .sort((a, b) => a.order - b.order),
    [workspace?.customFormQuestions, bizId]
  );

  const selectedApp = useMemo(
    () => applications.find((a) => a.id === selectedAppId) || null,
    [applications, selectedAppId]
  );

  const filteredApplications = useMemo(() => {
    const q = search.trim().toLowerCase();
    return applications.filter((a) => {
      if (vacancyFilter !== 'all' && a.vacancyId !== vacancyFilter) return false;
      if (!q) return true;
      return (
        a.fullName.toLowerCase().includes(q) ||
        a.phone.toLowerCase().includes(q) ||
        a.email.toLowerCase().includes(q) ||
        a.vacancyTitle.toLowerCase().includes(q)
      );
    });
  }, [applications, search, vacancyFilter]);

  const kpis = useMemo(() => {
    const total = applications.length;
    const unreviewed = applications.filter((a) => a.status === 'submitted' && !a.reviewed).length;
    const shortlisted = applications.filter((a) => a.status === 'shortlisted').length;
    const interview = applications.filter((a) => a.status === 'interview').length;
    const offer = applications.filter((a) => a.status === 'offer').length;
    const hired = applications.filter((a) => a.status === 'hired').length;
    return [
      { label: 'Applications', value: total },
      { label: 'New, unreviewed', value: unreviewed },
      { label: 'Shortlisted', value: shortlisted },
      { label: 'Interview', value: interview },
      { label: 'Offer', value: offer },
      { label: 'Hired', value: hired },
    ];
  }, [applications]);

  const openApplicantDetail = async (app: JobApplication, initialTab: 'overview' | 'interview' | 'letter' = 'overview') => {
    setSelectedAppId(app.id);
    setDetailTab(initialTab);
    setInterviewDraft({
      interviewDate: app.interviewDate || '',
      interviewTime: app.interviewTime || '',
      interviewLocation: app.interviewLocation || activeBusiness?.address || '',
      interviewNotes: app.interviewNotes || '',
      expectedSalary: app.expectedSalary ? String(app.expectedSalary) : '',
      offeredSalary: app.offeredSalary ? String(app.offeredSalary) : '',
      employeeSavingsDeduction:
        typeof app.employeeSavingsDeduction === 'number'
          ? String(app.employeeSavingsDeduction)
          : '',
    });
    const defaultTpl = templates.find((t) =>
      app.status === 'interview'
        ? t.category === 'interview'
        : app.status === 'offer'
          ? t.category === 'offer'
          : app.status === 'hired'
            ? t.category === 'appointment'
            : true
    ) || templates[0];
    const tplCategory = defaultTpl?.category;
    if (tplCategory === 'appointment' && (app.customAppointmentSubject || app.customAppointmentBody)) {
      if (defaultTpl) setLetterTemplateId(defaultTpl.id);
      setLetterSubject(app.customAppointmentSubject || defaultTpl?.subject || `Letter of Appointment — ${app.vacancyTitle}`);
      setLetterBody(app.customAppointmentBody || defaultTpl?.body || '');
    } else if (tplCategory === 'offer' && (app.customOfferSubject || app.customOfferBody)) {
      if (defaultTpl) setLetterTemplateId(defaultTpl.id);
      setLetterSubject(app.customOfferSubject || defaultTpl?.subject || `Offer of Employment — ${app.vacancyTitle}`);
      setLetterBody(app.customOfferBody || defaultTpl?.body || '');
    } else if (defaultTpl) {
      applyTemplateToApp(defaultTpl, app, letterStartDate);
    }
    if (!app.reviewed) {
      try {
        await api.updateJobApplication(app.id, { reviewed: true });
        await refreshWorkspace();
      } catch {
        // silent
      }
    }
  };

  const applyTemplateToApp = (tpl: LetterTemplate, app: JobApplication, startDate: string) => {
    setLetterTemplateId(tpl.id);
    if (tpl.category === 'offer' && (app.customOfferSubject || app.customOfferBody)) {
      setLetterSubject(app.customOfferSubject || tpl.subject);
      setLetterBody(app.customOfferBody || tpl.body);
      return;
    }
    if (tpl.category === 'appointment' && (app.customAppointmentSubject || app.customAppointmentBody)) {
      setLetterSubject(app.customAppointmentSubject || tpl.subject);
      setLetterBody(app.customAppointmentBody || tpl.body);
      return;
    }
    const map: Record<string, string> = {
      candidate_name: app.fullName,
      job_title: app.vacancyTitle,
      business_name: activeBusiness?.name || "G'GAP Group",
      salary: formatMoney(app.offeredSalary || app.expectedSalary || 0, currency),
      employee_savings: formatMoney(app.employeeSavingsDeduction || 0, currency),
      ssnit_terms:
        'SSNIT Contribution (Statutory Pension): 5.5% of your monthly basic salary will be deducted as your employee contribution, and the company will contribute an additional 13.0% on top (total 18.5% remitted to SSNIT). SSNIT applies after successful completion of any probation period.',
      start_date: startDate || new Date().toISOString().slice(0, 10),
      interview_date: app.interviewDate || 'TBD',
      interview_time: app.interviewTime || '10:00 AM',
      interview_location: app.interviewLocation || activeBusiness?.address || 'Head Office',
    };
    setLetterSubject(fillLetterPlaceholders(tpl.subject, map));
    setLetterBody(fillLetterPlaceholders(tpl.body, map));
  };

  const saveCustomApplicantLetter = async (kind: 'offer' | 'appointment') => {
    if (!selectedApp || !isCeo) return;
    setBusy(true);
    try {
      const payload =
        kind === 'appointment'
          ? {
              customAppointmentSubject: letterSubject,
              customAppointmentBody: letterBody,
            }
          : {
              customOfferSubject: letterSubject,
              customOfferBody: letterBody,
            };
      await api.updateJobApplication(selectedApp.id, payload);
      await refreshWorkspace();
      toast(
        kind === 'appointment'
          ? 'Employment / Appointment letter saved.'
          : 'Offer letter saved.'
      );
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not save letter.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const moveStage = async (appId: string, status: JobApplicationStatus) => {
    const targetApp = applications.find((a) => a.id === appId);
    if (status === 'interview' && targetApp && targetApp.status !== 'interview') {
      setInterviewPrompt({
        app: targetApp,
        date: targetApp.interviewDate || '',
        time: targetApp.interviewTime || '',
        location: targetApp.interviewLocation || activeBusiness?.address || '',
        notes: targetApp.interviewNotes || '',
      });
      return;
    }
    if (status === 'offer' && targetApp && targetApp.status !== 'offer') {
      if (!canSetOfferSavings) {
        toast('Only the CEO or Hiring Officer can move an applicant to Offer and set employee savings.', 'error');
        return;
      }
      setOfferPrompt({
        app: targetApp,
        offeredSalary: String(targetApp.offeredSalary || targetApp.expectedSalary || ''),
        employeeSavingsDeduction:
          typeof targetApp.employeeSavingsDeduction === 'number'
            ? String(targetApp.employeeSavingsDeduction)
            : '',
        startDate: letterStartDate || new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10),
      });
      return;
    }
    try {
      const res = (await api.updateJobApplication(appId, {
        status,
        reviewed: true,
      })) as JobApplication & {
        smsNotification?: { ok: boolean; detail: string } | null;
        letterUrl?: string;
      };
      await refreshWorkspace();
      const stageLabel = RECRUIT_STAGES.find((s) => s.id === status)?.shortLabel || status;
      const smsNote = res?.smsNotification
        ? res.smsNotification.ok
          ? ' · SMS sent to applicant'
          : ' · SMS not sent (check SMS settings)'
        : '';
      const linkNote = res?.letterUrl ? ' · Official letter link generated' : '';
      toast(`Moved applicant to ${stageLabel}${linkNote}${smsNote}`);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to update stage', 'error');
    }
  };

  const confirmMoveToOffer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!offerPrompt) return;
    const rawSavings = offerPrompt.employeeSavingsDeduction.trim();
    const savingsVal = Number(rawSavings);
    if (rawSavings === '' || !Number.isFinite(savingsVal) || savingsVal < 0) {
      toast('Please enter the monthly employee savings deduction amount (enter 0 for none).', 'error');
      return;
    }
    const rawSalary = offerPrompt.offeredSalary.trim();
    const salaryVal = rawSalary === '' ? undefined : Number(rawSalary);
    if (salaryVal !== undefined && (!Number.isFinite(salaryVal) || salaryVal < 0)) {
      toast('Enter a valid non-negative offered salary.', 'error');
      return;
    }
    setBusy(true);
    try {
      const res = (await api.updateJobApplication(offerPrompt.app.id, {
        status: 'offer',
        offeredSalary: salaryVal,
        employeeSavingsDeduction: Math.round(savingsVal * 100) / 100,
        startDate: offerPrompt.startDate || undefined,
        reviewed: true,
      })) as JobApplication & {
        smsNotification?: { ok: boolean; detail: string } | null;
        letterUrl?: string;
      };
      await refreshWorkspace();
      if (selectedAppId === offerPrompt.app.id) {
        setInterviewDraft((prev) => ({
          ...prev,
          offeredSalary: salaryVal !== undefined ? String(salaryVal) : prev.offeredSalary,
          employeeSavingsDeduction: String(Math.round(savingsVal * 100) / 100),
        }));
        if (offerPrompt.startDate) setLetterStartDate(offerPrompt.startDate);
      }
      setOfferPrompt(null);
      const smsNote = res?.smsNotification
        ? res.smsNotification.ok
          ? ' · SMS sent to applicant'
          : ' · SMS not sent (check SMS settings)'
        : '';
      const linkNote = res?.letterUrl ? ' · Offer letter link generated' : '';
      toast(`Moved to Offer (Savings: ${formatMoney(savingsVal, currency)}/mo)${linkNote}${smsNote}`);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not move applicant to Offer', 'error');
    } finally {
      setBusy(false);
    }
  };

  const confirmInterviewSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!interviewPrompt) return;
    const date = interviewPrompt.date.trim();
    const time = interviewPrompt.time.trim();
    const location = interviewPrompt.location.trim();
    if (!date || !time || !location) {
      toast('Interview date, time, and venue are all required.', 'error');
      return;
    }
    setBusy(true);
    try {
      const res = (await api.updateJobApplication(interviewPrompt.app.id, {
        status: 'interview',
        interviewDate: date,
        interviewTime: time,
        interviewLocation: location,
        interviewNotes: interviewPrompt.notes.trim(),
        reviewed: true,
      })) as JobApplication & { smsNotification?: { ok: boolean; detail: string } | null };
      await refreshWorkspace();
      if (selectedAppId === interviewPrompt.app.id) {
        setInterviewDraft((prev) => ({
          ...prev,
          interviewDate: date,
          interviewTime: time,
          interviewLocation: location,
          interviewNotes: interviewPrompt.notes.trim(),
        }));
      }
      setInterviewPrompt(null);
      const smsNote = res?.smsNotification
        ? res.smsNotification.ok
          ? ' · SMS sent with date, time & venue'
          : ' · SMS not sent (check SMS settings)'
        : '';
      toast(`Interview scheduled for ${date} at ${time}${smsNote}`);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not schedule interview', 'error');
    } finally {
      setBusy(false);
    }
  };

  const updateRating = async (appId: string, rating: number) => {
    try {
      await api.updateJobApplication(appId, { rating, reviewed: true });
      await refreshWorkspace();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not update rating', 'error');
    }
  };

  const saveInterviewDetails = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedApp) return;
    const nextDate = interviewDraft.interviewDate.trim();
    const nextTime = interviewDraft.interviewTime.trim();
    const nextLocation = interviewDraft.interviewLocation.trim();
    const movingToInterview =
      Boolean(nextDate) &&
      (selectedApp.status === 'submitted' || selectedApp.status === 'shortlisted');
    if (movingToInterview && (!nextTime || !nextLocation)) {
      toast('Please enter interview date, time, and venue before moving to Interview.', 'error');
      return;
    }
    setBusy(true);
    try {
      const res = (await api.updateJobApplication(selectedApp.id, {
        interviewDate: nextDate,
        interviewTime: nextTime,
        interviewLocation: nextLocation,
        interviewNotes: interviewDraft.interviewNotes,
        expectedSalary: interviewDraft.expectedSalary ? Number(interviewDraft.expectedSalary) : undefined,
        offeredSalary: interviewDraft.offeredSalary ? Number(interviewDraft.offeredSalary) : undefined,
        ...(canSetOfferSavings && interviewDraft.employeeSavingsDeduction.trim() !== ''
          ? { employeeSavingsDeduction: Math.max(0, Number(interviewDraft.employeeSavingsDeduction) || 0) }
          : {}),
        status: movingToInterview ? 'interview' : selectedApp.status,
        reviewed: true,
      })) as JobApplication & { smsNotification?: { ok: boolean; detail: string } | null };
      await refreshWorkspace();
      const smsNote = res?.smsNotification
        ? res.smsNotification.ok
          ? ' · SMS sent with date, time & venue'
          : ' · SMS not sent (check SMS settings)'
        : '';
      toast(`Interview & compensation details saved${smsNote}`);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Save failed', 'error');
    } finally {
      setBusy(false);
    }
  };

  const sendHrLetter = async () => {
    if (!selectedApp || !letterSubject.trim() || !letterBody.trim()) return;
    setBusy(true);
    try {
      const letterType =
        templates.find((t) => t.id === letterTemplateId)?.category === 'appointment'
          ? 'appointment'
          : 'offer';
      const letter = await api.createHrLetter({
        businessId: bizId,
        applicationId: selectedApp.id,
        recipientName: selectedApp.fullName,
        recipientEmail: selectedApp.email,
        recipientPhone: selectedApp.phone,
        letterType,
        roleTitle: selectedApp.vacancyTitle,
        salaryGhs: selectedApp.offeredSalary || selectedApp.expectedSalary || 0,
        employeeSavingsDeduction: selectedApp.employeeSavingsDeduction || 0,
        startDate: letterStartDate,
        body: `${letterSubject}\n\n${letterBody}`,
      });
      await refreshWorkspace();
      const offerLink = letter.publicUrl || `${window.location.origin}/offer/${letter.token}`;
      if (navigator.clipboard) {
        await navigator.clipboard.writeText(offerLink).catch(() => undefined);
      }
      const smsNote = letter.smsNotification
        ? letter.smsNotification.ok
          ? ' · SMS sent with link'
          : ' · SMS not sent (check SMS settings)'
        : '';
      toast(`Letter issued & link copied${smsNote}`);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not issue letter', 'error');
    } finally {
      setBusy(false);
    }
  };

  const openHireModal = (app: JobApplication) => {
    setHireModalApp(app);
    setHireForm({
      jobTitle: app.vacancyTitle || '',
      employmentType: 'full_time',
      hireDate: new Date().toISOString().slice(0, 10),
      basicSalary: String(app.offeredSalary || app.expectedSalary || 1200),
      allowances: '150',
      savingsDeduction: String(app.employeeSavingsDeduction ?? 0),
      ssnitMember: true,
      payoutMethod: 'momo',
      momoNetwork: 'MTN MoMo',
      momoNumber: app.phone || '',
      bankName: '',
      bankAccount: '',
    });
  };

  const confirmHire = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hireModalApp) return;
    setBusy(true);
    try {
      const hired = await api.hireJobApplicant(hireModalApp.id, {
        businessId: bizId,
        jobTitle: hireForm.jobTitle,
        employmentType: hireForm.employmentType,
        hireDate: hireForm.hireDate,
        basicSalary: Number(hireForm.basicSalary) || 0,
        allowances: Number(hireForm.allowances) || 0,
        savingsDeduction: Math.max(0, Number(hireForm.savingsDeduction) || 0),
        ssnitMember: hireForm.ssnitMember,
        payoutMethod: hireForm.payoutMethod,
        momoNetwork: hireForm.momoNetwork,
        momoNumber: hireForm.momoNumber,
        bankName: hireForm.bankName,
        bankAccount: hireForm.bankAccount,
      });
      await refreshWorkspace();
      toast(`${hireModalApp.fullName} hired — default staff login is ready`);
      if (hired.defaultLogin) {
        setIssuedStaffLogin({ name: hireModalApp.fullName, info: hired.defaultLogin });
      }
      setHireModalApp(null);
      setSelectedAppId(null);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to hire applicant', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleAddApplicant = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!applicantForm.fullName.trim()) return;
    setBusy(true);
    try {
      const chosenVac = vacancies.find((v) => v.id === applicantForm.vacancyId) || vacancies[0];
      await api.createJobApplication({
        businessId: bizId,
        vacancyId: chosenVac?.id || '',
        vacancyTitle: chosenVac?.title || 'General Application',
        fullName: applicantForm.fullName.trim(),
        phone: applicantForm.phone.trim(),
        email: applicantForm.email.trim(),
        qualifications: applicantForm.qualifications.trim(),
        expectedSalary: applicantForm.expectedSalary ? Number(applicantForm.expectedSalary) : undefined,
        source: applicantForm.source,
        coverNote: applicantForm.coverNote.trim(),
      });
      await refreshWorkspace();
      toast('Applicant added to pipeline');
      setShowAddApplicant(false);
      setApplicantForm({
        vacancyId: '',
        fullName: '',
        phone: '',
        email: '',
        qualifications: '',
        expectedSalary: '',
        source: 'Walk-in / Direct',
        coverNote: '',
      });
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to add applicant', 'error');
    } finally {
      setBusy(false);
    }
  };

  const openVacancyModal = (v?: Vacancy) => {
    if (v) {
      setEditingVacancy(v);
      const derivedStatus: 'open' | 'draft' | 'closed' =
        v.status || (v.published ? 'open' : 'closed');
      setVacancyForm({
        title: v.title,
        branchId: v.branchId || '',
        department: v.department || 'None',
        location: v.location || v.branchName || 'Any / head office',
        employmentType: v.employmentType || 'Full time',
        proposedSalary: String(v.proposedSalary ?? v.salaryMin ?? 0),
        slots: v.slots ? String(v.slots) : '1',
        closingDate: v.expiry_date || v.closingDate || '',
        status: derivedStatus,
        cvRequirement: v.cvRequirement || 'none',
        summary: v.summary || '',
        requirements: v.requirements || '',
      });
    } else {
      setEditingVacancy(null);
      setVacancyForm({
        title: '',
        branchId: '',
        department: 'None',
        location: 'Any / head office',
        employmentType: 'Full time',
        proposedSalary: '0',
        slots: '1',
        closingDate: '',
        status: 'open',
        cvRequirement: 'optional',
        summary: '',
        requirements: '',
      });
    }
    setShowVacancyModal(true);
  };

  const saveVacancy = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!vacancyForm.title.trim()) return;
    setBusy(true);
    try {
      const selectedBranch = bizBranches.find((b) => b.id === vacancyForm.branchId);
      const proposed = Math.max(0, Number(vacancyForm.proposedSalary) || 0);
      const payload = {
        businessId: bizId,
        title: vacancyForm.title.trim(),
        branchId: vacancyForm.branchId || null,
        branchName: selectedBranch?.name || 'Any / head office',
        department: vacancyForm.department.trim() || 'None',
        location: selectedBranch?.name || vacancyForm.location || 'Any / head office',
        employmentType: vacancyForm.employmentType,
        proposedSalary: proposed,
        salaryMin: proposed > 0 ? proposed : undefined,
        slots: vacancyForm.slots ? Math.max(1, Number(vacancyForm.slots)) : 1,
        closingDate: vacancyForm.closingDate,
        expiry_date: vacancyForm.closingDate,
        status: vacancyForm.status,
        cvRequirement: vacancyForm.cvRequirement,
        published: vacancyForm.status === 'open',
        summary: vacancyForm.summary,
        requirements: vacancyForm.requirements,
      };
      if (editingVacancy) {
        await api.updateVacancy(editingVacancy.id, payload);
        toast('Vacancy updated');
      } else {
        await api.createVacancy(payload);
        toast('Vacancy posted');
      }
      await refreshWorkspace();
      void refreshPublic();
      setShowVacancyModal(false);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to save vacancy', 'error');
    } finally {
      setBusy(false);
    }
  };

  const openTemplateModal = (t?: LetterTemplate) => {
    if (t) {
      setEditingTemplate(t);
      setTemplateForm({
        name: t.name,
        category: t.category,
        subject: t.subject,
        body: t.body,
      });
    } else {
      setEditingTemplate(null);
      setTemplateForm({
        name: '',
        category: 'offer',
        subject: 'Employment Offer — {{job_title}} at {{business_name}}',
        body: 'Dear {{candidate_name}},\n\nWe are pleased to offer you the role of {{job_title}} at {{business_name}} starting {{start_date}} on a monthly salary of {{salary}}.\n\nMonthly Employee Savings Deduction: {{employee_savings}}\n(The amount stated above will be deducted monthly from your salary into your dedicated employee savings balance.)\n\nWarm regards,\nHuman Resources\n{{business_name}}',
      });
    }
    setShowTemplateModal(true);
  };

  const saveTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!templateForm.name.trim()) return;
    setBusy(true);
    try {
      if (editingTemplate) {
        await api.updateLetterTemplate(editingTemplate.id, templateForm);
        toast('Letter template updated');
      } else {
        await api.createLetterTemplate({ businessId: bizId, ...templateForm });
        toast('Letter template created');
      }
      await refreshWorkspace();
      setShowTemplateModal(false);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to save template', 'error');
    } finally {
      setBusy(false);
    }
  };

  const saveQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!questionForm.prompt.trim()) return;
    setBusy(true);
    try {
      await api.createFormQuestion({
        businessId: bizId,
        scope: 'recruitment',
        targetId: questionForm.targetId === 'all' ? null : questionForm.targetId,
        prompt: questionForm.prompt.trim(),
        fieldType: questionForm.fieldType,
        options:
          questionForm.fieldType === 'select'
            ? questionForm.optionsText
                .split(',')
                .map((s) => s.trim())
                .filter(Boolean)
            : undefined,
        required: questionForm.required,
        active: true,
      });
      await refreshWorkspace();
      toast('Screening question added');
      setShowQuestionModal(false);
      setQuestionForm({
        prompt: '',
        fieldType: 'text',
        targetId: 'all',
        optionsText: '',
        required: true,
      });
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to add question', 'error');
    } finally {
      setBusy(false);
    }
  };

  const executeDelete = async () => {
    if (!confirmDelete) return;
    setBusy(true);
    try {
      if (confirmDelete.kind === 'application') {
        await api.deleteJobApplication(confirmDelete.id);
        if (selectedAppId === confirmDelete.id) setSelectedAppId(null);
      } else if (confirmDelete.kind === 'vacancy') {
        await api.deleteVacancy(confirmDelete.id);
      } else if (confirmDelete.kind === 'template') {
        await api.deleteLetterTemplate(confirmDelete.id);
      } else if (confirmDelete.kind === 'question') {
        await api.deleteFormQuestion(confirmDelete.id);
      }
      await refreshWorkspace();
      void refreshPublic();
      toast('Deleted successfully');
      setConfirmDelete(null);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Delete failed', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleExportCsv = () => {
    exportCsv(
      `recruitment-applicants-${new Date().toISOString().slice(0, 10)}.csv`,
      ['Name', 'Vacancy', 'Phone', 'Email', 'Stage', 'Rating', 'Expected Salary', 'Interview Date', 'Submitted'],
      filteredApplications.map((a) => [
        a.fullName,
        a.vacancyTitle,
        a.phone,
        a.email,
        a.status,
        a.rating || 0,
        a.expectedSalary || 0,
        a.interviewDate || '',
        a.submittedAt.slice(0, 10),
      ])
    );
    toast('Applicants exported to CSV');
  };

  const copyLink = async (url: string, label: string) => {
    try {
      await navigator.clipboard.writeText(url);
      toast(`${label} copied`);
    } catch {
      toast(url);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header matching reference screenshot */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground">
            Recruitment
          </h1>
          <p className="mt-1.5 text-sm text-muted-foreground leading-relaxed max-w-3xl">
            Post vacancies, track applicants through interviews and hire them straight onto payroll.
            Hired people appear in{' '}
            <button
              type="button"
              onClick={() => navigate('/payroll/employees')}
              className="underline underline-offset-2 text-foreground/85 hover:text-primary cursor-pointer font-medium"
            >
              Employees
            </button>{' '}
            with their{' '}
            <button
              type="button"
              onClick={() => navigate('/payroll/components')}
              className="underline underline-offset-2 text-foreground/85 hover:text-primary cursor-pointer font-medium"
            >
              allowances &amp; deductions
            </button>
            , ready for the next{' '}
            <button
              type="button"
              onClick={() => navigate('/payroll/runs')}
              className="underline underline-offset-2 text-foreground/85 hover:text-primary cursor-pointer font-medium"
            >
              payroll run
            </button>
            .
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => copyLink(`${window.location.origin}/vacancies`, 'Careers link')}
            className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-3 py-2 text-xs font-medium text-foreground hover:bg-secondary cursor-pointer"
          >
            <Copy className="size-3.5" />
            Copy careers link
          </button>
          <button
            type="button"
            onClick={() => navigate('/vacancies')}
            className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-3 py-2 text-xs font-medium text-foreground hover:bg-secondary cursor-pointer"
          >
            Public page
            <ExternalLink className="size-3.5" />
          </button>
        </div>
      </div>

      {/* 4 Underline Tabs matching reference */}
      <div className="inline-flex flex-wrap items-center rounded-md bg-muted/70 p-0.5 border border-border/60">
        {(
          [
            { id: 'applicants', label: 'Applicants' },
            { id: 'vacancies', label: 'Vacancies' },
            { id: 'templates', label: 'Letter templates' },
            { id: 'questions', label: 'Form questions' },
          ] as const
        ).map((t) => {
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`relative px-4 py-2 text-sm font-medium transition-colors cursor-pointer ${
                active
                  ? 'bg-card text-primary shadow-xs border-b-2 border-primary rounded-t-sm'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {t.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: APPLICANTS */}
      {tab === 'applicants' && (
        <div className="space-y-5">
          {/* 6-Column Joined KPI Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 border border-border bg-card rounded-sm divide-y sm:divide-y-0 sm:divide-x divide-border overflow-hidden">
            {kpis.map((k) => (
              <div key={k.label} className="px-4 py-4">
                <p className="text-xs text-muted-foreground font-medium truncate">{k.label}</p>
                <p className="mt-2 text-2xl font-bold tracking-tight tabular-nums text-foreground">
                  {k.value}
                </p>
              </div>
            ))}
          </div>

          {/* Toolbar */}
          <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center">
            <div className="relative flex-1 min-w-0">
              <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search name, phone or email"
                className="w-full h-10 rounded-sm border border-border bg-card pl-9 pr-3 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setApplicantForm((f) => ({ ...f, vacancyId: vacancies[0]?.id || '' }));
                  setShowAddApplicant(true);
                }}
                className="inline-flex h-10 items-center gap-1.5 rounded-sm bg-primary px-4 text-sm font-semibold text-primary-foreground hover:opacity-95 cursor-pointer"
              >
                <Plus className="size-4" />
                Add applicant
              </button>

              <select
                value={vacancyFilter}
                onChange={(e) => setVacancyFilter(e.target.value)}
                aria-label="Filter by vacancy"
                className="h-10 min-w-[170px] rounded-sm border border-border bg-card px-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
              >
                <option value="all">All vacancies</option>
                {vacancies.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.title}
                  </option>
                ))}
              </select>

              <div className="inline-flex h-10 items-center rounded-sm border border-border bg-card p-0.5">
                <button
                  type="button"
                  onClick={() => setViewMode('kanban')}
                  title="Kanban board"
                  className={`inline-flex h-full items-center gap-1 px-2.5 text-xs font-medium cursor-pointer rounded-xs ${
                    viewMode === 'kanban'
                      ? 'bg-secondary text-foreground'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  <Kanban className="size-3.5" />
                  Board
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('table')}
                  title="Table view"
                  className={`inline-flex h-full items-center gap-1 px-2.5 text-xs font-medium cursor-pointer rounded-xs ${
                    viewMode === 'table'
                      ? 'bg-secondary text-foreground'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  <Table2 className="size-3.5" />
                  Table
                </button>
              </div>

              <button
                type="button"
                onClick={handleExportCsv}
                className="inline-flex h-10 items-center gap-1.5 rounded-sm border border-border bg-card px-3 text-xs font-medium text-foreground hover:bg-secondary cursor-pointer"
              >
                <Download className="size-3.5" />
                CSV
              </button>
            </div>
          </div>

          {/* 6-Column Kanban Pipeline */}
          {viewMode === 'kanban' ? (
            <div className="overflow-x-auto pb-2">
              <div className="grid grid-cols-6 gap-3 min-w-[1080px]">
                {RECRUIT_STAGES.map((stage) => {
                  const items = filteredApplications.filter((a) => a.status === stage.id);
                  const isDropTarget = dragOverStage === stage.id;
                  return (
                    <div
                      key={stage.id}
                      onDragOver={(e) => {
                        e.preventDefault();
                        setDragOverStage(stage.id);
                      }}
                      onDragLeave={() => setDragOverStage((prev) => (prev === stage.id ? null : prev))}
                      onDrop={(e) => {
                        e.preventDefault();
                        setDragOverStage(null);
                        const id = e.dataTransfer.getData('text/plain') || draggedId;
                        setDraggedId(null);
                        if (id) {
                          const existing = applications.find((a) => a.id === id);
                          if (existing && existing.status !== stage.id) {
                            void moveStage(id, stage.id);
                          }
                        }
                      }}
                      className={`flex flex-col rounded-sm border bg-muted/45 min-h-[340px] transition-colors ${
                        isDropTarget ? 'border-primary bg-primary/5' : 'border-border/70'
                      }`}
                    >
                      <div className={`flex items-center justify-between px-3 py-2.5 border-t-2 ${stage.accent}`}>
                        <span className="text-[11px] font-bold tracking-wider text-muted-foreground">
                          {stage.label}
                        </span>
                        <span className="text-[11px] font-semibold tabular-nums text-muted-foreground">
                          {items.length}
                        </span>
                      </div>

                      <div className="flex-1 space-y-2.5 p-2">
                        {items.length === 0 ? (
                          <div className="flex h-24 items-center justify-center rounded-sm border border-dashed border-border/70 text-[11px] text-muted-foreground">
                            Drop candidate here
                          </div>
                        ) : (
                          items.map((app) => {
                            const stageIdx = RECRUIT_STAGES.findIndex((s) => s.id === app.status);
                            const nextStage =
                              stageIdx >= 0 && stageIdx < 4 ? RECRUIT_STAGES[stageIdx + 1] : null;
                            return (
                              <div
                                key={app.id}
                                draggable
                                onDragStart={(e) => {
                                  setDraggedId(app.id);
                                  e.dataTransfer.setData('text/plain', app.id);
                                }}
                                onDragEnd={() => {
                                  setDraggedId(null);
                                  setDragOverStage(null);
                                }}
                                onClick={() => void openApplicantDetail(app)}
                                className="group cursor-pointer rounded-sm border border-border bg-card p-3 shadow-2xs hover:border-primary/60 hover:shadow-sm transition-all space-y-2"
                              >
                                <div className="flex items-start justify-between gap-1.5">
                                  <p className="text-xs font-bold uppercase tracking-tight text-foreground leading-snug">
                                    {app.fullName}
                                  </p>
                                  {(workspace?.hrLetters || []).some(
                                    (l) =>
                                      (l.applicationId === app.id ||
                                        (app.offerLetterToken && l.token === app.offerLetterToken)) &&
                                      l.letterType === 'offer' &&
                                      l.status === 'accepted_with_conditions'
                                  ) ? (
                                    <span className="shrink-0 rounded-xs bg-amber-500/20 px-1.5 py-0.5 text-[9px] font-bold uppercase text-amber-800 dark:text-amber-300 border border-amber-500/40">
                                      Review
                                    </span>
                                  ) : (
                                    !app.reviewed &&
                                    app.status === 'submitted' && (
                                      <span className="shrink-0 rounded-xs bg-primary/10 px-1.5 py-0.5 text-[9px] font-bold uppercase text-primary">
                                        New
                                      </span>
                                    )
                                  )}
                                </div>

                                <p className="text-[11px] text-muted-foreground truncate">
                                  {app.vacancyTitle}
                                </p>

                                {app.phone && (
                                  <p className="flex items-center gap-1 text-[11px] text-muted-foreground tabular-nums">
                                    <Phone className="size-3 shrink-0" />
                                    {app.phone}
                                  </p>
                                )}

                                {app.interviewDate && (
                                  <p className="flex items-center gap-1 text-[11px] font-medium text-amber-700 dark:text-amber-300">
                                    <Calendar className="size-3 shrink-0" />
                                    {app.interviewDate}
                                    {app.interviewTime ? ` · ${app.interviewTime}` : ''}
                                  </p>
                                )}

                                <div className="flex items-center justify-between pt-1 border-t border-border/60">
                                  <div
                                    className="flex items-center gap-0.5"
                                    onClick={(e) => e.stopPropagation()}
                                  >
                                    {[1, 2, 3, 4, 5].map((star) => (
                                      <button
                                        key={star}
                                        type="button"
                                        aria-label={`Rate ${star}`}
                                        onClick={() => void updateRating(app.id, star)}
                                        className="cursor-pointer p-0.5"
                                      >
                                        <Star
                                          className={`size-3 ${
                                            (app.rating || 0) >= star
                                              ? 'fill-amber-400 text-amber-400'
                                              : 'text-muted-foreground/35'
                                          }`}
                                        />
                                      </button>
                                    ))}
                                  </div>

                                  {app.status === 'hired' && app.hiredEmployeeId ? (
                                    <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-700 dark:text-emerald-400">
                                      <CheckCircle2 className="size-3" />
                                      On payroll
                                    </span>
                                  ) : app.status === 'offer' ? (
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        openHireModal(app);
                                      }}
                                      className="inline-flex items-center gap-1 rounded-xs bg-emerald-600 px-1.5 py-0.5 text-[10px] font-semibold text-white hover:bg-emerald-700 cursor-pointer"
                                    >
                                      Hire
                                    </button>
                                  ) : nextStage ? (
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        void moveStage(app.id, nextStage.id);
                                      }}
                                      title={`Move to ${nextStage.shortLabel}`}
                                      className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-primary opacity-80 group-hover:opacity-100 hover:underline cursor-pointer"
                                    >
                                      {nextStage.shortLabel}
                                      <ArrowRight className="size-2.5" />
                                    </button>
                                  ) : null}
                                </div>
                              </div>
                            );
                          })
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            /* Table View */
            <div className="rounded-sm border border-border bg-card overflow-x-auto">
              {filteredApplications.length === 0 ? (
                <EmptyState
                  icon={Users}
                  title="No applicants found"
                  description="Add an applicant manually or share a published vacancy link to collect applications."
                />
              ) : (
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border bg-muted/40 text-left text-xs font-semibold text-muted-foreground">
                      <th className="px-4 py-3">Applicant</th>
                      <th className="px-4 py-3">Vacancy</th>
                      <th className="px-4 py-3">Contact</th>
                      <th className="px-4 py-3">Stage</th>
                      <th className="px-4 py-3">Rating</th>
                      <th className="px-4 py-3">Interview</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {filteredApplications.map((app) => {
                      const stageMeta = RECRUIT_STAGES.find((s) => s.id === app.status) || RECRUIT_STAGES[0];
                      return (
                        <tr key={app.id} className="hover:bg-muted/25">
                          <td className="px-4 py-3">
                            <button
                              type="button"
                              onClick={() => void openApplicantDetail(app)}
                              className="font-semibold text-foreground hover:text-primary text-left cursor-pointer"
                            >
                              {app.fullName}
                            </button>
                            {(workspace?.hrLetters || []).some(
                              (l) =>
                                (l.applicationId === app.id ||
                                  (app.offerLetterToken && l.token === app.offerLetterToken)) &&
                                l.letterType === 'offer' &&
                                l.status === 'accepted_with_conditions'
                            ) && (
                              <span className="ml-2 inline-flex rounded-xs bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-amber-800 dark:text-amber-300 border border-amber-500/40">
                                Condition review
                              </span>
                            )}
                            <p className="text-xs text-muted-foreground">
                              {formatDateTime(app.submittedAt)}
                            </p>
                          </td>
                          <td className="px-4 py-3 text-muted-foreground">{app.vacancyTitle}</td>
                          <td className="px-4 py-3">
                            <p className="text-xs tabular-nums">{app.phone || '—'}</p>
                            <p className="text-xs text-muted-foreground truncate max-w-[180px]">
                              {app.email || '—'}
                            </p>
                          </td>
                          <td className="px-4 py-3">
                            <select
                              value={app.status}
                              onChange={(e) => void moveStage(app.id, e.target.value as JobApplicationStatus)}
                              className={`rounded-xs px-2 py-1 text-xs font-semibold border border-transparent cursor-pointer ${stageMeta.badge}`}
                            >
                              {RECRUIT_STAGES.map((s) => (
                                <option key={s.id} value={s.id}>
                                  {s.shortLabel}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-0.5">
                              {[1, 2, 3, 4, 5].map((star) => (
                                <button
                                  key={star}
                                  type="button"
                                  onClick={() => void updateRating(app.id, star)}
                                  className="cursor-pointer"
                                >
                                  <Star
                                    className={`size-3.5 ${
                                      (app.rating || 0) >= star
                                        ? 'fill-amber-400 text-amber-400'
                                        : 'text-muted-foreground/30'
                                    }`}
                                  />
                                </button>
                              ))}
                            </div>
                          </td>
                          <td className="px-4 py-3 text-xs text-muted-foreground tabular-nums">
                            {app.interviewDate ? `${app.interviewDate} ${app.interviewTime || ''}` : '—'}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => void openApplicantDetail(app)}
                                className="rounded-xs border border-border px-2.5 py-1 text-xs font-medium hover:bg-secondary cursor-pointer"
                              >
                                Open
                              </button>
                              {app.status !== 'hired' && (
                                <button
                                  type="button"
                                  onClick={() => openHireModal(app)}
                                  className="rounded-xs bg-primary px-2.5 py-1 text-xs font-semibold text-primary-foreground hover:opacity-95 cursor-pointer"
                                >
                                  Hire
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() =>
                                  setConfirmDelete({ kind: 'application', id: app.id, label: app.fullName })
                                }
                                aria-label="Delete applicant"
                                className="rounded-xs p-1.5 text-muted-foreground hover:text-destructive hover:bg-destructive/10 cursor-pointer"
                              >
                                <Trash2 className="size-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: VACANCIES */}
      {tab === 'vacancies' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold">Open &amp; archived vacancies</h2>
              <p className="text-xs text-muted-foreground">
                Published vacancies appear on your public careers page and accept direct online applications.
              </p>
            </div>
            <button
              type="button"
              onClick={() => openVacancyModal()}
              className="inline-flex h-10 items-center gap-1.5 rounded-sm bg-primary px-4 text-sm font-semibold text-primary-foreground hover:opacity-95 cursor-pointer"
            >
              <Plus className="size-4" />
              Post vacancy
            </button>
          </div>

          {vacancies.length === 0 ? (
            <div className="rounded-sm border border-border bg-card">
              <EmptyState
                icon={Briefcase}
                title="No vacancies posted yet"
                description="Create your first job opening to start receiving candidates."
              />
            </div>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {vacancies.map((v) => {
                const count = applications.filter((a) => a.vacancyId === v.id).length;
                const hiredCount = applications.filter(
                  (a) => a.vacancyId === v.id && a.status === 'hired'
                ).length;
                const applyUrl = `${window.location.origin}/apply/${v.id}`;
                const vacStatus = v.status || (v.published ? 'open' : 'closed');
                const previewLines = stripHtmlToLines(v.summary || v.requirements).slice(0, 3);
                const salaryVal = v.proposedSalary ?? v.salaryMin ?? 0;
                return (
                  <div
                    key={v.id}
                    className="rounded-sm border border-border bg-card p-5 flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-2.5">
                      <div className="flex items-start justify-between gap-3">
                        <h3 className="text-lg font-bold text-foreground leading-snug">
                          {v.title}
                        </h3>
                        <div className="flex shrink-0 items-center gap-1.5">
                          {isExpiredYmd(v.expiry_date || v.closingDate) && (
                            <span className="rounded-xs bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800">
                              Expired
                            </span>
                          )}
                          <span
                            className={`rounded-xs px-2.5 py-0.5 text-xs font-semibold ${
                              vacStatus === 'open'
                                ? 'bg-primary text-primary-foreground'
                                : vacStatus === 'closed'
                                  ? 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300'
                                  : 'bg-muted text-muted-foreground'
                            }`}
                          >
                            {vacStatus === 'open'
                              ? 'Published'
                              : vacStatus === 'closed'
                                ? 'Closed'
                                : 'Draft'}
                          </span>
                        </div>
                      </div>

                      <div className="space-y-0.5">
                        <p className="text-sm font-bold text-primary tabular-nums">
                          {salaryVal > 0
                            ? `${currency} ${salaryVal.toFixed(2)} / month`
                            : 'Salary negotiable'}
                        </p>
                        <p className="text-xs text-muted-foreground tabular-nums">
                          {v.employmentType} · {v.branchName || v.location || 'Any / head office'}
                          {v.department && v.department !== 'None' ? ` · ${v.department}` : ''}
                        </p>
                        <p className="text-xs text-muted-foreground tabular-nums">
                          {v.slots || 1} opening(s) · {count} applicant(s) · {hiredCount} hired
                          {v.expiry_date || v.closingDate
                            ? ` · Expires ${v.expiry_date || v.closingDate}`
                            : ''}
                        </p>
                      </div>

                      {previewLines.length > 0 && (
                        <div className="space-y-0.5 pt-1 text-xs text-muted-foreground">
                          {previewLines.map((line, i) => (
                            <p key={i} className="truncate">
                              {line}
                            </p>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="space-y-2 pt-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => openVacancyModal(v)}
                          className="inline-flex h-9 items-center gap-1.5 rounded-sm border border-border bg-background px-3.5 text-xs font-semibold text-foreground hover:bg-secondary cursor-pointer"
                        >
                          Edit vacancy
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setVacancyFilter(v.id);
                            setTab('applicants');
                          }}
                          className="inline-flex h-9 items-center gap-1.5 rounded-sm border border-border bg-background px-3.5 text-xs font-semibold text-foreground hover:bg-secondary cursor-pointer"
                        >
                          <Users className="size-3.5" />
                          View pipeline ({count})
                        </button>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => copyLink(applyUrl, 'Vacancy link')}
                          className="inline-flex h-9 items-center gap-1.5 rounded-sm border border-border bg-background px-3.5 text-xs font-semibold text-foreground hover:bg-secondary cursor-pointer"
                        >
                          <Share2 className="size-3.5" />
                          Share link
                        </button>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={async () => {
                              const nextStatus = vacStatus === 'open' ? 'closed' : 'open';
                              await api.updateVacancy(v.id, {
                                status: nextStatus,
                                published: nextStatus === 'open',
                              });
                              await refreshWorkspace();
                              void refreshPublic();
                              toast(
                                nextStatus === 'open' ? 'Vacancy opened & published' : 'Vacancy closed'
                              );
                            }}
                            title={vacStatus === 'open' ? 'Close vacancy' : 'Reopen & publish'}
                            className="rounded-sm p-1.5 text-muted-foreground hover:bg-secondary hover:text-foreground cursor-pointer"
                          >
                            {vacStatus === 'open' ? (
                              <EyeOff className="size-3.5" />
                            ) : (
                              <Eye className="size-3.5" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setConfirmDelete({ kind: 'vacancy', id: v.id, label: v.title })
                            }
                            title="Delete vacancy"
                            className="rounded-sm p-1.5 text-muted-foreground hover:text-destructive hover:bg-destructive/10 cursor-pointer"
                          >
                            <Trash2 className="size-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: LETTER TEMPLATES */}
      {tab === 'templates' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold">HR letter templates</h2>
              <p className="text-xs text-muted-foreground">
                Use merge tags like{' '}
                <code className="rounded bg-muted px-1 py-0.5 text-[11px]">{'{{candidate_name}}'}</code>,{' '}
                <code className="rounded bg-muted px-1 py-0.5 text-[11px]">{'{{job_title}}'}</code>,{' '}
                <code className="rounded bg-muted px-1 py-0.5 text-[11px]">{'{{salary}}'}</code>,{' '}
                <code className="rounded bg-muted px-1 py-0.5 text-[11px]">{'{{start_date}}'}</code>,{' '}
                <code className="rounded bg-muted px-1 py-0.5 text-[11px]">{'{{interview_date}}'}</code>.
              </p>
            </div>
            <button
              type="button"
              onClick={() => openTemplateModal()}
              className="inline-flex h-10 items-center gap-1.5 rounded-sm bg-primary px-4 text-sm font-semibold text-primary-foreground hover:opacity-95 cursor-pointer"
            >
              <Plus className="size-4" />
              New template
            </button>
          </div>

          {templates.length === 0 ? (
            <div className="rounded-sm border border-border bg-card">
              <EmptyState
                icon={FileText}
                title="No letter templates"
                description="Add interview, offer, appointment, or regret templates for 1-click generation."
              />
            </div>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {templates.map((t) => (
                <div
                  key={t.id}
                  className="rounded-sm border border-border bg-card p-5 flex flex-col justify-between gap-3"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-sm font-bold text-foreground">{t.name}</h3>
                      <span className="rounded-xs bg-secondary px-2 py-0.5 text-[11px] font-semibold capitalize text-secondary-foreground">
                        {t.category}
                      </span>
                    </div>
                    <p className="text-xs font-medium text-muted-foreground truncate">
                      Subject: {t.subject}
                    </p>
                    <p className="text-xs text-muted-foreground whitespace-pre-line line-clamp-4 rounded-xs bg-muted/40 p-2.5 border border-border/50 font-mono">
                      {t.body}
                    </p>
                  </div>

                  <div className="flex items-center justify-between border-t border-border pt-3 text-xs">
                    <span className="text-muted-foreground">
                      Updated {t.updatedAt?.slice(0, 10) || '—'}
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setPreviewTemplate(t)}
                        className="rounded-xs border border-border px-2.5 py-1 font-medium hover:bg-secondary cursor-pointer"
                      >
                        Preview
                      </button>
                      <button
                        type="button"
                        onClick={() => openTemplateModal(t)}
                        className="rounded-xs p-1.5 text-muted-foreground hover:bg-secondary hover:text-foreground cursor-pointer"
                      >
                        <Pencil className="size-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setConfirmDelete({ kind: 'template', id: t.id, label: t.name })
                        }
                        className="rounded-xs p-1.5 text-muted-foreground hover:text-destructive hover:bg-destructive/10 cursor-pointer"
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 4: FORM QUESTIONS */}
      {tab === 'questions' && (
        <SectionedFormQuestionsBuilder
          scope="recruitment"
          config={recruitFormConfig}
          onSave={async (sections) => {
            await api.saveFormConfig('recruitment', bizId, sections);
            await refreshWorkspace();
            void refreshPublic();
            toast('Job application questions saved');
          }}
          onRestore={async () => {
            await api.restoreFormConfig('recruitment', bizId);
            await refreshWorkspace();
            void refreshPublic();
            toast('Standard job application questions restored');
          }}
        />
      )}

      {/* ADD APPLICANT MODAL */}
      {showAddApplicant && (
        <ModalShell
          title="Add applicant"
          subtitle="Record a walk-in, referred, or emailed candidate into the pipeline."
          onClose={() => setShowAddApplicant(false)}
          maxWidth="max-w-lg"
        >
          <form onSubmit={handleAddApplicant} className="space-y-3.5">
            <div>
              <label className="block text-xs font-semibold mb-1">Vacancy</label>
              <select
                value={applicantForm.vacancyId}
                onChange={(e) => setApplicantForm({ ...applicantForm, vacancyId: e.target.value })}
                className="w-full h-10 rounded-sm border border-border bg-background px-3 text-sm"
              >
                {vacancies.length === 0 ? (
                  <option value="">General Application</option>
                ) : (
                  vacancies.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.title}
                    </option>
                  ))
                )}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Full name *</label>
              <input
                required
                value={applicantForm.fullName}
                onChange={(e) => setApplicantForm({ ...applicantForm, fullName: e.target.value })}
                placeholder="e.g. Kwame Boateng"
                className="w-full h-10 rounded-sm border border-border bg-background px-3 text-sm"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Phone number</label>
                <input
                  value={applicantForm.phone}
                  onChange={(e) => setApplicantForm({ ...applicantForm, phone: e.target.value })}
                  placeholder="024 000 0000"
                  className="w-full h-10 rounded-sm border border-border bg-background px-3 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Email</label>
                <input
                  type="email"
                  value={applicantForm.email}
                  onChange={(e) => setApplicantForm({ ...applicantForm, email: e.target.value })}
                  placeholder="candidate@email.com"
                  className="w-full h-10 rounded-sm border border-border bg-background px-3 text-sm"
                />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Expected salary ({currency})</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={applicantForm.expectedSalary}
                  onChange={(e) =>
                    setApplicantForm({ ...applicantForm, expectedSalary: e.target.value })
                  }
                  placeholder="1200"
                  className="w-full h-10 rounded-sm border border-border bg-background px-3 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Source</label>
                <select
                  value={applicantForm.source}
                  onChange={(e) => setApplicantForm({ ...applicantForm, source: e.target.value })}
                  className="w-full h-10 rounded-sm border border-border bg-background px-3 text-sm"
                >
                  <option>Walk-in / Direct</option>
                  <option>Staff Referral</option>
                  <option>WhatsApp / Social</option>
                  <option>Email</option>
                  <option>Careers Portal</option>
                </select>
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Qualifications &amp; experience</label>
              <input
                value={applicantForm.qualifications}
                onChange={(e) =>
                  setApplicantForm({ ...applicantForm, qualifications: e.target.value })
                }
                placeholder="e.g. HND Graphic Design, 3 years large-format printing"
                className="w-full h-10 rounded-sm border border-border bg-background px-3 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Cover note / remarks</label>
              <textarea
                rows={3}
                value={applicantForm.coverNote}
                onChange={(e) => setApplicantForm({ ...applicantForm, coverNote: e.target.value })}
                className="w-full rounded-sm border border-border bg-background p-3 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowAddApplicant(false)}
                className="h-10 rounded-sm border border-border px-4 text-sm font-medium hover:bg-secondary cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="h-10 rounded-sm bg-primary px-5 text-sm font-semibold text-primary-foreground hover:opacity-95 disabled:opacity-60 cursor-pointer"
              >
                {busy ? 'Saving…' : 'Save applicant'}
              </button>
            </div>
          </form>
        </ModalShell>
      )}

      {/* APPLICANT DETAIL MODAL */}
      {selectedApp && (
        <ModalShell
          title={selectedApp.fullName}
          subtitle={`${selectedApp.vacancyTitle} · Applied ${formatDateTime(selectedApp.submittedAt)}`}
          onClose={() => setSelectedAppId(null)}
          maxWidth="max-w-3xl"
        >
          <div className="space-y-5">
            {/* Stage bar & primary action */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-sm border border-border bg-muted/35 p-3">
              <div className="flex flex-wrap items-center gap-1.5">
                {RECRUIT_STAGES.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => void moveStage(selectedApp.id, s.id)}
                    className={`rounded-xs px-2.5 py-1 text-xs font-semibold cursor-pointer transition-colors ${
                      selectedApp.status === s.id
                        ? 'bg-primary text-primary-foreground'
                        : 'bg-card border border-border text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    {s.shortLabel}
                  </button>
                ))}
              </div>
              {selectedApp.status === 'hired' && selectedApp.hiredEmployeeId ? (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedAppId(null);
                    navigate('/payroll/employees');
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xs bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 cursor-pointer"
                >
                  <CheckCircle2 className="size-3.5" />
                  View in Employees
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => openHireModal(selectedApp)}
                  className="inline-flex items-center gap-1.5 rounded-xs bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 cursor-pointer"
                >
                  <UserPlus className="size-3.5" />
                  Hire onto payroll
                </button>
              )}
            </div>

            {/* Sub-tabs */}
            <div className="flex border-b border-border gap-4">
              {(
                [
                  { id: 'overview', label: 'Overview & contact' },
                  { id: 'interview', label: 'Interview & salary' },
                  { id: 'letter', label: 'Generate letter' },
                ] as const
              ).map((dt) => (
                <button
                  key={dt.id}
                  type="button"
                  onClick={() => setDetailTab(dt.id)}
                  className={`pb-2.5 text-xs font-semibold border-b-2 cursor-pointer ${
                    detailTab === dt.id
                      ? 'border-primary text-primary'
                      : 'border-transparent text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {dt.label}
                </button>
              ))}
            </div>

            {detailTab === 'overview' && (
              <div className="space-y-4">
                {selectedApp.passportPhotoUrl &&
                  /^data:image\/(jpeg|jpg|png|webp);base64,/i.test(selectedApp.passportPhotoUrl) && (
                    <div className="flex flex-wrap items-center gap-4 rounded-sm border border-border bg-muted/25 p-3">
                      <img
                        src={selectedApp.passportPhotoUrl}
                        alt={`${selectedApp.fullName} passport`}
                        className="h-28 w-22 shrink-0 rounded-xs border border-border object-cover object-top bg-card"
                      />
                      <div className="text-xs space-y-1 min-w-0 flex-1">
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                          Submitted passport photograph
                        </p>
                        {selectedApp.residentialAddress && (
                          <p className="text-foreground">
                            <span className="text-muted-foreground">Address:</span>{' '}
                            {selectedApp.residentialAddress}
                          </p>
                        )}
                        {selectedApp.ssnitNumber && (
                          <p className="text-foreground font-mono">
                            <span className="text-muted-foreground font-sans">SSNIT:</span>{' '}
                            {selectedApp.ssnitNumber}
                          </p>
                        )}
                        {selectedApp.intendedServiceLength && (
                          <p className="text-foreground">
                            <span className="text-muted-foreground">Intended service:</span>{' '}
                            {selectedApp.intendedServiceLength}
                          </p>
                        )}
                        {selectedApp.cvFileName && (
                          <div className="pt-1">
                            {selectedApp.cvFileData &&
                            /^data:(application\/(pdf|msword|vnd\.openxmlformats-officedocument\.wordprocessingml\.document)|image\/(jpeg|jpg|png|webp));base64,/i.test(
                              selectedApp.cvFileData
                            ) ? (
                              <a
                                href={selectedApp.cvFileData}
                                download={selectedApp.cvFileName}
                                className="inline-flex items-center gap-1 rounded-xs border border-border bg-card px-2.5 py-1 text-xs font-medium text-primary hover:bg-secondary"
                              >
                                <Download className="size-3" />
                                Download CV ({selectedApp.cvFileName})
                              </a>
                            ) : (
                              <p className="text-foreground">
                                <span className="text-muted-foreground">CV file:</span>{' '}
                                {selectedApp.cvFileName}
                              </p>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
                  <div className="rounded-sm border border-border p-3 space-y-2">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Contact
                    </p>
                    <p className="flex items-center gap-2 text-xs">
                      <Phone className="size-3.5 text-muted-foreground" />
                      {selectedApp.phone || 'Not provided'}
                    </p>
                    <p className="flex items-center gap-2 text-xs">
                      <Mail className="size-3.5 text-muted-foreground" />
                      {selectedApp.email || 'Not provided'}
                    </p>
                    {!selectedApp.passportPhotoUrl && selectedApp.residentialAddress && (
                      <p className="text-xs text-muted-foreground">
                        Address: <span className="text-foreground">{selectedApp.residentialAddress}</span>
                      </p>
                    )}
                    <div className="flex flex-wrap gap-2 pt-1">
                      {selectedApp.phone && (
                        <a
                          href={`https://wa.me/${formatWaPhone(selectedApp.phone)}`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 rounded-xs border border-border px-2.5 py-1 text-xs font-medium hover:bg-secondary"
                        >
                          <MessageSquare className="size-3" />
                          WhatsApp
                        </a>
                      )}
                      {selectedApp.email && (
                        <a
                          href={`mailto:${selectedApp.email}`}
                          className="inline-flex items-center gap-1 rounded-xs border border-border px-2.5 py-1 text-xs font-medium hover:bg-secondary"
                        >
                          <Mail className="size-3" />
                          Email
                        </a>
                      )}
                    </div>
                  </div>
                  <div className="rounded-sm border border-border p-3 space-y-2">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Candidate rating &amp; source
                    </p>
                    <div className="flex items-center gap-1">
                      {[1, 2, 3, 4, 5].map((star) => (
                        <button
                          key={star}
                          type="button"
                          onClick={() => void updateRating(selectedApp.id, star)}
                          className="cursor-pointer p-0.5"
                        >
                          <Star
                            className={`size-4 ${
                              (selectedApp.rating || 0) >= star
                                ? 'fill-amber-400 text-amber-400'
                                : 'text-muted-foreground/30'
                            }`}
                          />
                        </button>
                      ))}
                      <span className="ml-2 text-xs text-muted-foreground">
                        {selectedApp.rating ? `${selectedApp.rating}/5` : 'Unrated'}
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Source: <span className="text-foreground font-medium">{selectedApp.source || 'Public portal'}</span>
                    </p>
                    {selectedApp.expectedSalary ? (
                      <p className="text-xs text-muted-foreground tabular-nums">
                        Expected:{' '}
                        <span className="text-foreground font-semibold">
                          {formatMoney(selectedApp.expectedSalary, currency)}
                        </span>
                      </p>
                    ) : null}
                  </div>
                </div>

                <div className="rounded-sm border border-border p-3 space-y-1.5">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Qualifications
                  </p>
                  <p className="text-sm text-foreground whitespace-pre-line">
                    {selectedApp.qualifications || 'No qualifications recorded.'}
                  </p>
                </div>

                <div className="rounded-sm border border-border p-3 space-y-1.5">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Cover note
                  </p>
                  <p className="text-sm text-foreground whitespace-pre-line">
                    {selectedApp.coverNote || 'No cover note supplied.'}
                  </p>
                </div>

                {(() => {
                  const linkedLetters = (workspace?.hrLetters || []).filter(
                    (l) =>
                      l.applicationId === selectedApp.id ||
                      (selectedApp.offerLetterToken && l.token === selectedApp.offerLetterToken) ||
                      (selectedApp.appointmentLetterToken &&
                        l.token === selectedApp.appointmentLetterToken)
                  );
                  if (linkedLetters.length === 0) return null;
                  return (
                    <div className="rounded-sm border border-border p-3 space-y-2.5">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                        Official letters &amp; applicant response
                      </p>
                      <div className="space-y-2">
                        {linkedLetters.map((ltr) => {
                          const publicLink = `${window.location.origin}/offer/${ltr.token}`;
                          const isExpired =
                            ltr.letterType === 'offer' &&
                            (ltr.status === 'expired' ||
                              (ltr.status === 'pending' &&
                                Boolean(ltr.expiresAt) &&
                                Date.now() > Date.parse(ltr.expiresAt!)));
                          const effectiveStatus = isExpired ? 'expired' : ltr.status;
                          const statusClass =
                            effectiveStatus === 'accepted'
                              ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                              : effectiveStatus === 'accepted_with_conditions'
                                ? 'bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/30'
                                : effectiveStatus === 'declined' || effectiveStatus === 'expired'
                                  ? 'bg-destructive/15 text-destructive border-destructive/30'
                                  : ltr.reviewStatus === 'countered'
                                    ? 'bg-sky-500/15 text-sky-800 dark:text-sky-300 border-sky-500/30'
                                    : 'bg-muted text-muted-foreground border-border';
                          const statusLabel =
                            effectiveStatus === 'accepted_with_conditions'
                              ? 'Accepted with Conditions — Needs Review'
                              : effectiveStatus === 'accepted'
                                ? ltr.reviewStatus === 'approved'
                                  ? 'Conditions Approved'
                                  : 'Accepted'
                                : effectiveStatus === 'declined'
                                  ? 'Rejected'
                                  : effectiveStatus === 'expired'
                                    ? 'Expired / Closed'
                                    : ltr.reviewStatus === 'countered'
                                      ? 'Re-opened (24h window)'
                                      : 'Awaiting response';
                          const showDeclineForm = reviewDraft?.letterId === ltr.id;
                          return (
                            <div
                              key={ltr.id}
                              className="rounded-xs border border-border/70 bg-muted/20 p-2.5 space-y-2 text-xs"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="font-semibold text-foreground">
                                  {ltr.letterType === 'appointment'
                                    ? 'Appointment Letter'
                                    : 'Offer Letter'}
                                </span>
                                <span
                                  className={`rounded-xs border px-2 py-0.5 text-[11px] font-semibold ${statusClass}`}
                                >
                                  {statusLabel}
                                </span>
                              </div>
                              {typeof ltr.employeeSavingsDeduction === 'number' && (
                                <p className="text-[11px] text-muted-foreground">
                                  Monthly employee savings deduction:{' '}
                                  <span className="font-semibold text-foreground tabular-nums">
                                    {formatMoney(ltr.employeeSavingsDeduction, currency)}
                                  </span>
                                </p>
                              )}
                              {ltr.letterType === 'offer' &&
                                effectiveStatus === 'pending' &&
                                ltr.expiresAt && (
                                  <p className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                                    <Clock className="size-3 shrink-0" />
                                    24h deadline:{' '}
                                    <span className="font-medium text-foreground">
                                      {formatDateTime(ltr.expiresAt)}
                                    </span>
                                  </p>
                                )}
                              {ltr.conditionText &&
                                (effectiveStatus === 'accepted_with_conditions' ||
                                  ltr.reviewStatus === 'countered' ||
                                  ltr.reviewStatus === 'approved') && (
                                  <div className="rounded-xs border border-amber-500/30 bg-amber-500/10 p-2 text-xs text-foreground">
                                    <p className="text-[10px] font-bold uppercase tracking-wider text-amber-800 dark:text-amber-300 mb-0.5">
                                      Applicant&apos;s Conditions
                                    </p>
                                    <p className="whitespace-pre-line">{ltr.conditionText}</p>
                                  </div>
                                )}
                              {ltr.reviewNote && (
                                <div className="rounded-xs border border-border bg-card p-2 text-xs text-foreground">
                                  <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground mb-0.5">
                                    Management Review Response
                                    {ltr.reviewedBy ? ` · ${ltr.reviewedBy}` : ''}
                                  </p>
                                  <p className="whitespace-pre-line">{ltr.reviewNote}</p>
                                </div>
                              )}
                              {ltr.letterType === 'offer' &&
                                effectiveStatus === 'accepted_with_conditions' && (
                                  <div className="space-y-2 border-t border-border/70 pt-2">
                                    <div className="flex flex-wrap gap-2">
                                      <button
                                        type="button"
                                        disabled={reviewBusy}
                                        onClick={async () => {
                                          setReviewBusy(true);
                                          try {
                                            await api.reviewHrOffer(ltr.id, {
                                              decision: 'approved_employ',
                                            });
                                            await refreshWorkspace();
                                            setReviewDraft(null);
                                            toast('Conditions approved. Complete hiring details to employ applicant.');
                                            openHireModal(selectedApp);
                                          } catch (err) {
                                            toast((err as Error).message, 'error');
                                          } finally {
                                            setReviewBusy(false);
                                          }
                                        }}
                                        className="inline-flex items-center gap-1 rounded-xs bg-emerald-600 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-emerald-700 disabled:opacity-60 cursor-pointer"
                                      >
                                        <CheckCircle2 className="size-3.5" />
                                        Approve &amp; Employ
                                      </button>
                                      <button
                                        type="button"
                                        disabled={reviewBusy}
                                        onClick={() =>
                                          setReviewDraft((prev) =>
                                            prev?.letterId === ltr.id
                                              ? null
                                              : { letterId: ltr.id, reason: '' }
                                          )
                                        }
                                        className="inline-flex items-center gap-1 rounded-xs border border-amber-500/50 bg-amber-500/10 px-2.5 py-1.5 text-[11px] font-semibold text-amber-900 dark:text-amber-300 hover:bg-amber-500/20 disabled:opacity-60 cursor-pointer"
                                      >
                                        Decline Condition &amp; Re-open (24h)
                                      </button>
                                    </div>
                                    {showDeclineForm && (
                                      <form
                                        onSubmit={async (e) => {
                                          e.preventDefault();
                                          const reason = reviewDraft.reason.trim();
                                          if (!reason) {
                                            toast('Please enter a reason for the applicant.', 'error');
                                            return;
                                          }
                                          setReviewBusy(true);
                                          try {
                                            const updated = await api.reviewHrOffer(ltr.id, {
                                              decision: 'countered',
                                              reason,
                                            });
                                            await refreshWorkspace();
                                            setReviewDraft(null);
                                            const smsInfo = updated.smsNotification;
                                            if (smsInfo && smsInfo.ok) {
                                              toast('Reason sent by SMS. Offer re-opened for 24 hours.');
                                            } else if (smsInfo) {
                                              toast(
                                                `Offer re-opened for 24 hours (SMS notice: ${smsInfo.detail}).`
                                              );
                                            } else {
                                              toast('Offer re-opened for 24 hours.');
                                            }
                                          } catch (err) {
                                            toast((err as Error).message, 'error');
                                          } finally {
                                            setReviewBusy(false);
                                          }
                                        }}
                                        className="rounded-xs border border-border bg-card p-2.5 space-y-2"
                                      >
                                        <label
                                          htmlFor={`review-reason-${ltr.id}`}
                                          className="block text-[11px] font-semibold text-foreground"
                                        >
                                          Reason to send to applicant (offer will stay open for 24 hours)
                                        </label>
                                        <textarea
                                          id={`review-reason-${ltr.id}`}
                                          required
                                          rows={3}
                                          value={reviewDraft.reason}
                                          onChange={(e) =>
                                            setReviewDraft({
                                              letterId: ltr.id,
                                              reason: e.target.value,
                                            })
                                          }
                                          placeholder="Explain why the condition cannot be met and invite the applicant to reconsider within 24 hours..."
                                          className="w-full rounded-xs border border-border bg-background px-2.5 py-1.5 text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-primary/25"
                                        />
                                        <div className="flex flex-wrap justify-end gap-2">
                                          <button
                                            type="button"
                                            onClick={() => setReviewDraft(null)}
                                            className="rounded-xs border border-border px-2.5 py-1 text-[11px] font-medium hover:bg-secondary cursor-pointer"
                                          >
                                            Cancel
                                          </button>
                                          <button
                                            type="submit"
                                            disabled={reviewBusy || !reviewDraft.reason.trim()}
                                            className="inline-flex items-center gap-1 rounded-xs bg-amber-600 px-3 py-1 text-[11px] font-semibold text-white hover:bg-amber-700 disabled:opacity-60 cursor-pointer"
                                          >
                                            <Send className="size-3" />
                                            {reviewBusy ? 'Sending…' : 'Send Reason & Re-open 24h'}
                                          </button>
                                        </div>
                                      </form>
                                    )}
                                  </div>
                                )}
                              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    void navigator.clipboard
                                      ?.writeText(publicLink)
                                      .then(() => toast('Letter link copied to clipboard'))
                                      .catch(() => toast(publicLink));
                                  }}
                                  className="inline-flex items-center gap-1 rounded-xs border border-border bg-card px-2 py-1 text-[11px] font-medium hover:bg-secondary cursor-pointer"
                                >
                                  <Copy className="size-3" />
                                  Copy link
                                </button>
                                <a
                                  href={publicLink}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="inline-flex items-center gap-1 rounded-xs border border-border bg-card px-2 py-1 text-[11px] font-medium text-primary hover:bg-secondary"
                                >
                                  <ExternalLink className="size-3" />
                                  Open letter
                                </a>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })()}

                {selectedApp.questionSnapshot && selectedApp.questionSnapshot.length > 0 && (
                  <details className="rounded-sm border border-border bg-muted/20 p-3">
                    <summary className="cursor-pointer text-xs font-semibold uppercase tracking-wider text-foreground">
                      Application questionnaire answers ({selectedApp.questionSnapshot.length})
                    </summary>
                    <div className="mt-3 space-y-3">
                      {Array.from(
                        selectedApp.questionSnapshot.reduce((map, item) => {
                          const key = item.section || 'General';
                          const list = map.get(key) || [];
                          list.push(item);
                          map.set(key, list);
                          return map;
                        }, new Map<string, { section: string; prompt: string; answer: string }[]>())
                      ).map(([sectionName, items]) => (
                        <div key={sectionName} className="space-y-1.5 border-t border-border/70 pt-2 first:border-t-0 first:pt-0">
                          <p className="text-xs font-bold text-primary">{sectionName}</p>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            {items.map((item, idx) => (
                              <div key={idx} className="rounded-xs bg-card border border-border/60 p-2 text-xs">
                                <p className="text-muted-foreground text-[11px]">{item.prompt}</p>
                                <p className="mt-0.5 font-medium text-foreground whitespace-pre-line">
                                  {item.answer || '—'}
                                </p>
                              </div>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  </details>
                )}

                <div className="flex justify-between pt-2">
                  <button
                    type="button"
                    onClick={() =>
                      setConfirmDelete({
                        kind: 'application',
                        id: selectedApp.id,
                        label: selectedApp.fullName,
                      })
                    }
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-destructive hover:underline cursor-pointer"
                  >
                    <Trash2 className="size-3.5" />
                    Delete applicant
                  </button>
                </div>
              </div>
            )}

            {detailTab === 'interview' && (
              <form onSubmit={saveInterviewDetails} className="space-y-3.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold mb-1">Interview date</label>
                    <input
                      type="date"
                      value={interviewDraft.interviewDate}
                      onChange={(e) =>
                        setInterviewDraft({ ...interviewDraft, interviewDate: e.target.value })
                      }
                      className="w-full h-10 rounded-sm border border-border bg-background px-3 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-1">Interview time</label>
                    <input
                      type="time"
                      value={interviewDraft.interviewTime}
                      onChange={(e) =>
                        setInterviewDraft({ ...interviewDraft, interviewTime: e.target.value })
                      }
                      className="w-full h-10 rounded-sm border border-border bg-background px-3 text-sm"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Venue / meeting link</label>
                  <div className="relative">
                    <MapPin className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 size-3.5 text-muted-foreground" />
                    <input
                      value={interviewDraft.interviewLocation}
                      onChange={(e) =>
                        setInterviewDraft({ ...interviewDraft, interviewLocation: e.target.value })
                      }
                      placeholder="Head Office or Google Meet URL"
                      className="w-full h-10 rounded-sm border border-border bg-background pl-9 pr-3 text-sm"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-semibold mb-1">
                      Expected salary ({currency})
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={interviewDraft.expectedSalary}
                      onChange={(e) =>
                        setInterviewDraft({ ...interviewDraft, expectedSalary: e.target.value })
                      }
                      className="w-full h-10 rounded-sm border border-border bg-background px-3 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-1">
                      Offered salary ({currency})
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={interviewDraft.offeredSalary}
                      onChange={(e) =>
                        setInterviewDraft({ ...interviewDraft, offeredSalary: e.target.value })
                      }
                      className="w-full h-10 rounded-sm border border-border bg-background px-3 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-1">
                      Employee savings / mo ({currency})
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      disabled={!canSetOfferSavings}
                      value={interviewDraft.employeeSavingsDeduction}
                      onChange={(e) =>
                        setInterviewDraft({
                          ...interviewDraft,
                          employeeSavingsDeduction: e.target.value,
                        })
                      }
                      placeholder="Set at offer stage"
                      className="w-full h-10 rounded-sm border border-border bg-background px-3 text-sm tabular-nums disabled:opacity-60"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Panel notes &amp; scorecard</label>
                  <textarea
                    rows={4}
                    value={interviewDraft.interviewNotes}
                    onChange={(e) =>
                      setInterviewDraft({ ...interviewDraft, interviewNotes: e.target.value })
                    }
                    placeholder="Record technical assessment, strengths, references checked..."
                    className="w-full rounded-sm border border-border bg-background p-3 text-sm"
                  />
                </div>
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={busy}
                    className="h-10 rounded-sm bg-primary px-5 text-sm font-semibold text-primary-foreground hover:opacity-95 disabled:opacity-60 cursor-pointer"
                  >
                    {busy ? 'Saving…' : 'Save interview details'}
                  </button>
                </div>
              </form>
            )}

            {detailTab === 'letter' && (() => {
              const activeTpl = templates.find((t) => t.id === letterTemplateId);
              const isOfferOrAppointment =
                activeTpl?.category === 'offer' || activeTpl?.category === 'appointment' || !activeTpl;
              const activeKind: 'offer' | 'appointment' =
                activeTpl?.category === 'appointment' ? 'appointment' : 'offer';
              const letterLocked = isOfferOrAppointment && !isCeo;

              return (
                <div className="space-y-3.5">
                  <div className="rounded-lg border border-primary/20 bg-primary/[0.04] px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
                      <ShieldCheck className="size-3.5 text-primary" />
                      {isCeo
                        ? 'CEO Editing Mode — changes download on your official Business Letterhead with Signature & Stamp.'
                        : 'Offer & employment letters can only be edited by the CEO. You can preview and download the letterhead PDF.'}
                    </span>
                    {selectedApp.letterUpdatedAt && (
                      <span className="text-[11px] text-muted-foreground">
                        Saved {formatDateTime(selectedApp.letterUpdatedAt)}
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold mb-1">Template</label>
                      <select
                        value={letterTemplateId}
                        onChange={(e) => {
                          const tpl = templates.find((t) => t.id === e.target.value);
                          if (tpl) applyTemplateToApp(tpl, selectedApp, letterStartDate);
                        }}
                        className="w-full h-10 rounded-sm border border-border bg-background px-3 text-sm"
                      >
                        {templates.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.name} ({t.category})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold mb-1">Proposed start date</label>
                      <input
                        type="date"
                        disabled={letterLocked}
                        value={letterStartDate}
                        onChange={(e) => {
                          setLetterStartDate(e.target.value);
                          const tpl = templates.find((t) => t.id === letterTemplateId);
                          if (tpl) applyTemplateToApp(tpl, selectedApp, e.target.value);
                        }}
                        className="w-full h-10 rounded-sm border border-border bg-background px-3 text-sm disabled:opacity-60"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-1">Subject</label>
                    <input
                      disabled={letterLocked}
                      value={letterSubject}
                      onChange={(e) => setLetterSubject(e.target.value)}
                      className="w-full h-10 rounded-sm border border-border bg-background px-3 text-sm disabled:opacity-60"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-1">Letter content</label>
                    <textarea
                      rows={10}
                      disabled={letterLocked}
                      value={letterBody}
                      onChange={(e) => setLetterBody(e.target.value)}
                      className="w-full rounded-sm border border-border bg-background p-3 text-xs font-mono leading-relaxed disabled:opacity-60"
                    />
                  </div>
                  <div className="flex flex-wrap items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => void copyLink(`${letterSubject}\n\n${letterBody}`, 'Letter text')}
                      className="inline-flex h-9 items-center gap-1.5 rounded-sm border border-border px-3 text-xs font-medium hover:bg-secondary cursor-pointer"
                    >
                      <Copy className="size-3.5" />
                      Copy text
                    </button>
                    {isCeo && isOfferOrAppointment && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void saveCustomApplicantLetter(activeKind)}
                        className="inline-flex h-9 items-center gap-1.5 rounded-sm border border-primary/40 bg-primary/10 px-3 text-xs font-semibold text-primary hover:bg-primary/15 disabled:opacity-60 cursor-pointer"
                      >
                        <Save className="size-3.5" />
                        Save {activeKind === 'appointment' ? 'Employment' : 'Offer'} Letter
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        downloadLetterPdf(
                          activeBusiness?.name || "G'GAP Group",
                          [activeBusiness?.address, activeBusiness?.phone].filter(Boolean).join(' · '),
                          letterSubject,
                          letterBody,
                          `${selectedApp.fullName.replace(/\s+/g, '_')}_${activeKind}_letter.pdf`,
                          activeBusiness?.logoUrl,
                          {
                            business: activeBusiness,
                            allBusinesses: workspace?.businesses,
                            globalSettings: workspace?.settings,
                            letterKindLabel:
                              activeKind === 'appointment'
                                ? 'LETTER OF APPOINTMENT'
                                : 'OFFER OF EMPLOYMENT',
                            referenceNo: selectedApp.id.toUpperCase(),
                            recipientName: selectedApp.fullName,
                            recipientLines: [
                              selectedApp.vacancyTitle,
                              selectedApp.residentialAddress || '',
                              selectedApp.phone,
                              selectedApp.email,
                            ].filter(Boolean),
                          }
                        )
                      }
                      className="inline-flex h-9 items-center gap-1.5 rounded-sm border border-border px-3 text-xs font-semibold hover:bg-secondary cursor-pointer"
                    >
                      <Download className="size-3.5" />
                      Download Letterhead PDF
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void sendHrLetter()}
                      className="inline-flex h-9 items-center gap-1.5 rounded-sm bg-primary px-4 text-xs font-semibold text-primary-foreground hover:opacity-95 disabled:opacity-60 cursor-pointer"
                    >
                      <Send className="size-3.5" />
                      Issue offer link
                    </button>
                  </div>
                </div>
              );
            })()}
          </div>
        </ModalShell>
      )}

      {/* HIRE ONTO PAYROLL MODAL */}
      {hireModalApp && (
        <ModalShell
          title={`Hire ${hireModalApp.fullName}`}
          subtitle="Creates an active employee record with salary, SSNIT & payout settings ready for your next payroll run."
          onClose={() => setHireModalApp(null)}
          maxWidth="max-w-lg"
        >
          <form onSubmit={confirmHire} className="space-y-3.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Job title *</label>
                <input
                  required
                  value={hireForm.jobTitle}
                  onChange={(e) => setHireForm({ ...hireForm, jobTitle: e.target.value })}
                  className="w-full h-10 rounded-sm border border-border bg-background px-3 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Employment type</label>
                <select
                  value={hireForm.employmentType}
                  onChange={(e) =>
                    setHireForm({
                      ...hireForm,
                      employmentType: e.target.value as 'full_time' | 'part_time' | 'apprentice',
                    })
                  }
                  className="w-full h-10 rounded-sm border border-border bg-background px-3 text-sm"
                >
                  <option value="full_time">Full-time</option>
                  <option value="part_time">Part-time</option>
                  <option value="apprentice">Apprentice</option>
                </select>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Hire date</label>
                <input
                  type="date"
                  value={hireForm.hireDate}
                  onChange={(e) => setHireForm({ ...hireForm, hireDate: e.target.value })}
                  className="w-full h-10 rounded-sm border border-border bg-background px-3 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Basic ({currency})</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  required
                  value={hireForm.basicSalary}
                  onChange={(e) => setHireForm({ ...hireForm, basicSalary: e.target.value })}
                  className="w-full h-10 rounded-sm border border-border bg-background px-3 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Allowances ({currency})</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={hireForm.allowances}
                  onChange={(e) => setHireForm({ ...hireForm, allowances: e.target.value })}
                  className="w-full h-10 rounded-sm border border-border bg-background px-3 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">
                  Employee savings / mo ({currency})
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={hireForm.savingsDeduction}
                  onChange={(e) => setHireForm({ ...hireForm, savingsDeduction: e.target.value })}
                  className="w-full h-10 rounded-sm border border-border bg-background px-3 text-sm tabular-nums"
                />
              </div>
            </div>

            <label className="flex items-center gap-2 text-sm cursor-pointer">
              <input
                type="checkbox"
                checked={hireForm.ssnitMember}
                onChange={(e) => setHireForm({ ...hireForm, ssnitMember: e.target.checked })}
                className="size-4 accent-primary"
              />
              Enroll in SSNIT deductions (5.5% employee / 13% employer)
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Payout method</label>
                <select
                  value={hireForm.payoutMethod}
                  onChange={(e) =>
                    setHireForm({ ...hireForm, payoutMethod: e.target.value as 'momo' | 'bank' })
                  }
                  className="w-full h-10 rounded-sm border border-border bg-background px-3 text-sm"
                >
                  <option value="momo">Mobile Money</option>
                  <option value="bank">Bank Account</option>
                </select>
              </div>
              {hireForm.payoutMethod === 'momo' ? (
                <div>
                  <label className="block text-xs font-semibold mb-1">MoMo number</label>
                  <input
                    value={hireForm.momoNumber}
                    onChange={(e) => setHireForm({ ...hireForm, momoNumber: e.target.value })}
                    className="w-full h-10 rounded-sm border border-border bg-background px-3 text-sm"
                  />
                </div>
              ) : (
                <div>
                  <label className="block text-xs font-semibold mb-1">Bank &amp; Account</label>
                  <input
                    value={hireForm.bankAccount}
                    onChange={(e) => setHireForm({ ...hireForm, bankAccount: e.target.value })}
                    placeholder="Account number"
                    className="w-full h-10 rounded-sm border border-border bg-background px-3 text-sm"
                  />
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setHireModalApp(null)}
                className="h-10 rounded-sm border border-border px-4 text-sm font-medium hover:bg-secondary cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="h-10 rounded-sm bg-emerald-600 px-5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60 cursor-pointer"
              >
                {busy ? 'Hiring…' : 'Confirm hire & add to payroll'}
              </button>
            </div>
          </form>
        </ModalShell>
      )}

      {/* SCHEDULE INTERVIEW MODAL (Required when moving applicant to Interview stage) */}
      {interviewPrompt && (
        <ModalShell
          title="Schedule interview"
          subtitle={`${interviewPrompt.app.fullName} · ${interviewPrompt.app.vacancyTitle}`}
          onClose={() => setInterviewPrompt(null)}
          maxWidth="max-w-lg"
        >
          <form onSubmit={confirmInterviewSchedule} className="space-y-4">
            <div className="rounded-sm border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-foreground">
              Please set the <strong>date, time, and venue</strong> below. All three details will be
              sent automatically in the interview SMS to{' '}
              <strong>{interviewPrompt.app.phone || interviewPrompt.app.fullName}</strong>.
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-foreground mb-1">
                  Interview date *
                </label>
                <input
                  type="date"
                  required
                  value={interviewPrompt.date}
                  onChange={(e) =>
                    setInterviewPrompt((prev) => (prev ? { ...prev, date: e.target.value } : prev))
                  }
                  className="w-full h-10 rounded-sm border border-border bg-background px-3 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-foreground mb-1">
                  Interview time *
                </label>
                <input
                  type="time"
                  required
                  value={interviewPrompt.time}
                  onChange={(e) =>
                    setInterviewPrompt((prev) => (prev ? { ...prev, time: e.target.value } : prev))
                  }
                  className="w-full h-10 rounded-sm border border-border bg-background px-3 text-sm"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-foreground mb-1">
                Venue / location *
              </label>
              <input
                type="text"
                required
                value={interviewPrompt.location}
                onChange={(e) =>
                  setInterviewPrompt((prev) =>
                    prev ? { ...prev, location: e.target.value } : prev
                  )
                }
                placeholder="e.g. Head Office Conference Room, Kumasi"
                className="w-full h-10 rounded-sm border border-border bg-background px-3 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-foreground mb-1">
                Notes (optional)
              </label>
              <textarea
                rows={2}
                value={interviewPrompt.notes}
                onChange={(e) =>
                  setInterviewPrompt((prev) => (prev ? { ...prev, notes: e.target.value } : prev))
                }
                placeholder="Documents to bring, panel contact, directions…"
                className="w-full rounded-sm border border-border bg-background px-3 py-2 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setInterviewPrompt(null)}
                className="h-10 rounded-sm border border-border px-4 text-sm font-medium hover:bg-secondary cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="h-10 rounded-sm bg-primary px-5 text-sm font-semibold text-primary-foreground hover:opacity-95 disabled:opacity-60 cursor-pointer"
              >
                {busy ? 'Scheduling…' : 'Schedule & send SMS'}
              </button>
            </div>
          </form>
        </ModalShell>
      )}

      {/* MOVE TO OFFER MODAL (Set monthly employee savings deduction & salary before issuing offer) */}
      {offerPrompt && (
        <ModalShell
          title="Move applicant to Offer"
          subtitle={`${offerPrompt.app.fullName} · ${offerPrompt.app.vacancyTitle}`}
          onClose={() => setOfferPrompt(null)}
          maxWidth="max-w-lg"
        >
          <form onSubmit={confirmMoveToOffer} className="space-y-4">
            <div className="rounded-sm border border-primary/25 bg-primary/[0.05] px-3.5 py-2.5 text-xs text-foreground leading-relaxed">
              Set the <strong>monthly employee savings deduction</strong> for this applicant. It
              will be stated clearly on both the <strong>Offer Letter</strong> and{' '}
              <strong>Appointment Letter</strong>, included in the offer SMS/email, and carried onto
              payroll when hired.
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-foreground mb-1">
                  Offered monthly salary ({currency})
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={offerPrompt.offeredSalary}
                  onChange={(e) =>
                    setOfferPrompt((prev) =>
                      prev ? { ...prev, offeredSalary: e.target.value } : prev
                    )
                  }
                  placeholder="e.g. 1500"
                  className="w-full h-10 rounded-sm border border-border bg-background px-3 text-sm tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-foreground mb-1">
                  Monthly employee savings ({currency}) *
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  required
                  value={offerPrompt.employeeSavingsDeduction}
                  onChange={(e) =>
                    setOfferPrompt((prev) =>
                      prev ? { ...prev, employeeSavingsDeduction: e.target.value } : prev
                    )
                  }
                  placeholder="e.g. 100 (or 0 for none)"
                  className="w-full h-10 rounded-sm border border-border bg-background px-3 text-sm tabular-nums"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-foreground mb-1">
                Proposed start date
              </label>
              <input
                type="date"
                value={offerPrompt.startDate}
                onChange={(e) =>
                  setOfferPrompt((prev) =>
                    prev ? { ...prev, startDate: e.target.value } : prev
                  )
                }
                className="w-full h-10 rounded-sm border border-border bg-background px-3 text-sm"
              />
            </div>
            {offerPrompt.offeredSalary.trim() !== '' &&
              offerPrompt.employeeSavingsDeduction.trim() !== '' && (
                <div className="rounded-sm border border-border bg-muted/35 px-3 py-2 text-xs flex flex-wrap items-center justify-between gap-2">
                  <span className="text-muted-foreground">
                    Estimated salary after savings (before statutory deductions):
                  </span>
                  <strong className="tabular-nums text-foreground">
                    {formatMoney(
                      Math.max(
                        0,
                        (Number(offerPrompt.offeredSalary) || 0) -
                          (Number(offerPrompt.employeeSavingsDeduction) || 0)
                      ),
                      currency
                    )}
                  </strong>
                </div>
              )}
            <div className="rounded-sm border border-blue-500/25 bg-blue-500/[0.06] px-3 py-2 text-[11px] text-foreground">
              <strong>SSNIT Statutory Pension:</strong> The offer letter will automatically state{' '}
              <strong>5.5% employee</strong> deduction + <strong>13.0% employer</strong> contribution (
              <strong>18.5% total</strong>, applicable after probation).
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setOfferPrompt(null)}
                className="h-10 rounded-sm border border-border px-4 text-sm font-medium hover:bg-secondary cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="h-10 rounded-sm bg-primary px-5 text-sm font-semibold text-primary-foreground hover:opacity-95 disabled:opacity-60 cursor-pointer"
              >
                {busy ? 'Sending offer…' : 'Move to offer & send letter'}
              </button>
            </div>
          </form>
        </ModalShell>
      )}

      {/* VACANCY MODAL (Matches reference Edit vacancy screenshot) */}
      {showVacancyModal && (
        <ModalShell
          title={editingVacancy ? 'Edit vacancy' : 'Post vacancy'}
          onClose={() => setShowVacancyModal(false)}
          maxWidth="max-w-3xl"
        >
          <form onSubmit={saveVacancy} className="space-y-4">
            <div>
              <label className="block text-sm font-semibold text-foreground mb-1.5">
                Job title
              </label>
              <input
                required
                value={vacancyForm.title}
                onChange={(e) => setVacancyForm({ ...vacancyForm, title: e.target.value })}
                placeholder="e.g. Printing Press Operator"
                className="w-full h-11 rounded-md border border-border bg-background px-3.5 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/25 focus:border-primary"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-semibold text-foreground mb-1.5">
                  Branch
                </label>
                <select
                  value={vacancyForm.branchId}
                  onChange={(e) => setVacancyForm({ ...vacancyForm, branchId: e.target.value })}
                  className="w-full h-11 rounded-md border border-border bg-background px-3 text-sm text-foreground cursor-pointer"
                >
                  <option value="">Any / head office</option>
                  {bizBranches.map((br) => (
                    <option key={br.id} value={br.id}>
                      {br.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-sm font-semibold text-foreground mb-1.5">
                  Department
                </label>
                <select
                  value={vacancyForm.department}
                  onChange={(e) => setVacancyForm({ ...vacancyForm, department: e.target.value })}
                  className="w-full h-11 rounded-md border border-border bg-background px-3 text-sm text-foreground cursor-pointer"
                >
                  <option value="None">None</option>
                  <option value="Operations">Operations</option>
                  <option value="Production & Printing">Production &amp; Printing</option>
                  <option value="Sales & Front Desk">Sales &amp; Front Desk</option>
                  <option value="Accounts & Finance">Accounts &amp; Finance</option>
                  <option value="Administration & HR">Administration &amp; HR</option>
                  {bizDepartments
                    .filter(
                      (d) =>
                        ![
                          'None',
                          'Operations',
                          'Production & Printing',
                          'Sales & Front Desk',
                          'Accounts & Finance',
                          'Administration & HR',
                        ].includes(d.name)
                    )
                    .map((d) => (
                      <option key={d.id} value={d.name}>
                        {d.name}
                      </option>
                    ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-semibold text-foreground mb-1.5">
                  Employment type
                </label>
                <select
                  value={vacancyForm.employmentType}
                  onChange={(e) =>
                    setVacancyForm({ ...vacancyForm, employmentType: e.target.value })
                  }
                  className="w-full h-11 rounded-md border border-border bg-background px-3 text-sm text-foreground cursor-pointer"
                >
                  <option value="Full time">Full time</option>
                  <option value="Part time">Part time</option>
                  <option value="Contract">Contract</option>
                  <option value="Internship">Internship</option>
                  <option value="Apprenticeship">Apprenticeship</option>
                </select>
              </div>
              <div>
                <label className="block text-sm font-semibold text-foreground mb-1.5">
                  Proposed monthly salary ({currency})
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={vacancyForm.proposedSalary}
                  onChange={(e) =>
                    setVacancyForm({ ...vacancyForm, proposedSalary: e.target.value })
                  }
                  className="w-full h-11 rounded-md border border-border bg-background px-3.5 text-sm text-foreground tabular-nums"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-semibold text-foreground mb-1.5">
                  Openings
                </label>
                <input
                  type="number"
                  min="1"
                  value={vacancyForm.slots}
                  onChange={(e) => setVacancyForm({ ...vacancyForm, slots: e.target.value })}
                  className="w-full h-11 rounded-md border border-border bg-background px-3.5 text-sm text-foreground tabular-nums"
                />
              </div>
              <div>
                <label className="block text-sm font-semibold text-foreground mb-1.5">
                  Expiry / closing date
                </label>
                <input
                  type="date"
                  value={vacancyForm.closingDate}
                  onChange={(e) => setVacancyForm({ ...vacancyForm, closingDate: e.target.value })}
                  className="w-full h-11 rounded-md border border-border bg-background px-3.5 text-sm text-foreground"
                />
                <p className="mt-1 text-[11px] text-muted-foreground">
                  Automatically hidden from the public careers page after this date.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-semibold text-foreground mb-1.5">
                  Status
                </label>
                <select
                  value={vacancyForm.status}
                  onChange={(e) =>
                    setVacancyForm({
                      ...vacancyForm,
                      status: e.target.value as 'open' | 'draft' | 'closed',
                    })
                  }
                  className="w-full h-11 rounded-md border border-border bg-background px-3 text-sm text-foreground cursor-pointer"
                >
                  <option value="open">Open / Published</option>
                  <option value="draft">Draft</option>
                  <option value="closed">Closed</option>
                </select>
              </div>
              <div>
                <label className="block text-sm font-semibold text-foreground mb-1.5">
                  CV upload from applicants
                </label>
                <select
                  value={vacancyForm.cvRequirement}
                  onChange={(e) =>
                    setVacancyForm({
                      ...vacancyForm,
                      cvRequirement: e.target.value as 'none' | 'optional' | 'required',
                    })
                  }
                  className="w-full h-11 rounded-md border border-border bg-background px-3 text-sm text-foreground cursor-pointer"
                >
                  <option value="none">Do not ask for a CV</option>
                  <option value="optional">Optional CV upload</option>
                  <option value="required">Require CV upload</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-sm font-semibold text-foreground mb-1.5">
                Job description
              </label>
              <RichTextEditor
                value={vacancyForm.summary}
                onChange={(html) => setVacancyForm((f) => ({ ...f, summary: html }))}
                placeholder="JOB VACANCY: Role overview, responsibilities, working hours..."
                minHeight="min-h-[170px]"
              />
            </div>

            <div>
              <label className="block text-sm font-semibold text-foreground mb-1.5">
                Requirements &amp; qualifications (optional)
              </label>
              <RichTextEditor
                value={vacancyForm.requirements}
                onChange={(html) => setVacancyForm((f) => ({ ...f, requirements: html }))}
                placeholder="List key qualifications, tools or years of experience..."
                minHeight="min-h-[110px]"
              />
            </div>

            <div className="flex justify-end gap-2 border-t border-border pt-4">
              <button
                type="button"
                onClick={() => setShowVacancyModal(false)}
                className="h-10 rounded-md border border-border px-4 text-sm font-medium hover:bg-secondary cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="h-10 rounded-md bg-primary px-5 text-sm font-semibold text-primary-foreground hover:opacity-95 disabled:opacity-60 cursor-pointer"
              >
                {busy ? 'Saving…' : editingVacancy ? 'Save changes' : 'Post vacancy'}
              </button>
            </div>
          </form>
        </ModalShell>
      )}

      {/* DEFAULT STAFF LOGIN CREDENTIALS MODAL */}
      {issuedStaffLogin && (
        <ModalShell
          title="Default staff login ready"
          subtitle={issuedStaffLogin.name}
          onClose={() => setIssuedStaffLogin(null)}
          maxWidth="max-w-md"
        >
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground leading-relaxed">
              {issuedStaffLogin.info.note}
            </p>
            <div className="rounded-md border border-border bg-muted/35 p-4 space-y-2.5 text-sm">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-muted-foreground">Login email</span>
                <div className="flex items-center gap-1.5">
                  <span className="font-mono text-xs font-semibold text-foreground">
                    {issuedStaffLogin.info.email}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard?.writeText(issuedStaffLogin.info.email);
                      toast('Login email copied');
                    }}
                    className="rounded-xs p-1 hover:bg-secondary cursor-pointer"
                    title="Copy email"
                  >
                    <Copy className="size-3.5" />
                  </button>
                </div>
              </div>
              {issuedStaffLogin.info.temporaryPassword && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-muted-foreground">
                    Temporary password
                  </span>
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono text-xs font-bold text-primary">
                      {issuedStaffLogin.info.temporaryPassword}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard?.writeText(
                          issuedStaffLogin.info.temporaryPassword || ''
                        );
                        toast('Temporary password copied');
                      }}
                      className="rounded-xs p-1 hover:bg-secondary cursor-pointer"
                      title="Copy password"
                    >
                      <Copy className="size-3.5" />
                    </button>
                  </div>
                </div>
              )}
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-muted-foreground">Assigned role</span>
                <span className="text-xs font-medium capitalize text-foreground">
                  {issuedStaffLogin.info.role.replace(/_/g, ' ')}
                </span>
              </div>
            </div>
            {issuedStaffLogin.info.temporaryPassword && (
              <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-sm px-3 py-2">
                Copy and share this temporary password now — for security, it is only shown once.
              </p>
            )}
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setIssuedStaffLogin(null)}
                className="h-10 rounded-md bg-primary px-5 text-sm font-semibold text-primary-foreground cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        </ModalShell>
      )}

      {/* LETTER TEMPLATE MODAL */}
      {showTemplateModal && (
        <ModalShell
          title={editingTemplate ? 'Edit letter template' : 'New letter template'}
          onClose={() => setShowTemplateModal(false)}
          maxWidth="max-w-xl"
        >
          <form onSubmit={saveTemplate} className="space-y-3.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Template name *</label>
                <input
                  required
                  value={templateForm.name}
                  onChange={(e) => setTemplateForm({ ...templateForm, name: e.target.value })}
                  placeholder="e.g. Conditional Offer Letter"
                  className="w-full h-10 rounded-sm border border-border bg-background px-3 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Category</label>
                <select
                  value={templateForm.category}
                  onChange={(e) =>
                    setTemplateForm({
                      ...templateForm,
                      category: e.target.value as LetterTemplate['category'],
                    })
                  }
                  className="w-full h-10 rounded-sm border border-border bg-background px-3 text-sm"
                >
                  {TEMPLATE_CATEGORIES.map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Subject *</label>
              <input
                required
                value={templateForm.subject}
                onChange={(e) => setTemplateForm({ ...templateForm, subject: e.target.value })}
                className="w-full h-10 rounded-sm border border-border bg-background px-3 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Body *</label>
              <textarea
                required
                rows={9}
                value={templateForm.body}
                onChange={(e) => setTemplateForm({ ...templateForm, body: e.target.value })}
                className="w-full rounded-sm border border-border bg-background p-3 text-xs font-mono leading-relaxed"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowTemplateModal(false)}
                className="h-10 rounded-sm border border-border px-4 text-sm font-medium hover:bg-secondary cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="h-10 rounded-sm bg-primary px-5 text-sm font-semibold text-primary-foreground hover:opacity-95 disabled:opacity-60 cursor-pointer"
              >
                {busy ? 'Saving…' : 'Save template'}
              </button>
            </div>
          </form>
        </ModalShell>
      )}

      {/* TEMPLATE PREVIEW MODAL */}
      {previewTemplate && (
        <ModalShell
          title={previewTemplate.name}
          subtitle="Sample preview with demo candidate data"
          onClose={() => setPreviewTemplate(null)}
          maxWidth="max-w-xl"
        >
          {(() => {
            const sample = {
              candidate_name: 'Ama Mensah',
              job_title: vacancies[0]?.title || 'Printing Press Operator',
              business_name: activeBusiness?.name || "G'GAP Group",
              salary: formatMoney(1500, currency),
              employee_savings: formatMoney(100, currency),
              start_date: new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10),
              interview_date: new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10),
              interview_time: '10:00 AM',
              interview_location: activeBusiness?.address || 'Head Office',
            };
            const subj = fillLetterPlaceholders(previewTemplate.subject, sample);
            const body = fillLetterPlaceholders(previewTemplate.body, sample);
            return (
              <div className="space-y-4">
                <div className="rounded-sm border border-border bg-background p-5 space-y-3">
                  <p className="text-sm font-bold">{subj}</p>
                  <hr className="border-border" />
                  <p className="text-xs whitespace-pre-line leading-relaxed text-foreground/90">
                    {body}
                  </p>
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      downloadLetterPdf(
                        activeBusiness?.name || "G'GAP Group",
                        activeBusiness?.address || '',
                        subj,
                        body,
                        `${previewTemplate.name.replace(/\s+/g, '_')}_sample.pdf`,
                        activeBusiness?.logoUrl,
                        {
                          business: activeBusiness,
                          allBusinesses: workspace?.businesses,
                          globalSettings: workspace?.settings,
                          letterKindLabel: `${previewTemplate.category.toUpperCase()} LETTER (SAMPLE)`,
                          recipientName: 'Ama Mensah',
                        }
                      )
                    }
                    className="inline-flex h-9 items-center gap-1.5 rounded-sm bg-primary px-4 text-xs font-semibold text-primary-foreground cursor-pointer"
                  >
                    <Download className="size-3.5" />
                    Download sample PDF
                  </button>
                </div>
              </div>
            );
          })()}
        </ModalShell>
      )}

      {/* ADD FORM QUESTION MODAL */}
      {showQuestionModal && (
        <ModalShell
          title="Add screening question"
          onClose={() => setShowQuestionModal(false)}
          maxWidth="max-w-md"
        >
          <form onSubmit={saveQuestion} className="space-y-3.5">
            <div>
              <label className="block text-xs font-semibold mb-1">Question prompt *</label>
              <input
                required
                value={questionForm.prompt}
                onChange={(e) => setQuestionForm({ ...questionForm, prompt: e.target.value })}
                placeholder="e.g. How many years of experience do you have?"
                className="w-full h-10 rounded-sm border border-border bg-background px-3 text-sm"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Answer type</label>
                <select
                  value={questionForm.fieldType}
                  onChange={(e) =>
                    setQuestionForm({
                      ...questionForm,
                      fieldType: e.target.value as CustomFormQuestion['fieldType'],
                    })
                  }
                  className="w-full h-10 rounded-sm border border-border bg-background px-3 text-sm"
                >
                  {QUESTION_TYPES.map((qt) => (
                    <option key={qt.value} value={qt.value}>
                      {qt.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Applies to</label>
                <select
                  value={questionForm.targetId}
                  onChange={(e) => setQuestionForm({ ...questionForm, targetId: e.target.value })}
                  className="w-full h-10 rounded-sm border border-border bg-background px-3 text-sm"
                >
                  <option value="all">All vacancies</option>
                  {vacancies.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.title}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            {questionForm.fieldType === 'select' && (
              <div>
                <label className="block text-xs font-semibold mb-1">
                  Dropdown options (comma separated)
                </label>
                <input
                  value={questionForm.optionsText}
                  onChange={(e) =>
                    setQuestionForm({ ...questionForm, optionsText: e.target.value })
                  }
                  placeholder="Immediate, 2 weeks, 1 month"
                  className="w-full h-10 rounded-sm border border-border bg-background px-3 text-sm"
                />
              </div>
            )}
            <label className="flex items-center gap-2 text-sm cursor-pointer">
              <input
                type="checkbox"
                checked={questionForm.required}
                onChange={(e) => setQuestionForm({ ...questionForm, required: e.target.checked })}
                className="size-4 accent-primary"
              />
              Required question
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowQuestionModal(false)}
                className="h-10 rounded-sm border border-border px-4 text-sm font-medium hover:bg-secondary cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="h-10 rounded-sm bg-primary px-5 text-sm font-semibold text-primary-foreground cursor-pointer"
              >
                {busy ? 'Saving…' : 'Add question'}
              </button>
            </div>
          </form>
        </ModalShell>
      )}

      <ConfirmDialog
        open={Boolean(confirmDelete)}
        title={`Delete ${confirmDelete?.kind || 'item'}?`}
        message={`Are you sure you want to permanently remove "${confirmDelete?.label || ''}"? This cannot be undone.`}
        confirmLabel="Delete"
        busy={busy}
        onConfirm={() => void executeDelete()}
        onCancel={() => setConfirmDelete(null)}
      />
    </div>
  );
}

// ============================================================================
// APPRENTICESHIP ADMIN PAGE
// ============================================================================

export function ApprenticeshipAdminPage() {
  const { workspace, activeBusiness, refreshWorkspace, refreshPublic, navigate, toast } = useApp();
  const bizId = activeBusiness?.id || '';
  const currency = activeBusiness?.currency || 'GHS';

  const [tab, setTab] = useState<ApprenticeTab>('dashboard');
  const [dashProgFilter, setDashProgFilter] = useState('all');
  const [appViewMode, setAppViewMode] = useState<'table' | 'kanban'>('table');
  const [search, setSearch] = useState('');
  const [progFilter, setProgFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [draggedId, setDraggedId] = useState<string | null>(null);

  // Add applicant modal
  const [showAddApp, setShowAddApp] = useState(false);
  const [appForm, setAppForm] = useState({
    programmeId: '',
    fullName: '',
    phone: '',
    email: '',
    guardianPhone: '',
    address: '',
    paymentStatus: 'unpaid' as 'unpaid' | 'verified' | 'voucher',
    paymentAmount: '',
    paymentRef: '',
  });

  // Tracker modal
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [trackerDraft, setTrackerDraft] = useState({
    status: 'pending' as ApprenticeshipStatus,
    paymentStatus: 'unpaid' as 'unpaid' | 'verified' | 'voucher',
    paymentAmount: '0',
    paymentRef: '',
    trainingProgress: 0,
    trainingModule: '',
    mentorName: '',
    startDate: '',
    graduationDate: '',
    notes: '',
  });

  // Enroll payroll modal
  const [enrollApp, setEnrollApp] = useState<ApprenticeshipApplication | null>(null);
  const [enrollForm, setEnrollForm] = useState({
    stipend: '400',
    allowances: '50',
    hireDate: new Date().toISOString().slice(0, 10),
    payoutMethod: 'momo' as 'momo' | 'bank',
    momoNumber: '',
  });

  // Programme modal & free slots modal
  const [editingProg, setEditingProg] = useState<ApprenticeshipProgramme | null>(null);
  const [showProgModal, setShowProgModal] = useState(false);
  const [freeSlotsProg, setFreeSlotsProg] = useState<ApprenticeshipProgramme | null>(null);
  const [freeSlotsDraft, setFreeSlotsDraft] = useState('3');
  const [issuedApprenticeLogin, setIssuedApprenticeLogin] = useState<{
    name: string;
    info: DefaultStaffLoginInfo;
  } | null>(null);
  const [progForm, setProgForm] = useState({
    title: '',
    branchId: '',
    department: 'None',
    durationLabel: '6 months',
    formPrice: '50',
    tuitionFee: '0',
    freeSlots: '3',
    startDate: '',
    expiry_date: '',
    status: 'published' as 'published' | 'draft' | 'closed',
    documentRequirement: 'optional' as 'none' | 'optional' | 'required',
    description: '',
    whatYouWillAcquire: '',
    requirements: '',
  });

  // Serial & PIN voucher issuance & filter state
  const [voucherSearch, setVoucherSearch] = useState('');
  const [voucherProgFilter, setVoucherProgFilter] = useState('all');
  const [showIssueVoucher, setShowIssueVoucher] = useState(false);
  const [voucherForm, setVoucherForm] = useState({
    programmeId: '',
    buyerName: '',
    buyerPhone: '',
    buyerEmail: '',
    amount: '',
    paymentReference: '',
  });
  const [lastIssuedVoucher, setLastIssuedVoucher] = useState<ApprenticeshipFormVoucher | null>(null);
  const [revealedPinIds, setRevealedPinIds] = useState<Record<string, boolean>>({});

  // Question modal
  const [showQuestionModal, setShowQuestionModal] = useState(false);
  const [questionForm, setQuestionForm] = useState({
    prompt: '',
    fieldType: 'text' as CustomFormQuestion['fieldType'],
    targetId: 'all',
    optionsText: '',
    required: true,
  });

  const [confirmDelete, setConfirmDelete] = useState<{
    kind: 'application' | 'programme' | 'question';
    id: string;
    label: string;
  } | null>(null);
  const [busy, setBusy] = useState(false);

  const programmes = useMemo(
    () => (workspace?.apprenticeshipProgrammes || []).filter((p) => p.businessId === bizId),
    [workspace?.apprenticeshipProgrammes, bizId]
  );

  const appBranches = useMemo(
    () => (workspace?.branches || []).filter((b) => b.businessId === bizId),
    [workspace?.branches, bizId]
  );

  const appDepartments = useMemo(
    () => (workspace?.departments || []).filter((d) => d.businessId === bizId),
    [workspace?.departments, bizId]
  );

  const appFormConfig = useMemo(
    () =>
      (workspace?.applicationFormConfigs || []).find(
        (c) => c.businessId === bizId && c.scope === 'apprenticeship'
      ),
    [workspace?.applicationFormConfigs, bizId]
  );

  const progIds = useMemo(() => new Set(programmes.map((p) => p.id)), [programmes]);

  const applications = useMemo(() => {
    const all = workspace?.apprenticeshipApplications || [];
    return all.filter((a) => !a.programmeId || progIds.has(a.programmeId) || programmes.length === 0);
  }, [workspace?.apprenticeshipApplications, progIds, programmes.length]);

  const vouchers = useMemo(() => {
    const all = workspace?.apprenticeshipVouchers || [];
    return all.filter((v) => v.businessId === bizId || progIds.has(v.programmeId));
  }, [workspace?.apprenticeshipVouchers, bizId, progIds]);

  const filteredVouchers = useMemo(() => {
    const q = voucherSearch.trim().toLowerCase();
    return vouchers.filter((v) => {
      if (voucherProgFilter !== 'all' && v.programmeId !== voucherProgFilter) return false;
      if (!q) return true;
      return (
        v.serialNumber.toLowerCase().includes(q) ||
        v.buyerName.toLowerCase().includes(q) ||
        v.buyerPhone.toLowerCase().includes(q) ||
        (v.buyerEmail || '').toLowerCase().includes(q) ||
        v.programmeTitle.toLowerCase().includes(q)
      );
    });
  }, [vouchers, voucherSearch, voucherProgFilter]);

  const questions = useMemo(
    () =>
      (workspace?.customFormQuestions || [])
        .filter((q) => q.businessId === bizId && q.scope === 'apprenticeship')
        .sort((a, b) => a.order - b.order),
    [workspace?.customFormQuestions, bizId]
  );

  const selectedApp = useMemo(
    () => applications.find((a) => a.id === selectedId) || null,
    [applications, selectedId]
  );

  const verifiedFormPaymentsTotal = useMemo(
    () =>
      applications
        .filter((a) => a.paymentStatus === 'verified')
        .reduce((sum, a) => sum + (Number(a.paymentAmount) || 0), 0),
    [applications]
  );

  const awaitingDecisionTotal = useMemo(
    () => applications.filter((a) => a.status === 'pending').length,
    [applications]
  );

  const dashApps = useMemo(
    () =>
      dashProgFilter === 'all'
        ? applications
        : applications.filter((a) => a.programmeId === dashProgFilter),
    [applications, dashProgFilter]
  );

  const stageChartData = useMemo(
    () =>
      APPRENTICE_STAGES.map((st) => ({
        name: st.label,
        count: dashApps.filter((a) => a.status === st.id).length,
        color: st.color,
      })),
    [dashApps]
  );

  const programmeChartData = useMemo(
    () =>
      programmes.map((p) => ({
        name: p.title.length > 20 ? `${p.title.slice(0, 18)}…` : p.title,
        total: applications.filter((a) => a.programmeId === p.id).length,
        active: applications.filter(
          (a) => a.programmeId === p.id && (a.status === 'admitted' || a.status === 'in_training')
        ).length,
      })),
    [programmes, applications]
  );

  const filteredApps = useMemo(() => {
    const q = search.trim().toLowerCase();
    return applications.filter((a) => {
      if (progFilter !== 'all' && a.programmeId !== progFilter) return false;
      if (statusFilter !== 'all' && a.status !== statusFilter) return false;
      if (!q) return true;
      return (
        a.fullName.toLowerCase().includes(q) ||
        a.accessCode.toLowerCase().includes(q) ||
        a.phone.toLowerCase().includes(q) ||
        a.programmeTitle.toLowerCase().includes(q)
      );
    });
  }, [applications, search, progFilter, statusFilter]);

  const copyShareLink = async () => {
    const url = `${window.location.origin}/apprenticeship`;
    try {
      await navigator.clipboard.writeText(url);
      toast('Apprenticeship share link copied');
    } catch {
      toast(url);
    }
  };

  const openTracker = (app: ApprenticeshipApplication) => {
    setSelectedId(app.id);
    const prog = programmes.find((p) => p.id === app.programmeId);
    setTrackerDraft({
      status: app.status,
      paymentStatus: app.paymentStatus || 'unpaid',
      paymentAmount: String(app.paymentAmount ?? prog?.formPrice ?? 0),
      paymentRef: app.paymentRef || '',
      trainingProgress: app.trainingProgress ?? 0,
      trainingModule: app.trainingModule || '',
      mentorName: app.mentorName || '',
      startDate: app.startDate || '',
      graduationDate: app.graduationDate || '',
      notes: app.notes || '',
    });
  };

  const saveTracker = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedApp) return;
    setBusy(true);
    try {
      await api.updateApprenticeshipApplication(selectedApp.id, {
        status: trackerDraft.status,
        paymentStatus: trackerDraft.paymentStatus,
        paymentAmount: Number(trackerDraft.paymentAmount) || 0,
        paymentRef: trackerDraft.paymentRef.trim(),
        trainingProgress: Number(trackerDraft.trainingProgress) || 0,
        trainingModule: trackerDraft.trainingModule.trim(),
        mentorName: trackerDraft.mentorName.trim(),
        startDate: trackerDraft.startDate,
        graduationDate: trackerDraft.graduationDate,
        notes: trackerDraft.notes.trim(),
      });
      await refreshWorkspace();
      toast('Apprentice record updated');
      setSelectedId(null);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Update failed', 'error');
    } finally {
      setBusy(false);
    }
  };

  const quickVerifyPayment = async (app: ApprenticeshipApplication) => {
    const prog = programmes.find((p) => p.id === app.programmeId);
    try {
      await api.updateApprenticeshipApplication(app.id, {
        paymentStatus: 'verified',
        paymentAmount: app.paymentAmount || prog?.formPrice || 50,
        paymentRef: app.paymentRef || `VER-${Date.now().toString().slice(-6)}`,
      });
      await refreshWorkspace();
      toast(`Form payment verified for ${app.fullName}`);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Verification failed', 'error');
    }
  };

  const quickMoveStatus = async (appId: string, status: ApprenticeshipStatus) => {
    try {
      await api.updateApprenticeshipApplication(appId, {
        status,
        ...(status === 'graduated' ? { trainingProgress: 100 } : {}),
      });
      await refreshWorkspace();
      toast(`Updated status to ${APPRENTICE_STAGES.find((s) => s.id === status)?.label || status}`);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Update failed', 'error');
    }
  };

  const handleAddApp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!appForm.fullName.trim()) return;
    setBusy(true);
    try {
      const chosen = programmes.find((p) => p.id === appForm.programmeId) || programmes[0];
      await api.createApprenticeshipApplication({
        businessId: bizId,
        programmeId: chosen?.id || '',
        programmeTitle: chosen?.title || 'General Apprenticeship',
        fullName: appForm.fullName.trim(),
        phone: appForm.phone.trim(),
        email: appForm.email.trim(),
        guardianPhone: appForm.guardianPhone.trim(),
        address: appForm.address.trim(),
        paymentStatus: appForm.paymentStatus,
        paymentAmount: appForm.paymentAmount
          ? Number(appForm.paymentAmount)
          : appForm.paymentStatus === 'verified'
            ? chosen?.formPrice || 0
            : 0,
        paymentRef: appForm.paymentRef.trim(),
      });
      await refreshWorkspace();
      toast('Apprenticeship application recorded');
      setShowAddApp(false);
      setAppForm({
        programmeId: '',
        fullName: '',
        phone: '',
        email: '',
        guardianPhone: '',
        address: '',
        paymentStatus: 'unpaid',
        paymentAmount: '',
        paymentRef: '',
      });
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to add applicant', 'error');
    } finally {
      setBusy(false);
    }
  };

  const confirmEnrollPayroll = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!enrollApp) return;
    setBusy(true);
    try {
      const enrolled = await api.enrollApprenticePayroll(enrollApp.id, {
        businessId: bizId,
        basicSalary: Number(enrollForm.stipend) || 0,
        allowances: Number(enrollForm.allowances) || 0,
        hireDate: enrollForm.hireDate,
        payoutMethod: enrollForm.payoutMethod,
        momoNumber: enrollForm.momoNumber || enrollApp.phone,
      });
      await refreshWorkspace();
      toast(`${enrollApp.fullName} enrolled — default staff login is ready`);
      if (enrolled.defaultLogin) {
        setIssuedApprenticeLogin({ name: enrollApp.fullName, info: enrolled.defaultLogin });
      }
      setEnrollApp(null);
      setSelectedId(null);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Enrollment failed', 'error');
    } finally {
      setBusy(false);
    }
  };

  const openProgModal = (p?: ApprenticeshipProgramme) => {
    if (p) {
      setEditingProg(p);
      setProgForm({
        title: p.title,
        branchId: p.branchId || '',
        department: p.department || 'None',
        durationLabel: p.durationLabel || '6 months',
        formPrice: String(p.formPrice ?? 0),
        tuitionFee: String(p.tuitionFee ?? 0),
        freeSlots: String(p.freeSlots ?? 0),
        startDate: p.startDate || '',
        expiry_date: p.expiry_date || '',
        status: p.status || (p.published ? 'published' : 'draft'),
        documentRequirement: p.documentRequirement || 'optional',
        description: p.description || '',
        whatYouWillAcquire: p.whatYouWillAcquire || '',
        requirements: p.requirements || '',
      });
    } else {
      setEditingProg(null);
      setProgForm({
        title: '',
        branchId: '',
        department: 'None',
        durationLabel: '6 months',
        formPrice: '50',
        tuitionFee: '0',
        freeSlots: '3',
        startDate: '',
        expiry_date: '',
        status: 'published',
        documentRequirement: 'optional',
        description: '',
        whatYouWillAcquire: '',
        requirements: '',
      });
    }
    setShowProgModal(true);
  };

  const saveProgramme = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!progForm.title.trim()) return;
    setBusy(true);
    try {
      const payload = {
        businessId: bizId,
        title: progForm.title.trim(),
        branchId: progForm.branchId || null,
        department: progForm.department.trim() || 'None',
        durationLabel: progForm.durationLabel.trim(),
        formPrice: Number(progForm.formPrice) || 0,
        tuitionFee: Number(progForm.tuitionFee) || 0,
        freeSlots: Number(progForm.freeSlots) || 0,
        startDate: progForm.startDate,
        expiry_date: progForm.expiry_date,
        status: progForm.status,
        documentRequirement: progForm.documentRequirement,
        published: progForm.status === 'published',
        description: progForm.description,
        whatYouWillAcquire: progForm.whatYouWillAcquire,
        requirements: progForm.requirements,
      };
      if (editingProg) {
        await api.updateApprenticeship(editingProg.id, payload);
        toast('Programme updated');
      } else {
        await api.createApprenticeship(payload);
        toast('Programme created');
      }
      await refreshWorkspace();
      void refreshPublic();
      setShowProgModal(false);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Save failed', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleIssueVoucher = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetProgId = voucherForm.programmeId || programmes[0]?.id;
    if (!targetProgId) {
      toast('Please create a training programme first.', 'error');
      return;
    }
    setBusy(true);
    try {
      const res = await api.issueApprenticeshipVoucher(targetProgId, {
        buyerName: voucherForm.buyerName.trim(),
        buyerPhone: voucherForm.buyerPhone.trim(),
        buyerEmail: voucherForm.buyerEmail.trim() || undefined,
        amount: voucherForm.amount !== '' ? Number(voucherForm.amount) : undefined,
        paymentReference: voucherForm.paymentReference.trim() || undefined,
      });
      setLastIssuedVoucher(res.voucher);
      setVoucherForm({
        programmeId: targetProgId,
        buyerName: '',
        buyerPhone: '',
        buyerEmail: '',
        amount: '',
        paymentReference: '',
      });
      setShowIssueVoucher(false);
      await refreshWorkspace();
      const channels = [res.smsSent ? 'SMS' : '', res.emailSent ? 'email' : ''].filter(Boolean);
      toast(
        channels.length > 0
          ? `Serial ${res.voucher.serialNumber} issued & sent via ${channels.join(' + ')}`
          : `Serial ${res.voucher.serialNumber} issued successfully`
      );
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not issue voucher', 'error');
    } finally {
      setBusy(false);
    }
  };

  const saveFreeSlotsQuota = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!freeSlotsProg) return;
    setBusy(true);
    try {
      const nextQuota = Math.max(0, Number(freeSlotsDraft) || 0);
      await api.updateApprenticeship(freeSlotsProg.id, { freeSlots: nextQuota });
      await refreshWorkspace();
      void refreshPublic();
      toast(`Updated free applications quota to ${nextQuota}`);
      setFreeSlotsProg(null);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Update failed', 'error');
    } finally {
      setBusy(false);
    }
  };

  const saveQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!questionForm.prompt.trim()) return;
    setBusy(true);
    try {
      await api.createFormQuestion({
        businessId: bizId,
        scope: 'apprenticeship',
        targetId: questionForm.targetId === 'all' ? null : questionForm.targetId,
        prompt: questionForm.prompt.trim(),
        fieldType: questionForm.fieldType,
        options:
          questionForm.fieldType === 'select'
            ? questionForm.optionsText
                .split(',')
                .map((s) => s.trim())
                .filter(Boolean)
            : undefined,
        required: questionForm.required,
        active: true,
      });
      await refreshWorkspace();
      toast('Apprenticeship question added');
      setShowQuestionModal(false);
      setQuestionForm({
        prompt: '',
        fieldType: 'text',
        targetId: 'all',
        optionsText: '',
        required: true,
      });
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to add question', 'error');
    } finally {
      setBusy(false);
    }
  };

  const executeDelete = async () => {
    if (!confirmDelete) return;
    setBusy(true);
    try {
      if (confirmDelete.kind === 'application') {
        await api.deleteApprenticeshipApplication(confirmDelete.id);
        if (selectedId === confirmDelete.id) setSelectedId(null);
      } else if (confirmDelete.kind === 'programme') {
        await api.deleteApprenticeship(confirmDelete.id);
      } else if (confirmDelete.kind === 'question') {
        await api.deleteFormQuestion(confirmDelete.id);
      }
      await refreshWorkspace();
      void refreshPublic();
      toast('Deleted successfully');
      setConfirmDelete(null);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Delete failed', 'error');
    } finally {
      setBusy(false);
    }
  };

  const downloadAdmissionLetter = (app: ApprenticeshipApplication) => {
    const prog = programmes.find((p) => p.id === app.programmeId);
    const body = [
      `Dear ${app.fullName},`,
      '',
      `Reference Code: ${app.accessCode}`,
      '',
      `We are delighted to inform you that you have been admitted into the ${app.programmeTitle} programme at ${activeBusiness?.name || "G'GAP Group"}.`,
      '',
      `Duration: ${prog?.durationLabel || '6 months'}`,
      `Reporting / Start Date: ${app.startDate || prog?.startDate || 'To be communicated'}`,
      `Assigned Supervisor / Mentor: ${app.mentorName || 'Training Department'}`,
      `Form Payment Status: ${(app.paymentStatus || 'unpaid').toUpperCase()}`,
      '',
      'Please report with a copy of this letter, a valid national ID, and your guardian contact details.',
      '',
      'Warm regards,',
      'Training & Apprenticeship Office',
      activeBusiness?.name || "G'GAP Group",
    ].join('\n');

    downloadLetterPdf(
      activeBusiness?.name || "G'GAP Group",
      [activeBusiness?.address, activeBusiness?.phone].filter(Boolean).join(' · '),
      `OFFER OF APPRENTICESHIP ADMISSION — ${app.programmeTitle.toUpperCase()}`,
      body,
      `Admission_${app.accessCode}_${app.fullName.replace(/\s+/g, '_')}.pdf`,
      activeBusiness?.logoUrl,
      {
        business: activeBusiness,
        allBusinesses: workspace?.businesses,
        globalSettings: workspace?.settings,
        letterKindLabel: 'ADMISSION OFFER LETTER',
        referenceNo: app.accessCode,
        recipientName: app.fullName,
        recipientLines: [app.programmeTitle, app.phone, app.email].filter(Boolean),
      }
    );
  };

  const exportAppsCsv = () => {
    exportCsv(
      `apprenticeship-applications-${new Date().toISOString().slice(0, 10)}.csv`,
      [
        'Access Code',
        'Candidate',
        'Programme',
        'Phone',
        'Guardian Phone',
        'Status',
        'Payment Status',
        'Payment Amount',
        'Progress %',
        'Mentor',
        'Submitted',
      ],
      filteredApps.map((a) => [
        a.accessCode,
        a.fullName,
        a.programmeTitle,
        a.phone,
        a.guardianPhone,
        a.status,
        a.paymentStatus || 'unpaid',
        a.paymentAmount || 0,
        a.trainingProgress || 0,
        a.mentorName || '',
        a.submittedAt.slice(0, 10),
      ])
    );
    toast('Applications exported to CSV');
  };

  return (
    <div className="space-y-6">
      {/* Header matching reference image_230feff8.png */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between border-b border-border pb-5">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground">
            Apprenticeship
          </h1>
          <p className="mt-1.5 text-sm text-muted-foreground">
            Review submitted applications, record decisions and follow each accepted candidate&apos;s training.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void copyShareLink()}
            className="inline-flex h-10 items-center gap-2 rounded-sm border border-border bg-card px-3.5 text-sm font-medium text-foreground hover:bg-secondary cursor-pointer"
          >
            <Copy className="size-4" />
            Copy share link
          </button>
          <button
            type="button"
            onClick={() => navigate('/apprenticeship')}
            className="inline-flex h-10 items-center gap-2 rounded-sm border border-border bg-card px-3.5 text-sm font-medium text-foreground hover:bg-secondary cursor-pointer"
          >
            Public page
            <ExternalLink className="size-4" />
          </button>
          <button
            type="button"
            onClick={() => navigate('/payroll/apprenticeship-free')}
            className="inline-flex h-10 items-center gap-1.5 rounded-sm border border-border bg-card px-3 text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-secondary cursor-pointer"
          >
            <Gift className="size-3.5" />
            Free grants
          </button>
        </div>
      </div>

      {/* 4-Column Clean KPI Bar matching reference */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-6 border-b border-border pb-6">
        <div>
          <p className="text-xs font-medium text-muted-foreground">Programmes</p>
          <p className="mt-2 text-2xl sm:text-3xl font-bold tracking-tight tabular-nums text-foreground">
            {programmes.length}
          </p>
        </div>
        <div>
          <p className="text-xs font-medium text-muted-foreground">Submitted applications</p>
          <p className="mt-2 text-2xl sm:text-3xl font-bold tracking-tight tabular-nums text-foreground">
            {applications.length}
          </p>
        </div>
        <div>
          <p className="text-xs font-medium text-muted-foreground">Awaiting decision</p>
          <p className="mt-2 text-2xl sm:text-3xl font-bold tracking-tight tabular-nums text-foreground">
            {awaitingDecisionTotal}
          </p>
        </div>
        <div>
          <p className="text-xs font-medium text-muted-foreground">Verified form payments</p>
          <p className="mt-2 text-2xl sm:text-3xl font-bold tracking-tight tabular-nums text-foreground">
            {currency} {verifiedFormPaymentsTotal.toFixed(2)}
          </p>
        </div>
      </div>

      {/* 4 Underline Tabs matching reference */}
      <div className="inline-flex flex-wrap items-center rounded-md bg-muted/70 p-0.5 border border-border/60">
        {(
          [
            { id: 'dashboard', label: 'Dashboard' },
            { id: 'applications', label: 'Applications' },
            { id: 'programmes', label: 'Programmes' },
            { id: 'vouchers', label: `Serial & PIN (${vouchers.length})` },
            { id: 'questions', label: 'Form questions' },
          ] as const
        ).map((t) => {
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`px-4 py-2 text-sm font-medium transition-colors cursor-pointer ${
                active
                  ? 'bg-card text-primary shadow-xs border-b-2 border-primary rounded-t-sm'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {t.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: DASHBOARD */}
      {tab === 'dashboard' && (
        <div className="space-y-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <h2 className="text-xl font-bold tracking-tight text-foreground">
              Apprenticeship dashboard
            </h2>
            <select
              value={dashProgFilter}
              onChange={(e) => setDashProgFilter(e.target.value)}
              aria-label="Filter dashboard by programme"
              className="h-10 w-full sm:w-auto sm:min-w-[220px] rounded-sm border border-border bg-card px-3 text-sm text-foreground"
            >
              <option value="all">All programmes</option>
              {programmes.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title}
                </option>
              ))}
            </select>
          </div>

          {/* 4 Icon Status Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              {
                icon: ClipboardList,
                label: 'Submitted',
                value: dashApps.length,
                sub: 'Total applications received',
              },
              {
                icon: Clock,
                label: 'Awaiting decision',
                value: dashApps.filter((a) => a.status === 'pending').length,
                sub: 'Pending review & admission',
              },
              {
                icon: UserCheck,
                label: 'Admitted & in training',
                value: dashApps.filter((a) => a.status === 'admitted' || a.status === 'in_training')
                  .length,
                sub: 'Active cohort members',
              },
              {
                icon: GraduationCap,
                label: 'Graduated',
                value: dashApps.filter((a) => a.status === 'graduated').length,
                sub: 'Completed programme',
              },
            ].map((card) => {
              const Icon = card.icon;
              return (
                <div
                  key={card.label}
                  className="rounded-sm border border-border bg-card p-5 space-y-3"
                >
                  <Icon className="size-5 text-primary" />
                  <div>
                    <p className="text-xs font-medium text-muted-foreground">{card.label}</p>
                    <p className="mt-1 text-2xl font-bold tabular-nums text-foreground">
                      {card.value}
                    </p>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">{card.sub}</p>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Charts */}
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="rounded-sm border border-border bg-card p-5 space-y-3">
              <div>
                <h3 className="text-sm font-bold">Application funnel by stage</h3>
                <p className="text-xs text-muted-foreground">
                  Distribution across admission and training milestones
                </p>
              </div>
              <div className="h-60 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={stageChartData} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                    <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                    <Tooltip formatter={(v) => [`${Number(v ?? 0)} candidate(s)`, 'Count']} />
                    <Bar dataKey="count" radius={[3, 3, 0, 0]}>
                      {stageChartData.map((entry) => (
                        <Cell key={entry.name} fill={entry.color} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="rounded-sm border border-border bg-card p-5 space-y-3">
              <div>
                <h3 className="text-sm font-bold">Applicants per programme</h3>
                <p className="text-xs text-muted-foreground">
                  Total applications vs active admitted/training cohort
                </p>
              </div>
              <div className="h-60 w-full">
                {programmeChartData.length === 0 ? (
                  <div className="flex h-full items-center justify-center text-xs text-muted-foreground">
                    Create a programme to see breakdown
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={programmeChartData}
                      margin={{ top: 8, right: 12, left: -16, bottom: 0 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                      <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                      <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                      <Tooltip formatter={(v) => Number(v ?? 0)} />
                      <Bar dataKey="total" name="Total" fill="var(--chart-1)" radius={[3, 3, 0, 0]} />
                      <Bar dataKey="active" name="In training" fill="var(--chart-2)" radius={[3, 3, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>
          </div>

          {/* Active trainees & recent applications */}
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="rounded-sm border border-border bg-card p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold">Active trainee progress</h3>
                <button
                  type="button"
                  onClick={() => setTab('applications')}
                  className="text-xs font-semibold text-primary hover:underline cursor-pointer"
                >
                  View all
                </button>
              </div>
              {dashApps.filter((a) => a.status === 'admitted' || a.status === 'in_training')
                .length === 0 ? (
                <p className="text-xs text-muted-foreground py-6 text-center">
                  No admitted trainees in this selection yet.
                </p>
              ) : (
                <div className="space-y-3">
                  {dashApps
                    .filter((a) => a.status === 'admitted' || a.status === 'in_training')
                    .slice(0, 6)
                    .map((a) => {
                      const pct = Math.min(100, Math.max(0, a.trainingProgress || 0));
                      return (
                        <button
                          key={a.id}
                          type="button"
                          onClick={() => openTracker(a)}
                          className="w-full text-left rounded-sm border border-border/80 p-3 hover:border-primary/50 cursor-pointer space-y-1.5"
                        >
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-semibold text-foreground">{a.fullName}</span>
                            <span className="font-bold tabular-nums text-primary">{pct}%</span>
                          </div>
                          <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden">
                            <div
                              className="h-full bg-primary transition-all"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                          <p className="text-[11px] text-muted-foreground truncate">
                            {a.programmeTitle}
                            {a.trainingModule ? ` · Module: ${a.trainingModule}` : ''}
                            {a.mentorName ? ` · Mentor: ${a.mentorName}` : ''}
                          </p>
                        </button>
                      );
                    })}
                </div>
              )}
            </div>

            <div className="rounded-sm border border-border bg-card p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold">Recent applications</h3>
                <button
                  type="button"
                  onClick={() => {
                    setAppForm((f) => ({ ...f, programmeId: programmes[0]?.id || '' }));
                    setShowAddApp(true);
                  }}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline cursor-pointer"
                >
                  <Plus className="size-3.5" />
                  Add manually
                </button>
              </div>
              {dashApps.length === 0 ? (
                <p className="text-xs text-muted-foreground py-6 text-center">
                  No applications submitted yet.
                </p>
              ) : (
                <div className="divide-y divide-border">
                  {dashApps.slice(0, 6).map((a) => {
                    const meta =
                      APPRENTICE_STAGES.find((s) => s.id === a.status) || APPRENTICE_STAGES[0];
                    return (
                      <div
                        key={a.id}
                        className="flex items-center justify-between gap-2 py-2.5 text-xs"
                      >
                        <button
                          type="button"
                          onClick={() => openTracker(a)}
                          className="min-w-0 text-left cursor-pointer"
                        >
                          <p className="font-semibold text-foreground hover:text-primary truncate">
                            {a.fullName}
                          </p>
                          <p className="text-muted-foreground truncate">
                            {a.accessCode} · {a.programmeTitle}
                          </p>
                        </button>
                        <span className={`shrink-0 rounded-xs px-2 py-0.5 font-semibold ${meta.badge}`}>
                          {meta.label}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: APPLICATIONS */}
      {tab === 'applications' && (
        <div className="space-y-4">
          <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center">
            <div className="relative flex-1 min-w-0">
              <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search candidate, access code or phone"
                className="w-full h-10 rounded-sm border border-border bg-card pl-9 pr-3 text-sm"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setAppForm((f) => ({ ...f, programmeId: programmes[0]?.id || '' }));
                  setShowAddApp(true);
                }}
                className="inline-flex h-10 items-center gap-1.5 rounded-sm bg-primary px-4 text-sm font-semibold text-primary-foreground hover:opacity-95 cursor-pointer"
              >
                <Plus className="size-4" />
                Add applicant
              </button>

              <select
                value={progFilter}
                onChange={(e) => setProgFilter(e.target.value)}
                className="h-10 rounded-sm border border-border bg-card px-3 text-sm"
              >
                <option value="all">All programmes</option>
                {programmes.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title}
                  </option>
                ))}
              </select>

              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="h-10 rounded-sm border border-border bg-card px-3 text-sm"
              >
                <option value="all">All statuses</option>
                {APPRENTICE_STAGES.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </select>

              <div className="inline-flex h-10 items-center rounded-sm border border-border bg-card p-0.5">
                <button
                  type="button"
                  onClick={() => setAppViewMode('table')}
                  className={`inline-flex h-full items-center gap-1 px-2.5 text-xs font-medium cursor-pointer rounded-xs ${
                    appViewMode === 'table'
                      ? 'bg-secondary text-foreground'
                      : 'text-muted-foreground'
                  }`}
                >
                  <Table2 className="size-3.5" />
                  Table
                </button>
                <button
                  type="button"
                  onClick={() => setAppViewMode('kanban')}
                  className={`inline-flex h-full items-center gap-1 px-2.5 text-xs font-medium cursor-pointer rounded-xs ${
                    appViewMode === 'kanban'
                      ? 'bg-secondary text-foreground'
                      : 'text-muted-foreground'
                  }`}
                >
                  <Kanban className="size-3.5" />
                  Board
                </button>
              </div>

              <button
                type="button"
                onClick={exportAppsCsv}
                className="inline-flex h-10 items-center gap-1.5 rounded-sm border border-border bg-card px-3 text-xs font-medium hover:bg-secondary cursor-pointer"
              >
                <Download className="size-3.5" />
                CSV
              </button>
            </div>
          </div>

          {appViewMode === 'table' ? (
            <div className="rounded-sm border border-border bg-card overflow-x-auto">
              {filteredApps.length === 0 ? (
                <EmptyState
                  icon={GraduationCap}
                  title="No apprenticeship applications"
                  description="Share your public apprenticeship page or click Add applicant to register someone directly."
                />
              ) : (
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border bg-muted/40 text-left text-xs font-semibold text-muted-foreground">
                      <th className="px-4 py-3">Code</th>
                      <th className="px-4 py-3">Candidate</th>
                      <th className="px-4 py-3">Programme</th>
                      <th className="px-4 py-3">Form Payment</th>
                      <th className="px-4 py-3">Training Progress</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {filteredApps.map((app) => {
                      const meta =
                        APPRENTICE_STAGES.find((s) => s.id === app.status) || APPRENTICE_STAGES[0];
                      const pct = Math.min(100, Math.max(0, app.trainingProgress || 0));
                      return (
                        <tr key={app.id} className="hover:bg-muted/25">
                          <td className="px-4 py-3 font-mono text-xs font-semibold">
                            {app.accessCode}
                          </td>
                          <td className="px-4 py-3">
                            <button
                              type="button"
                              onClick={() => openTracker(app)}
                              className="font-semibold text-foreground hover:text-primary text-left cursor-pointer"
                            >
                              {app.fullName}
                            </button>
                            <p className="text-xs text-muted-foreground tabular-nums">
                              {app.phone}
                              {app.guardianPhone ? ` · Guardian: ${app.guardianPhone}` : ''}
                            </p>
                          </td>
                          <td className="px-4 py-3 text-xs text-muted-foreground">
                            {app.programmeTitle}
                          </td>
                          <td className="px-4 py-3">
                            {app.paymentStatus === 'verified' ? (
                              <span className="inline-flex items-center gap-1 rounded-xs bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 tabular-nums">
                                <CheckCircle2 className="size-3" />
                                {formatMoney(app.paymentAmount || 0, currency)}
                              </span>
                            ) : app.paymentStatus === 'voucher' ? (
                              <span className="rounded-xs bg-sky-50 px-2 py-0.5 text-xs font-semibold text-sky-700 dark:bg-sky-950/60 dark:text-sky-300">
                                Free voucher
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => void quickVerifyPayment(app)}
                                className="rounded-xs border border-amber-300 bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-800 hover:bg-amber-100 cursor-pointer dark:bg-amber-950/50 dark:text-amber-300"
                              >
                                Unpaid · Verify
                              </button>
                            )}
                          </td>
                          <td className="px-4 py-3 min-w-[140px]">
                            <div className="flex items-center gap-2">
                              <div className="h-1.5 flex-1 rounded-full bg-muted overflow-hidden">
                                <div className="h-full bg-primary" style={{ width: `${pct}%` }} />
                              </div>
                              <span className="text-xs font-semibold tabular-nums w-8 text-right">
                                {pct}%
                              </span>
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <select
                              value={app.status}
                              onChange={(e) =>
                                void quickMoveStatus(app.id, e.target.value as ApprenticeshipStatus)
                              }
                              className={`rounded-xs px-2 py-1 text-xs font-semibold cursor-pointer ${meta.badge}`}
                            >
                              {APPRENTICE_STAGES.map((s) => (
                                <option key={s.id} value={s.id}>
                                  {s.label}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="px-4 py-3 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => openTracker(app)}
                                className="rounded-xs border border-border px-2.5 py-1 text-xs font-medium hover:bg-secondary cursor-pointer"
                              >
                                Track
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  navigate(`/apprenticeship/application/${app.accessCode}`)
                                }
                                title="Open public portal document"
                                className="rounded-xs p-1.5 text-muted-foreground hover:bg-secondary hover:text-foreground cursor-pointer"
                              >
                                <ExternalLink className="size-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setConfirmDelete({
                                    kind: 'application',
                                    id: app.id,
                                    label: app.fullName,
                                  })
                                }
                                className="rounded-xs p-1.5 text-muted-foreground hover:text-destructive hover:bg-destructive/10 cursor-pointer"
                              >
                                <Trash2 className="size-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>
          ) : (
            <div className="overflow-x-auto pb-2">
              <div className="grid grid-cols-6 gap-3 min-w-[1080px]">
                {APPRENTICE_STAGES.map((stage) => {
                  const items = filteredApps.filter((a) => a.status === stage.id);
                  return (
                    <div
                      key={stage.id}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={(e) => {
                        e.preventDefault();
                        const id = e.dataTransfer.getData('text/plain') || draggedId;
                        setDraggedId(null);
                        if (id) void quickMoveStatus(id, stage.id);
                      }}
                      className="flex flex-col rounded-sm border border-border/70 bg-muted/45 min-h-[320px]"
                    >
                      <div
                        className={`flex items-center justify-between px-3 py-2.5 border-t-2 ${stage.accent}`}
                      >
                        <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground truncate">
                          {stage.label}
                        </span>
                        <span className="text-[11px] font-semibold tabular-nums text-muted-foreground">
                          {items.length}
                        </span>
                      </div>
                      <div className="flex-1 space-y-2 p-2">
                        {items.map((app) => {
                          const pct = Math.min(100, Math.max(0, app.trainingProgress || 0));
                          return (
                            <div
                              key={app.id}
                              draggable
                              onDragStart={(e) => {
                                setDraggedId(app.id);
                                e.dataTransfer.setData('text/plain', app.id);
                              }}
                              onClick={() => openTracker(app)}
                              className="cursor-pointer rounded-sm border border-border bg-card p-3 hover:border-primary/60 space-y-1.5"
                            >
                              <p className="text-xs font-bold text-foreground">{app.fullName}</p>
                              <p className="text-[11px] text-muted-foreground truncate">
                                {app.programmeTitle}
                              </p>
                              <p className="text-[10px] font-mono text-muted-foreground">
                                {app.accessCode}
                              </p>
                              <div className="h-1 w-full rounded-full bg-muted overflow-hidden">
                                <div className="h-full bg-primary" style={{ width: `${pct}%` }} />
                              </div>
                              <div className="flex items-center justify-between text-[10px] pt-0.5">
                                <span className="text-muted-foreground">{pct}% done</span>
                                <span
                                  className={
                                    app.paymentStatus === 'verified'
                                      ? 'font-semibold text-emerald-700 dark:text-emerald-400'
                                      : 'text-amber-700 dark:text-amber-300'
                                  }
                                >
                                  {app.paymentStatus === 'verified'
                                    ? 'Paid'
                                    : app.paymentStatus === 'voucher'
                                      ? 'Voucher'
                                      : 'Unpaid'}
                                </span>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: PROGRAMMES */}
      {tab === 'programmes' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold">Training programmes</h2>
              <p className="text-xs text-muted-foreground">
                Configure form fees, duration, tuition, and free scholarship slots.
              </p>
            </div>
            <button
              type="button"
              onClick={() => openProgModal()}
              className="inline-flex h-10 items-center gap-1.5 rounded-sm bg-primary px-4 text-sm font-semibold text-primary-foreground hover:opacity-95 cursor-pointer"
            >
              <Plus className="size-4" />
              New programme
            </button>
          </div>

          {programmes.length === 0 ? (
            <div className="rounded-sm border border-border bg-card">
              <EmptyState
                icon={Award}
                title="No programmes yet"
                description="Add your first apprenticeship track so applicants can apply online."
              />
            </div>
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {programmes.map((p) => {
                const totalApps = applications.filter((a) => a.programmeId === p.id).length;
                const voucherUsed = applications.filter(
                  (a) => a.programmeId === p.id && a.paymentStatus === 'voucher'
                ).length;
                const usedCount = Math.max(voucherUsed, p.freeSlotsUsed || 0);
                const progStatus = p.status || (p.published ? 'published' : 'draft');
                const bulletLines = stripHtmlToLines(p.requirements || p.description).slice(0, 3);
                const shareUrl = `${window.location.origin}/apprenticeship?programme=${encodeURIComponent(p.id)}`;
                return (
                  <div
                    key={p.id}
                    className="rounded-sm border border-border bg-card p-6 flex flex-col justify-between gap-5"
                  >
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-3">
                        <h3 className="text-lg sm:text-xl font-bold text-foreground leading-snug">
                          {p.title}
                        </h3>
                        <div className="flex shrink-0 items-center gap-1.5">
                          {isExpiredYmd(p.expiry_date) && (
                            <span className="rounded-xs bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-800">
                              Expired
                            </span>
                          )}
                          <span
                            className={`rounded-xs px-3 py-1 text-xs font-semibold ${
                              progStatus === 'published'
                                ? 'bg-primary text-primary-foreground'
                                : progStatus === 'closed'
                                  ? 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300'
                                  : 'bg-muted text-muted-foreground'
                            }`}
                          >
                            {progStatus === 'published'
                              ? 'Published'
                              : progStatus === 'closed'
                                ? 'Closed'
                                : 'Draft'}
                          </span>
                        </div>
                      </div>

                      <div className="space-y-0.5">
                        <p className="text-lg font-bold text-primary tabular-nums">
                          {currency} {(Number(p.formPrice) || 0).toFixed(2)}
                        </p>
                        <p className="text-sm text-muted-foreground tabular-nums">
                          First {p.freeSlots || 0} applicants free · {usedCount} used
                          {p.expiry_date ? ` · Expires ${p.expiry_date}` : ''}
                        </p>
                      </div>

                      {bulletLines.length > 0 && (
                        <div className="space-y-1 text-sm text-muted-foreground leading-relaxed pt-1">
                          {bulletLines.map((line, i) => (
                            <p key={i} className="truncate">
                              {line.startsWith('-') || line.startsWith('•') ? line : `- ${line}`}
                            </p>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="space-y-2.5 pt-1">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <button
                          type="button"
                          onClick={() => openProgModal(p)}
                          className="inline-flex h-10 items-center justify-center rounded-sm border border-border bg-background px-4 text-sm font-medium text-foreground hover:bg-secondary cursor-pointer"
                        >
                          Edit programme
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setFreeSlotsProg(p);
                            setFreeSlotsDraft(String(p.freeSlots ?? 0));
                          }}
                          className="inline-flex h-10 items-center gap-2 rounded-sm border border-border bg-background px-4 text-sm font-medium text-foreground hover:bg-secondary cursor-pointer"
                        >
                          <Gift className="size-4" />
                          Set free applications
                        </button>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await navigator.clipboard.writeText(shareUrl);
                              toast('Programme share link copied');
                            } catch {
                              toast(shareUrl);
                            }
                          }}
                          className="inline-flex h-10 items-center gap-2 rounded-sm border border-border bg-background px-4 text-sm font-medium text-foreground hover:bg-secondary cursor-pointer"
                        >
                          <Share2 className="size-4" />
                          Share link
                        </button>
                        <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                          <button
                            type="button"
                            onClick={() => {
                              setProgFilter(p.id);
                              setTab('applications');
                            }}
                            className="rounded-sm px-2.5 py-1.5 font-medium hover:bg-secondary hover:text-foreground cursor-pointer tabular-nums"
                          >
                            {totalApps} applicant(s)
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setConfirmDelete({ kind: 'programme', id: p.id, label: p.title })
                            }
                            title="Delete programme"
                            className="rounded-sm p-1.5 text-muted-foreground hover:text-destructive hover:bg-destructive/10 cursor-pointer"
                          >
                            <Trash2 className="size-4" />
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB: SERIAL & PIN VOUCHERS */}
      {tab === 'vouchers' && (
        <div className="space-y-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-xl font-bold tracking-tight text-foreground">
                Form Serial Numbers &amp; PIN Codes
              </h2>
              <p className="text-xs text-muted-foreground mt-0.5">
                Paid training programmes require an unused Serial Number and PIN code before an
                applicant can open or submit the form. Online purchases via Paystack appear here
                automatically.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                const defaultProg = programmes[0];
                setVoucherForm({
                  programmeId: defaultProg?.id || '',
                  buyerName: '',
                  buyerPhone: '',
                  buyerEmail: '',
                  amount: defaultProg ? String(defaultProg.formPrice ?? 0) : '',
                  paymentReference: '',
                });
                setShowIssueVoucher((v) => !v);
              }}
              className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-md bg-primary px-4 text-sm font-semibold text-primary-foreground hover:opacity-90 cursor-pointer"
            >
              <Plus className="size-4" />
              Issue office Serial &amp; PIN
            </button>
          </div>

          {/* Summary strip */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="rounded-lg border border-border bg-card p-4">
              <p className="text-xs text-muted-foreground">Total issued</p>
              <p className="mt-1 text-2xl font-bold tabular-nums text-foreground">
                {vouchers.length}
              </p>
            </div>
            <div className="rounded-lg border border-border bg-card p-4">
              <p className="text-xs text-muted-foreground">Unused / Active</p>
              <p className="mt-1 text-2xl font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                {vouchers.filter((v) => v.status === 'unused').length}
              </p>
            </div>
            <div className="rounded-lg border border-border bg-card p-4">
              <p className="text-xs text-muted-foreground">Redeemed / Used</p>
              <p className="mt-1 text-2xl font-bold tabular-nums text-muted-foreground">
                {vouchers.filter((v) => v.status === 'used').length}
              </p>
            </div>
          </div>

          {lastIssuedVoucher && (
            <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="space-y-1">
                <p className="text-sm font-semibold text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
                  <CheckCircle2 className="size-4" />
                  New Serial &amp; PIN issued for {lastIssuedVoucher.buyerName}
                </p>
                <p className="text-xs font-mono text-foreground">
                  Serial: <strong>{lastIssuedVoucher.serialNumber}</strong> &nbsp;&middot;&nbsp;
                  PIN: <strong>{lastIssuedVoucher.pinCode}</strong>
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const txt = `G'GAP Training Form Access (${lastIssuedVoucher.programmeTitle})\nSerial Number: ${lastIssuedVoucher.serialNumber}\nPIN Code: ${lastIssuedVoucher.pinCode}`;
                    void navigator.clipboard?.writeText(txt);
                    toast('Serial & PIN copied to clipboard');
                  }}
                  className="inline-flex h-8 items-center gap-1.5 rounded-md border border-emerald-600/40 bg-card px-3 text-xs font-semibold text-foreground hover:bg-muted cursor-pointer"
                >
                  <Copy className="size-3.5" />
                  Copy codes
                </button>
                <button
                  type="button"
                  onClick={() => setLastIssuedVoucher(null)}
                  className="p-1 text-muted-foreground hover:text-foreground cursor-pointer"
                >
                  <X className="size-4" />
                </button>
              </div>
            </div>
          )}

          {showIssueVoucher && (
            <form
              onSubmit={handleIssueVoucher}
              className="rounded-lg border border-border bg-card p-5 space-y-4"
            >
              <div className="flex items-center justify-between border-b border-border pb-3">
                <h3 className="text-sm font-semibold text-foreground flex items-center gap-2">
                  <KeyRound className="size-4 text-primary" />
                  Issue Serial Number &amp; PIN (Walk-in office payment)
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIssueVoucher(false)}
                  className="p-1 text-muted-foreground hover:text-foreground cursor-pointer"
                >
                  <X className="size-4" />
                </button>
              </div>
              <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
                <label className="block space-y-1 text-xs">
                  <span className="font-semibold text-foreground">Training programme *</span>
                  <select
                    required
                    value={voucherForm.programmeId}
                    onChange={(e) => {
                      const p = programmes.find((x) => x.id === e.target.value);
                      setVoucherForm((f) => ({
                        ...f,
                        programmeId: e.target.value,
                        amount: p ? String(p.formPrice ?? 0) : f.amount,
                      }));
                    }}
                    className="h-10 w-full rounded-md border border-border bg-background px-3 text-sm text-foreground"
                  >
                    {programmes.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.title} ({currency} {(Number(p.formPrice) || 0).toFixed(2)})
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block space-y-1 text-xs">
                  <span className="font-semibold text-foreground">Buyer full name *</span>
                  <input
                    required
                    value={voucherForm.buyerName}
                    onChange={(e) => setVoucherForm((f) => ({ ...f, buyerName: e.target.value }))}
                    placeholder="Applicant name"
                    className="h-10 w-full rounded-md border border-border bg-background px-3 text-sm text-foreground"
                  />
                </label>
                <label className="block space-y-1 text-xs">
                  <span className="font-semibold text-foreground">Buyer phone *</span>
                  <input
                    required
                    type="tel"
                    value={voucherForm.buyerPhone}
                    onChange={(e) => setVoucherForm((f) => ({ ...f, buyerPhone: e.target.value }))}
                    placeholder="024 000 0000"
                    className="h-10 w-full rounded-md border border-border bg-background px-3 text-sm text-foreground"
                  />
                </label>
                <label className="block space-y-1 text-xs">
                  <span className="font-semibold text-foreground">Buyer email (optional)</span>
                  <input
                    type="email"
                    value={voucherForm.buyerEmail}
                    onChange={(e) => setVoucherForm((f) => ({ ...f, buyerEmail: e.target.value }))}
                    placeholder="Emails Serial & PIN if provided"
                    className="h-10 w-full rounded-md border border-border bg-background px-3 text-sm text-foreground"
                  />
                </label>
                <label className="block space-y-1 text-xs">
                  <span className="font-semibold text-foreground">Amount paid ({currency})</span>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={voucherForm.amount}
                    onChange={(e) => setVoucherForm((f) => ({ ...f, amount: e.target.value }))}
                    className="h-10 w-full rounded-md border border-border bg-background px-3 text-sm text-foreground"
                  />
                </label>
                <label className="block space-y-1 text-xs">
                  <span className="font-semibold text-foreground">Receipt / Ref (optional)</span>
                  <input
                    value={voucherForm.paymentReference}
                    onChange={(e) =>
                      setVoucherForm((f) => ({ ...f, paymentReference: e.target.value }))
                    }
                    placeholder="e.g. CASH-0042"
                    className="h-10 w-full rounded-md border border-border bg-background px-3 text-sm text-foreground"
                  />
                </label>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowIssueVoucher(false)}
                  className="h-9 rounded-md border border-border px-4 text-xs font-medium text-foreground hover:bg-muted cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="h-9 rounded-md bg-primary px-4 text-xs font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50 cursor-pointer"
                >
                  {busy ? 'Generating…' : 'Generate Serial & PIN'}
                </button>
              </div>
            </form>
          )}

          {/* Filters */}
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="size-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={voucherSearch}
                onChange={(e) => setVoucherSearch(e.target.value)}
                placeholder="Search by serial number, buyer name, phone, or email…"
                className="h-10 w-full rounded-md border border-border bg-card pl-9 pr-3 text-sm text-foreground"
              />
            </div>
            <select
              value={voucherProgFilter}
              onChange={(e) => setVoucherProgFilter(e.target.value)}
              className="h-10 rounded-md border border-border bg-card px-3 text-sm text-foreground"
            >
              <option value="all">All programmes</option>
              {programmes.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title}
                </option>
              ))}
            </select>
          </div>

          {filteredVouchers.length === 0 ? (
            <div className="rounded-lg border border-dashed border-border bg-card/50 p-10 text-center space-y-2">
              <KeyRound className="size-7 mx-auto text-muted-foreground opacity-60" />
              <p className="text-sm font-medium text-foreground">No Serial &amp; PIN vouchers yet</p>
              <p className="text-xs text-muted-foreground">
                Vouchers purchased via Paystack or issued at the office will appear here.
              </p>
            </div>
          ) : (
            <div className="rounded-lg border border-border bg-card overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-border bg-muted/40 text-muted-foreground uppercase tracking-wider text-[10px]">
                  <tr>
                    <th className="px-4 py-3">Serial Number</th>
                    <th className="px-4 py-3">PIN Code</th>
                    <th className="px-4 py-3">Programme</th>
                    <th className="px-4 py-3">Buyer</th>
                    <th className="px-4 py-3">Amount / Source</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {filteredVouchers.map((v) => {
                    const revealed = Boolean(revealedPinIds[v.id]);
                    return (
                      <tr key={v.id} className="hover:bg-muted/20">
                        <td className="px-4 py-3 font-mono font-semibold text-foreground whitespace-nowrap">
                          {v.serialNumber}
                        </td>
                        <td className="px-4 py-3 font-mono whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <span>{revealed ? v.pinCode : '••••-••••-••••'}</span>
                            <button
                              type="button"
                              onClick={() =>
                                setRevealedPinIds((prev) => ({ ...prev, [v.id]: !prev[v.id] }))
                              }
                              className="p-1 text-muted-foreground hover:text-foreground cursor-pointer"
                              title={revealed ? 'Hide PIN' : 'Show PIN'}
                            >
                              {revealed ? (
                                <EyeOff className="size-3.5" />
                              ) : (
                                <Eye className="size-3.5" />
                              )}
                            </button>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-foreground">{v.programmeTitle}</td>
                        <td className="px-4 py-3">
                          <div className="font-medium text-foreground">{v.buyerName}</div>
                          <div className="text-[11px] text-muted-foreground">
                            {v.buyerPhone}
                            {v.buyerEmail ? ` · ${v.buyerEmail}` : ''}
                          </div>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <div className="font-medium text-foreground">
                            {formatMoney(v.amount, v.currency || currency)}
                          </div>
                          <div className="text-[11px] text-muted-foreground capitalize">
                            {v.source === 'paystack' ? 'Paystack online' : 'Office issued'}
                            {v.paymentReference ? ` · ${v.paymentReference}` : ''}
                          </div>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          {v.status === 'used' ? (
                            <div>
                              <span className="inline-flex items-center rounded-sm bg-muted px-2 py-0.5 text-[11px] font-semibold text-muted-foreground">
                                Used
                              </span>
                              {v.usedByName && (
                                <div className="text-[10px] text-muted-foreground mt-0.5">
                                  by {v.usedByName}
                                </div>
                              )}
                            </div>
                          ) : (
                            <span className="inline-flex items-center rounded-sm bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                              Unused
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => {
                              const txt = `Serial Number: ${v.serialNumber}\nPIN Code: ${v.pinCode}\nProgramme: ${v.programmeTitle}`;
                              void navigator.clipboard?.writeText(txt);
                              toast('Serial & PIN copied');
                            }}
                            className="inline-flex h-7 items-center gap-1 rounded-sm border border-border px-2.5 text-[11px] font-medium text-foreground hover:bg-muted cursor-pointer"
                          >
                            <Copy className="size-3" />
                            Copy
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 4: FORM QUESTIONS */}
      {tab === 'questions' && (
        <SectionedFormQuestionsBuilder
          scope="apprenticeship"
          config={appFormConfig}
          onSave={async (sections) => {
            await api.saveFormConfig('apprenticeship', bizId, sections);
            await refreshWorkspace();
            void refreshPublic();
            toast('Apprenticeship application questions saved');
          }}
          onRestore={async () => {
            await api.restoreFormConfig('apprenticeship', bizId);
            await refreshWorkspace();
            void refreshPublic();
            toast('Standard apprenticeship questions restored');
          }}
        />
      )}

      {/* ADD APPRENTICE MODAL */}
      {showAddApp && (
        <ModalShell
          title="Add apprenticeship applicant"
          onClose={() => setShowAddApp(false)}
          maxWidth="max-w-lg"
        >
          <form onSubmit={handleAddApp} className="space-y-3.5">
            <div>
              <label className="block text-xs font-semibold mb-1">Programme</label>
              <select
                value={appForm.programmeId}
                onChange={(e) => setAppForm({ ...appForm, programmeId: e.target.value })}
                className="w-full h-10 rounded-sm border border-border bg-background px-3 text-sm"
              >
                {programmes.length === 0 ? (
                  <option value="">General Apprenticeship</option>
                ) : (
                  programmes.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.title}
                    </option>
                  ))
                )}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Full name *</label>
              <input
                required
                value={appForm.fullName}
                onChange={(e) => setAppForm({ ...appForm, fullName: e.target.value })}
                className="w-full h-10 rounded-sm border border-border bg-background px-3 text-sm"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Phone</label>
                <input
                  value={appForm.phone}
                  onChange={(e) => setAppForm({ ...appForm, phone: e.target.value })}
                  className="w-full h-10 rounded-sm border border-border bg-background px-3 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Guardian phone</label>
                <input
                  value={appForm.guardianPhone}
                  onChange={(e) => setAppForm({ ...appForm, guardianPhone: e.target.value })}
                  className="w-full h-10 rounded-sm border border-border bg-background px-3 text-sm"
                />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Email</label>
                <input
                  type="email"
                  value={appForm.email}
                  onChange={(e) => setAppForm({ ...appForm, email: e.target.value })}
                  className="w-full h-10 rounded-sm border border-border bg-background px-3 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Address / Town</label>
                <input
                  value={appForm.address}
                  onChange={(e) => setAppForm({ ...appForm, address: e.target.value })}
                  className="w-full h-10 rounded-sm border border-border bg-background px-3 text-sm"
                />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Form payment</label>
                <select
                  value={appForm.paymentStatus}
                  onChange={(e) =>
                    setAppForm({
                      ...appForm,
                      paymentStatus: e.target.value as 'unpaid' | 'verified' | 'voucher',
                    })
                  }
                  className="w-full h-10 rounded-sm border border-border bg-background px-3 text-sm"
                >
                  <option value="unpaid">Unpaid</option>
                  <option value="verified">Verified</option>
                  <option value="voucher">Free voucher</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Amount ({currency})</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={appForm.paymentAmount}
                  onChange={(e) => setAppForm({ ...appForm, paymentAmount: e.target.value })}
                  className="w-full h-10 rounded-sm border border-border bg-background px-3 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Payment ref</label>
                <input
                  value={appForm.paymentRef}
                  onChange={(e) => setAppForm({ ...appForm, paymentRef: e.target.value })}
                  className="w-full h-10 rounded-sm border border-border bg-background px-3 text-sm"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowAddApp(false)}
                className="h-10 rounded-sm border border-border px-4 text-sm font-medium hover:bg-secondary cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="h-10 rounded-sm bg-primary px-5 text-sm font-semibold text-primary-foreground cursor-pointer"
              >
                {busy ? 'Saving…' : 'Save application'}
              </button>
            </div>
          </form>
        </ModalShell>
      )}

      {/* TRAINING TRACKER MODAL */}
      {selectedApp && (
        <ModalShell
          title={selectedApp.fullName}
          subtitle={`${selectedApp.accessCode} · ${selectedApp.programmeTitle}`}
          onClose={() => setSelectedId(null)}
          maxWidth="max-w-2xl"
        >
          <form onSubmit={saveTracker} className="space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3 rounded-sm border border-border bg-muted/35 p-3">
              <div className="flex items-start gap-3 min-w-0 flex-1">
                {selectedApp.passportPhotoUrl &&
                  /^data:image\/(jpeg|jpg|png|webp);base64,/i.test(selectedApp.passportPhotoUrl) && (
                    <img
                      src={selectedApp.passportPhotoUrl}
                      alt={`${selectedApp.fullName} passport`}
                      className="h-24 w-20 shrink-0 rounded-xs border border-border object-cover object-top bg-card"
                    />
                  )}
                <div className="text-xs text-muted-foreground space-y-0.5 min-w-0">
                  <p>
                    Phone: <span className="text-foreground font-medium">{selectedApp.phone || '—'}</span> · Guardian:{' '}
                    <span className="text-foreground font-medium">{selectedApp.guardianPhone || '—'}</span>
                  </p>
                  {selectedApp.email && (
                    <p>
                      Email: <span className="text-foreground">{selectedApp.email}</span>
                    </p>
                  )}
                  <p>
                    Address: <span className="text-foreground">{selectedApp.address || '—'}</span>
                  </p>
                  {selectedApp.lastSchoolAttended && (
                    <p>
                      Last school:{' '}
                      <span className="text-foreground">{selectedApp.lastSchoolAttended}</span>
                    </p>
                  )}
                  {selectedApp.deliveryChoice && (
                    <p>
                      Document delivery:{' '}
                      <span className="text-foreground">{selectedApp.deliveryChoice}</span>
                    </p>
                  )}
                  {selectedApp.documentFileName && (
                    <p>
                      Attached doc:{' '}
                      <span className="text-foreground font-medium">
                        {selectedApp.documentFileName}
                      </span>
                    </p>
                  )}
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => downloadAdmissionLetter(selectedApp)}
                  className="inline-flex items-center gap-1 rounded-xs border border-border bg-card px-2.5 py-1.5 text-xs font-medium hover:bg-secondary cursor-pointer"
                >
                  <Download className="size-3.5" />
                  Admission PDF
                </button>
                {selectedApp.employeeId ? (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedId(null);
                      navigate('/payroll/employees');
                    }}
                    className="inline-flex items-center gap-1 rounded-xs bg-emerald-600 px-2.5 py-1.5 text-xs font-semibold text-white cursor-pointer"
                  >
                    <CheckCircle2 className="size-3.5" />
                    On payroll
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setEnrollApp(selectedApp);
                      setEnrollForm({
                        stipend: '400',
                        allowances: '50',
                        hireDate: new Date().toISOString().slice(0, 10),
                        payoutMethod: 'momo',
                        momoNumber: selectedApp.phone || '',
                      });
                    }}
                    className="inline-flex items-center gap-1 rounded-xs bg-emerald-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 cursor-pointer"
                  >
                    <UserPlus className="size-3.5" />
                    Enroll on payroll
                  </button>
                )}
              </div>
            </div>

            {selectedApp.questionSnapshot && selectedApp.questionSnapshot.length > 0 && (
              <details className="rounded-sm border border-border bg-muted/20 p-3">
                <summary className="cursor-pointer text-xs font-semibold uppercase tracking-wider text-foreground">
                  Submitted form answers ({selectedApp.questionSnapshot.length})
                </summary>
                <div className="mt-3 space-y-3">
                  {Array.from(
                    selectedApp.questionSnapshot.reduce((map, item) => {
                      const key = item.section || 'General';
                      const list = map.get(key) || [];
                      list.push(item);
                      map.set(key, list);
                      return map;
                    }, new Map<string, { section: string; prompt: string; answer: string }[]>())
                  ).map(([sectionName, items]) => (
                    <div
                      key={sectionName}
                      className="space-y-1.5 border-t border-border/70 pt-2 first:border-t-0 first:pt-0"
                    >
                      <p className="text-xs font-bold text-primary">{sectionName}</p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {items.map((item, idx) => (
                          <div
                            key={idx}
                            className="rounded-xs bg-card border border-border/60 p-2 text-xs"
                          >
                            <p className="text-muted-foreground text-[11px]">{item.prompt}</p>
                            <p className="mt-0.5 font-medium text-foreground whitespace-pre-line">
                              {item.answer || '—'}
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </details>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Decision / stage</label>
                <select
                  value={trackerDraft.status}
                  onChange={(e) =>
                    setTrackerDraft({
                      ...trackerDraft,
                      status: e.target.value as ApprenticeshipStatus,
                    })
                  }
                  className="w-full h-10 rounded-sm border border-border bg-background px-3 text-sm"
                >
                  {APPRENTICE_STAGES.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Form payment status</label>
                <select
                  value={trackerDraft.paymentStatus}
                  onChange={(e) =>
                    setTrackerDraft({
                      ...trackerDraft,
                      paymentStatus: e.target.value as 'unpaid' | 'verified' | 'voucher',
                    })
                  }
                  className="w-full h-10 rounded-sm border border-border bg-background px-3 text-sm"
                >
                  <option value="unpaid">Unpaid</option>
                  <option value="verified">Verified paid</option>
                  <option value="voucher">Free grant / voucher</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">
                  Form payment amount ({currency})
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={trackerDraft.paymentAmount}
                  onChange={(e) =>
                    setTrackerDraft({ ...trackerDraft, paymentAmount: e.target.value })
                  }
                  className="w-full h-10 rounded-sm border border-border bg-background px-3 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Receipt / MoMo reference</label>
                <input
                  value={trackerDraft.paymentRef}
                  onChange={(e) => setTrackerDraft({ ...trackerDraft, paymentRef: e.target.value })}
                  className="w-full h-10 rounded-sm border border-border bg-background px-3 text-sm"
                />
              </div>
            </div>

            <div className="rounded-sm border border-border p-3.5 space-y-2">
              <div className="flex items-center justify-between text-xs font-semibold">
                <span>Training completion progress</span>
                <span className="tabular-nums text-primary">{trackerDraft.trainingProgress}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                step={5}
                value={trackerDraft.trainingProgress}
                onChange={(e) =>
                  setTrackerDraft({ ...trackerDraft, trainingProgress: Number(e.target.value) })
                }
                className="w-full accent-primary cursor-pointer"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Current training module</label>
                <input
                  value={trackerDraft.trainingModule}
                  onChange={(e) =>
                    setTrackerDraft({ ...trackerDraft, trainingModule: e.target.value })
                  }
                  placeholder="e.g. Module 3: Large-format finishing"
                  className="w-full h-10 rounded-sm border border-border bg-background px-3 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Mentor / supervisor</label>
                <input
                  value={trackerDraft.mentorName}
                  onChange={(e) => setTrackerDraft({ ...trackerDraft, mentorName: e.target.value })}
                  placeholder="Assigned staff lead"
                  className="w-full h-10 rounded-sm border border-border bg-background px-3 text-sm"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Start date</label>
                <input
                  type="date"
                  value={trackerDraft.startDate}
                  onChange={(e) => setTrackerDraft({ ...trackerDraft, startDate: e.target.value })}
                  className="w-full h-10 rounded-sm border border-border bg-background px-3 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Expected graduation</label>
                <input
                  type="date"
                  value={trackerDraft.graduationDate}
                  onChange={(e) =>
                    setTrackerDraft({ ...trackerDraft, graduationDate: e.target.value })
                  }
                  className="w-full h-10 rounded-sm border border-border bg-background px-3 text-sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1">Supervisor notes</label>
              <textarea
                rows={3}
                value={trackerDraft.notes}
                onChange={(e) => setTrackerDraft({ ...trackerDraft, notes: e.target.value })}
                className="w-full rounded-sm border border-border bg-background p-3 text-sm"
              />
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setSelectedId(null)}
                className="h-10 rounded-sm border border-border px-4 text-sm font-medium hover:bg-secondary cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="h-10 rounded-sm bg-primary px-5 text-sm font-semibold text-primary-foreground cursor-pointer"
              >
                {busy ? 'Saving…' : 'Save tracker'}
              </button>
            </div>
          </form>
        </ModalShell>
      )}

      {/* ENROLL ON PAYROLL MODAL */}
      {enrollApp && (
        <ModalShell
          title={`Enroll ${enrollApp.fullName} on payroll`}
          subtitle="Creates an apprentice employee record for monthly stipend disbursements."
          onClose={() => setEnrollApp(null)}
          maxWidth="max-w-md"
        >
          <form onSubmit={confirmEnrollPayroll} className="space-y-3.5">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">
                  Monthly stipend ({currency})
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  required
                  value={enrollForm.stipend}
                  onChange={(e) => setEnrollForm({ ...enrollForm, stipend: e.target.value })}
                  className="w-full h-10 rounded-sm border border-border bg-background px-3 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Allowances ({currency})</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={enrollForm.allowances}
                  onChange={(e) => setEnrollForm({ ...enrollForm, allowances: e.target.value })}
                  className="w-full h-10 rounded-sm border border-border bg-background px-3 text-sm"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Start date</label>
                <input
                  type="date"
                  value={enrollForm.hireDate}
                  onChange={(e) => setEnrollForm({ ...enrollForm, hireDate: e.target.value })}
                  className="w-full h-10 rounded-sm border border-border bg-background px-3 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">MoMo number</label>
                <input
                  value={enrollForm.momoNumber}
                  onChange={(e) => setEnrollForm({ ...enrollForm, momoNumber: e.target.value })}
                  className="w-full h-10 rounded-sm border border-border bg-background px-3 text-sm"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEnrollApp(null)}
                className="h-10 rounded-sm border border-border px-4 text-sm font-medium hover:bg-secondary cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="h-10 rounded-sm bg-emerald-600 px-5 text-sm font-semibold text-white hover:bg-emerald-700 cursor-pointer"
              >
                {busy ? 'Enrolling…' : 'Confirm enrollment'}
              </button>
            </div>
          </form>
        </ModalShell>
      )}

      {/* PROGRAMME MODAL (Matches Edit vacancy 2-column layout + RichTextEditor) */}
      {showProgModal && (
        <ModalShell
          title={editingProg ? 'Edit programme' : 'New programme'}
          onClose={() => setShowProgModal(false)}
          maxWidth="max-w-3xl"
        >
          <form onSubmit={saveProgramme} className="space-y-4">
            <div>
              <label className="block text-sm font-semibold text-foreground mb-1.5">
                Programme title
              </label>
              <input
                required
                value={progForm.title}
                onChange={(e) => setProgForm({ ...progForm, title: e.target.value })}
                placeholder="e.g. Graphic Designing"
                className="w-full h-11 rounded-md border border-border bg-background px-3.5 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/25 focus:border-primary"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-semibold text-foreground mb-1.5">
                  Branch
                </label>
                <select
                  value={progForm.branchId}
                  onChange={(e) => setProgForm({ ...progForm, branchId: e.target.value })}
                  className="w-full h-11 rounded-md border border-border bg-background px-3 text-sm text-foreground cursor-pointer"
                >
                  <option value="">Any / head office</option>
                  {appBranches.map((br) => (
                    <option key={br.id} value={br.id}>
                      {br.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-sm font-semibold text-foreground mb-1.5">
                  Department
                </label>
                <select
                  value={progForm.department}
                  onChange={(e) => setProgForm({ ...progForm, department: e.target.value })}
                  className="w-full h-11 rounded-md border border-border bg-background px-3 text-sm text-foreground cursor-pointer"
                >
                  <option value="None">None</option>
                  <option value="Design & Pre-press">Design &amp; Pre-press</option>
                  <option value="Production & Printing">Production &amp; Printing</option>
                  <option value="Operations">Operations</option>
                  {appDepartments
                    .filter(
                      (d) =>
                        ![
                          'None',
                          'Design & Pre-press',
                          'Production & Printing',
                          'Operations',
                        ].includes(d.name)
                    )
                    .map((d) => (
                      <option key={d.id} value={d.name}>
                        {d.name}
                      </option>
                    ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-semibold text-foreground mb-1.5">
                  Duration
                </label>
                <input
                  value={progForm.durationLabel}
                  onChange={(e) => setProgForm({ ...progForm, durationLabel: e.target.value })}
                  placeholder="6 months"
                  className="w-full h-11 rounded-md border border-border bg-background px-3.5 text-sm text-foreground"
                />
              </div>
              <div>
                <label className="block text-sm font-semibold text-foreground mb-1.5">
                  Form price ({currency})
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={progForm.formPrice}
                  onChange={(e) => setProgForm({ ...progForm, formPrice: e.target.value })}
                  className="w-full h-11 rounded-md border border-border bg-background px-3.5 text-sm text-foreground tabular-nums"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-semibold text-foreground mb-1.5">
                  Tuition / training fee ({currency})
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={progForm.tuitionFee}
                  onChange={(e) => setProgForm({ ...progForm, tuitionFee: e.target.value })}
                  className="w-full h-11 rounded-md border border-border bg-background px-3.5 text-sm text-foreground tabular-nums"
                />
              </div>
              <div>
                <label className="block text-sm font-semibold text-foreground mb-1.5">
                  First free applicants
                </label>
                <input
                  type="number"
                  min="0"
                  value={progForm.freeSlots}
                  onChange={(e) => setProgForm({ ...progForm, freeSlots: e.target.value })}
                  className="w-full h-11 rounded-md border border-border bg-background px-3.5 text-sm text-foreground tabular-nums"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div>
                <label className="block text-sm font-semibold text-foreground mb-1.5">
                  Start date
                </label>
                <input
                  type="date"
                  value={progForm.startDate}
                  onChange={(e) => setProgForm({ ...progForm, startDate: e.target.value })}
                  className="w-full h-11 rounded-md border border-border bg-background px-3 text-sm text-foreground"
                />
              </div>
              <div>
                <label className="block text-sm font-semibold text-foreground mb-1.5">
                  Expiry / deadline
                </label>
                <input
                  type="date"
                  value={progForm.expiry_date}
                  onChange={(e) => setProgForm({ ...progForm, expiry_date: e.target.value })}
                  className="w-full h-11 rounded-md border border-border bg-background px-3 text-sm text-foreground"
                />
              </div>
              <div>
                <label className="block text-sm font-semibold text-foreground mb-1.5">
                  Status
                </label>
                <select
                  value={progForm.status}
                  onChange={(e) =>
                    setProgForm({
                      ...progForm,
                      status: e.target.value as 'published' | 'draft' | 'closed',
                    })
                  }
                  className="w-full h-11 rounded-md border border-border bg-background px-3 text-sm text-foreground cursor-pointer"
                >
                  <option value="published">Published</option>
                  <option value="draft">Draft</option>
                  <option value="closed">Closed</option>
                </select>
              </div>
              <div>
                <label className="block text-sm font-semibold text-foreground mb-1.5">
                  Document upload
                </label>
                <select
                  value={progForm.documentRequirement}
                  onChange={(e) =>
                    setProgForm({
                      ...progForm,
                      documentRequirement: e.target.value as 'none' | 'optional' | 'required',
                    })
                  }
                  className="w-full h-11 rounded-md border border-border bg-background px-3 text-sm text-foreground cursor-pointer"
                >
                  <option value="none">Do not ask</option>
                  <option value="optional">Optional</option>
                  <option value="required">Required</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-sm font-semibold text-foreground mb-1.5">
                What learners will acquire (skills &amp; outcomes)
              </label>
              <RichTextEditor
                value={progForm.whatYouWillAcquire}
                onChange={(html) => setProgForm((f) => ({ ...f, whatYouWillAcquire: html }))}
                placeholder="- Practical hands-on mastery of industry software & equipment&#10;- Portfolio of real client projects&#10;- Certificate of completion..."
                minHeight="min-h-[130px]"
              />
            </div>

            <div>
              <label className="block text-sm font-semibold text-foreground mb-1.5">
                Requirements &amp; items list
              </label>
              <RichTextEditor
                value={progForm.requirements}
                onChange={(html) => setProgForm((f) => ({ ...f, requirements: html }))}
                placeholder="- Application fee of GHC 120.00&#10;- 1 box of Double A paper&#10;- One plastic chair..."
                minHeight="min-h-[140px]"
              />
            </div>

            <div>
              <label className="block text-sm font-semibold text-foreground mb-1.5">
                Programme description
              </label>
              <RichTextEditor
                value={progForm.description}
                onChange={(html) => setProgForm((f) => ({ ...f, description: html }))}
                placeholder="Describe curriculum, practical modules, tools covered, and certification..."
                minHeight="min-h-[140px]"
              />
            </div>

            <div className="flex justify-end gap-2 border-t border-border pt-4">
              <button
                type="button"
                onClick={() => setShowProgModal(false)}
                className="h-10 rounded-md border border-border px-4 text-sm font-medium hover:bg-secondary cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="h-10 rounded-md bg-primary px-5 text-sm font-semibold text-primary-foreground hover:opacity-95 disabled:opacity-60 cursor-pointer"
              >
                {busy ? 'Saving…' : editingProg ? 'Save changes' : 'Create programme'}
              </button>
            </div>
          </form>
        </ModalShell>
      )}

      {/* DEFAULT APPRENTICE LOGIN CREDENTIALS MODAL */}
      {issuedApprenticeLogin && (
        <ModalShell
          title="Default staff login ready"
          subtitle={issuedApprenticeLogin.name}
          onClose={() => setIssuedApprenticeLogin(null)}
          maxWidth="max-w-md"
        >
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground leading-relaxed">
              {issuedApprenticeLogin.info.note}
            </p>
            <div className="rounded-md border border-border bg-muted/35 p-4 space-y-2.5 text-sm">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-muted-foreground">Login email</span>
                <div className="flex items-center gap-1.5">
                  <span className="font-mono text-xs font-semibold text-foreground">
                    {issuedApprenticeLogin.info.email}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard?.writeText(issuedApprenticeLogin.info.email);
                      toast('Login email copied');
                    }}
                    className="rounded-xs p-1 hover:bg-secondary cursor-pointer"
                    title="Copy email"
                  >
                    <Copy className="size-3.5" />
                  </button>
                </div>
              </div>
              {issuedApprenticeLogin.info.temporaryPassword && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-muted-foreground">
                    Temporary password
                  </span>
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono text-xs font-bold text-primary">
                      {issuedApprenticeLogin.info.temporaryPassword}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard?.writeText(
                          issuedApprenticeLogin.info.temporaryPassword || ''
                        );
                        toast('Temporary password copied');
                      }}
                      className="rounded-xs p-1 hover:bg-secondary cursor-pointer"
                      title="Copy password"
                    >
                      <Copy className="size-3.5" />
                    </button>
                  </div>
                </div>
              )}
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-muted-foreground">Assigned role</span>
                <span className="text-xs font-medium capitalize text-foreground">
                  {issuedApprenticeLogin.info.role.replace(/_/g, ' ')}
                </span>
              </div>
            </div>
            {issuedApprenticeLogin.info.temporaryPassword && (
              <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-sm px-3 py-2">
                Copy and share this temporary password now — for security, it is only shown once.
              </p>
            )}
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setIssuedApprenticeLogin(null)}
                className="h-10 rounded-md bg-primary px-5 text-sm font-semibold text-primary-foreground cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        </ModalShell>
      )}

      {/* SET FREE APPLICATIONS QUICK MODAL */}
      {freeSlotsProg && (
        <ModalShell
          title="Set free applications"
          subtitle={freeSlotsProg.title}
          onClose={() => setFreeSlotsProg(null)}
          maxWidth="max-w-md"
        >
          <form onSubmit={saveFreeSlotsQuota} className="space-y-4">
            <p className="text-xs text-muted-foreground leading-relaxed">
              The first applicants up to this number can apply without paying the{' '}
              <span className="font-semibold text-foreground">
                {currency} {(freeSlotsProg.formPrice || 0).toFixed(2)}
              </span>{' '}
              application form fee. You can also issue individual voucher codes from Free grants.
            </p>
            <div>
              <label className="block text-sm font-semibold mb-1.5">
                Number of free applications
              </label>
              <input
                type="number"
                min="0"
                required
                value={freeSlotsDraft}
                onChange={(e) => setFreeSlotsDraft(e.target.value)}
                className="w-full h-11 rounded-md border border-border bg-background px-3.5 text-sm tabular-nums"
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  setFreeSlotsProg(null);
                  navigate('/payroll/apprenticeship-free');
                }}
                className="text-xs font-semibold text-primary hover:underline cursor-pointer"
              >
                Manage voucher grants ↗
              </button>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setFreeSlotsProg(null)}
                  className="h-10 rounded-md border border-border px-4 text-sm font-medium hover:bg-secondary cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="h-10 rounded-md bg-primary px-5 text-sm font-semibold text-primary-foreground cursor-pointer"
                >
                  {busy ? 'Saving…' : 'Save quota'}
                </button>
              </div>
            </div>
          </form>
        </ModalShell>
      )}

      {/* ADD FORM QUESTION MODAL */}
      {showQuestionModal && (
        <ModalShell
          title="Add apprenticeship question"
          onClose={() => setShowQuestionModal(false)}
          maxWidth="max-w-md"
        >
          <form onSubmit={saveQuestion} className="space-y-3.5">
            <div>
              <label className="block text-xs font-semibold mb-1">Question prompt *</label>
              <input
                required
                value={questionForm.prompt}
                onChange={(e) => setQuestionForm({ ...questionForm, prompt: e.target.value })}
                placeholder="e.g. What is your highest education level?"
                className="w-full h-10 rounded-sm border border-border bg-background px-3 text-sm"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Answer type</label>
                <select
                  value={questionForm.fieldType}
                  onChange={(e) =>
                    setQuestionForm({
                      ...questionForm,
                      fieldType: e.target.value as CustomFormQuestion['fieldType'],
                    })
                  }
                  className="w-full h-10 rounded-sm border border-border bg-background px-3 text-sm"
                >
                  {QUESTION_TYPES.map((qt) => (
                    <option key={qt.value} value={qt.value}>
                      {qt.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Applies to</label>
                <select
                  value={questionForm.targetId}
                  onChange={(e) => setQuestionForm({ ...questionForm, targetId: e.target.value })}
                  className="w-full h-10 rounded-sm border border-border bg-background px-3 text-sm"
                >
                  <option value="all">All programmes</option>
                  {programmes.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.title}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            {questionForm.fieldType === 'select' && (
              <div>
                <label className="block text-xs font-semibold mb-1">
                  Dropdown options (comma separated)
                </label>
                <input
                  value={questionForm.optionsText}
                  onChange={(e) =>
                    setQuestionForm({ ...questionForm, optionsText: e.target.value })
                  }
                  placeholder="Morning, Afternoon, Full-day"
                  className="w-full h-10 rounded-sm border border-border bg-background px-3 text-sm"
                />
              </div>
            )}
            <label className="flex items-center gap-2 text-sm cursor-pointer">
              <input
                type="checkbox"
                checked={questionForm.required}
                onChange={(e) => setQuestionForm({ ...questionForm, required: e.target.checked })}
                className="size-4 accent-primary"
              />
              Required question
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowQuestionModal(false)}
                className="h-10 rounded-sm border border-border px-4 text-sm font-medium hover:bg-secondary cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="h-10 rounded-sm bg-primary px-5 text-sm font-semibold text-primary-foreground cursor-pointer"
              >
                {busy ? 'Saving…' : 'Add question'}
              </button>
            </div>
          </form>
        </ModalShell>
      )}

      <ConfirmDialog
        open={Boolean(confirmDelete)}
        title={`Delete ${confirmDelete?.kind || 'item'}?`}
        message={`Are you sure you want to permanently remove "${confirmDelete?.label || ''}"? This cannot be undone.`}
        confirmLabel="Delete"
        busy={busy}
        onConfirm={() => void executeDelete()}
        onCancel={() => setConfirmDelete(null)}
      />
    </div>
  );
}
