import type { WebsiteContentConfig } from '../types/ggap.ts';

export const WEBSITE_PRESET_IMAGES = {
  heroOffice: '/src/assets/images/hero_ggap_office_1796370317422.jpg',
  printWorkspace: '/src/assets/images/ggap_print_workspace_1796370318866.jpg',
  corporateShowcase: '/src/assets/images/ggap_corporate_showcase_1796921066735.jpg',
} as const;

export const ALLOWED_PRESET_IMAGE_PATHS = new Set<string>(Object.values(WEBSITE_PRESET_IMAGES));

export function isAllowedWebsiteImage(raw?: string | null): boolean {
  const s = String(raw || '').trim();
  if (!s) return true;
  if (ALLOWED_PRESET_IMAGE_PATHS.has(s)) return true;
  if (/^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/i.test(s) && s.length < 2_900_000) {
    return true;
  }
  return false;
}

export function sanitizeWebsiteLink(raw?: string | null, fallback = '/contact'): string {
  const s = String(raw || '').trim();
  if (!s) return fallback;
  if (s.startsWith('/') && !s.startsWith('//')) return s;
  if (/^https?:\/\//i.test(s)) return s;
  return fallback;
}

export function sanitizeExternalMapUrl(raw?: string | null): string {
  const s = String(raw || '').trim();
  if (!s) return '';
  if (/^https?:\/\//i.test(s)) return s;
  return '';
}

export function getDefaultWebsiteContent(): WebsiteContentConfig {
  return {
    frontPage: {
      heroHeadline: "Connected Enterprises Built for Lasting Quality.",
      heroPrimaryCtaLabel: 'Explore our businesses',
      heroPrimaryCtaPath: '/about',
      heroSecondaryCtaLabel: 'Request a quotation',
      heroSecondaryCtaPath: '/contact',
      heroImageUrl: WEBSITE_PRESET_IMAGES.heroOffice,
      pillars: [
        {
          num: '01',
          title: 'Operating Businesses',
          description:
            'Large-format printing, creative design, mobile money services, and essential community enterprises operating under one disciplined group standard.',
          linkLabel: 'Explore group businesses',
          linkTo: '/about',
        },
        {
          num: '02',
          title: 'Executive Leadership',
          description:
            'Guided by accountable governance, transparent financial oversight, and a commitment to mentoring skilled professionals across Ghana.',
          linkLabel: 'Meet the Board',
          linkTo: '/board',
        },
        {
          num: '03',
          title: 'Branches & Service Desks',
          description:
            'Convenient walk-in studios and verified Ghana Post GPS locations ready to deliver urgent orders and custom quotations.',
          linkLabel: 'View locations & GPS',
          linkTo: '/location',
        },
      ],
      purposeEyebrow: 'Who we are',
      purposeHeadline: 'Many businesses. One shared direction.',
      purposeBody:
        "G'GAP Multi-System unites high-precision print production, modern branding, financial inclusion desks, and practical vocational training across Central Region and beyond.",
      purposeCtaLabel: 'Read our company story',
      purposeImageUrl: WEBSITE_PRESET_IMAGES.corporateShowcase,
      stats: [
        {
          value: 'Ekumfi HQ',
          label: 'Central Region Base',
          detail: 'Serving clients across Ekumfi Essarkyir, Mankessim, Cape Coast & nationwide.',
        },
        {
          value: 'End-to-End',
          label: 'Design to Delivery',
          detail: 'Artwork studio, flexy banners, SAV branding, brochures, and dispatch.',
        },
        {
          value: 'Transparent',
          label: 'Instant Paystack & MoMo',
          detail: 'Digital invoices, instant official receipts, and verified quotations.',
        },
        {
          value: 'Vocational',
          label: 'Youth Apprenticeship',
          detail: 'Structured workshop mentorship preparing the next generation of artisans.',
        },
      ],
      opportunitiesEyebrow: "Opportunities at G'GAP",
      opportunitiesHeadline: 'Grow your career or master a practical trade.',
      opportunitiesBody:
        'Browse open roles across our businesses or apply for hands-on apprenticeship training led by experienced production specialists.',
      opportunitiesPrimaryLabel: 'See job vacancies',
      opportunitiesSecondaryLabel: 'Apprenticeship portal',
      businessesEyebrow: "The G'GAP Group",
      businessesHeadline: 'Our Active Enterprises',
      businessesSubtext:
        'Each subsidiary maintains dedicated pricing, branch desks, and specialist staff while sharing one customer-first ethos.',
    },
    aboutPage: {
      eyebrow: 'About business',
      title: 'Many businesses. One shared direction.',
      description:
        "Explore the enterprises that form G'GAP Multi-System, our heritage in Ghana, and the operational standards guiding every delivery.",
      storyEyebrow: 'Our story',
      storyHeadline: 'Growing together, working with purpose.',
      storyBody:
        "Founded in Ghana's Central Region, G'GAP brings independent operating lines together under a unified management, accounting, and quality-assurance culture.\n\nFrom vibrant large-format printing and corporate stationery to fast mobile money desks and youth skill development, every client receives prompt turnaround and honest pricing.",
      storyImageUrl: WEBSITE_PRESET_IMAGES.printWorkspace,
      missionTitle: 'Our Mission',
      missionBody:
        'To deliver dependable, well-crafted services and commercial products across Ghana through disciplined teams, fair pricing, and continuous innovation.',
      visionTitle: 'Our Vision',
      visionBody:
        'To be the trusted multi-enterprise partner of choice in Central Region and nationwide—creating sustainable value for clients, staff, and communities.',
      valuesHeadline: 'What guides every desk',
      values: [
        {
          title: 'Craft & Colour Accuracy',
          description:
            'Every print run, banner, and branded deliverable passes thorough pre-press and finishing checks before release.',
        },
        {
          title: 'Accountable Turnaround',
          description:
            'Clear quotations, realistic delivery schedules, and transparent digital receipts keep every order predictable.',
        },
        {
          title: 'Community Empowerment',
          description:
            'We actively mentor young apprentices and build local capability across our branches and workshops.',
        },
      ],
      businessesEyebrow: 'Group portfolio',
      businessesTitle: 'Subsidiaries & service divisions',
    },
    boardPage: {
      eyebrow: 'Governance & Leadership',
      title: 'Board of Directors',
      description:
        'Meet the executives and operational heads steering strategy, quality assurance, and community stewardship across the group.',
      introHeadline: 'Principled oversight across every enterprise.',
      introBody:
        "Our leadership team combines hands-on production mastery with disciplined financial governance—ensuring every subsidiary operates responsibly and serves clients with integrity.",
      governanceNote:
        'Executive reviews cover monthly audit reconciliations, service-quality benchmarks, and staff development across all active branches.',
    },
    contactPage: {
      eyebrow: 'Contact us',
      title: 'Start a conversation with our team.',
      description:
        'Request a custom print quotation, discuss corporate partnerships, or reach any of our branch service desks directly.',
      formHeading: 'Send an inquiry or quote request',
      formDescription:
        'Messages submitted here are delivered immediately to our customer service desk for prompt follow-up.',
      officeEyebrow: 'Direct Channels',
      officeHeading: 'Reach our headquarters desk',
      officeDescription:
        'Prefer phone, WhatsApp, or an in-person visit? Connect with our operations coordinator during business hours.',
      workingHours: 'Monday – Saturday · 8:00 AM – 6:00 PM GMT',
      whatsappGreeting: "Hello G'GAP, I would like to request a quote or make an enquiry.",
    },
    vacanciesPage: {
      eyebrow: 'Careers',
      title: 'Build your career with us.',
      description:
        'Explore current roles open across our operating subsidiaries and submit your application directly online.',
      openingsHeading: 'Current open positions',
      openingsNote:
        'Select any published vacancy to read full duties, compensation terms, and application requirements.',
      emptyTitle: 'No open vacancies right now',
      emptyDescription:
        'All positions are currently filled. Please check back soon or explore our structured apprenticeship tracks.',
      apprenticeshipCallout:
        'Looking for hands-on vocational training in graphic design or print operations?',
    },
    apprenticeshipPage: {
      eyebrow: 'Vocational Training',
      title: 'Apprenticeship',
      description:
        "Learn a practical trade, work alongside master craftsmen, and launch your next chapter with G'GAP.",
      heroImageUrl: WEBSITE_PRESET_IMAGES.printWorkspace,
      overviewEyebrow: 'Training Programme',
      overviewHeading: 'Available programmes',
      overviewDescription:
        'Open any published programme to view tuition, duration, required tools, and online admission steps.',
      highlights: [
        {
          title: 'Live Studio Practice',
          description:
            'Train directly on commercial printers, large-format cutters, and real client branding briefs.',
        },
        {
          title: 'Trackable Admission Portal',
          description:
            'Apply with your verified Serial & PIN or granted free voucher and track admission status anytime.',
        },
        {
          title: 'Mentorship & Readiness',
          description:
            'Graduates build a real portfolio ready for employment or independent workshop leadership.',
        },
      ],
    },
    advertisementPage: {
      eyebrow: 'Promotions & Services',
      title: 'Featured products & active campaigns.',
      description:
        'Explore our signature print packages, branding solutions, and seasonal offers across the group.',
      showcaseEyebrow: 'Production Showcase',
      showcaseHeadline: 'Built to make your brand stand out.',
      showcaseBody:
        'From crisp outdoor flexy banners and custom SAV decals to full-colour programmes and business stationery, we handle standard retail orders and designer trade rates.',
      showcaseImageUrl: WEBSITE_PRESET_IMAGES.corporateShowcase,
      adverts: [
        {
          id: 'adv-flexy',
          title: 'Large-Format Flexy Banners',
          category: 'Outdoor & Events',
          summary:
            'High-resolution weather-resistant banners for churches, celebrations, retail storefronts, and corporate events.',
          priceNote: 'Standard & Designer rates available',
          ctaLabel: 'Request banner quote',
          ctaLink: '/contact',
          imageUrl: WEBSITE_PRESET_IMAGES.printWorkspace,
          active: true,
        },
        {
          id: 'adv-sav',
          title: 'SAV Stickers & Brand Wrapping',
          category: 'Commercial Branding',
          summary:
            'Self-adhesive vinyl labels, product packaging stickers, glass shopfront decals, and vehicle graphics cut to size.',
          priceNote: 'Fast 24–48hr turnaround',
          ctaLabel: 'Book branding desk',
          ctaLink: '/contact',
          imageUrl: WEBSITE_PRESET_IMAGES.corporateShowcase,
          active: true,
        },
        {
          id: 'adv-print',
          title: 'Flyers, Brochures & Stationery',
          category: 'Editorial & Print',
          summary:
            'Full-colour flyers, event programmes, invitation cards, official receipt books, and corporate folders.',
          priceNote: 'Bulk discounts on 100+ copies',
          ctaLabel: 'Get print pricing',
          ctaLink: '/contact',
          imageUrl: WEBSITE_PRESET_IMAGES.heroOffice,
          active: true,
        },
      ],
    },
    locationPage: {
      eyebrow: 'Locations & Branches',
      title: 'Find our offices across Ghana.',
      description:
        'Verified Ghana Post GPS codes, street landmarks, and direct branch contacts for walk-in orders and pickups.',
      hqEyebrow: 'Headquarters',
      hqTitle: 'Visit our main hub',
      directionsNote:
        'Our headquarters sits right along the Ekumfi Essarkyir main corridor with dedicated parking and an express artwork drop-off counter.',
      landmarks: 'Near Ekumfi Essarkyir Town Centre, Central Region',
      openingHours: 'Monday – Saturday · 8:00 AM – 6:00 PM',
      mapUrl: 'https://maps.google.com/?q=Ekumfi+Essarkyir+Ghana',
    },
  };
}

export function mergeWebsiteContent(raw?: Partial<WebsiteContentConfig> | null): WebsiteContentConfig {
  const def = getDefaultWebsiteContent();
  if (!raw || typeof raw !== 'object') return def;

  return {
    frontPage: {
      ...def.frontPage,
      ...(raw.frontPage || {}),
      pillars: Array.isArray(raw.frontPage?.pillars) && raw.frontPage.pillars.length > 0
        ? raw.frontPage.pillars
        : def.frontPage.pillars,
      stats: Array.isArray(raw.frontPage?.stats) && raw.frontPage.stats.length > 0
        ? raw.frontPage.stats
        : def.frontPage.stats,
    },
    aboutPage: {
      ...def.aboutPage,
      ...(raw.aboutPage || {}),
      values: Array.isArray(raw.aboutPage?.values) && raw.aboutPage.values.length > 0
        ? raw.aboutPage.values
        : def.aboutPage.values,
    },
    boardPage: {
      ...def.boardPage,
      ...(raw.boardPage || {}),
    },
    contactPage: {
      ...def.contactPage,
      ...(raw.contactPage || {}),
    },
    vacanciesPage: {
      ...def.vacanciesPage,
      ...(raw.vacanciesPage || {}),
    },
    apprenticeshipPage: {
      ...def.apprenticeshipPage,
      ...(raw.apprenticeshipPage || {}),
      highlights: Array.isArray(raw.apprenticeshipPage?.highlights) && raw.apprenticeshipPage.highlights.length > 0
        ? raw.apprenticeshipPage.highlights
        : def.apprenticeshipPage.highlights,
    },
    advertisementPage: {
      ...def.advertisementPage,
      ...(raw.advertisementPage || {}),
      adverts: Array.isArray(raw.advertisementPage?.adverts)
        ? raw.advertisementPage.adverts
        : def.advertisementPage.adverts,
    },
    locationPage: {
      ...def.locationPage,
      ...(raw.locationPage || {}),
    },
  };
}
