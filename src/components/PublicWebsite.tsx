import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Award,
  Briefcase,
  Building2,
  Calendar,
  CalendarClock,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  FileText,
  GraduationCap,
  Home,
  KeyRound,
  Landmark,
  Lock,
  Mail,
  MapPin,
  Menu,
  MessageCircle,
  Phone,
  ShieldCheck,
  Smartphone,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { api } from '../lib/api';
import { INDUSTRY_LABELS, formatDate, formatMoney, whatsappUrl } from '../lib/format';
import type { ApprenticeshipApplication, Invoice, Business } from '../types/ggap';
import { stripHtmlToLines } from './FormBuilderAndEditor';
import {
  PassportPhotoUploader,
  PublicFormHeroCard,
  PublicFormRequiredNotice,
  PublicFormSectionCard,
  PublicFormSheetLayout,
  SHEET_INPUT_CLASS,
  SafeRichTextBlock,
  SectionedQuestionsRenderer,
} from './PublicApplicationForms';

const HERO_IMAGE = '/src/assets/images/hero_ggap_office_1796370317422.jpg';
const WORKSPACE_IMAGE = '/src/assets/images/ggap_print_workspace_1796370318866.jpg';

const NAV_ITEMS = [
  { label: 'Home', to: '/' },
  { label: 'About business', to: '/about' },
  { label: 'Board of Directors', to: '/board' },
  { label: 'Contact', to: '/contact' },
  { label: 'Job vacancies', to: '/vacancies' },
  { label: 'Apprenticeship', to: '/apprenticeship' },
  { label: 'Advertisement', to: '/advertisement' },
  { label: 'Location', to: '/location' },
];

