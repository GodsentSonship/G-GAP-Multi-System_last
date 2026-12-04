import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Briefcase,
  Building2,
  CheckCircle2,
  CreditCard,
  GraduationCap,
  Home,
  KeyRound,
  Landmark,
  Mail,
  MapPin,
  Menu,
  MessageCircle,
  Phone,
  Smartphone,
  Users,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { api } from '../lib/api';
import { INDUSTRY_LABELS, formatMoney, whatsappUrl } from '../lib/format';
import type { ApprenticeshipApplication, Invoice, Business } from '../types/ggap';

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

export function PublicLayout({ children }: { children: React.ReactNode }) {
  const { path, navigate, publicSite, user } = useApp();
  const [menuOpen, setMenuOpen] = useState(false);
  const settings = publicSite?.settings;
  const groupName = settings?.groupName || "G'GAP Multi-System";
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
            <span className="flex size-10 sm:size-11 shrink-0 items-center justify-center border border-primary text-lg font-bold text-primary">
              G
            </span>
            <span className="truncate text-sm font-bold leading-snug text-primary sm:text-base">
              {groupName}
            </span>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => navigate(user ? '/hub' : '/auth')}
              className="inline-flex min-h-[40px] items-center justify-center gap-1.5 whitespace-nowrap rounded-md bg-primary px-3.5 py-2 text-xs font-medium text-primary-foreground shadow-sm transition-colors hover:bg-primary/90 cursor-pointer shrink-0"
            >
              {user ? 'Open Hub' : 'Sign in'}
              <ArrowUpRight className="size-3.5" aria-hidden="true" />
            </button>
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
            <button type="button" onClick={() => navigate('/auth')} className="hover:text-primary cursor-pointer py-1">
              Staff Portal
            </button>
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
                <h2 className="mt-2 text-3xl font-semibold">Discover our businesses &amp; price lists</h2>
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
                      onClick={() => navigate(`/prices/${biz.id}`)}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md border border-primary/30 bg-primary/5 px-3.5 font-medium text-primary hover:bg-primary/10 cursor-pointer"
                    >
                      Price list &amp; request invoice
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
                    onClick={() => navigate(`/prices/${biz.id}`)}
                    className="inline-flex min-h-[40px] items-center gap-1.5 text-sm font-medium text-primary hover:underline cursor-pointer"
                  >
                    View price list &amp; request invoice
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