export function PublicLayout({
  children,
  hideSignIn = false,
}: {
  children: React.ReactNode;
  hideSignIn?: boolean;
}) {
  const { path, navigate, publicSite, user } = useApp();
  const [menuOpen, setMenuOpen] = useState(false);
  const settings = publicSite?.settings;
  const groupName = settings?.groupName || "G'GAP Multi-System";
  const isPaymentLinkPage =
    hideSignIn ||
    path.startsWith('/pay/') ||
    path.startsWith('/invoice/') ||
    path.startsWith('/qr-pay/') ||
    path.startsWith('/receipt/');
  const waHref = whatsappUrl(
    settings?.phone || '0556804408',
    `Hello ${groupName}, I would like to make an enquiry.`
  );

  useEffect(() => {
    setMenuOpen(false);
  }, [path]);

  return (
    <div className="corporate-website min-h-screen bg-background text-foreground flex flex-col">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-primary focus:px-4 focus:py-2 focus:text-primary-foreground"
      >
        Skip to content
      </a>

      <header className="sticky top-0 z-30 border-b border-border bg-background/95 backdrop-blur-sm">
        <div className="mx-auto flex min-h-16 max-w-7xl items-center justify-between gap-3 px-4 sm:px-8 lg:px-12">
          <button
            type="button"
            onClick={() => navigate('/')}
            className="flex min-w-0 items-center gap-3 text-left cursor-pointer"
            aria-label={`${groupName} home`}
          >
            {publicSite?.settings?.logoUrl ? (
              <span className="flex size-10 sm:size-11 shrink-0 items-center justify-center overflow-hidden rounded-md border border-border bg-white p-1">
                <img
                  src={publicSite.settings.logoUrl}
                  alt={`${groupName} logo`}
                  className="size-full object-contain"
                />
              </span>
            ) : (
              <span className="flex size-10 sm:size-11 shrink-0 items-center justify-center border border-primary text-lg font-bold text-primary">
                G
              </span>
            )}
            <span className="truncate text-sm font-bold leading-snug text-primary sm:text-base">
              {groupName}
            </span>
          </button>

          <div className="flex items-center gap-2">
            {!isPaymentLinkPage && (
              <button
                type="button"
                onClick={() => navigate(user ? '/hub' : '/auth')}
                className="inline-flex min-h-[40px] items-center justify-center gap-1.5 whitespace-nowrap rounded-md bg-primary px-3.5 py-2 text-xs font-medium text-primary-foreground shadow-sm transition-colors hover:bg-primary/90 cursor-pointer shrink-0"
              >
                {user ? 'Open Hub' : 'Sign in'}
                <ArrowUpRight className="size-3.5" aria-hidden="true" />
              </button>
            )}
            <button
              type="button"
              className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-md text-foreground hover:bg-secondary lg:hidden cursor-pointer"
              aria-label={menuOpen ? 'Close menu' : 'Open menu'}
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((o) => !o)}
            >
              {menuOpen ? <X className="size-5" /> : <Menu className="size-5" />}
            </button>
          </div>
        </div>

        <nav
          aria-label="Main navigation"
          className={`${menuOpen ? 'block' : 'hidden'} border-t border-border bg-background lg:block`}
        >
          <div className="mx-auto flex max-w-7xl flex-col px-4 py-2 sm:px-8 lg:flex-row lg:items-center lg:gap-1 lg:px-12 lg:py-0">
            {NAV_ITEMS.map((item) => {
              const active = path === item.to;
              return (
                <button
                  key={item.to}
                  type="button"
                  onClick={() => navigate(item.to)}
                  className={`public-nav-link min-h-[44px] lg:min-h-0 px-3 py-3 text-left text-sm font-medium text-muted-foreground transition-colors hover:text-primary lg:py-3.5 whitespace-nowrap shrink-0 cursor-pointer ${
                    active ? 'public-nav-active' : ''
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
        </nav>
      </header>

      <main id="main-content" tabIndex={-1} className="flex-1">
        {children}
      </main>

      <footer className="border-t border-border bg-secondary">
        <div className="mx-auto grid max-w-7xl gap-8 px-6 py-12 sm:px-8 md:grid-cols-2 lg:px-12">
          <div>
            <button
              type="button"
              onClick={() => navigate('/')}
              className="text-lg font-bold text-primary cursor-pointer"
            >
              {groupName}
            </button>
            <p className="mt-3 max-w-sm text-sm leading-6 text-muted-foreground">
              {settings?.footerText || 'Connected businesses. Shared purpose. Built in Ghana.'}
            </p>
          </div>
          <div className="flex flex-wrap items-start gap-x-6 gap-y-3 text-sm text-muted-foreground md:justify-end">
            <button type="button" onClick={() => navigate('/contact')} className="hover:text-primary cursor-pointer py-1">
              Contact
            </button>
            <button type="button" onClick={() => navigate('/vacancies')} className="hover:text-primary cursor-pointer py-1">
              Careers
            </button>
            <button type="button" onClick={() => navigate('/apprenticeship')} className="hover:text-primary cursor-pointer py-1">
              Apprenticeship
            </button>
            <button type="button" onClick={() => navigate('/location')} className="hover:text-primary cursor-pointer py-1">
              Find us
            </button>
            {!isPaymentLinkPage && (
              <button type="button" onClick={() => navigate('/auth')} className="hover:text-primary cursor-pointer py-1">
                Staff Portal
              </button>
            )}
          </div>
        </div>
        <div className="mx-auto max-w-7xl border-t border-border px-6 py-5 text-xs text-muted-foreground sm:px-8 lg:px-12">
          © {new Date().getFullYear()} {groupName} · Ekumfi Essarkyir, Ghana
        </div>
      </footer>

      {waHref && (
        <a
          href={waHref}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Chat with G'GAP on WhatsApp"
          title="Chat on WhatsApp"
          className="fixed bottom-5 right-5 z-40 inline-flex size-12 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg transition-transform hover:scale-105"
        >
          <MessageCircle className="size-6" />
        </a>
      )}
    </div>
  );
}

function PageBanner({
  eyebrow,
  title,
  description,
}: {
  eyebrow: string;
  title: string;
  description: string;
}) {
  return (
    <div className="border-b border-border bg-secondary">
      <div className="mx-auto max-w-7xl px-6 py-14 sm:px-8 sm:py-20 lg:px-12">
        <p className="animate-fade-in text-xs font-bold uppercase tracking-widest text-primary">
          {eyebrow}
        </p>
        <h1 className="animate-fade-in mt-4 max-w-4xl text-3xl font-semibold leading-tight sm:text-5xl">
          {title}
        </h1>
        <p className="animate-fade-in mt-4 max-w-2xl text-base leading-7 text-muted-foreground sm:text-lg">
          {description}
        </p>
      </div>
    </div>
  );
}

export function HomePage() {
  const { navigate, publicSite } = useApp();
  const [heroErr, setHeroErr] = useState(false);
  const [workErr, setWorkErr] = useState(false);
  const settings = publicSite?.settings;
  const vacancies = publicSite?.vacancies || [];
  const businesses = publicSite?.businesses || [];
  const vacanciesCount = vacancies.length;

  return (
    <PublicLayout>
      <section aria-label="Welcome to G'GAP" className="public-hero relative isolate flex items-center overflow-hidden bg-hero-surface">
        {!heroErr && (
          <img
            src={HERO_IMAGE}
            alt="A Ghanaian corporate meeting space overlooking the city"
            referrerPolicy="no-referrer"
            onError={() => setHeroErr(true)}
            className="absolute inset-0 -z-20 size-full object-cover"
          />
        )}
        <div className="public-hero-overlay absolute inset-0 -z-10" />
        <div className="mx-auto w-full max-w-7xl px-6 py-12 text-hero-foreground sm:px-8 sm:py-16 lg:px-12">
          <div className="animate-fade-in flex items-center gap-3 text-xs font-bold uppercase tracking-widest text-accent">
            <span className="h-px w-8 bg-accent" aria-hidden="true" />
            <span>{settings?.heroEyebrow || "Welcome to G'GAP"}</span>
          </div>
          <h1 className="animate-fade-in mt-5 max-w-2xl text-3xl font-semibold leading-[1.12] sm:text-5xl lg:text-6xl">
            {settings?.groupName || "G'GAP Multi-System"}
          </h1>
          <p className="animate-fade-in mt-5 max-w-lg text-sm leading-6 text-hero-muted sm:text-base sm:leading-7">
            {settings?.heroIntro ||
              'Many businesses. One shared vision. Discover our people, our work, and the opportunities ahead.'}
          </p>
          <div className="animate-fade-in mt-7 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => navigate('/about')}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 whitespace-nowrap rounded-md bg-accent px-5 text-sm font-medium text-accent-foreground transition-colors hover:bg-accent/90 cursor-pointer"
            >
              Explore our businesses
              <ArrowRight className="size-4" />
            </button>
            <button
              type="button"
              onClick={() => navigate('/contact')}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 whitespace-nowrap rounded-md border border-hero-foreground/50 bg-transparent px-5 text-sm font-medium text-hero-foreground transition-colors hover:bg-hero-foreground/10 cursor-pointer"
            >
              Get in touch
              <ArrowUpRight className="size-4" />
            </button>
          </div>
        </div>
      </section>

      <section aria-label="Explore G'GAP" className="border-b border-border bg-background">
        <div className="mx-auto grid max-w-7xl px-6 sm:grid-cols-3 sm:px-8 lg:px-12">
          {[
            {
              num: '01',
              title: 'Our businesses',
              desc: 'Explore the services and ventures that make up G’GAP.',
              to: '/about',
              icon: Building2,
            },
            {
              num: '02',
              title: 'Our leadership',
              desc: 'Meet the people guiding our shared vision.',
              to: '/board',
              icon: Users,
            },
            {
              num: '03',
              title: 'Find us',
              desc: 'Connect with our team and discover our locations.',
              to: '/location',
              icon: MapPin,
            },
          ].map((item) => (
            <button
              key={item.to}
              type="button"
              onClick={() => navigate(item.to)}
              className="group min-w-0 border-b border-border py-6 text-left transition-colors last:border-b-0 sm:border-b-0 sm:border-r sm:px-5 sm:py-8 sm:first:pl-0 sm:last:border-r-0 sm:last:pr-0 cursor-pointer"
            >
              <div className="flex items-center justify-between gap-3">
                <span className="flex items-center gap-2 text-xs font-medium text-muted-foreground tabular-nums">
                  <item.icon className="size-4 text-primary" />
                  {item.num}
                </span>
                <ArrowUpRight className="size-5 text-primary transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
              </div>
              <h2 className="mt-3 text-lg font-semibold group-hover:text-primary">{item.title}</h2>
              <p className="mt-2 max-w-xs text-sm leading-6 text-muted-foreground">{item.desc}</p>
            </button>
          ))}
        </div>
      </section>

      {vacancies.length > 0 && (
        <section className="border-b border-border bg-secondary/50">
          <div className="mx-auto max-w-7xl px-6 py-8 sm:px-8 lg:px-12">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <Briefcase className="size-5 text-primary" />
                <h2 className="text-lg font-semibold">
                  We are hiring{' '}
                  <span className="ml-2 text-sm font-normal text-muted-foreground">
                    {vacancies.length} open {vacancies.length === 1 ? 'position' : 'positions'}
                  </span>
                </h2>
              </div>
              <button
                type="button"
                onClick={() => navigate('/vacancies')}
                className="inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline cursor-pointer"
              >
                View vacancies &amp; apply
                <ArrowRight className="size-4" />
              </button>
            </div>
            <ul className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {vacancies.slice(0, 3).map((v) => (
                <li key={v.id} className="rounded-md border border-border bg-background p-4">
                  <button
                    type="button"
                    onClick={() => navigate(`/apply/${v.id}`)}
                    className="flex w-full items-start justify-between gap-3 text-left font-semibold hover:text-primary cursor-pointer"
                  >
                    <span>{v.title}</span>
                    <ArrowUpRight className="mt-1 size-4 shrink-0" />
                  </button>
                  <p className="mt-2 text-sm text-muted-foreground">
                    {v.employmentType}
                    {v.closingDate ? ` · Closes ${v.closingDate}` : ''}
                  </p>
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}

      <section className="mx-auto max-w-7xl px-6 py-14 sm:px-8 sm:py-20 lg:px-12">
        <div className="grid items-center gap-9 lg:grid-cols-[1.1fr_1fr] lg:gap-16">
          <div className="relative bg-secondary">
            {!workErr ? (
              <img
                src={WORKSPACE_IMAGE}
                alt="Ghanaian professionals reviewing a print production project"
                referrerPolicy="no-referrer"
                onError={() => setWorkErr(true)}
                className="aspect-[4/3] w-full object-cover"
              />
            ) : (
              <div className="aspect-[4/3] w-full bg-secondary flex items-center justify-center text-muted-foreground">
                G'GAP Print &amp; Design Studio
              </div>
            )}
            <div className="border-t-2 border-accent bg-hero-surface px-5 py-4 text-hero-foreground sm:absolute sm:bottom-0 sm:left-0">
              <p className="text-xs font-bold uppercase tracking-widest text-accent">Our shared purpose</p>
              <p className="mt-1 text-sm font-medium">
                {settings?.sharedPurpose || 'Customer satisfaction. Our priority.'}
              </p>
            </div>
          </div>

          <div>
            <p className="text-xs font-bold uppercase tracking-widest text-primary">Who we are</p>
            <h2 className="mt-4 max-w-lg text-3xl font-semibold leading-tight sm:text-4xl">
              Many businesses.
              <br />
              One shared direction.
            </h2>
            <p className="mt-5 max-w-lg text-base leading-7 text-muted-foreground">
              G’GAP brings businesses and people together through quality, innovation and a commitment to the communities we serve.
            </p>
            <button
              type="button"
              onClick={() => navigate('/about')}
              className="mt-6 inline-flex items-center gap-2 text-sm font-medium text-primary hover:underline cursor-pointer"
            >
              Get to know our businesses
              <ArrowUpRight className="size-4" />
            </button>
          </div>
        </div>
      </section>

      <section className="border-t border-border bg-secondary/40">
        <div className="mx-auto flex max-w-7xl flex-col justify-between gap-6 px-6 py-14 sm:px-8 md:flex-row md:items-center lg:px-12">
          <div>
            <p className="text-xs font-bold uppercase tracking-widest text-primary">Opportunities at G'GAP</p>
            <h2 className="mt-3 text-3xl font-semibold leading-tight">Be part of our next chapter.</h2>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">
              Explore {vacanciesCount} current opening{vacanciesCount === 1 ? '' : 's'} and apprenticeship programmes in Ghana.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => navigate('/vacancies')}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-md bg-primary px-5 text-sm font-medium text-primary-foreground shadow-sm hover:bg-primary/90 cursor-pointer"
            >
              See job vacancies
              <ArrowRight className="size-4" />
            </button>
            <button
              type="button"
              onClick={() => navigate('/apprenticeship')}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-md border border-border bg-background px-5 text-sm font-medium hover:bg-secondary cursor-pointer"
            >
              Apprenticeship
            </button>
          </div>
        </div>
      </section>

      {businesses.length > 0 && (
        <section className="border-t border-border bg-secondary/40">
          <div className="mx-auto max-w-7xl px-6 py-14 sm:px-8 lg:px-12">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <p className="text-xs font-bold uppercase tracking-widest text-primary">The G'GAP group</p>
                <h2 className="mt-2 text-3xl font-semibold">Discover our businesses</h2>
              </div>
              <button
                type="button"
                onClick={() => navigate('/about')}
                className="inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline cursor-pointer"
              >
                Meet the whole group
                <ArrowUpRight className="size-4" />
              </button>
            </div>
            <div className="mt-8 grid gap-5 md:grid-cols-2">
              {businesses.map((biz) => (
                <div key={biz.id} className="rounded-lg border border-border bg-background p-6 flex flex-col justify-between gap-4">
                  <div>
                    <p className="text-xs font-medium text-muted-foreground">
                      {INDUSTRY_LABELS[biz.industry]} · {biz.region}
                    </p>
                    <h3 className="mt-1 text-xl font-semibold">{biz.name}</h3>
                    {biz.slogan && <p className="mt-1 text-sm italic text-primary">“{biz.slogan}”</p>}
                    <p className="mt-2 text-sm text-muted-foreground">{biz.description}</p>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3 text-xs">
                    <span className="text-muted-foreground">{biz.phone || biz.address}</span>
                    <button
                      type="button"
                      onClick={() => navigate('/contact')}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md border border-primary/30 bg-primary/5 px-3.5 font-medium text-primary hover:bg-primary/10 cursor-pointer"
                    >
                      Request a quote
                      <ArrowRight className="size-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      <div className="border-t border-border px-6 py-4 text-center text-xs text-muted-foreground">
        <button type="button" onClick={() => navigate('/setup')} className="hover:text-primary cursor-pointer">
          First-time setup &amp; sign-in help
        </button>
      </div>
    </PublicLayout>
  );
}

export function AboutPage() {
  const { navigate, publicSite } = useApp();
  const businesses = publicSite?.businesses || [];
  return (
    <PublicLayout>
      <PageBanner
        eyebrow="About business"
        title="Many businesses. One shared direction."
        description="Explore the businesses that make up our group and the ideas driving them forward."
      />
      <div className="mx-auto max-w-7xl px-6 py-14 sm:px-8 lg:px-12">
        <div className="grid items-center gap-10 lg:grid-cols-2 lg:gap-16">
          <img
            src={WORKSPACE_IMAGE}
            alt="Ghanaian professionals reviewing printed work in a production workspace"
            referrerPolicy="no-referrer"
            className="aspect-[4/3] w-full object-cover bg-secondary"
          />
          <div>
            <p className="text-xs font-bold uppercase tracking-widest text-primary">The group</p>
            <h2 className="mt-4 text-3xl font-semibold">Growing together, working with purpose.</h2>
            <p className="mt-5 text-base leading-7 text-muted-foreground">
              G’GAP brings its businesses together under one vision, connecting teams, operations and opportunities across Ghana.
            </p>
            <button
              type="button"
              onClick={() => navigate('/board')}
              className="mt-6 inline-flex items-center gap-2 text-sm font-semibold text-primary hover:underline cursor-pointer"
            >
              Meet our leadership
              <ArrowUpRight className="size-4" />
            </button>
          </div>
        </div>

        <div className="mt-16 border-t border-border pt-12">
          <p className="text-xs font-bold uppercase tracking-widest text-primary">Our businesses</p>
          <h2 className="mt-3 text-3xl font-semibold">The work we do</h2>
          <div className="mt-8 grid gap-6 md:grid-cols-2">
            {businesses.map((biz) => (
              <article key={biz.id} className="rounded-lg border border-border bg-card p-6">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <p className="text-xs font-medium text-muted-foreground">
                      {INDUSTRY_LABELS[biz.industry]} · {biz.region}
                    </p>
                    <h3 className="mt-1 text-xl font-semibold text-foreground">{biz.name}</h3>
                    {biz.slogan && <p className="mt-1 text-sm italic text-primary">“{biz.slogan}”</p>}
                  </div>
                </div>
                <p className="mt-4 text-sm leading-6 text-muted-foreground">{biz.description}</p>
                <dl className="mt-5 grid gap-2 border-t border-border pt-4 text-xs text-muted-foreground sm:grid-cols-2">
                  <div>
                    <dt className="font-medium text-foreground">Location</dt>
                    <dd>{biz.address} ({biz.ghanaPostGps})</dd>
                  </div>
                  <div>
                    <dt className="font-medium text-foreground">Phone</dt>
                    <dd>{biz.phone}</dd>
                  </div>
                </dl>
                <div className="mt-4 pt-3 border-t border-border">
                  <button
                    type="button"
                    onClick={() => navigate('/contact')}
                    className="inline-flex min-h-[40px] items-center gap-1.5 text-sm font-medium text-primary hover:underline cursor-pointer"
                  >
                    Contact us for a quote
                    <ArrowRight className="size-4" />
                  </button>
                </div>
              </article>
            ))}
          </div>
        </div>
      </div>
    </PublicLayout>
  );
}

export function BoardPage() {
  const { publicSite } = useApp();
  const members = publicSite?.boardMembers || [];
  return (
    <PublicLayout>
      <PageBanner
        eyebrow="Our leadership"
        title="Board of Directors"
        description="The people and perspective behind the group."
      />
      <div className="mx-auto max-w-7xl px-6 py-14 sm:px-8 lg:px-12">
        <div className="grid gap-6 md:grid-cols-2">
          {members.map((m) => (
            <article key={m.id} className="rounded-lg border border-border bg-card p-6">
              <div className="flex items-center gap-4">
                <div className="flex size-14 shrink-0 items-center justify-center rounded-full bg-primary text-lg font-bold text-primary-foreground">
                  {m.name
                    .split(' ')
                    .slice(0, 2)
                    .map((p) => p[0])
                    .join('')}
                </div>
                <div>
                  <h2 className="text-xl font-semibold">{m.name}</h2>
                  <p className="text-sm font-medium text-primary">{m.role}</p>
                </div>
              </div>
              <p className="mt-4 text-sm leading-6 text-muted-foreground">{m.bio}</p>
            </article>
          ))}
        </div>
      </div>
    </PublicLayout>
  );
}

export function ContactPage() {
  const { navigate, publicSite, toast } = useApp();
  const [form, setForm] = useState({ name: '', phone: '', email: '', subject: '', message: '' });
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const settings = publicSite?.settings;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSending(true);
    try {
      await api.submitInquiry(form);
      setSent(true);
      toast('Message sent! Our team will respond shortly.');
      setForm({ name: '', phone: '', email: '', subject: '', message: '' });
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setSending(false);
    }
  }

  return (
    <PublicLayout>
      <PageBanner
        eyebrow="Contact"
        title="Get in touch"
        description="Have a print project, partnership idea, or question for our team? Reach out directly."
      />
      <div className="mx-auto grid max-w-7xl gap-12 px-6 py-14 sm:px-8 md:grid-cols-2 lg:px-12">
        <div className="space-y-6">
          <h2 className="text-2xl font-semibold">Send us a message</h2>
          {sent ? (
            <div className="rounded-lg border border-primary/30 bg-primary/5 p-6 space-y-3">
              <div className="flex items-center gap-2 text-primary font-semibold">
                <CheckCircle2 className="size-5" />
                Enquiry received
              </div>
              <p className="text-sm text-muted-foreground">
                Thank you for contacting G'GAP Multi-System. Your message has been logged in our Customer Messages inbox.
              </p>
              <button
                type="button"
                onClick={() => setSent(false)}
                className="text-sm font-medium text-primary underline cursor-pointer"
              >
                Send another message
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block space-y-1.5 text-sm">
                  <span className="font-medium">Full name</span>
                  <input
                    required
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    className="h-11 w-full rounded-md border border-input bg-background px-3 text-sm"
                    placeholder="e.g. Kwesi Mensah"
                  />
                </label>
                <label className="block space-y-1.5 text-sm">
                  <span className="font-medium">Phone number</span>
                  <input
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    className="h-11 w-full rounded-md border border-input bg-background px-3 text-sm"
                    placeholder="024 000 0000"
                  />
                </label>
              </div>
              <label className="block space-y-1.5 text-sm">
                <span className="font-medium">Email</span>
                <input
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  className="h-11 w-full rounded-md border border-input bg-background px-3 text-sm"
                  placeholder="you@example.com"
                />
              </label>
              <label className="block space-y-1.5 text-sm">
                <span className="font-medium">Subject</span>
                <input
                  value={form.subject}
                  onChange={(e) => setForm({ ...form, subject: e.target.value })}
                  className="h-11 w-full rounded-md border border-input bg-background px-3 text-sm"
                  placeholder="Banner printing quote / General inquiry"
                />
              </label>
              <label className="block space-y-1.5 text-sm">
                <span className="font-medium">Message</span>
                <textarea
                  required
                  rows={4}
                  value={form.message}
                  onChange={(e) => setForm({ ...form, message: e.target.value })}
                  className="w-full rounded-md border border-input bg-background p-3 text-sm"
                  placeholder="How can we help you?"
                />
              </label>
              <button
                type="submit"
                disabled={sending}
                className="inline-flex min-h-[44px] items-center justify-center rounded-md bg-primary px-6 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50 cursor-pointer"
              >
                {sending ? 'Sending...' : 'Send message'}
              </button>
            </form>
          )}
        </div>

        <div className="space-y-8 border-t border-border pt-8 md:border-l md:border-t-0 md:pl-12 md:pt-0">
          <div>
            <p className="text-xs font-bold uppercase tracking-widest text-primary">Visit us</p>
            <h2 className="mt-3 text-3xl font-semibold">Find the right location.</h2>
            <p className="mt-4 leading-7 text-muted-foreground">
              See group and branch locations, including Ghana Post GPS addresses where available.
            </p>
          </div>
          <div className="space-y-3 text-sm">
            <div className="flex items-center gap-3">
              <Phone className="size-4 text-primary" />
              <span>{settings?.phone || '0556804408'}</span>
            </div>
            <div className="flex items-center gap-3">
              <Mail className="size-4 text-primary" />
              <span>{settings?.email || 'godsentbuz@gmail.com'}</span>
            </div>
            <div className="flex items-center gap-3">
              <MapPin className="size-4 text-primary" />
              <span>
                {settings?.address || 'Ekumfi Essarkyir, Central Region'} · GPS: {settings?.ghanaPostGps || 'CF-1003-1003'}
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => navigate('/location')}
            className="inline-flex items-center gap-2 font-semibold text-primary hover:underline cursor-pointer"
          >
            View locations
            <ArrowUpRight className="size-4" />
          </button>
        </div>
      </div>
    </PublicLayout>
  );
}

function isPastDeadline(dateStr?: string | null): boolean {
  const s = String(dateStr || '').trim();
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(s);
  if (!match) return false;
  return match[1] < new Date().toISOString().slice(0, 10);
}

export function VacanciesPage() {
  const { publicSite, refreshPublic, navigate } = useApp();
  const vacancies = (publicSite?.vacancies || []).filter(
    (v) => v.published && v.status !== 'closed' && !isPastDeadline(v.expiry_date || v.closingDate)
  );
  const businesses = publicSite?.businesses || [];

  useEffect(() => {
    void refreshPublic();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <PublicLayout>
      <PageBanner
        eyebrow="Careers"
        title="Job vacancies"
        description="Published positions across our businesses. Open any vacancy to read the full notice and apply online."
      />
      <div className="mx-auto max-w-7xl px-6 py-14 sm:px-8 lg:px-12">
        <div className="flex items-baseline justify-between gap-4 border-b border-border pb-5">
          <h2 className="text-2xl font-semibold">Open positions</h2>
          <span className="text-sm text-muted-foreground tabular-nums">
            {vacancies.length} open position{vacancies.length === 1 ? '' : 's'}
          </span>
        </div>

        {vacancies.length === 0 ? (
          <div className="my-10 rounded-lg border border-dashed border-border bg-card p-10 text-center space-y-2">
            <Briefcase className="mx-auto size-8 text-muted-foreground/60" />
            <p className="text-base font-medium text-foreground">No open vacancies right now</p>
            <p className="text-sm text-muted-foreground">
              Please check back soon or explore our hands-on apprenticeship programmes below.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-border">
            {vacancies.map((v) => {
              const biz = businesses.find((b) => b.id === v.businessId);
              const previewLines = stripHtmlToLines(v.summary || '').slice(0, 3);
              const salaryLabel =
                v.proposedSalary && v.proposedSalary > 0
                  ? `${formatMoney(v.proposedSalary, biz?.currency || 'GHS')} / mo`
                  : v.salaryMin && v.salaryMin > 0
                    ? `${formatMoney(v.salaryMin, biz?.currency || 'GHS')} / mo`
                    : 'Salary negotiable';

              return (
                <article
                  key={v.id}
                  className="py-7 flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between"
                >
                  <div className="space-y-2.5 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      {biz && (
                        <span className="inline-flex items-center gap-1 rounded-sm border border-border bg-secondary/40 px-2 py-0.5 font-semibold text-foreground">
                          <Building2 className="size-3 text-primary" />
                          {biz.name}
                        </span>
                      )}
                      <span className="inline-flex items-center rounded-sm bg-emerald-600/15 px-2 py-0.5 font-semibold text-emerald-700">
                        Open
                      </span>
                      {v.department && v.department !== 'None' && (
                        <span className="text-muted-foreground font-medium">{v.department}</span>
                      )}
                      <span className="text-muted-foreground">· {v.employmentType || 'Full time'}</span>
                      <span className="text-muted-foreground">
                        · {v.branchName || v.location || 'Any / head office'}
                      </span>
                    </div>

                    <h3 className="text-xl font-semibold text-foreground">{v.title}</h3>

                    {previewLines.length > 0 && (
                      <div className="max-w-2xl text-sm text-muted-foreground space-y-0.5 leading-relaxed">
                        {previewLines.map((line, i) => (
                          <p key={i} className="line-clamp-2">
                            {line}
                          </p>
                        ))}
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground pt-1 tabular-nums">
                      <span className="font-semibold text-primary">{salaryLabel}</span>
                      <span>
                        {v.slots || 1} opening{(v.slots || 1) === 1 ? '' : 's'}
                      </span>
                      <span>
                        Closes{' '}
                        {v.expiry_date || v.closingDate
                          ? formatDate(v.expiry_date || v.closingDate)
                          : 'Open until filled'}
                      </span>
                      {v.cvRequirement && v.cvRequirement !== 'none' && (
                        <span>CV {v.cvRequirement}</span>
                      )}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => navigate(`/apply/${v.id}`)}
                    className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-md bg-primary px-5 text-sm font-medium text-primary-foreground hover:bg-primary/90 cursor-pointer"
                  >
                    View post &amp; apply
                    <ArrowRight className="size-4" />
                  </button>
                </article>
              );
            })}
          </div>
        )}

        <div className="mt-10 border-t border-border pt-6 text-sm text-muted-foreground">
          Interested in hands-on trade training?{' '}
          <button
            type="button"
            onClick={() => navigate('/apprenticeship')}
            className="font-medium text-primary hover:underline cursor-pointer"
          >
            Explore our Apprenticeship programmes
          </button>
          .
        </div>
      </div>
    </PublicLayout>
  );
}

export function ApprenticeshipPage() {
  const { publicSite, refreshPublic, toast, navigate } = useApp();
  const programmes = (publicSite?.apprenticeshipProgrammes || []).filter(
    (p) => p.published && p.status !== 'closed' && !isPastDeadline(p.expiry_date)
  );
  const businesses = publicSite?.businesses || [];
  const [applyProgId, setApplyProgId] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    return new URLSearchParams(window.location.search).get('programme');
  });
  const [buyPageOpen, setBuyPageOpen] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return (
      window.location.pathname === '/apprenticeship/buy-pin' ||
      new URLSearchParams(window.location.search).get('buy') === '1'
    );
  });
  const [buyProgId, setBuyProgId] = useState<string>(() => {
    if (typeof window === 'undefined') return '';
    return new URLSearchParams(window.location.search).get('programme') || '';
  });
  const [portalOpen, setPortalOpen] = useState(false);
  const [lookupCode, setLookupCode] = useState('');
  const [lookupResult, setLookupResult] = useState<ApprenticeshipApplication | null>(null);
  const [issuedResult, setIssuedResult] = useState<{
    accessCode: string;
    paymentStatus?: string;
    voucherSerial?: string;
    formPrice: number;
    currency: string;
    applicantName: string;
  } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [passportPhotoUrl, setPassportPhotoUrl] = useState('');
  const [documentFileName, setDocumentFileName] = useState('');
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [form, setForm] = useState({
    fullName: '',
    phone: '',
    email: '',
    guardianPhone: '',
    address: '',
    lastSchoolAttended: '',
    deliveryChoice: 'Pick up in person',
  });

  // Requirements acknowledgement + Serial Number & PIN gate state
  const [hasReadTerms, setHasReadTerms] = useState(false);
  const [gateTab, setGateTab] = useState<'buy' | 'redeem'>('buy');
  const [buyerForm, setBuyerForm] = useState({ buyerName: '', buyerPhone: '', buyerEmail: '' });
  const [buyingVoucher, setBuyingVoucher] = useState(false);
  const [verifyingVoucher, setVerifyingVoucher] = useState(false);
  const [redeemSerial, setRedeemSerial] = useState('');
  const [redeemPin, setRedeemPin] = useState('');
  const [validatingVoucher, setValidatingVoucher] = useState(false);
  const [gateError, setGateError] = useState('');
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [purchasedVoucher, setPurchasedVoucher] = useState<{
    serialNumber: string;
    pinCode: string;
    buyerName: string;
    buyerPhone: string;
    buyerEmail: string;
    amount: number;
    currency: string;
    programmeTitle: string;
    paymentReference?: string;
    emailSent?: boolean;
    smsSent?: boolean;
    smsDetail?: string;
  } | null>(null);
  const [unlockedVoucher, setUnlockedVoucher] = useState<{
    serialNumber: string;
    pinCode: string;
    buyerName?: string;
    buyerPhone?: string;
    buyerEmail?: string;
    amount?: number;
    currency?: string;
    paymentReference?: string;
    justPurchased?: boolean;
    emailSent?: boolean;
    smsSent?: boolean;
  } | null>(null);
  const [alreadyUsedPurchase, setAlreadyUsedPurchase] = useState<{
    serialNumber: string;
    pinCode: string;
  } | null>(null);
  const [verifiedCallbackRef, setVerifiedCallbackRef] = useState<string | null>(null);

  useEffect(() => {
    void refreshPublic();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onPop = () => {
      const params = new URLSearchParams(window.location.search);
      const isBuy =
        window.location.pathname === '/apprenticeship/buy-pin' || params.get('buy') === '1';
      const pid = params.get('programme');
      setBuyPageOpen(isBuy);
      if (isBuy) {
        setBuyProgId(pid || '');
      } else {
        setApplyProgId(pid);
      }
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const selectedProg = programmes.find((p) => p.id === applyProgId) || null;
  const selectedBiz = businesses.find((b) => b.id === selectedProg?.businessId);
  const resolvedBuyProg =
    programmes.find((p) => p.id === buyProgId) ||
    programmes.find((p) => Number(p.formPrice || 0) > 0 && Math.max(0, (p.freeSlots || 0) - (p.freeSlotsUsed || 0)) === 0) ||
    programmes[0] ||
    null;
  const resolvedBuyBiz = businesses.find((b) => b.id === resolvedBuyProg?.businessId);
  const appFormConfig = publicSite?.applicationFormConfigs?.find(
    (c) => c.businessId === selectedProg?.businessId && c.scope === 'apprenticeship'
  );
  const appSections = appFormConfig?.sections || [];

  useEffect(() => {
    if ((!selectedProg && !buyPageOpen) || typeof document === 'undefined') return;
    const prev = document.title;
    document.title = buyPageOpen
      ? "Buy Serial & PIN — G'GAP Multi-System"
      : "Training Programme Application — G'GAP Multi-System";
    return () => {
      document.title = prev;
    };
  }, [selectedProg, buyPageOpen]);

  // Verify Paystack voucher callback automatically when redirected back with ?programme=...&reference=...
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const ref = (params.get('reference') || params.get('trxref') || '').trim();
    const targetProg =
      selectedProg ||
      programmes.find((p) => p.id === params.get('programme')) ||
      (buyPageOpen ? resolvedBuyProg : null);
    if (!targetProg || !ref || verifiedCallbackRef === ref) return;
    setVerifiedCallbackRef(ref);
    setVerifyingVoucher(true);
    setGateError('');
    api
      .verifyApprenticeshipVoucherPaystack(targetProg.id, ref)
      .then((res) => {
        const v = res.voucher;
        setBuyProgId(targetProg.id);
        if (v.status === 'used') {
          setAlreadyUsedPurchase({ serialNumber: v.serialNumber, pinCode: v.pinCode });
          setGateError(
            `Payment verified for Serial ${v.serialNumber}, but this code has already been used to submit an application.`
          );
        } else {
          setPurchasedVoucher({
            serialNumber: v.serialNumber,
            pinCode: v.pinCode,
            buyerName: v.buyerName,
            buyerPhone: v.buyerPhone,
            buyerEmail: v.buyerEmail,
            amount: v.amount,
            currency: v.currency,
            programmeTitle: v.programmeTitle,
            paymentReference: v.paymentReference,
            emailSent: res.emailSent,
            smsSent: res.smsSent,
            smsDetail: res.smsDetail,
          });
          setRedeemSerial(v.serialNumber);
          setRedeemPin(v.pinCode);
          setHasReadTerms(true);
          toast(
            res.smsSent
              ? `Payment verified! Serial & PIN sent via SMS to ${v.buyerPhone}.`
              : 'Payment verified! Your Serial Number & PIN are ready below.'
          );
        }
        const cleanBase =
          window.location.pathname === '/apprenticeship/buy-pin'
            ? '/apprenticeship/buy-pin'
            : '/apprenticeship';
        window.history.replaceState(
          {},
          '',
          `${cleanBase}?programme=${encodeURIComponent(targetProg.id)}`
        );
      })
      .catch((err) => {
        const msg = err instanceof Error ? err.message : 'Could not verify Paystack payment.';
        setGateError(msg);
        toast(msg, 'error');
      })
      .finally(() => {
        setVerifyingVoucher(false);
      });
  }, [selectedProg, resolvedBuyProg, buyPageOpen, programmes, verifiedCallbackRef, toast]);

  const getFreeLeft = (p: { freeSlots?: number; freeSlotsUsed?: number }) =>
    Math.max(0, (p.freeSlots || 0) - (p.freeSlotsUsed || 0));

  function copyVoucherText(label: string, text: string) {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      void navigator.clipboard.writeText(text);
      setCopiedCode(label);
      toast(`${label} copied`);
      window.setTimeout(() => setCopiedCode((cur) => (cur === label ? null : cur)), 2200);
    }
  }

  function resetGateState() {
    setHasReadTerms(false);
    setGateTab('buy');
    setBuyerForm({ buyerName: '', buyerPhone: '', buyerEmail: '' });
    setRedeemSerial('');
    setRedeemPin('');
    setGateError('');
    setPurchasedVoucher(null);
    setUnlockedVoucher(null);
    setAlreadyUsedPurchase(null);
  }

  function handleOpenFormWithPurchasedVoucher(targetProgId?: string) {
    if (!purchasedVoucher) return;
    const nextProgId = targetProgId || applyProgId || resolvedBuyProg?.id || '';
    if (nextProgId) {
      setApplyProgId(nextProgId);
    }
    setBuyPageOpen(false);
    setRedeemSerial(purchasedVoucher.serialNumber);
    setRedeemPin(purchasedVoucher.pinCode);
    setUnlockedVoucher({
      serialNumber: purchasedVoucher.serialNumber,
      pinCode: purchasedVoucher.pinCode,
      buyerName: purchasedVoucher.buyerName,
      buyerPhone: purchasedVoucher.buyerPhone,
      buyerEmail: purchasedVoucher.buyerEmail,
      amount: purchasedVoucher.amount,
      currency: purchasedVoucher.currency,
      paymentReference: purchasedVoucher.paymentReference,
      justPurchased: true,
      emailSent: purchasedVoucher.emailSent,
      smsSent: purchasedVoucher.smsSent,
    });
    setForm((prev) => ({
      ...prev,
      fullName: purchasedVoucher.buyerName || prev.fullName,
      phone: purchasedVoucher.buyerPhone || prev.phone,
      email: purchasedVoucher.buyerEmail || prev.email,
    }));
    setPurchasedVoucher(null);
    setHasReadTerms(true);
    if (typeof window !== 'undefined' && nextProgId) {
      window.history.replaceState(
        {},
        '',
        `/apprenticeship?programme=${encodeURIComponent(nextProgId)}`
      );
    }
    toast('Serial Number & PIN preloaded. You can now fill out the form.');
    window.setTimeout(() => {
      document.getElementById('training-application-form')?.scrollIntoView({
        behavior: 'smooth',
        block: 'start',
      });
    }, 80);
  }

  function openBuyPinPage(progId?: string) {
    setGateError('');
    setAlreadyUsedPurchase(null);
    setPurchasedVoucher(null);
    setIssuedResult(null);
    const preferred =
      progId ||
      programmes.find((p) => Number(p.formPrice || 0) > 0 && getFreeLeft(p) === 0)?.id ||
      programmes[0]?.id ||
      '';
    setBuyProgId(preferred);
    setBuyPageOpen(true);
    if (typeof window !== 'undefined') {
      const url = preferred
        ? `/apprenticeship/buy-pin?programme=${encodeURIComponent(preferred)}`
        : '/apprenticeship/buy-pin';
      window.history.pushState({}, '', url);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function closeBuyPinPage() {
    setBuyPageOpen(false);
    setGateError('');
    if (typeof window !== 'undefined') {
      const url = applyProgId
        ? `/apprenticeship?programme=${encodeURIComponent(applyProgId)}`
        : '/apprenticeship';
      window.history.replaceState({}, '', url);
    }
  }

  function openProgrammePost(progId: string) {
    setBuyPageOpen(false);
    setIssuedResult(null);
    setApplyProgId(progId);
    setAnswers({});
    setPassportPhotoUrl('');
    setDocumentFileName('');
    resetGateState();
    if (typeof window !== 'undefined') {
      window.history.pushState({}, '', `/apprenticeship?programme=${encodeURIComponent(progId)}`);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function closeProgrammePost() {
    setBuyPageOpen(false);
    setApplyProgId(null);
    setIssuedResult(null);
    resetGateState();
    if (typeof window !== 'undefined') {
      window.history.replaceState({}, '', '/apprenticeship');
    }
  }

  async function handleBuyVoucherPaystack(e: React.FormEvent, explicitProgId?: string) {
    e.preventDefault();
    const targetProg = explicitProgId
      ? programmes.find((p) => p.id === explicitProgId) || null
      : buyPageOpen
        ? resolvedBuyProg
        : selectedProg;
    if (!targetProg) return;
    if (!buyPageOpen && !hasReadTerms) {
      setGateError('Please confirm that you have read the requirements and what you will acquire first.');
      return;
    }
    if (!buyerForm.buyerName.trim() || !buyerForm.buyerPhone.trim()) {
      setGateError('Full name and contact phone number are required.');
      return;
    }
    setGateError('');
    setBuyingVoucher(true);
    try {
      const callbackPath = buyPageOpen ? '/apprenticeship/buy-pin' : '/apprenticeship';
      const callbackUrl =
        typeof window !== 'undefined'
          ? `${window.location.origin}${callbackPath}?programme=${encodeURIComponent(targetProg.id)}&voucherVerify=1`
          : undefined;
      const init = await api.initApprenticeshipVoucherPaystack(targetProg.id, {
        buyerName: buyerForm.buyerName.trim(),
        buyerPhone: buyerForm.buyerPhone.trim(),
        buyerEmail: buyerForm.buyerEmail.trim() || undefined,
        callbackUrl,
      });
      if (init.authorizationUrl && /^https:\/\//i.test(init.authorizationUrl)) {
        try {
          if (window.top && window.top !== window) {
            window.top.location.href = init.authorizationUrl;
          } else {
            window.location.assign(init.authorizationUrl);
          }
        } catch {
          window.location.assign(init.authorizationUrl);
        }
      } else {
        throw new Error('Invalid Paystack checkout URL returned.');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not start Paystack checkout.';
      setGateError(msg);
      toast(msg, 'error');
    } finally {
      setBuyingVoucher(false);
    }
  }

  async function handleValidateVoucher(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedProg) return;
    if (!hasReadTerms) {
      setGateError('Please confirm that you have read the requirements and what you will acquire first.');
      return;
    }
    const serial = redeemSerial.trim().toUpperCase();
    const pin = redeemPin.trim().toUpperCase();
    if (!serial || !pin) {
      setGateError('Enter both your Serial Number and PIN code.');
      return;
    }
    setGateError('');
    setValidatingVoucher(true);
    try {
      const res = await api.validateApprenticeshipVoucher(selectedProg.id, serial, pin);
      setUnlockedVoucher({
        serialNumber: res.voucher.serialNumber,
        pinCode: pin,
        buyerName: res.voucher.buyerName,
        buyerPhone: res.voucher.buyerPhone,
        buyerEmail: res.voucher.buyerEmail,
        justPurchased: false,
      });
      setForm((prev) => ({
        ...prev,
        fullName: res.voucher.buyerName || prev.fullName,
        phone: res.voucher.buyerPhone || prev.phone,
        email: res.voucher.buyerEmail || prev.email,
      }));
      toast(`Serial & PIN verified for ${res.voucher.buyerName}! Application form unlocked.`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Invalid Serial Number or PIN code.';
      setGateError(msg);
      toast(msg, 'error');
    } finally {
      setValidatingVoucher(false);
    }
  }

  async function submitApplication(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedProg) return;
    const isFreeEntry =
      Number(selectedProg.formPrice || 0) <= 0 || getFreeLeft(selectedProg) > 0;
    if (!isFreeEntry && !unlockedVoucher) {
      toast('Please purchase or verify your Serial Number & PIN code first.', 'error');
      return;
    }
    if (!passportPhotoUrl) {
      toast('Please upload a recent passport-sized photograph before submitting.', 'error');
      return;
    }
    if (selectedProg.documentRequirement === 'required' && !documentFileName) {
      toast('Please attach the required supporting document.', 'error');
      return;
    }

    const questionSnapshot = appSections.flatMap((sec) =>
      sec.questions.map((q) => ({
        section: sec.heading,
        prompt: q.prompt,
        answer: (answers[q.id] || '').trim(),
      }))
    );

    setSubmitting(true);
    try {
      const created = await api.applyApprenticeship(selectedProg.id, {
        fullName: form.fullName.trim(),
        phone: form.phone.trim(),
        email: form.email.trim(),
        guardianPhone: form.guardianPhone.trim(),
        address: form.address.trim(),
        lastSchoolAttended: form.lastSchoolAttended.trim(),
        deliveryChoice: form.deliveryChoice,
        passportPhotoUrl,
        documentFileName: documentFileName || undefined,
        answers,
        questionSnapshot,
        ...(unlockedVoucher
          ? {
              serialNumber: unlockedVoucher.serialNumber,
              pinCode: unlockedVoucher.pinCode,
            }
          : {}),
      });
      setIssuedResult({
        accessCode: created.accessCode,
        paymentStatus: created.paymentStatus,
        voucherSerial: created.voucherSerial,
        formPrice: selectedProg.formPrice,
        currency: selectedBiz?.currency || 'GHS',
        applicantName: form.fullName.trim(),
      });
      setForm({
        fullName: '',
        phone: '',
        email: '',
        guardianPhone: '',
        address: '',
        lastSchoolAttended: '',
        deliveryChoice: 'Pick up in person',
      });
      setPassportPhotoUrl('');
      setDocumentFileName('');
      setAnswers({});
      setUnlockedVoucher(null);
      setRedeemSerial('');
      setRedeemPin('');
      await refreshPublic();
      window.scrollTo({ top: 0, behavior: 'smooth' });
      toast('Training programme application submitted!');
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleLookup(e: React.FormEvent) {
    e.preventDefault();
    try {
      const found = await api.lookupApprenticeship(lookupCode);
      setLookupResult(found);
    } catch (err) {
      setLookupResult(null);
      toast((err as Error).message, 'error');
    }
  }

  const portalModal = portalOpen ? (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
      <div className="w-full max-w-md rounded-2xl border border-[#dce4df] bg-white p-6 shadow-xl text-[#111815]">
        <div className="flex items-center justify-between border-b border-[#e5ebe7] pb-3">
          <h3 className="text-lg font-semibold">Apprenticeship Code Portal</h3>
          <button
            type="button"
            onClick={() => setPortalOpen(false)}
            className="p-2 text-[#5d6b63] hover:text-[#111815] cursor-pointer"
          >
            <X className="size-4" />
          </button>
        </div>
        <form onSubmit={handleLookup} className="mt-4 space-y-3">
          <label className="block space-y-1.5 text-sm">
            <span className="font-medium">Enter your access code</span>
            <input
              required
              value={lookupCode}
              onChange={(e) => setLookupCode(e.target.value)}
              placeholder="e.g. GGAP-123456"
              className={`${SHEET_INPUT_CLASS} font-mono`}
            />
          </label>
          <button
            type="submit"
            className="w-full min-h-[42px] rounded-lg bg-[#0b5d36] hover:bg-[#094a2b] text-sm font-semibold text-white transition-colors cursor-pointer"
          >
            Check application status
          </button>
        </form>
        {lookupResult && (
          <div className="mt-4 rounded-xl border border-[#dce4df] bg-[#f4f7f5] p-4 text-sm space-y-2">
            <div className="font-semibold text-[#111815]">{lookupResult.fullName}</div>
            <div className="text-[#4a5750]">{lookupResult.programmeTitle}</div>
            <div className="text-[#0b5d36] font-medium capitalize">
              Status: {lookupResult.status}
            </div>
            <button
              type="button"
              onClick={() => {
                setPortalOpen(false);
                navigate(`/apprenticeship/application/${lookupResult.accessCode}`);
              }}
              className="text-xs font-semibold text-[#0b5d36] underline cursor-pointer"
            >
              Open printable admission sheet →
            </button>
          </div>
        )}
      </div>
    </div>
  ) : null;

  if (buyPageOpen) {
    const buyCurrency = resolvedBuyBiz?.currency || 'GHS';
    const buyFreeLeft = resolvedBuyProg ? getFreeLeft(resolvedBuyProg) : 0;
    const buyIsFree = resolvedBuyProg
      ? Number(resolvedBuyProg.formPrice || 0) <= 0 || buyFreeLeft > 0
      : false;
    const buyPaystackEnabled = Boolean(resolvedBuyBiz?.paymentSettings?.paystackEnabled);
    const buyChips = resolvedBuyProg
      ? [
          {
            icon: <Wallet className="size-3.5" />,
            label: buyIsFree
              ? 'Free entry'
              : `Form fee: ${formatMoney(resolvedBuyProg.formPrice, buyCurrency)}`,
          },
          {
            icon: <Smartphone className="size-3.5" />,
            label: 'Instant SMS delivery',
          },
          {
            icon: <CreditCard className="size-3.5" />,
            label: 'Paystack checkout',
          },
        ]
      : [];

    return (
      <>
        <PublicFormSheetLayout
          footer={
            <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-xs font-medium text-[#4a5750]">
              <button
                type="button"
                onClick={closeBuyPinPage}
                className="inline-flex items-center gap-1.5 hover:text-[#0b5d36] transition-colors cursor-pointer"
              >
                <ArrowLeft className="size-3.5" />
                Back to apprenticeship programmes
              </button>
              <span className="text-[#b9c6be]">&middot;</span>
              <button
                type="button"
                onClick={() => setPortalOpen(true)}
                className="inline-flex items-center gap-1.5 hover:text-[#0b5d36] transition-colors cursor-pointer"
              >
                <KeyRound className="size-3.5" />
                Check existing code
              </button>
            </div>
          }
        >
          <PublicFormHeroCard
            business={resolvedBuyBiz}
            formKindLabel="TRAINING FORM ACCESS · SERIAL & PIN"
            title="Buy Serial & PIN"
            chips={buyChips}
          >
            <p className="text-[14.5px] text-[#36413b] leading-relaxed">
              Enter the applicant&apos;s details below and click <strong>Pay</strong> to complete
              payment securely through Paystack. Immediately payment is received, your unique{' '}
              <strong>Serial Number</strong> and <strong>PIN code</strong> are generated
              automatically and sent to your phone via <strong>SMS</strong>.
            </p>
          </PublicFormHeroCard>

          {verifyingVoucher && (
            <div className="rounded-2xl border border-[#b9d4c4] bg-white px-6 py-5 text-sm font-medium text-[#0b5d36] shadow-xs">
              Verifying your Paystack payment and sending your Serial Number &amp; PIN via SMS…
            </div>
          )}

          {purchasedVoucher ? (
            <section className="rounded-2xl border-2 border-[#0b5d36] bg-white shadow-[0_6px_24px_rgba(11,93,54,0.12)] overflow-hidden">
              <div className="bg-[#0b5d36] px-6 py-5 text-white flex items-start gap-3">
                <span className="mt-0.5 flex size-10 shrink-0 items-center justify-center rounded-full bg-white/15">
                  <CheckCircle2 className="size-6" />
                </span>
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-emerald-100">
                    Payment Confirmed
                  </p>
                  <h2 className="text-xl font-bold leading-snug mt-0.5">
                    Your Serial Number &amp; PIN are ready
                  </h2>
                  <p className="text-xs text-emerald-50/90 mt-1">
                    {formatMoney(purchasedVoucher.amount, purchasedVoucher.currency)} received for{' '}
                    {purchasedVoucher.programmeTitle}
                  </p>
                </div>
              </div>

              <div className="p-6 sm:p-7 space-y-5">
                <div className="flex flex-wrap gap-2 text-xs">
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-medium border ${
                      purchasedVoucher.smsSent
                        ? 'border-[#9ec8b0] bg-[#eaf4ee] text-[#0b5d36]'
                        : 'border-amber-200 bg-amber-50 text-amber-900'
                    }`}
                  >
                    <Smartphone className="size-3.5" />
                    {purchasedVoucher.smsSent
                      ? `SMS sent to ${purchasedVoucher.buyerPhone}`
                      : 'SMS could not be sent automatically — save codes below'}
                  </span>
                  {purchasedVoucher.emailSent && purchasedVoucher.buyerEmail && (
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-[#9ec8b0] bg-[#eaf4ee] px-3 py-1 font-medium text-[#0b5d36]">
                      <Mail className="size-3.5" />
                      Email sent to {purchasedVoucher.buyerEmail}
                    </span>
                  )}
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="rounded-xl border border-[#b9d4c4] bg-[#f4f9f6] p-4 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-[#4a5750]">
                        Serial Number
                      </div>
                      <div className="font-mono text-lg font-extrabold text-[#0b5d36] tracking-wide mt-0.5 break-all">
                        {purchasedVoucher.serialNumber}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => copyVoucherText('Serial Number', purchasedVoucher.serialNumber)}
                      className="shrink-0 p-2 rounded-lg bg-white border border-[#cfe0d5] text-[#0b5d36] hover:bg-[#eaf2ec] cursor-pointer"
                      title="Copy Serial Number"
                    >
                      {copiedCode === 'Serial Number' ? (
                        <Check className="size-4" />
                      ) : (
                        <Copy className="size-4" />
                      )}
                    </button>
                  </div>

                  <div className="rounded-xl border border-[#b9d4c4] bg-[#f4f9f6] p-4 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-[#4a5750]">
                        PIN Code
                      </div>
                      <div className="font-mono text-lg font-extrabold text-[#0b5d36] tracking-wide mt-0.5 break-all">
                        {purchasedVoucher.pinCode}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => copyVoucherText('PIN Code', purchasedVoucher.pinCode)}
                      className="shrink-0 p-2 rounded-lg bg-white border border-[#cfe0d5] text-[#0b5d36] hover:bg-[#eaf2ec] cursor-pointer"
                      title="Copy PIN Code"
                    >
                      {copiedCode === 'PIN Code' ? (
                        <Check className="size-4" />
                      ) : (
                        <Copy className="size-4" />
                      )}
                    </button>
                  </div>
                </div>

                <div className="rounded-xl border border-[#dce4df] bg-[#f8faf9] px-4 py-3 text-xs text-[#36413b] flex items-start gap-2.5">
                  <Lock className="size-4 text-[#0b5d36] shrink-0 mt-0.5" />
                  <div>
                    <p className="font-semibold text-[#111815]">
                      Assigned to: {purchasedVoucher.buyerName} &middot;{' '}
                      {purchasedVoucher.buyerPhone}
                    </p>
                    <p className="mt-0.5 text-[#5d6b63]">
                      This Serial Number &amp; PIN is locked to this name and contact number and
                      valid for one application only.
                    </p>
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => handleOpenFormWithPurchasedVoucher(resolvedBuyProg?.id)}
                    className="flex-1 min-h-[48px] inline-flex items-center justify-center gap-2 rounded-lg bg-[#0b5d36] px-6 text-sm font-semibold text-white hover:bg-[#094a2b] transition-colors cursor-pointer"
                  >
                    Open Form with Serial &amp; PIN
                    <ArrowRight className="size-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      copyVoucherText(
                        'Serial & PIN',
                        `${purchasedVoucher.programmeTitle}\nSerial Number: ${purchasedVoucher.serialNumber}\nPIN Code: ${purchasedVoucher.pinCode}\nAssigned to: ${purchasedVoucher.buyerName} (${purchasedVoucher.buyerPhone})`
                      )
                    }
                    className="min-h-[48px] inline-flex items-center justify-center gap-2 rounded-lg border border-[#cfd8d2] bg-white px-5 text-sm font-semibold text-[#111815] hover:bg-[#f4f7f5] transition-colors cursor-pointer"
                  >
                    {copiedCode === 'Serial & PIN' ? (
                      <Check className="size-4 text-[#0b5d36]" />
                    ) : (
                      <Copy className="size-4" />
                    )}
                    Copy both
                  </button>
                </div>
              </div>
            </section>
          ) : !resolvedBuyProg ? (
            <section className="rounded-2xl border border-[#dce4df] bg-white p-8 text-center space-y-3">
              <GraduationCap className="size-8 mx-auto text-[#5d6b63]" />
              <p className="text-base font-semibold text-[#111815]">
                No open training programmes right now
              </p>
              <p className="text-sm text-[#5d6b63]">
                Please check back soon when a new intake is published.
              </p>
            </section>
          ) : (
            <section className="rounded-2xl border border-[#dce4df] bg-white p-6 sm:p-8 shadow-[0_1px_3px_rgba(11,93,54,0.06)] space-y-5">
              {gateError && (
                <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
                  {gateError}
                </div>
              )}

              {alreadyUsedPurchase && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900 space-y-1">
                  <p className="font-semibold">
                    Purchased Code Already Used ({alreadyUsedPurchase.serialNumber})
                  </p>
                  <p>Each Serial Number &amp; PIN can only be used once.</p>
                </div>
              )}

              {/* Programme chooser */}
              <label className="block space-y-1.5 text-[14px]">
                <span className="font-semibold text-[#111815]">
                  Training programme <span className="text-[#dc2626] font-bold">*</span>
                </span>
                <select
                  value={resolvedBuyProg.id}
                  onChange={(e) => {
                    setBuyProgId(e.target.value);
                    setGateError('');
                    if (typeof window !== 'undefined') {
                      window.history.replaceState(
                        {},
                        '',
                        `/apprenticeship/buy-pin?programme=${encodeURIComponent(e.target.value)}`
                      );
                    }
                  }}
                  className={`${SHEET_INPUT_CLASS} cursor-pointer`}
                >
                  {programmes.map((p) => {
                    const pBiz = businesses.find((b) => b.id === p.businessId);
                    const pFree = Number(p.formPrice || 0) <= 0 || getFreeLeft(p) > 0;
                    return (
                      <option key={p.id} value={p.id}>
                        {p.title} —{' '}
                        {pFree ? 'Free entry' : formatMoney(p.formPrice, pBiz?.currency || 'GHS')}
                      </option>
                    );
                  })}
                </select>
              </label>

              {/* Quick requirements & outcomes link/preview */}
              {(resolvedBuyProg.whatYouWillAcquire || resolvedBuyProg.requirements) && (
                <details className="rounded-xl border border-[#d6ded9] bg-[#f6faf7] px-4 py-3 text-sm">
                  <summary className="font-semibold text-[#0b5d36] cursor-pointer select-none">
                    Read programme requirements &amp; what you will acquire
                  </summary>
                  <div className="mt-3 pt-3 border-t border-[#dce4df] space-y-3 text-[13.5px] text-[#1a1f1c]">
                    {resolvedBuyProg.whatYouWillAcquire && (
                      <div>
                        <p className="font-bold text-[#0b5d36] mb-1">What You Will Acquire</p>
                        <SafeRichTextBlock content={resolvedBuyProg.whatYouWillAcquire} />
                      </div>
                    )}
                    {resolvedBuyProg.requirements && (
                      <div>
                        <p className="font-bold text-[#111815] mb-1">
                          Requirements &amp; Entry Items
                        </p>
                        <SafeRichTextBlock content={resolvedBuyProg.requirements} />
                      </div>
                    )}
                  </div>
                </details>
              )}

              {buyFreeLeft > 0 && Number(resolvedBuyProg.formPrice || 0) > 0 && (
                <div className="rounded-xl border border-[#b9d4c4] bg-[#eaf4ee] px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-[#2d4a3a]">
                  <span>
                    <strong className="text-[#0b5d36]">
                      {buyFreeLeft} free slot{buyFreeLeft === 1 ? '' : 's'} available:
                    </strong>{' '}
                    You may apply free right now or still purchase a Serial &amp; PIN below.
                  </span>
                  <button
                    type="button"
                    onClick={() => openProgrammePost(resolvedBuyProg.id)}
                    className="inline-flex items-center gap-1 font-semibold text-[#0b5d36] underline hover:opacity-80 cursor-pointer"
                  >
                    Apply free
                    <ArrowRight className="size-3.5" />
                  </button>
                </div>
              )}

              {Number(resolvedBuyProg.formPrice || 0) <= 0 ? (
                <div className="rounded-xl border border-[#b9d4c4] bg-[#eaf4ee] p-5 space-y-3">
                  <p className="text-sm font-bold text-[#0b5d36]">
                    This programme is completely free!
                  </p>
                  <p className="text-xs text-[#2d4a3a] leading-relaxed">
                    <strong>{resolvedBuyProg.title}</strong> has no form fee. Open the programme to
                    apply directly for free.
                  </p>
                  <button
                    type="button"
                    onClick={() => openProgrammePost(resolvedBuyProg.id)}
                    className="inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-[#0b5d36] px-5 text-sm font-semibold text-white hover:bg-[#094a2b] cursor-pointer"
                  >
                    Open free application form
                    <ArrowRight className="size-4" />
                  </button>
                </div>
              ) : (
                <form
                  onSubmit={(e) => void handleBuyVoucherPaystack(e, resolvedBuyProg.id)}
                  className="space-y-4"
                >
                  <div className="rounded-lg border border-amber-300/80 bg-amber-50 px-3.5 py-2.5 text-[12px] text-amber-950 leading-snug">
                    <strong>Note:</strong> The Serial Number &amp; PIN will be locked to the{' '}
                    <strong>Full name</strong> and <strong>Contact number</strong> entered below and
                    cannot be used by someone else.
                  </div>

                  {!buyPaystackEnabled && (
                    <div className="rounded-lg border border-[#cfd8d2] bg-[#f8faf9] px-3.5 py-2.5 text-[12px] text-[#36413b] leading-snug">
                      Online Paystack checkout has not been activated yet for{' '}
                      <strong>{resolvedBuyBiz?.name || 'this business'}</strong>. Enable Paystack in
                      Business Settings to accept live payments, or contact{' '}
                      {resolvedBuyBiz?.phone || 'the office'} for an office Serial &amp; PIN.
                    </div>
                  )}

                  <label className="block space-y-1.5 text-[14px]">
                    <span className="font-medium text-[#1a1f1c]">
                      Full name <span className="text-[#dc2626] font-bold">*</span>
                    </span>
                    <input
                      required
                      value={buyerForm.buyerName}
                      onChange={(e) =>
                        setBuyerForm((f) => ({ ...f, buyerName: e.target.value }))
                      }
                      placeholder="Applicant full name (as on Ghana Card)"
                      className={SHEET_INPUT_CLASS}
                    />
                  </label>

                  <label className="block space-y-1.5 text-[14px]">
                    <span className="font-medium text-[#1a1f1c]">
                      Contact / Phone number (for SMS){' '}
                      <span className="text-[#dc2626] font-bold">*</span>
                    </span>
                    <input
                      required
                      type="tel"
                      value={buyerForm.buyerPhone}
                      onChange={(e) =>
                        setBuyerForm((f) => ({ ...f, buyerPhone: e.target.value }))
                      }
                      placeholder="e.g. 024 000 0000"
                      className={SHEET_INPUT_CLASS}
                    />
                  </label>

                  <label className="block space-y-1.5 text-[14px]">
                    <span className="font-medium text-[#1a1f1c]">
                      Email address{' '}
                      <span className="text-[#64746b] font-normal text-xs ml-1">(optional)</span>
                    </span>
                    <input
                      type="email"
                      value={buyerForm.buyerEmail}
                      onChange={(e) =>
                        setBuyerForm((f) => ({ ...f, buyerEmail: e.target.value }))
                      }
                      placeholder="you@example.com (optional backup copy)"
                      className={SHEET_INPUT_CLASS}
                    />
                  </label>

                  <div className="pt-2">
                    <button
                      type="submit"
                      disabled={buyingVoucher || verifyingVoucher}
                      className="w-full min-h-[50px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#0b5d36] px-6 text-[15px] font-bold text-white hover:bg-[#094a2b] disabled:opacity-50 disabled:cursor-not-allowed shadow-sm transition-colors cursor-pointer"
                    >
                      <CreditCard className="size-4.5" />
                      {buyingVoucher
                        ? 'Opening Paystack checkout…'
                        : `Pay ${formatMoney(resolvedBuyProg.formPrice, buyCurrency)}`}
                    </button>
                    <p className="mt-2 text-center text-[11.5px] text-[#5d6b63]">
                      Secured by Paystack &middot; Serial &amp; PIN sent immediately via SMS after
                      payment
                    </p>
                  </div>
                </form>
              )}
            </section>
          )}
        </PublicFormSheetLayout>
        {portalModal}
      </>
    );
  }

  if (selectedProg) {
    const currency = selectedBiz?.currency || 'GHS';
    const freeLeft = getFreeLeft(selectedProg);
    const isFreeEntry = Number(selectedProg.formPrice || 0) <= 0 || freeLeft > 0;
    const paystackEnabled = Boolean(selectedBiz?.paymentSettings?.paystackEnabled);
    const canViewForm = isFreeEntry ? hasReadTerms : Boolean(unlockedVoucher);
    const progDeadlineYmd = /^(\d{4}-\d{2}-\d{2})/.exec(
      String(selectedProg.expiry_date || '').trim()
    )?.[1];
    const progChips = [
      ...(selectedProg.durationLabel
        ? [{ icon: <Clock className="size-3.5" />, label: selectedProg.durationLabel }]
        : []),
      {
        icon: <Wallet className="size-3.5" />,
        label: isFreeEntry
          ? 'Free entry'
          : `Form fee: ${formatMoney(selectedProg.formPrice, currency)}`,
      },
      ...((selectedProg.freeSlots || 0) > 0
        ? [
            {
              icon: <Users className="size-3.5" />,
              label: `${freeLeft} of ${selectedProg.freeSlots} free left`,
            },
          ]
        : []),
      {
        icon: <CalendarClock className="size-3.5" />,
        label: progDeadlineYmd ? `Closes ${progDeadlineYmd}` : 'Open until filled',
      },
    ];

    return (
      <>
        <PublicFormSheetLayout
          footer={
            <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-xs font-medium text-[#4a5750]">
              <button
                type="button"
                onClick={closeProgrammePost}
                className="inline-flex items-center gap-1.5 hover:text-[#0b5d36] transition-colors cursor-pointer"
              >
                <ArrowLeft className="size-3.5" />
                Back to all programmes
              </button>
              <span className="text-[#b9c6be]">&middot;</span>
              <button
                type="button"
                onClick={() => setPortalOpen(true)}
                className="inline-flex items-center gap-1.5 hover:text-[#0b5d36] transition-colors cursor-pointer"
              >
                <KeyRound className="size-3.5" />
                Check existing code
              </button>
            </div>
          }
        >
          {issuedResult ? (
            <div className="rounded-2xl border border-[#dce4df] bg-white shadow-[0_1px_3px_rgba(11,93,54,0.06)] overflow-hidden">
              <div className="h-2.5 w-full bg-[#0b5d36]" />
              <div className="p-7 sm:p-10 space-y-4 text-center">
                <div className="mx-auto inline-flex size-12 items-center justify-center rounded-full bg-[#eaf2ec] text-[#0b5d36]">
                  <CheckCircle2 className="size-6" />
                </div>
                <h1 className="text-2xl font-bold text-[#111815]">
                  Training application submitted
                </h1>
                <p className="text-[15px] text-[#36413b] max-w-md mx-auto leading-relaxed">
                  Thank you, <strong className="text-[#111815]">{issuedResult.applicantName}</strong>.
                  Your passport photo and completed answers for{' '}
                  <strong className="text-[#111815]">{selectedProg.title}</strong> have been saved.
                  Save your portal tracking code below to check your admission status anytime:
                </p>
                <div className="mx-auto max-w-xs rounded-xl border border-[#b9d4c4] bg-[#eaf2ec] py-3.5 font-mono text-2xl font-bold text-[#0b5d36] tracking-wider">
                  {issuedResult.accessCode}
                </div>
                <p className="text-xs text-[#5d6b63]">
                  {issuedResult.paymentStatus === 'voucher'
                    ? 'Free application entry was applied to your submission.'
                    : issuedResult.voucherSerial
                      ? `Form fee (${formatMoney(issuedResult.formPrice, issuedResult.currency)}) verified with Serial Number ${issuedResult.voucherSerial}.`
                      : `Form fee (${formatMoney(issuedResult.formPrice, issuedResult.currency)}) verified.`}
                </p>
                <div className="flex flex-wrap justify-center gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => navigate(`/apprenticeship/application/${issuedResult.accessCode}`)}
                    className="min-h-[44px] rounded-lg bg-[#0b5d36] px-5 text-sm font-semibold text-white hover:bg-[#094a2b] transition-colors cursor-pointer"
                  >
                    View &amp; print form
                  </button>
                  <button
                    type="button"
                    onClick={closeProgrammePost}
                    className="min-h-[44px] rounded-lg border border-[#cfd8d2] bg-white px-5 text-sm font-medium text-[#111815] hover:bg-[#f4f7f5] transition-colors cursor-pointer"
                  >
                    Back to all programmes
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <>
              <PublicFormHeroCard
                business={selectedBiz}
                formKindLabel="TRAINING & APPRENTICESHIP PROGRAMME"
                title={selectedProg.title}
                chips={progChips}
              >
                {selectedProg.description && (
                  <div className="space-y-1">
                    <h2 className="text-[15px] font-bold text-[#111815]">Programme Overview</h2>
                    <SafeRichTextBlock content={selectedProg.description} />
                  </div>
                )}

                {selectedProg.whatYouWillAcquire && (
                  <div className="rounded-xl border border-[#b9d4c4] bg-[#f4f9f6] p-4 sm:p-5 space-y-1.5">
                    <h2 className="inline-flex items-center gap-2 text-[15px] font-bold text-[#0b5d36]">
                      <Award className="size-4 shrink-0" />
                      What You Will Acquire
                    </h2>
                    <SafeRichTextBlock content={selectedProg.whatYouWillAcquire} />
                  </div>
                )}

                {selectedProg.requirements && (
                  <div className="pt-1 space-y-1">
                    <h2 className="text-[15px] font-bold text-[#111815]">
                      Requirements &amp; Entry Items
                    </h2>
                    <SafeRichTextBlock content={selectedProg.requirements} />
                  </div>
                )}

                {(selectedProg.startDate || (selectedProg.tuitionFee && selectedProg.tuitionFee > 0)) && (
                  <div className="pt-1 space-y-1 text-[15px] leading-[1.6] text-[#1a1f1c]">
                    {selectedProg.startDate && (
                      <p>
                        <strong className="font-bold text-[#111815]">Start date:</strong>{' '}
                        {formatDate(selectedProg.startDate)}
                      </p>
                    )}
                    {selectedProg.tuitionFee && selectedProg.tuitionFee > 0 ? (
                      <p>
                        <strong className="font-bold text-[#111815]">Tuition fee:</strong>{' '}
                        {formatMoney(selectedProg.tuitionFee, currency)}
                      </p>
                    ) : null}
                  </div>
                )}
              </PublicFormHeroCard>

              {/* Free Entry Gate: read & acknowledge requirements first */}
              {isFreeEntry && !hasReadTerms && (
                <section className="rounded-2xl border border-[#b9d4c4] bg-white p-6 sm:p-7 shadow-[0_1px_3px_rgba(11,93,54,0.06)] space-y-4">
                  <div className="flex items-start gap-3">
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-[#eaf2ec] text-[#0b5d36]">
                      <CheckCircle2 className="size-5" />
                    </span>
                    <div className="space-y-1">
                      <h2 className="text-[17px] font-bold text-[#111815]">
                        Free Application Entry Available
                      </h2>
                      <p className="text-[14px] text-[#4a5750] leading-relaxed">
                        Please review the programme overview, what you will acquire, and all
                        requirements above before starting your application. No Serial Number or
                        PIN purchase is needed for this free slot.
                      </p>
                    </div>
                  </div>
                  <label className="flex items-start gap-3 rounded-xl border border-[#dce4df] bg-[#f6faf7] p-4 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={hasReadTerms}
                      onChange={(e) => setHasReadTerms(e.target.checked)}
                      className="mt-0.5 size-4 rounded border-[#8fa899] accent-[#0b5d36] cursor-pointer"
                    />
                    <span className="text-[14px] font-medium text-[#111815] leading-snug">
                      I have read and understood the programme requirements and what I will acquire.
                      Open the application form.
                    </span>
                  </label>
                </section>
              )}

              {/* Paid Entry Gate: strictly require Serial Number & PIN code */}
              {!isFreeEntry && !purchasedVoucher && !unlockedVoucher && (
                <section className="rounded-2xl border border-[#dce4df] bg-white shadow-[0_1px_3px_rgba(11,93,54,0.08)] overflow-hidden">
                  <div className="bg-[#eaf2ec] border-b border-[#c5d9cc] px-6 py-4 flex items-start gap-3">
                    <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-full bg-[#0b5d36] text-white">
                      <Lock className="size-4" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <h2 className="text-[17px] font-bold text-[#111815]">
                        Serial Number &amp; PIN Required to Access Form
                      </h2>
                      <p className="text-[13.5px] text-[#36413b] mt-0.5 leading-relaxed">
                        This training programme requires a one-time form fee of{' '}
                        <strong className="text-[#0b5d36]">
                          {formatMoney(selectedProg.formPrice, currency)}
                        </strong>
                        . Read the requirements and what you will acquire above, then purchase your
                        Serial Number &amp; PIN via Paystack or enter codes you already purchased.
                      </p>
                    </div>
                  </div>

                  <div className="p-6 sm:p-7 space-y-5">
                    {verifyingVoucher && (
                      <div className="rounded-xl border border-[#b9d4c4] bg-[#f4f9f6] px-4 py-3 text-sm font-medium text-[#0b5d36]">
                        Verifying your Paystack payment and generating your Serial Number &amp; PIN…
                      </div>
                    )}

                    {gateError && (
                      <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
                        {gateError}
                      </div>
                    )}

                    {alreadyUsedPurchase && (
                      <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900 space-y-1">
                        <p className="font-semibold">
                          Purchased Code Already Used ({alreadyUsedPurchase.serialNumber})
                        </p>
                        <p>
                          Each Serial Number &amp; PIN unlocks one application only. If you already
                          submitted, use &ldquo;Check existing code&rdquo; below to view your form.
                        </p>
                      </div>
                    )}

                    {/* Step 1: Acknowledgement checkbox */}
                    <div className="space-y-2">
                      <p className="text-xs font-bold uppercase tracking-[0.1em] text-[#0b5d36]">
                        Step 1 &middot; Confirm you have read everything above
                      </p>
                      <label className="flex items-start gap-3 rounded-xl border border-[#cfd8d2] bg-[#f8faf9] p-4 cursor-pointer hover:border-[#0b5d36]/60 transition-colors">
                        <input
                          type="checkbox"
                          checked={hasReadTerms}
                          onChange={(e) => {
                            setHasReadTerms(e.target.checked);
                            if (e.target.checked) setGateError('');
                          }}
                          className="mt-0.5 size-4 rounded border-[#8fa899] accent-[#0b5d36] cursor-pointer"
                        />
                        <span className="text-[14px] font-medium text-[#111815] leading-snug">
                          I have carefully read the programme requirements, entry items, and what I
                          will acquire. <span className="text-[#dc2626] font-bold">*</span>
                        </span>
                      </label>
                    </div>

                    {/* Step 2: Purchase or Enter Serial + PIN */}
                    <div className="space-y-4">
                      <p className="text-xs font-bold uppercase tracking-[0.1em] text-[#0b5d36]">
                        Step 2 &middot; Purchase or enter your form access codes
                      </p>

                      <div className="grid grid-cols-2 rounded-xl border border-[#d6ded9] bg-[#f2f6f3] p-1 gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setGateTab('buy');
                            setGateError('');
                          }}
                          className={`rounded-lg py-2.5 px-3 text-xs sm:text-sm font-semibold transition-colors cursor-pointer inline-flex items-center justify-center gap-1.5 ${
                            gateTab === 'buy'
                              ? 'bg-white text-[#0b5d36] shadow-xs border border-[#dce4df]'
                              : 'text-[#4a5750] hover:text-[#111815]'
                          }`}
                        >
                          <CreditCard className="size-4 shrink-0" />
                          <span>Buy Serial &amp; PIN</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setGateTab('redeem');
                            setGateError('');
                          }}
                          className={`rounded-lg py-2.5 px-3 text-xs sm:text-sm font-semibold transition-colors cursor-pointer inline-flex items-center justify-center gap-1.5 ${
                            gateTab === 'redeem'
                              ? 'bg-white text-[#0b5d36] shadow-xs border border-[#dce4df]'
                              : 'text-[#4a5750] hover:text-[#111815]'
                          }`}
                        >
                          <KeyRound className="size-4 shrink-0" />
                          <span>I have Serial &amp; PIN</span>
                        </button>
                      </div>

                      {gateTab === 'buy' ? (
                          <form onSubmit={handleBuyVoucherPaystack} className="space-y-3.5">
                            <p className="text-xs text-[#4a5750] leading-relaxed">
                              Pay securely online through{' '}
                              <strong>{selectedBiz?.name || 'our business'}&apos;s Paystack</strong>{' '}
                              checkout (Mobile Money or Card). Immediately after payment, your
                              unique <strong>Serial Number</strong> and <strong>PIN Code</strong>{' '}
                              will be sent to your phone via <strong>SMS</strong> (and email) with
                              a one-click button to preload them and open the form.
                            </p>
                            {!paystackEnabled && (
                              <div className="rounded-lg border border-[#cfd8d2] bg-[#f8faf9] px-3.5 py-2.5 text-[12px] text-[#36413b] leading-snug">
                                Online Paystack checkout is not activated yet for{' '}
                                <strong>{selectedBiz?.name || 'this business'}</strong>. Enable
                                Paystack in Business Settings or contact{' '}
                                {selectedBiz?.phone || 'the office'} to obtain a Serial &amp; PIN.
                              </div>
                            )}
                            <div className="rounded-lg border border-amber-300/80 bg-amber-50 px-3.5 py-2.5 text-[12px] text-amber-950 leading-snug">
                              <strong>Important:</strong> The Serial Number &amp; PIN will be
                              strictly locked to the <strong>applicant&apos;s full name</strong> and{' '}
                              <strong>phone number</strong> entered below and cannot be transferred
                              to someone else.
                            </div>
                            <label className="block space-y-1 text-[14px]">
                              <span className="font-medium text-[#1a1f1c]">
                                Applicant full name (as on Ghana Card){' '}
                                <span className="text-[#dc2626] font-bold">*</span>
                              </span>
                              <input
                                required
                                value={buyerForm.buyerName}
                                onChange={(e) =>
                                  setBuyerForm((f) => ({ ...f, buyerName: e.target.value }))
                                }
                                placeholder="Exact full name of applicant"
                                className={SHEET_INPUT_CLASS}
                              />
                            </label>
                            <div className="grid gap-3.5 sm:grid-cols-2">
                              <label className="block space-y-1 text-[14px]">
                                <span className="font-medium text-[#1a1f1c]">
                                  Applicant phone (for SMS){' '}
                                  <span className="text-[#dc2626] font-bold">*</span>
                                </span>
                                <input
                                  required
                                  type="tel"
                                  value={buyerForm.buyerPhone}
                                  onChange={(e) =>
                                    setBuyerForm((f) => ({ ...f, buyerPhone: e.target.value }))
                                  }
                                  placeholder="024 000 0000"
                                  className={SHEET_INPUT_CLASS}
                                />
                              </label>
                              <label className="block space-y-1 text-[14px]">
                                <span className="font-medium text-[#1a1f1c]">
                                  Email address{' '}
                                  <span className="text-[#64746b] font-normal text-xs ml-1">
                                    (optional)
                                  </span>
                                </span>
                                <input
                                  type="email"
                                  value={buyerForm.buyerEmail}
                                  onChange={(e) =>
                                    setBuyerForm((f) => ({ ...f, buyerEmail: e.target.value }))
                                  }
                                  placeholder="Optional backup copy"
                                  className={SHEET_INPUT_CLASS}
                                />
                              </label>
                            </div>
                            <button
                              type="submit"
                              disabled={!hasReadTerms || buyingVoucher || verifyingVoucher}
                              className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 rounded-lg bg-[#0b5d36] px-6 text-sm font-semibold text-white hover:bg-[#094a2b] disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer"
                            >
                              <CreditCard className="size-4" />
                              {buyingVoucher
                                ? 'Redirecting to Paystack…'
                                : `Pay ${formatMoney(selectedProg.formPrice, currency)} with Paystack`}
                            </button>
                            {!hasReadTerms && (
                              <p className="text-center text-xs text-[#64746b]">
                                Tick the confirmation checkbox in Step 1 to enable Paystack checkout.
                              </p>
                            )}
                          </form>
                      ) : (
                        <form onSubmit={handleValidateVoucher} className="space-y-3.5">
                          <p className="text-xs text-[#4a5750] leading-relaxed">
                            Enter the exact <strong>Serial Number</strong> and{' '}
                            <strong>PIN Code</strong> issued for{' '}
                            <strong>{selectedProg.title}</strong>. These codes can only be used once.
                          </p>
                          <div className="grid gap-3.5 sm:grid-cols-2">
                            <label className="block space-y-1 text-[14px]">
                              <span className="font-medium text-[#1a1f1c]">
                                Serial Number <span className="text-[#dc2626] font-bold">*</span>
                              </span>
                              <input
                                required
                                value={redeemSerial}
                                onChange={(e) => setRedeemSerial(e.target.value.toUpperCase())}
                                placeholder="e.g. GGAP-2026-XXXXXX"
                                className={`${SHEET_INPUT_CLASS} font-mono uppercase`}
                              />
                            </label>
                            <label className="block space-y-1 text-[14px]">
                              <span className="font-medium text-[#1a1f1c]">
                                PIN Code <span className="text-[#dc2626] font-bold">*</span>
                              </span>
                              <input
                                required
                                value={redeemPin}
                                onChange={(e) => setRedeemPin(e.target.value.toUpperCase())}
                                placeholder="e.g. XXXX-XXXX-XXXX"
                                className={`${SHEET_INPUT_CLASS} font-mono uppercase`}
                              />
                            </label>
                          </div>
                          <button
                            type="submit"
                            disabled={!hasReadTerms || validatingVoucher}
                            className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 rounded-lg bg-[#0b5d36] px-6 text-sm font-semibold text-white hover:bg-[#094a2b] disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer"
                          >
                            <KeyRound className="size-4" />
                            {validatingVoucher
                              ? 'Verifying codes…'
                              : 'Verify & Unlock Application Form'}
                          </button>
                          {!hasReadTerms && (
                            <p className="text-center text-xs text-[#64746b]">
                              Tick the confirmation checkbox in Step 1 to unlock the form.
                            </p>
                          )}
                        </form>
                      )}
                    </div>
                  </div>
                </section>
              )}

              {/* Post-Payment Serial & PIN Card with one-click Open Form option */}
              {!isFreeEntry && purchasedVoucher && !unlockedVoucher && (
                <section className="rounded-2xl border-2 border-[#0b5d36] bg-white shadow-[0_6px_24px_rgba(11,93,54,0.12)] overflow-hidden">
                  <div className="bg-[#0b5d36] px-6 py-5 text-white flex items-start gap-3">
                    <span className="mt-0.5 flex size-10 shrink-0 items-center justify-center rounded-full bg-white/15">
                      <CheckCircle2 className="size-6" />
                    </span>
                    <div>
                      <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-emerald-100">
                        Payment Confirmed
                      </p>
                      <h2 className="text-xl font-bold leading-snug mt-0.5">
                        Your Serial Number &amp; PIN are ready
                      </h2>
                      <p className="text-xs text-emerald-50/90 mt-1">
                        {formatMoney(purchasedVoucher.amount, purchasedVoucher.currency)} received
                        for {purchasedVoucher.programmeTitle}
                      </p>
                    </div>
                  </div>

                  <div className="p-6 sm:p-7 space-y-5">
                    {/* SMS & Email delivery status */}
                    <div className="flex flex-wrap gap-2 text-xs">
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-medium border ${
                          purchasedVoucher.smsSent
                            ? 'border-[#9ec8b0] bg-[#eaf4ee] text-[#0b5d36]'
                            : 'border-amber-200 bg-amber-50 text-amber-900'
                        }`}
                      >
                        <Smartphone className="size-3.5" />
                        {purchasedVoucher.smsSent
                          ? `SMS sent to ${purchasedVoucher.buyerPhone}`
                          : 'SMS could not be sent automatically — save codes below'}
                      </span>
                      {purchasedVoucher.emailSent && (
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-[#9ec8b0] bg-[#eaf4ee] px-3 py-1 font-medium text-[#0b5d36]">
                          <Mail className="size-3.5" />
                          Email sent to {purchasedVoucher.buyerEmail}
                        </span>
                      )}
                    </div>

                    {/* Large Serial & PIN tiles */}
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="rounded-xl border border-[#b9d4c4] bg-[#f4f9f6] p-4 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-[11px] font-bold uppercase tracking-wider text-[#4a5750]">
                            Serial Number
                          </div>
                          <div className="font-mono text-lg font-extrabold text-[#0b5d36] tracking-wide mt-0.5 break-all">
                            {purchasedVoucher.serialNumber}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            copyVoucherText('Serial Number', purchasedVoucher.serialNumber)
                          }
                          className="shrink-0 p-2 rounded-lg bg-white border border-[#cfe0d5] text-[#0b5d36] hover:bg-[#eaf2ec] cursor-pointer"
                          title="Copy Serial Number"
                        >
                          {copiedCode === 'Serial Number' ? (
                            <Check className="size-4" />
                          ) : (
                            <Copy className="size-4" />
                          )}
                        </button>
                      </div>

                      <div className="rounded-xl border border-[#b9d4c4] bg-[#f4f9f6] p-4 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-[11px] font-bold uppercase tracking-wider text-[#4a5750]">
                            PIN Code
                          </div>
                          <div className="font-mono text-lg font-extrabold text-[#0b5d36] tracking-wide mt-0.5 break-all">
                            {purchasedVoucher.pinCode}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => copyVoucherText('PIN Code', purchasedVoucher.pinCode)}
                          className="shrink-0 p-2 rounded-lg bg-white border border-[#cfe0d5] text-[#0b5d36] hover:bg-[#eaf2ec] cursor-pointer"
                          title="Copy PIN Code"
                        >
                          {copiedCode === 'PIN Code' ? (
                            <Check className="size-4" />
                          ) : (
                            <Copy className="size-4" />
                          )}
                        </button>
                      </div>
                    </div>

                    {/* Non-transferable identity lock notice */}
                    <div className="rounded-xl border border-[#dce4df] bg-[#f8faf9] px-4 py-3 text-xs text-[#36413b] flex items-start gap-2.5">
                      <Lock className="size-4 text-[#0b5d36] shrink-0 mt-0.5" />
                      <div>
                        <p className="font-semibold text-[#111815]">
                          Assigned to: {purchasedVoucher.buyerName} &middot;{' '}
                          {purchasedVoucher.buyerPhone}
                        </p>
                        <p className="mt-0.5 text-[#5d6b63]">
                          This Serial Number &amp; PIN can only be used once and only for the name
                          and contact number it was purchased for.
                        </p>
                      </div>
                    </div>

                    {/* Action buttons */}
                    <div className="flex flex-col sm:flex-row gap-3 pt-1">
                      <button
                        type="button"
                        onClick={() => handleOpenFormWithPurchasedVoucher(selectedProg.id)}
                        className="flex-1 min-h-[48px] inline-flex items-center justify-center gap-2 rounded-lg bg-[#0b5d36] px-6 text-sm font-semibold text-white hover:bg-[#094a2b] transition-colors cursor-pointer"
                      >
                        Open Form with Serial &amp; PIN
                        <ArrowRight className="size-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          copyVoucherText(
                            'Serial & PIN',
                            `${purchasedVoucher.programmeTitle}\nSerial Number: ${purchasedVoucher.serialNumber}\nPIN Code: ${purchasedVoucher.pinCode}\nAssigned to: ${purchasedVoucher.buyerName} (${purchasedVoucher.buyerPhone})`
                          )
                        }
                        className="min-h-[48px] inline-flex items-center justify-center gap-2 rounded-lg border border-[#cfd8d2] bg-white px-5 text-sm font-semibold text-[#111815] hover:bg-[#f4f7f5] transition-colors cursor-pointer"
                      >
                        {copiedCode === 'Serial & PIN' ? (
                          <Check className="size-4 text-[#0b5d36]" />
                        ) : (
                          <Copy className="size-4" />
                        )}
                        Copy both
                      </button>
                    </div>
                  </div>
                </section>
              )}

              {/* Unlocked Voucher Banner (for paid entry) */}
              {!isFreeEntry && unlockedVoucher && (
                <section className="rounded-2xl border border-[#8fc0a3] bg-[#eaf4ee] p-5 sm:p-6 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex items-start gap-2.5">
                      <ShieldCheck className="size-5 text-[#0b5d36] shrink-0 mt-0.5" />
                      <div>
                        <p className="text-sm font-bold text-[#0b5d36]">
                          {unlockedVoucher.justPurchased
                            ? 'Payment confirmed — save your Serial Number & PIN'
                            : 'Application form unlocked'}
                        </p>
                        <p className="text-xs text-[#2d4a3a] mt-0.5">
                          Locked to{' '}
                          <strong>{unlockedVoucher.buyerName || 'buyer'}</strong>
                          {unlockedVoucher.buyerPhone ? ` (${unlockedVoucher.buyerPhone})` : ''}.{' '}
                          {unlockedVoucher.justPurchased
                            ? unlockedVoucher.smsSent
                              ? 'Sent by SMS to your phone. Valid for 1 submission.'
                              : unlockedVoucher.emailSent
                                ? `Copy sent to ${unlockedVoucher.buyerEmail}. Valid for 1 submission.`
                                : 'Save these codes in case you finish later. Valid for 1 submission.'
                            : 'Valid for 1 submission on this training programme.'}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setUnlockedVoucher(null);
                        setGateTab('redeem');
                      }}
                      className="text-xs font-semibold text-[#0b5d36] underline hover:opacity-80 cursor-pointer"
                    >
                      Use different code
                    </button>
                  </div>

                  <div className="grid gap-2.5 sm:grid-cols-2">
                    <div className="rounded-xl border border-[#b9d4c4] bg-white px-4 py-2.5 flex items-center justify-between gap-2">
                      <div>
                        <div className="text-[10px] font-bold uppercase tracking-wider text-[#5d6b63]">
                          Serial Number
                        </div>
                        <div className="font-mono text-sm font-bold text-[#111815]">
                          {unlockedVoucher.serialNumber}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          copyVoucherText('Serial Number', unlockedVoucher.serialNumber)
                        }
                        className="p-1.5 rounded-md text-[#0b5d36] hover:bg-[#eaf2ec] cursor-pointer"
                        title="Copy Serial Number"
                      >
                        {copiedCode === 'Serial Number' ? (
                          <Check className="size-4" />
                        ) : (
                          <Copy className="size-4" />
                        )}
                      </button>
                    </div>
                    {unlockedVoucher.justPurchased && (
                      <div className="rounded-xl border border-[#b9d4c4] bg-white px-4 py-2.5 flex items-center justify-between gap-2">
                        <div>
                          <div className="text-[10px] font-bold uppercase tracking-wider text-[#5d6b63]">
                            PIN Code
                          </div>
                          <div className="font-mono text-sm font-bold text-[#111815]">
                            {unlockedVoucher.pinCode}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => copyVoucherText('PIN Code', unlockedVoucher.pinCode)}
                          className="p-1.5 rounded-md text-[#0b5d36] hover:bg-[#eaf2ec] cursor-pointer"
                          title="Copy PIN Code"
                        >
                          {copiedCode === 'PIN Code' ? (
                            <Check className="size-4" />
                          ) : (
                            <Copy className="size-4" />
                          )}
                        </button>
                      </div>
                    )}
                  </div>
                </section>
              )}

              {canViewForm && (
                <>
                  <PublicFormRequiredNotice />

                  <form
                    id="training-application-form"
                    onSubmit={submitApplication}
                    className="space-y-4"
                  >
                    <PublicFormSectionCard number={1} title="Applicant details">
                  <label className="block space-y-1.5 text-[14px]">
                    <span className="font-medium text-[#1a1f1c] flex flex-wrap items-center justify-between gap-2">
                      <span>
                        Full name (as on Ghana Card){' '}
                        <span className="text-[#dc2626] font-bold">*</span>
                      </span>
                      {!isFreeEntry && unlockedVoucher?.buyerName && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[#eaf2ec] border border-[#b9d4c4] px-2.5 py-0.5 text-[11px] font-semibold text-[#0b5d36]">
                          <Lock className="size-3" />
                          Locked to Serial &amp; PIN
                        </span>
                      )}
                    </span>
                    <input
                      required
                      readOnly={!isFreeEntry && Boolean(unlockedVoucher?.buyerName)}
                      value={form.fullName}
                      onChange={(e) => {
                        if (!isFreeEntry && unlockedVoucher?.buyerName) return;
                        setForm({ ...form, fullName: e.target.value });
                      }}
                      className={`${SHEET_INPUT_CLASS} ${
                        !isFreeEntry && unlockedVoucher?.buyerName
                          ? 'bg-[#f4f7f5] text-[#2c3a32] cursor-not-allowed'
                          : ''
                      }`}
                    />
                  </label>

                  <label className="block space-y-1.5 text-[14px]">
                    <span className="font-medium text-[#1a1f1c] flex flex-wrap items-center justify-between gap-2">
                      <span>
                        Phone number <span className="text-[#dc2626] font-bold">*</span>
                      </span>
                      {!isFreeEntry && unlockedVoucher?.buyerPhone && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[#eaf2ec] border border-[#b9d4c4] px-2.5 py-0.5 text-[11px] font-semibold text-[#0b5d36]">
                          <Lock className="size-3" />
                          Locked to Serial &amp; PIN
                        </span>
                      )}
                    </span>
                    <input
                      required
                      readOnly={!isFreeEntry && Boolean(unlockedVoucher?.buyerPhone)}
                      type="tel"
                      value={form.phone}
                      onChange={(e) => {
                        if (!isFreeEntry && unlockedVoucher?.buyerPhone) return;
                        setForm({ ...form, phone: e.target.value });
                      }}
                      placeholder="024 000 0000"
                      className={`${SHEET_INPUT_CLASS} ${
                        !isFreeEntry && unlockedVoucher?.buyerPhone
                          ? 'bg-[#f4f7f5] text-[#2c3a32] cursor-not-allowed'
                          : ''
                      }`}
                    />
                  </label>

                  <label className="block space-y-1.5 text-[14px]">
                    <span className="font-medium text-[#1a1f1c] block">
                      Email address{' '}
                      <span className="text-[#64746b] font-normal text-xs ml-1">(optional)</span>
                    </span>
                    <input
                      type="email"
                      value={form.email}
                      onChange={(e) => setForm({ ...form, email: e.target.value })}
                      placeholder="you@example.com"
                      className={SHEET_INPUT_CLASS}
                    />
                  </label>

                  <label className="block space-y-1.5 text-[14px]">
                    <span className="font-medium text-[#1a1f1c] block">
                      Parent / guardian phone{' '}
                      <span className="text-[#64746b] font-normal text-xs ml-1">(optional)</span>
                    </span>
                    <input
                      type="tel"
                      value={form.guardianPhone}
                      onChange={(e) => setForm({ ...form, guardianPhone: e.target.value })}
                      placeholder="Emergency / sponsor phone"
                      className={SHEET_INPUT_CLASS}
                    />
                  </label>

                  <label className="block space-y-1.5 text-[14px]">
                    <span className="font-medium text-[#1a1f1c] block">
                      Residential address / Town{' '}
                      <span className="text-[#dc2626] font-bold">*</span>
                    </span>
                    <input
                      required
                      value={form.address}
                      onChange={(e) => setForm({ ...form, address: e.target.value })}
                      placeholder="House no., suburb, town/city"
                      className={SHEET_INPUT_CLASS}
                    />
                  </label>

                  <label className="block space-y-1.5 text-[14px]">
                    <span className="font-medium text-[#1a1f1c] block">
                      Last school attended{' '}
                      <span className="text-[#dc2626] font-bold">*</span>
                    </span>
                    <input
                      required
                      value={form.lastSchoolAttended}
                      onChange={(e) => setForm({ ...form, lastSchoolAttended: e.target.value })}
                      placeholder="e.g. Sunyani SHS / JHS"
                      className={SHEET_INPUT_CLASS}
                    />
                  </label>

                  <label className="block space-y-1.5 text-[14px]">
                    <span className="font-medium text-[#1a1f1c] block">
                      Preferred admission document delivery{' '}
                      <span className="text-[#64746b] font-normal text-xs ml-1">(optional)</span>
                    </span>
                    <select
                      value={form.deliveryChoice}
                      onChange={(e) => setForm({ ...form, deliveryChoice: e.target.value })}
                      className={`${SHEET_INPUT_CLASS} cursor-pointer`}
                    >
                      <option value="Pick up in person">Pick up in person at our office</option>
                      <option value="WhatsApp soft copy">Send soft copy via WhatsApp</option>
                      <option value="Email soft copy">Send soft copy via Email</option>
                      <option value="Courier / Post">Courier / dispatch delivery</option>
                    </select>
                  </label>

                  <div className="pt-1">
                    <PassportPhotoUploader
                      value={passportPhotoUrl}
                      onChange={setPassportPhotoUrl}
                      required
                      onError={(msg) => toast(msg, 'error')}
                    />
                  </div>

                  {selectedProg.documentRequirement &&
                    selectedProg.documentRequirement !== 'none' && (
                      <div className="rounded-lg border border-[#cfd8d2] bg-[#f8faf9] p-4 space-y-2">
                        <p className="text-[14px] font-medium text-[#1a1f1c]">
                          Supporting document (ID / certificate){' '}
                          {selectedProg.documentRequirement === 'required' ? (
                            <span className="text-[#dc2626] font-bold">*</span>
                          ) : (
                            <span className="text-[#64746b] font-normal text-xs ml-1">
                              (optional)
                            </span>
                          )}
                        </p>
                        <div className="flex flex-wrap items-center gap-3 pt-1">
                          <input
                            type="file"
                            required={
                              selectedProg.documentRequirement === 'required' && !documentFileName
                            }
                            onChange={(e) => {
                              const f = e.target.files?.[0];
                              setDocumentFileName(f ? f.name : '');
                            }}
                            className="text-xs text-[#5d6b63] file:mr-3 file:rounded-md file:border file:border-[#cfd8d2] file:bg-white file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-[#111815] cursor-pointer"
                          />
                          {documentFileName && (
                            <span className="inline-flex items-center gap-1 text-xs font-medium text-[#0b5d36]">
                              <FileText className="size-3.5" />
                              {documentFileName}
                            </span>
                          )}
                        </div>
                      </div>
                    )}
                </PublicFormSectionCard>

                {appSections.length > 0 && (
                  <SectionedQuestionsRenderer
                    sections={appSections}
                    answers={answers}
                    startIndex={2}
                    onChange={(qid, val) => setAnswers((prev) => ({ ...prev, [qid]: val }))}
                  />
                )}

                <div className="rounded-2xl border border-[#dce4df] bg-white p-5 sm:p-6 shadow-[0_1px_3px_rgba(11,93,54,0.05)] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                  <p className="text-xs text-[#5d6b63] leading-relaxed">
                    {isFreeEntry
                      ? 'Submitting now applies your free application entry and issues your tracking code immediately.'
                      : `Submitting redeems Serial Number ${unlockedVoucher?.serialNumber || ''} and marks your form fee as verified.`}
                  </p>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="inline-flex min-h-[46px] shrink-0 items-center justify-center gap-2 rounded-lg bg-[#0b5d36] px-7 text-sm font-semibold text-white hover:bg-[#094a2b] disabled:opacity-50 transition-colors cursor-pointer"
                  >
                    {submitting ? 'Submitting form…' : 'Submit application form'}
                    <ArrowRight className="size-4" />
                  </button>
                </div>
              </form>
                </>
              )}
            </>
          )}
        </PublicFormSheetLayout>
        {portalModal}
      </>
    );
  }

  return (
    <PublicLayout>
      <section className="relative isolate overflow-hidden bg-hero-surface text-hero-foreground">
        <img
          src={WORKSPACE_IMAGE}
          alt="Hands-on print production work at G'GAP"
          referrerPolicy="no-referrer"
          className="absolute inset-0 -z-20 size-full object-cover"
        />
        <div className="public-hero-overlay absolute inset-0 -z-10" />
        <div className="mx-auto max-w-7xl px-6 py-16 sm:px-8 lg:px-12">
          <GraduationCap className="size-9 text-accent" />
          <h1 className="mt-5 text-4xl font-semibold sm:text-5xl">Apprenticeship</h1>
          <p className="mt-4 max-w-lg text-base leading-7 text-hero-muted">
            Learn a trade. Build your skills. Begin your next chapter with G’GAP.
          </p>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-6 py-12 sm:px-8 lg:px-12">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-5">
              <div>
                <h2 className="text-2xl font-semibold">Available programmes</h2>
                <p className="text-sm text-muted-foreground mt-1">
                  Open any published programme to read the full requirements and apply online.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => openBuyPinPage()}
                  className="inline-flex min-h-[40px] items-center gap-2 rounded-md bg-[#0b5d36] px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-[#094a2b] transition-colors cursor-pointer"
                >
                  <CreditCard className="size-4" />
                  Buy Serial &amp; PIN
                </button>
                <button
                  type="button"
                  onClick={() => setPortalOpen(true)}
                  className="inline-flex min-h-[40px] items-center gap-2 rounded-md border border-input bg-background px-4 py-2 text-sm font-medium shadow-sm hover:bg-secondary cursor-pointer"
                >
                  <KeyRound className="size-4" />
                  Already bought a code?
                  <ArrowRight className="size-4" />
                </button>
              </div>
            </div>

            {programmes.length === 0 ? (
              <div className="my-10 rounded-lg border border-dashed border-border bg-card p-10 text-center space-y-2">
                <GraduationCap className="mx-auto size-8 text-muted-foreground/60" />
                <p className="text-base font-medium text-foreground">
                  No open apprenticeship programmes right now
                </p>
                <p className="text-sm text-muted-foreground">
                  Check back soon for our next training intake.
                </p>
              </div>
            ) : (
              <div className="mt-7 grid gap-6 md:grid-cols-2">
                {programmes.map((prog) => {
                  const biz = businesses.find((b) => b.id === prog.businessId);
                  const currency = biz?.currency || 'GHS';
                  const freeLeft = getFreeLeft(prog);
                  const descLines = stripHtmlToLines(prog.description || '').slice(0, 3);
                  const reqLines = stripHtmlToLines(prog.requirements || '').slice(0, 3);

                  return (
                    <article
                      key={prog.id}
                      className="rounded-xl border border-border bg-card p-6 flex flex-col justify-between gap-5"
                    >
                      <div className="space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <div className="flex flex-wrap items-center gap-2">
                            {biz && (
                              <span className="inline-flex items-center gap-1 rounded-sm border border-border bg-secondary/40 px-2 py-0.5 font-semibold text-foreground">
                                <Building2 className="size-3 text-primary" />
                                {biz.name}
                              </span>
                            )}
                            {prog.department && prog.department !== 'None' && (
                              <span className="text-muted-foreground font-medium">
                                {prog.department}
                              </span>
                            )}
                          </div>
                          <span className="inline-flex items-center rounded-sm bg-emerald-600/15 px-2 py-0.5 font-semibold text-emerald-700">
                            Published
                          </span>
                        </div>

                        <h3 className="text-xl font-semibold text-foreground">{prog.title}</h3>

                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                          {prog.durationLabel && (
                            <span className="inline-flex items-center gap-1">
                              <Clock className="size-3.5" /> {prog.durationLabel}
                            </span>
                          )}
                          {prog.startDate && (
                            <span className="inline-flex items-center gap-1 tabular-nums">
                              <Calendar className="size-3.5" /> Starts {formatDate(prog.startDate)}
                            </span>
                          )}
                          {prog.expiry_date && (
                            <span className="inline-flex items-center gap-1 tabular-nums">
                              <Calendar className="size-3.5 text-primary" /> Closes {formatDate(prog.expiry_date)}
                            </span>
                          )}
                          {prog.tuitionFee && prog.tuitionFee > 0 ? (
                            <span className="tabular-nums">
                              Tuition: <strong className="text-foreground">{formatMoney(prog.tuitionFee, currency)}</strong>
                            </span>
                          ) : null}
                        </div>

                        {descLines.length > 0 && (
                          <div className="text-sm leading-6 text-muted-foreground space-y-1">
                            {descLines.map((line, i) => (
                              <p key={i} className="line-clamp-2">
                                {line}
                              </p>
                            ))}
                          </div>
                        )}

                        {reqLines.length > 0 && (
                          <div className="pt-2">
                            <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                              Entry requirements &amp; items
                            </h4>
                            <div className="mt-1.5 text-sm leading-6 text-muted-foreground space-y-0.5">
                              {reqLines.map((line, i) => (
                                <p key={i} className="line-clamp-1">
                                  {line}
                                </p>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-4 border-t border-border pt-5">
                        <div>
                          <p className="text-xs text-muted-foreground">Application form</p>
                          <p className="mt-0.5 text-xl font-semibold text-primary tabular-nums">
                            {freeLeft > 0 ? 'Free' : formatMoney(prog.formPrice, currency)}
                          </p>
                          <p className="text-xs text-muted-foreground tabular-nums">
                            {prog.freeSlots > 0
                              ? `${freeLeft} of ${prog.freeSlots} free form${prog.freeSlots === 1 ? '' : 's'} left, then ${formatMoney(prog.formPrice, currency)}`
                              : `Standard form fee ${formatMoney(prog.formPrice, currency)}`}
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          {Number(prog.formPrice || 0) > 0 && (
                            <button
                              type="button"
                              onClick={() => openBuyPinPage(prog.id)}
                              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-md border border-[#0b5d36] bg-[#eaf4ee] px-3.5 text-sm font-semibold text-[#0b5d36] hover:bg-[#dcebe2] transition-colors cursor-pointer"
                            >
                              <CreditCard className="size-4" />
                              Buy Serial &amp; PIN
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => openProgrammePost(prog.id)}
                            className="inline-flex min-h-[44px] items-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90 cursor-pointer"
                          >
                            View post &amp; apply
                            <ArrowRight className="size-4" />
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}

        {portalModal}
      </section>
    </PublicLayout>
  );
}

export function AdvertisementPage() {
  const { navigate } = useApp();
  return (
    <PublicLayout>
      <PageBanner
        eyebrow="Advertisement"
        title="Discover what we do."
        description="A closer look at the businesses and services across the group."
      />
      <div className="mx-auto max-w-7xl px-6 py-14 sm:px-8 lg:px-12 space-y-10">
        <img
          src={WORKSPACE_IMAGE}
          alt="Printing production and design work in Ghana"
          referrerPolicy="no-referrer"
          className="aspect-[16/7] w-full object-cover bg-secondary"
        />
        <div className="grid gap-6 md:grid-cols-3">
          <div className="rounded-lg border border-border bg-card p-6">
            <h2 className="text-lg font-semibold">Large-Format Flexy Banners</h2>
            <p className="mt-2 text-sm text-muted-foreground">
              Crisp outdoor banners for churches, funerals, graduations, and businesses. Contact our desk for a custom quotation.
            </p>
          </div>
          <div className="rounded-lg border border-border bg-card p-6">
            <h2 className="text-lg font-semibold">SAV Stickers &amp; Branding</h2>
            <p className="mt-2 text-sm text-muted-foreground">
              Self-adhesive vinyl decals, shopfronts, and product labels. Reach out to our team for standard and designer rates.
            </p>
          </div>
          <div className="rounded-lg border border-border bg-card p-6">
            <h2 className="text-lg font-semibold">Flyers, Programmes &amp; Cards</h2>
            <p className="mt-2 text-sm text-muted-foreground">
              Full-colour flyers, event brochures, invitations, and fast mobile money settlement across Central Region.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => navigate('/contact')}
          className="inline-flex items-center gap-2 font-semibold text-primary hover:underline cursor-pointer"
        >
          Get in touch
          <ArrowUpRight className="size-4" />
        </button>
      </div>
    </PublicLayout>
  );
}

export function LocationPage() {
  const { publicSite, navigate } = useApp();
  const branches = publicSite?.branches || [];
  return (
    <PublicLayout>
      <PageBanner
        eyebrow="Location"
        title="Find us in Ghana."
        description="Our group and branch locations, together in one place."
      />
      <div className="mx-auto max-w-7xl px-6 py-14 sm:px-8 lg:px-12 space-y-8">
        <div className="grid gap-6 md:grid-cols-2">
          {branches.map((br) => (
            <div key={br.id} className="rounded-lg border border-border bg-card p-6 space-y-2">
              <p className="text-xs font-medium text-primary">{br.code}</p>
              <h2 className="text-xl font-semibold">{br.name}</h2>
              <p className="text-sm text-muted-foreground">{br.address}</p>
              <p className="text-sm font-mono text-foreground">Ghana Post GPS: {br.ghanaPostGps || 'CF-1003-1003'}</p>
              <p className="text-sm text-muted-foreground">Phone: {br.phone || '0556804408'}</p>
            </div>
          ))}
        </div>
        <button
          type="button"
          onClick={() => navigate('/contact')}
          className="inline-flex items-center gap-2 font-semibold text-primary hover:underline cursor-pointer"
        >
          Contact our team
          <ArrowUpRight className="size-4" />
        </button>
      </div>
    </PublicLayout>
  );
}

export function SetupHelpPage() {
  const { navigate } = useApp();
  return (
    <PublicLayout>
      <PageBanner
        eyebrow="Help"
        title="Signing in & account setup"
        description="Guidance for staff, managers, and administrators using G'GAP Multi-System."
      />
      <div className="mx-auto max-w-3xl px-6 py-14 sm:px-8 space-y-6">
        <div className="rounded-lg border border-border bg-card p-6 space-y-3 text-sm leading-6">
          <h2 className="text-lg font-semibold">How staff sign in</h2>
          <p className="text-muted-foreground">
            Use the email address and password assigned by your manager or created during onboarding. If you forget your password, click “Forgot password?” on the sign-in screen to reset via SMS verification code.
          </p>
          <button
            type="button"
            onClick={() => navigate('/auth')}
            className="inline-flex min-h-[40px] items-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground cursor-pointer"
          >
            Go to sign in
          </button>
        </div>
      </div>
    </PublicLayout>
  );
}

export function PublicPayPage({ invoiceId }: { invoiceId: string }) {
  const { user, navigate, toast } = useApp();
  const [data, setData] = useState<{
    invoice: Invoice;
    business: Business;
    paystackReady?: boolean;
    acceptPaymentLinks?: boolean;
  } | null>(null);
  const [err, setErr] = useState('');
  const [payAmount, setPayAmount] = useState('');
  const [payerEmail, setPayerEmail] = useState('');
  const [payingPaystack, setPayingPaystack] = useState(false);
  const [verifyingPaystack, setVerifyingPaystack] = useState(false);
  const [paystackCheckoutUrl, setPaystackCheckoutUrl] = useState('');

  const searchParams =
    typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : new URLSearchParams();
  const fromQrToken = searchParams.get('qrToken') || '';

  useEffect(() => {
    api
      .getPublicInvoice(invoiceId)
      .then((res) => {
        setData(res);
        setPayAmount(String(Math.max(0, res.invoice.total - res.invoice.paidAmount)));
      })
      .catch((e) => setErr((e as Error).message));
  }, [invoiceId]);

  useEffect(() => {
    if (typeof window === 'undefined' || !data?.invoice?.id) return;
    const params = new URLSearchParams(window.location.search);
    const ref = params.get('reference') || params.get('trxref');
    if (ref) {
      setVerifyingPaystack(true);
      api
        .verifyPublicPaystack(data.invoice.id, ref)
        .then((res) => {
          toast(`Paystack payment ${res.payment.receiptNumber} confirmed! Invoice marked Paid.`);
          const qrSuffix = fromQrToken ? `&qrToken=${encodeURIComponent(fromQrToken)}` : '';
          navigate(`/receipt/${res.payment.id}?confirmed=1${qrSuffix}`);
        })
        .catch((error) => toast((error as Error).message, 'error'))
        .finally(() => setVerifyingPaystack(false));
    }
  }, [data?.invoice?.id, fromQrToken]);

  async function startPaystackCheckout(e?: React.FormEvent) {
    if (e) e.preventDefault();
    if (!data) return;
    setPayingPaystack(true);
    setPaystackCheckoutUrl('');
    try {
      const qrSuffix = fromQrToken ? `&qrToken=${encodeURIComponent(fromQrToken)}` : '';
      const init = await api.initPublicPaystack(data.invoice.id, {
        amount: Number(payAmount || balance),
        email: payerEmail.trim() || undefined,
        callbackUrl: `${window.location.origin}/pay/${data.invoice.id}?verify=1${qrSuffix}`,
      });
      if (!init.authorizationUrl || !/^https:\/\//i.test(init.authorizationUrl)) {
        throw new Error('Invalid Paystack checkout URL returned.');
      }
      setPaystackCheckoutUrl(init.authorizationUrl);
      const inIframe = window.self !== window.top;
      if (inIframe) {
        try {
          window.top!.location.href = init.authorizationUrl;
        } catch {
          // Cross-origin iframe blocks top navigation; user can click the direct link shown below.
        }
        setPayingPaystack(false);
      } else {
        window.location.assign(init.authorizationUrl);
      }
    } catch (error) {
      toast((error as Error).message, 'error');
      setPayingPaystack(false);
    }
  }

  function handleBackToPaymentPage() {
    if (user) {
      navigate('/sales/payments');
      return;
    }
    if (fromQrToken) {
      navigate(`/qr-pay/${fromQrToken}`);
      return;
    }
    if (typeof window !== 'undefined' && window.history.length > 1) {
      window.history.back();
      return;
    }
    navigate('/');
  }

  const balance = data ? Math.max(0, data.invoice.total - data.invoice.paidAmount) : 0;
  const baseInput = Math.min(balance, Math.max(0, Number(payAmount || 0)));
  const pct = Math.max(0, Number(data?.business?.paymentSettings?.serviceChargePercent || 0));
  const fixed = Math.max(0, Number(data?.business?.paymentSettings?.serviceChargeFixed || 0));
  const serviceCharge = baseInput > 0 ? Math.round(((baseInput * pct) / 100 + fixed) * 100) / 100 : 0;
  const totalPayable = Math.round((baseInput + serviceCharge) * 100) / 100;
  const ps = data?.business?.paymentSettings;
  const linksAccepted = data?.acceptPaymentLinks !== false && ps?.acceptPaymentLinks !== false;

  return (
    <PublicLayout>
      <div className="mx-auto max-w-2xl px-6 py-10 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={handleBackToPaymentPage}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-border bg-card px-3.5 text-xs font-medium text-foreground hover:bg-secondary cursor-pointer"
          >
            <ArrowLeft className="size-3.5" />
            Back to Payment Page
          </button>
          <button
            type="button"
            onClick={() => navigate('/')}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-border bg-card px-3.5 text-xs font-medium text-foreground hover:bg-secondary cursor-pointer"
          >
            <Home className="size-3.5" />
            Back to Home Page
          </button>
        </div>

        {err ? (
          <div className="rounded-lg border border-border bg-card p-6 text-center space-y-3">
            <p className="text-sm text-destructive">{err}</p>
            <button type="button" onClick={() => navigate('/')} className="text-sm text-primary underline cursor-pointer">
              Back to Home Page
            </button>
          </div>
        ) : !data || verifyingPaystack ? (
          <div className="rounded-lg border border-border bg-card p-6 text-center text-sm text-muted-foreground">
            {verifyingPaystack ? 'Verifying Paystack payment...' : 'Loading invoice...'}
          </div>
        ) : (
          <div className="rounded-xl border border-border bg-card p-6 space-y-6">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-border pb-4">
              <div className="flex items-start gap-3.5">
                {data.business.logoUrl && (
                  <img
                    src={data.business.logoUrl}
                    alt={`${data.business.name} logo`}
                    className="size-14 shrink-0 rounded-lg border border-border bg-white p-1 object-contain"
                  />
                )}
                <div>
                  <p className="text-xs uppercase tracking-wider text-muted-foreground">{data.business.name}</p>
                  <h1 className="text-2xl font-semibold">{data.invoice.invoiceNumber}</h1>
                  <p className="text-sm text-muted-foreground">Billed to {data.invoice.customerName}</p>
                </div>
              </div>
              <div className="text-right">
                <p className="text-xs text-muted-foreground">Balance due</p>
                <p className="text-2xl font-bold tabular-nums text-primary">
                  {formatMoney(balance, data.business.currency)}
                </p>
              </div>
            </div>

            <div className="space-y-2 text-sm">
              {data.invoice.lines.map((l, idx) => (
                <div key={idx} className="flex justify-between border-b border-border/60 pb-2">
                  <span>
                    {l.description} × {l.quantity}
                  </span>
                  <span className="tabular-nums font-medium">{formatMoney(l.total, data.business.currency)}</span>
                </div>
              ))}
            </div>

            {balance <= 0 ? (
              <div className="space-y-3 rounded-lg border border-emerald-600/30 bg-emerald-500/10 p-4">
                <div className="flex items-center gap-2 text-sm font-semibold text-emerald-900 dark:text-emerald-200">
                  <CheckCircle2 className="size-4 text-emerald-600" />
                  This invoice is PAID IN FULL.
                </div>
                <div className="flex flex-wrap gap-3">
                  <button
                    type="button"
                    onClick={() => navigate(`/pay/${data.invoice.id}/receipt`)}
                    className="min-h-[42px] rounded-md bg-primary px-5 text-sm font-medium text-primary-foreground cursor-pointer"
                  >
                    View &amp; Download Official Receipt
                  </button>
                  {data.invoice.reviewToken && (
                    <button
                      type="button"
                      onClick={() => navigate(`/review/${data.invoice.reviewToken}`)}
                      className="min-h-[42px] rounded-md border border-border bg-background px-4 text-sm font-medium cursor-pointer"
                    >
                      Rate our service
                    </button>
                  )}
                </div>
              </div>
            ) : !linksAccepted ? (
              <div className="rounded-lg border border-border bg-muted/40 p-4 text-sm text-muted-foreground">
                Online payments through links are currently paused for {data.business.name}. Please pay at the cash
                desk or call {data.business.phone}.
              </div>
            ) : (
              <form onSubmit={startPaystackCheckout} className="space-y-4 border-t border-border pt-4 text-sm">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="font-semibold flex items-center gap-2">
                      <CreditCard className="size-4 text-primary" />
                      Paystack Online Checkout
                    </h2>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      Online checkout is processed exclusively via Paystack (MoMo Prompt, Visa &amp; Mastercard). Your invoice updates to Paid automatically upon confirmation.
                    </p>
                  </div>
                </div>

                <label className="block space-y-1">
                  <span className="font-medium">Amount to pay ({data.business.currency})</span>
                  <input
                    required
                    type="number"
                    step="0.01"
                    min="0.01"
                    max={balance}
                    value={payAmount}
                    onChange={(e) => setPayAmount(e.target.value)}
                    className="h-11 w-full rounded-md border border-input bg-background px-3 tabular-nums"
                  />
                </label>

                {serviceCharge > 0 && (
                  <div className="rounded-lg border border-border bg-muted/40 p-3 text-xs space-y-1">
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Invoice amount</span>
                      <span className="tabular-nums">{formatMoney(baseInput, data.business.currency)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">
                        Service charge ({pct > 0 ? `${pct}%` : ''}
                        {pct > 0 && fixed > 0 ? ' + ' : ''}
                        {fixed > 0 ? formatMoney(fixed, data.business.currency) : ''})
                      </span>
                      <span className="tabular-nums">{formatMoney(serviceCharge, data.business.currency)}</span>
                    </div>
                    <div className="flex justify-between border-t border-border pt-1 font-semibold text-sm">
                      <span>Total to pay</span>
                      <span className="text-primary tabular-nums">{formatMoney(totalPayable, data.business.currency)}</span>
                    </div>
                  </div>
                )}

                {data.paystackReady ? (
                  <div className="rounded-lg border border-primary/25 bg-primary/5 p-4 space-y-3">
                    <label className="block space-y-1">
                      <span className="text-xs font-medium text-foreground">Receipt email (optional)</span>
                      <input
                        type="email"
                        value={payerEmail}
                        onChange={(e) => setPayerEmail(e.target.value)}
                        placeholder="customer@email.com"
                        className="h-11 w-full rounded-md border border-input bg-background px-3 text-sm"
                      />
                    </label>
                    <button
                      type="submit"
                      disabled={payingPaystack || baseInput <= 0}
                      className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-md bg-primary px-5 text-sm font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-50 cursor-pointer"
                    >
                      <CreditCard className="size-4" />
                      {payingPaystack
                        ? 'Connecting to Paystack...'
                        : `Pay ${formatMoney(totalPayable, data.business.currency)} with Paystack`}
                    </button>
                    {paystackCheckoutUrl && (
                      <div className="rounded-md border border-emerald-500/30 bg-emerald-500/10 p-3 text-center space-y-2">
                        <p className="text-xs text-emerald-900 dark:text-emerald-200">
                          Checkout link ready. If Paystack did not open automatically, click below:
                        </p>
                        <a
                          href={paystackCheckoutUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-md bg-emerald-600 px-4 text-xs font-semibold text-white hover:bg-emerald-700"
                        >
                          Open Paystack Checkout &rarr;
                        </a>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-4 text-xs text-amber-900 dark:text-amber-200 space-y-2">
                    <p className="font-semibold">Paystack is not activated yet for {data.business.name}.</p>
                    <p>
                      The CEO / Administrator can enable Paystack by adding a live secret key under{' '}
                      <strong>Businesses → Payment settings</strong>. Online and QR checkout payments are processed exclusively through Paystack.
                    </p>
                  </div>
                )}
              </form>
            )}
          </div>
        )}
      </div>
    </PublicLayout>
  );
}