export function VacanciesPage() {
  const { publicSite, toast, navigate } = useApp();
  const vacancies = publicSite?.vacancies || [];
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [form, setForm] = useState({ fullName: '', phone: '', email: '', qualifications: '', coverNote: '' });
  const [submitting, setSubmitting] = useState(false);

  async function handleApply(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedId) return;
    setSubmitting(true);
    try {
      await api.applyVacancy(selectedId, form);
      toast('Application submitted! Our HR desk will review your details.');
      setSelectedId(null);
      setForm({ fullName: '', phone: '', email: '', qualifications: '', coverNote: '' });
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <PublicLayout>
      <PageBanner
        eyebrow="Careers"
        title="Job vacancies"
        description="Find your next opportunity with one of our businesses."
      />
      <div className="mx-auto max-w-7xl px-6 py-14 sm:px-8 lg:px-12">
        <div className="flex items-baseline justify-between gap-4 border-b border-border pb-5">
          <h2 className="text-2xl font-semibold">Open positions</h2>
          <span className="text-sm text-muted-foreground tabular-nums">{vacancies.length} open</span>
        </div>

        <div className="divide-y divide-border">
          {vacancies.map((v) => (
            <div key={v.id} className="py-7 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="space-y-1.5">
                <p className="text-xs font-medium text-muted-foreground">
                  {v.department} · {v.employmentType} · {v.location}
                </p>
                <h3 className="text-xl font-semibold">{v.title}</h3>
                <p className="max-w-2xl text-sm text-muted-foreground">{v.summary}</p>
                <p className="text-xs text-muted-foreground">
                  Requirements: {v.requirements} · Closes {v.closingDate}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedId(v.id)}
                className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-md bg-primary px-5 text-sm font-medium text-primary-foreground hover:bg-primary/90 cursor-pointer"
              >
                Apply now
                <ArrowRight className="size-4" />
              </button>
            </div>
          ))}
        </div>

        {selectedId && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
            <div className="w-full max-w-lg rounded-xl border border-border bg-card p-6 shadow-xl">
              <div className="flex items-center justify-between border-b border-border pb-3">
                <h3 className="text-lg font-semibold">Apply for position</h3>
                <button
                  type="button"
                  onClick={() => setSelectedId(null)}
                  className="p-2 text-muted-foreground hover:text-foreground cursor-pointer"
                >
                  <X className="size-4" />
                </button>
              </div>
              <form onSubmit={handleApply} className="mt-4 space-y-3">
                <label className="block space-y-1 text-sm">
                  <span className="font-medium">Full name</span>
                  <input
                    required
                    value={form.fullName}
                    onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                    className="h-10 w-full rounded-md border border-input bg-background px-3"
                  />
                </label>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="block space-y-1 text-sm">
                    <span className="font-medium">Phone</span>
                    <input
                      required
                      value={form.phone}
                      onChange={(e) => setForm({ ...form, phone: e.target.value })}
                      className="h-10 w-full rounded-md border border-input bg-background px-3"
                    />
                  </label>
                  <label className="block space-y-1 text-sm">
                    <span className="font-medium">Email</span>
                    <input
                      type="email"
                      value={form.email}
                      onChange={(e) => setForm({ ...form, email: e.target.value })}
                      className="h-10 w-full rounded-md border border-input bg-background px-3"
                    />
                  </label>
                </div>
                <label className="block space-y-1 text-sm">
                  <span className="font-medium">Qualifications</span>
                  <input
                    value={form.qualifications}
                    onChange={(e) => setForm({ ...form, qualifications: e.target.value })}
                    placeholder="e.g. WASSCE / HND Graphic Design"
                    className="h-10 w-full rounded-md border border-input bg-background px-3"
                  />
                </label>
                <label className="block space-y-1 text-sm">
                  <span className="font-medium">Short note</span>
                  <textarea
                    rows={3}
                    value={form.coverNote}
                    onChange={(e) => setForm({ ...form, coverNote: e.target.value })}
                    className="w-full rounded-md border border-input bg-background p-3"
                  />
                </label>
                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setSelectedId(null)}
                    className="min-h-[40px] rounded-md border border-border px-4 text-sm cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="min-h-[40px] rounded-md bg-primary px-5 text-sm font-medium text-primary-foreground hover:bg-primary/90 cursor-pointer"
                  >
                    {submitting ? 'Submitting...' : 'Submit application'}
                  </button>
                </div>
              </form>
            </div>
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
  const programmes = publicSite?.apprenticeshipProgrammes || [];
  const [applyProgId, setApplyProgId] = useState<string | null>(null);
  const [portalOpen, setPortalOpen] = useState(false);
  const [lookupCode, setLookupCode] = useState('');
  const [lookupResult, setLookupResult] = useState<ApprenticeshipApplication | null>(null);
  const [issuedCode, setIssuedCode] = useState<string | null>(null);
  const [form, setForm] = useState({
    fullName: '',
    phone: '',
    email: '',
    guardianPhone: '',
    address: '',
  });

  async function submitApplication(e: React.FormEvent) {
    e.preventDefault();
    if (!applyProgId) return;
    try {
      const created = await api.applyApprenticeship(applyProgId, form);
      setIssuedCode(created.accessCode);
      setForm({ fullName: '', phone: '', email: '', guardianPhone: '', address: '' });
      await refreshPublic();
      toast('Apprenticeship application submitted!');
    } catch (err) {
      toast((err as Error).message, 'error');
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
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h2 className="text-2xl font-semibold">Available programmes</h2>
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

        <div className="mt-7 grid gap-6 md:grid-cols-2">
          {programmes.map((prog) => (
            <article key={prog.id} className="rounded-md border border-border bg-card p-6">
              <h3 className="text-xl font-semibold">{prog.title}</h3>
              <p className="mt-3 text-sm leading-6 text-muted-foreground">{prog.description}</p>
              <h4 className="mt-6 text-sm font-semibold">Entry requirements</h4>
              <p className="mt-2 whitespace-pre-line text-sm leading-6 text-muted-foreground">
                {prog.requirements}
              </p>
              <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-border pt-5">
                <div>
                  <p className="text-xs text-muted-foreground">Application form</p>
                  <p className="mt-1 text-xl font-semibold text-primary">
                    {prog.freeSlots > 0 ? 'Free' : formatMoney(prog.formPrice)}
                  </p>
                  <p className="text-xs text-muted-foreground tabular-nums">
                    {prog.freeSlots} free form{prog.freeSlots === 1 ? '' : 's'} left, then GHS{' '}
                    {prog.formPrice.toFixed(2)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setIssuedCode(null);
                    setApplyProgId(prog.id);
                  }}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90 cursor-pointer"
                >
                  {prog.freeSlots > 0 ? 'Get free application form' : 'Apply now'}
                  <ArrowRight className="size-4" />
                </button>
              </div>
            </article>
          ))}
        </div>

        {applyProgId && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
            <div className="w-full max-w-lg rounded-xl border border-border bg-card p-6 shadow-xl">
              <div className="flex items-center justify-between border-b border-border pb-3">
                <h3 className="text-lg font-semibold">Apprenticeship Application Form</h3>
                <button
                  type="button"
                  onClick={() => setApplyProgId(null)}
                  className="p-2 text-muted-foreground hover:text-foreground cursor-pointer"
                >
                  <X className="size-4" />
                </button>
              </div>

              {issuedCode ? (
                <div className="mt-5 space-y-4 text-center">
                  <CheckCircle2 className="mx-auto size-10 text-primary" />
                  <h4 className="text-lg font-semibold">Form submitted successfully</h4>
                  <p className="text-sm text-muted-foreground">
                    Save your portal tracking code below to check your admission status anytime:
                  </p>
                  <div className="rounded-lg border border-primary/30 bg-primary/5 py-3 font-mono text-xl font-bold text-primary">
                    {issuedCode}
                  </div>
                  <div className="flex flex-wrap justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => navigate(`/apprenticeship/application/${issuedCode}`)}
                      className="min-h-[44px] rounded-md border border-border px-4 text-sm font-medium cursor-pointer"
                    >
                      View &amp; print form
                    </button>
                    <button
                      type="button"
                      onClick={() => setApplyProgId(null)}
                      className="min-h-[44px] rounded-md bg-primary px-5 text-sm font-medium text-primary-foreground cursor-pointer"
                    >
                      Done
                    </button>
                  </div>
                </div>
              ) : (
                <form onSubmit={submitApplication} className="mt-4 space-y-3">
                  <label className="block space-y-1 text-sm">
                    <span className="font-medium">Applicant full name</span>
                    <input
                      required
                      value={form.fullName}
                      onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                      className="h-10 w-full rounded-md border border-input bg-background px-3"
                    />
                  </label>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="block space-y-1 text-sm">
                      <span className="font-medium">Phone number</span>
                      <input
                        required
                        value={form.phone}
                        onChange={(e) => setForm({ ...form, phone: e.target.value })}
                        className="h-10 w-full rounded-md border border-input bg-background px-3"
                      />
                    </label>
                    <label className="block space-y-1 text-sm">
                      <span className="font-medium">Guardian phone</span>
                      <input
                        value={form.guardianPhone}
                        onChange={(e) => setForm({ ...form, guardianPhone: e.target.value })}
                        className="h-10 w-full rounded-md border border-input bg-background px-3"
                      />
                    </label>
                  </div>
                  <label className="block space-y-1 text-sm">
                    <span className="font-medium">Residential address / Town</span>
                    <input
                      value={form.address}
                      onChange={(e) => setForm({ ...form, address: e.target.value })}
                      className="h-10 w-full rounded-md border border-input bg-background px-3"
                    />
                  </label>
                  <div className="flex justify-end gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => setApplyProgId(null)}
                      className="min-h-[40px] rounded-md border border-border px-4 text-sm cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="min-h-[40px] rounded-md bg-primary px-5 text-sm font-medium text-primary-foreground cursor-pointer"
                    >
                      Submit form
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        )}

        {portalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
            <div className="w-full max-w-md rounded-xl border border-border bg-card p-6 shadow-xl">
              <div className="flex items-center justify-between border-b border-border pb-3">
                <h3 className="text-lg font-semibold">Apprenticeship Code Portal</h3>
                <button
                  type="button"
                  onClick={() => setPortalOpen(false)}
                  className="p-2 text-muted-foreground hover:text-foreground cursor-pointer"
                >
                  <X className="size-4" />
                </button>
              </div>
              <form onSubmit={handleLookup} className="mt-4 space-y-3">
                <label className="block space-y-1 text-sm">
                  <span className="font-medium">Enter your access code</span>
                  <input
                    required
                    value={lookupCode}
                    onChange={(e) => setLookupCode(e.target.value)}
                    placeholder="e.g. GGAP-123456"
                    className="h-10 w-full rounded-md border border-input bg-background px-3 font-mono"
                  />
                </label>
                <button
                  type="submit"
                  className="w-full min-h-[40px] rounded-md bg-primary text-sm font-medium text-primary-foreground cursor-pointer"
                >
                  Check application status
                </button>
              </form>
              {lookupResult && (
                <div className="mt-4 rounded-lg border border-border bg-secondary/40 p-4 text-sm space-y-2">
                  <div className="font-semibold">{lookupResult.fullName}</div>
                  <div className="text-muted-foreground">{lookupResult.programmeTitle}</div>
                  <div className="text-primary font-medium capitalize">Status: {lookupResult.status}</div>
                  <button
                    type="button"
                    onClick={() => {
                      setPortalOpen(false);
                      navigate(`/apprenticeship/application/${lookupResult.accessCode}`);
                    }}
                    className="text-xs font-medium text-primary underline cursor-pointer"
                  >
                    Open printable admission sheet →
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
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
              Crisp outdoor banners for churches, funerals, graduations, and businesses at GHS 4.00 / sq.ft (GHS 3.00 designer rate).
            </p>
          </div>
          <div className="rounded-lg border border-border bg-card p-6">
            <h2 className="text-lg font-semibold">SAV Stickers &amp; Branding</h2>
            <p className="mt-2 text-sm text-muted-foreground">
              Self-adhesive vinyl decals, shopfronts, and product labels at GHS 3.50 / sq.ft (GHS 2.60 designer rate).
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
  const [payPlatform, setPayPlatform] = useState<'mobile_money' | 'bank_transfer' | 'paystack'>('mobile_money');
  const [network, setNetwork] = useState('MTN MoMo');
  const [phone, setPhone] = useState('');
  const [reference, setReference] = useState('');
  const [payerName, setPayerName] = useState('');
  const [payAmount, setPayAmount] = useState('');
  const [payerEmail, setPayerEmail] = useState('');
  const [paying, setPaying] = useState(false);
  const [payingPaystack, setPayingPaystack] = useState(false);
  const [verifyingPaystack, setVerifyingPaystack] = useState(false);

  const searchParams =
    typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : new URLSearchParams();
  const fromQrToken = searchParams.get('qrToken') || '';

  useEffect(() => {
    api
      .getPublicInvoice(invoiceId)
      .then((res) => {
        setData(res);
        setPayAmount(String(Math.max(0, res.invoice.total - res.invoice.paidAmount)));
        setPayerName(res.invoice.customerName || '');
        const ps = res.business?.paymentSettings;
        if (ps?.acceptMomo === false) {
          if (ps?.acceptBankTransfer !== false) setPayPlatform('bank_transfer');
          else if (res.paystackReady) setPayPlatform('paystack');
        }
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

  async function submitDirectPayment(e: React.FormEvent) {
    e.preventDefault();
    if (!data) return;
    setPaying(true);
    try {
      const res = await api.payPublicInvoice(data.invoice.id, {
        method: payPlatform === 'bank_transfer' ? 'bank_transfer' : 'mobile_money',
        network,
        phone,
        bankName: data.business?.paymentSettings?.bankName || '',
        payerName: payerName.trim() || data.invoice.customerName,
        reference: reference.trim() || undefined,
        amount: Number(payAmount || 0),
      });
      toast(`Payment ${res.payment.receiptNumber} confirmed! Invoice ${res.invoice.status.toUpperCase()}.`);
      const qrSuffix = fromQrToken ? `&qrToken=${encodeURIComponent(fromQrToken)}` : '';
      navigate(`/receipt/${res.payment.id}?confirmed=1${qrSuffix}`);
    } catch (error) {
      toast((error as Error).message, 'error');
    } finally {
      setPaying(false);
    }
  }

  async function startPaystackCheckout() {
    if (!data) return;
    setPayingPaystack(true);
    try {
      const qrSuffix = fromQrToken ? `&qrToken=${encodeURIComponent(fromQrToken)}` : '';
      const init = await api.initPublicPaystack(data.invoice.id, {
        amount: Number(payAmount || balance),
        email: payerEmail.trim() || undefined,
        callbackUrl: `${window.location.origin}/pay/${data.invoice.id}?verify=1${qrSuffix}`,
      });
      window.location.assign(init.authorizationUrl);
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
  const momoAllowed = ps?.acceptMomo !== false;
  const bankAllowed = ps?.acceptBankTransfer !== false;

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
              <div>
                <p className="text-xs uppercase tracking-wider text-muted-foreground">{data.business.name}</p>
                <h1 className="text-2xl font-semibold">{data.invoice.invoiceNumber}</h1>
                <p className="text-sm text-muted-foreground">Billed to {data.invoice.customerName}</p>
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
              <div className="space-y-4 border-t border-border pt-4 text-sm">
                <div>
                  <h2 className="font-semibold">Choose Online Payment Platform</h2>
                  <p className="text-xs text-muted-foreground">
                    Payment is confirmed immediately across Direct MoMo, Bank Transfer, and Paystack, and your invoice automatically updates to Paid.
                  </p>
                </div>

                {/* Payment Platform Selector */}
                <div className="grid gap-2 sm:grid-cols-3">
                  {momoAllowed && (
                    <button
                      type="button"
                      onClick={() => setPayPlatform('mobile_money')}
                      className={`inline-flex min-h-[42px] items-center justify-center gap-2 rounded-lg border px-3 text-xs font-semibold cursor-pointer ${
                        payPlatform === 'mobile_money'
                          ? 'border-primary bg-primary text-primary-foreground'
                          : 'border-border bg-background text-foreground hover:bg-secondary'
                      }`}
                    >
                      <Smartphone className="size-4" />
                      Direct MoMo
                    </button>
                  )}
                  {bankAllowed && (
                    <button
                      type="button"
                      onClick={() => setPayPlatform('bank_transfer')}
                      className={`inline-flex min-h-[42px] items-center justify-center gap-2 rounded-lg border px-3 text-xs font-semibold cursor-pointer ${
                        payPlatform === 'bank_transfer'
                          ? 'border-primary bg-primary text-primary-foreground'
                          : 'border-border bg-background text-foreground hover:bg-secondary'
                      }`}
                    >
                      <Landmark className="size-4" />
                      Bank Transfer
                    </button>
                  )}
                  {data.paystackReady && (
                    <button
                      type="button"
                      onClick={() => setPayPlatform('paystack')}
                      className={`inline-flex min-h-[42px] items-center justify-center gap-2 rounded-lg border px-3 text-xs font-semibold cursor-pointer ${
                        payPlatform === 'paystack'
                          ? 'border-primary bg-primary text-primary-foreground'
                          : 'border-border bg-background text-foreground hover:bg-secondary'
                      }`}
                    >
                      <CreditCard className="size-4" />
                      Paystack (MoMo / Card)
                    </button>
                  )}
                </div>

                {/* Merchant / Bank Instructions Box */}
                {payPlatform === 'mobile_money' && (
                  <div className="rounded-lg bg-secondary/50 p-4 text-sm space-y-1">
                    <p className="font-semibold">
                      Send to {ps?.momoMerchantNetwork || 'MTN Mobile Money'} Merchant
                    </p>
                    <p className="text-muted-foreground">
                      Number:{' '}
                      <span className="font-mono font-medium text-foreground">
                        {ps?.momoMerchantNumber || data.business.phone}
                      </span>{' '}
                      {ps?.momoAccountName ? `(${ps.momoAccountName})` : ''} · Reference:{' '}
                      <span className="font-mono font-medium text-foreground">{data.invoice.invoiceNumber}</span>
                    </p>
                    {ps?.invoicePaymentInstructions && (
                      <p className="text-xs text-muted-foreground pt-1">{ps.invoicePaymentInstructions}</p>
                    )}
                  </div>
                )}

                {payPlatform === 'bank_transfer' && (
                  <div className="rounded-lg bg-secondary/50 p-4 text-sm space-y-1">
                    <p className="font-semibold">Direct Bank Transfer Details</p>
                    <p className="text-muted-foreground">
                      Bank:{' '}
                      <span className="font-medium text-foreground">{ps?.bankName || 'Business Bank Account'}</span> ·
                      Account No:{' '}
                      <span className="font-mono font-medium text-foreground">
                        {ps?.bankAccountNumber || data.business.phone}
                      </span>
                      {ps?.bankBranch ? ` · Branch: ${ps.bankBranch}` : ''}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Account Name: <span className="font-medium text-foreground">{ps?.momoAccountName || data.business.name}</span> · Reference:{' '}
                      <span className="font-mono font-medium text-foreground">{data.invoice.invoiceNumber}</span>
                    </p>
                  </div>
                )}

                {/* Common Amount + Service Charge Summary */}
                <label className="block space-y-1">
                  <span className="font-medium">Amount owed ({data.business.currency})</span>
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

                {payPlatform === 'paystack' && data.paystackReady ? (
                  <div className="rounded-lg border border-primary/25 bg-primary/5 p-4 space-y-3">
                    <div className="text-xs font-semibold text-primary">
                      Pay online with Paystack (MoMo Prompt or Visa / Mastercard)
                    </div>
                    <input
                      type="email"
                      value={payerEmail}
                      onChange={(e) => setPayerEmail(e.target.value)}
                      placeholder="Receipt email (optional)"
                      className="h-11 w-full rounded-md border border-input bg-background px-3 text-sm"
                    />
                    <button
                      type="button"
                      disabled={payingPaystack || baseInput <= 0}
                      onClick={() => void startPaystackCheckout()}
                      className="min-h-[44px] w-full rounded-md bg-primary px-5 text-sm font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-50 cursor-pointer"
                    >
                      {payingPaystack
                        ? 'Connecting Paystack...'
                        : `Pay ${formatMoney(totalPayable, data.business.currency)} via Paystack`}
                    </button>
                  </div>
                ) : (
                  <form onSubmit={submitDirectPayment} className="space-y-3">
                    {payPlatform === 'mobile_money' ? (
                      <div className="grid gap-3 sm:grid-cols-3">
                        <label className="block space-y-1">
                          <span className="font-medium">Network</span>
                          <select
                            value={network}
                            onChange={(e) => setNetwork(e.target.value)}
                            className="h-11 w-full rounded-md border border-input bg-background px-3"
                          >
                            <option value="MTN MoMo">MTN MoMo</option>
                            <option value="Telecel Cash">Telecel Cash</option>
                            <option value="AT Money">AT Money</option>
                          </select>
                        </label>
                        <label className="block space-y-1">
                          <span className="font-medium">MoMo Phone *</span>
                          <input
                            required
                            placeholder="055..."
                            value={phone}
                            onChange={(e) => setPhone(e.target.value)}
                            className="h-11 w-full rounded-md border border-input bg-background px-3"
                          />
                        </label>
                        <label className="block space-y-1">
                          <span className="font-medium">Transaction ID (optional)</span>
                          <input
                            placeholder="MoMo Ref"
                            value={reference}
                            onChange={(e) => setReference(e.target.value)}
                            className="h-11 w-full rounded-md border border-input bg-background px-3 font-mono"
                          />
                        </label>
                      </div>
                    ) : (
                      <div className="grid gap-3 sm:grid-cols-2">
                        <label className="block space-y-1">
                          <span className="font-medium">Sender / Account Name *</span>
                          <input
                            required
                            placeholder="Name on transfer"
                            value={payerName}
                            onChange={(e) => setPayerName(e.target.value)}
                            className="h-11 w-full rounded-md border border-input bg-background px-3"
                          />
                        </label>
                        <label className="block space-y-1">
                          <span className="font-medium">Bank Transfer Reference *</span>
                          <input
                            required
                            placeholder="e.g. GCB-884210"
                            value={reference}
                            onChange={(e) => setReference(e.target.value)}
                            className="h-11 w-full rounded-md border border-input bg-background px-3 font-mono"
                          />
                        </label>
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={paying || baseInput <= 0}
                      className="min-h-[44px] w-full rounded-md bg-primary px-5 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50 cursor-pointer"
                    >
                      {paying
                        ? 'Confirming payment & issuing receipt...'
                        : payPlatform === 'bank_transfer'
                        ? `Confirm Bank Transfer (${formatMoney(totalPayable, data.business.currency)})`
                        : `Confirm Direct MoMo Payment (${formatMoney(totalPayable, data.business.currency)})`}
                    </button>
                  </form>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </PublicLayout>
  );
}
