import {
  DEFAULT_SECTION_CONFIGURATION,
  PORTFOLIO_SCHEMA_VERSION,
  type PublishedPortfolioData,
} from '../types/portfolio';

export const mockPortfolioData: PublishedPortfolioData = {
  schemaVersion: PORTFOLIO_SCHEMA_VERSION,
  siteSettings: {
    siteName: 'Shaijo George',
    defaultSeoTitle: 'Shaijo George — Software Developer',
    defaultSeoDescription:
      'Portfolio of Shaijo George — Software Developer building multi-tenant PHP/Symfony backends, offline-first Flutter apps, and full-stack TypeScript & Python products.',
    footerTagline: 'Designed and engineered by Shaijo George.',
    copyrightOwner: 'Shaijo George',
  },
  navigation: [
    {
      id: 'nav-work',
      label: 'Work',
      destinationType: 'anchor',
      destination: '#work',
      openInNewTab: false,
      sortOrder: 0,
      enabled: true,
    },
    {
      id: 'nav-experience',
      label: 'Experience',
      destinationType: 'anchor',
      destination: '#experience',
      openInNewTab: false,
      sortOrder: 1,
      enabled: true,
    },
    {
      id: 'nav-about',
      label: 'About',
      destinationType: 'anchor',
      destination: '#about',
      openInNewTab: false,
      sortOrder: 2,
      enabled: true,
    },
    {
      id: 'nav-skills',
      label: 'Skills',
      destinationType: 'anchor',
      destination: '#skills',
      openInNewTab: false,
      sortOrder: 3,
      enabled: true,
    },
    {
      id: 'nav-contact',
      label: 'Contact',
      destinationType: 'anchor',
      destination: '#contact',
      openInNewTab: false,
      sortOrder: 4,
      enabled: true,
    },
  ],
  profile: {
    displayName: 'Shaijo George',
    professionalTitle: 'Software Developer',
    headline: 'Shaijo George, software developer building web systems and mobile apps.',
    subheadline:
      '2+ years shipping multi-tenant PHP/Symfony backends, offline-first Flutter apps, and full-stack TypeScript & Python products from architecture to release.',
    resumeSummary:
      'Software engineer with 2+ years of full-time production experience architecting multi-tenant B2B ERP SaaS platforms using PHP, Symfony, and Doctrine ORM, alongside offline-first cross-platform mobile apps in Flutter and full-stack TypeScript/Python systems. Focused on tenant data isolation, RBAC, audit logging, REST APIs, and deterministic sync workflows.',
    aboutHeading: 'About Me',
    aboutParagraphs: [
      "I'm a software developer based in Kochi, India, backed by over two years of production engineering across B2B ERP platforms and cross-platform mobile apps.",
      'I prefer owning products end to end: designing multi-tenant data models, writing predictable backend APIs, and shipping offline-first mobile apps that stay fast on unreliable connections.',
      'Alongside building products like SimplifyThem, Verso, and Ezquela, I explore new systems tooling, contribute to open-source utilities, and turn practical ideas into working software.',
    ],
    focusAreas: [
      {
        id: 'focus-backend',
        area: 'Backend & ERP Systems',
        detail:
          'Multi-tenant PHP & Symfony architectures, Doctrine ORM isolation, RBAC, audit trails, and financial/tax calculations.',
      },
      {
        id: 'focus-mobile',
        area: 'Cross-Platform Mobile',
        detail:
          'Flutter apps with Drift SQLite local persistence, Supabase synchronization, and predictable offline state handling.',
      },
      {
        id: 'focus-web',
        area: 'Full-Stack Web & Tooling',
        detail:
          'React, TypeScript, and Python (FastAPI / Flask) interfaces, internal portals, and Dockerized deployments.',
      },
    ],
    locationLabel: 'Kochi, India',
    portrait: {
      id: 'media-portrait',
      url: '/assets/me1.webp',
      altText: 'Shaijo George',
      width: 989,
      height: 989,
    },
    cvAsset: {
      id: 'doc-industry-cv',
      label: 'Industry CV',
      mimeType: 'application/pdf',
      generatedFallback: true,
    },
    heroCtas: [
      {
        id: 'cta-work',
        label: 'Explore case studies',
        destinationType: 'anchor',
        destination: '#work',
        variant: 'primary',
        enabled: true,
      },
    ],
  },
  projects: [
    {
      id: 'proj-simplifythem',
      slug: 'simplifythem',
      title: 'SimplifyThem',
      subtitle: 'Multi-Tenant Insurance Agency ERP',
      category: 'Backend & ERP',
      projectType: 'personal',
      featured: true,
      sortOrder: 0,
      summary:
        'Multi-tenant insurance operations platform built with PHP 8.4 and Symfony 8.0 featuring row-level tenant isolation, automated Indian GST and Section 194D TDS calculation engines, WhatsApp reminders, and PDF receipt ledgers.',
      architectureHighlights: [
        'Custom Doctrine SQLFilter enforcing organization-level row isolation automatically at the ORM query layer.',
        'Dynamic RBAC permission engine alongside bi-directional modal premium conversion, multi-regime Indian GST, Section 194D TDS, and maturity bonus calculators.',
        '13 Symfony Console commands for Excel bulk imports, seeding, and policy lapse/maturity monitoring plus Dompdf receipt generation.',
      ],
      stack: [
        'PHP 8.4',
        'Symfony 8.0',
        'Doctrine ORM',
        'PostgreSQL / MySQL',
        'EasyAdmin',
        'Dompdf',
        'interakt.ai',
      ],
      repositoryUrl: 'https://github.com/ShaijoGeorge/simplify-them',
      coverMedia: {
        id: 'media-simplifythem',
        url: '/assets/simplifythem.webp',
        altText: 'SimplifyThem multi-tenant insurance ERP dashboard and policy creation screens',
        width: 1600,
        height: 900,
      },
      caseStudy: {
        problem:
          'Insurance agencies share infrastructure across tenants while managing sensitive client policies, multi-regime Indian tax rules (GST & Section 194D TDS), installment conversions, and lapse alerts that break easily when isolated only at the controller layer.',
        solution:
          'Enforced isolation directly inside Doctrine via a custom SQLFilter bound to tenant context, paired with deterministic financial calculation services, 13 operational CLI commands, and automated WhatsApp reminders via interakt.ai.',
        keyMechanisms: [
          {
            label: 'Doctrine SQLFilter Isolation',
            detail:
              'Appends tenant_id predicates transparently to ORM queries so cross-tenant leaks cannot slip through custom repositories.',
          },
          {
            label: 'Tax & Premium Engine',
            detail:
              'Handles bi-directional modal premium conversion, Indian GST regimes, Section 194D TDS commission deductions, and maturity bonus projections.',
          },
          {
            label: 'Client Ledger & CLI Suite',
            detail:
              'Maintains running client premium balances with Dompdf receipts and 13 Symfony Console commands for bulk Excel imports and lapse monitoring.',
          },
        ],
      },
    },
    {
      id: 'proj-verso',
      slug: 'verso',
      title: 'Verso',
      subtitle: 'Offline-First Scripture & Habit Tracker',
      category: 'Mobile',
      projectType: 'personal',
      featured: true,
      sortOrder: 1,
      summary:
        'Cross-platform Android and iOS reading tracker built with Flutter, Drift SQLite, and Supabase. Engineered around a FIFO offline write queue and optimistic state merging so reading logs stay instantaneous offline or online.',
      architectureHighlights: [
        'FIFO offline write queue paired with optimistic state merging to eliminate UI rubber-banding during Supabase sync.',
        '1-tap multi-account session switching backed by platform-encrypted FlutterSecureStorage with queued token writes.',
        'Walk-back streak calculation engine with automated Streak Freeze consumption, multi-canon switching across 73 books, and fl_chart analytics.',
      ],
      stack: [
        'Flutter',
        'Dart',
        'Riverpod',
        'Drift SQLite',
        'Supabase',
        'Material 3',
        'GitHub Actions',
      ],
      repositoryUrl: 'https://github.com/ShaijoGeorge/Verso',
      liveUrl: 'https://versobibletracker.netlify.app/',
      coverMedia: {
        id: 'media-verso',
        url: '/assets/verso.webp',
        altText: 'Verso mobile app screens showing Bible completion ring, streak analytics, and reading journal',
        width: 1600,
        height: 800,
      },
      caseStudy: {
        problem:
          'Cloud-backed mobile habit apps frequently suffer from UI rubber-banding when slow network responses overwrite fresh local taps, and multi-account switching risks race conditions where stale refresh tokens clobber active sessions.',
        solution:
          'Separated local Drift SQLite mutations from network reconciliation via a strict FIFO write queue, serialized token persistence in FlutterSecureStorage, and built a deterministic walk-back streak evaluator.',
        keyMechanisms: [
          {
            label: 'FIFO Offline Queue & Optimistic Merge',
            detail:
              'Queues mutations locally in Drift and reconciles against Supabase snapshots in strict order to prevent stale server state from flashing back.',
          },
          {
            label: 'Race-Free Multi-Account Auth',
            detail:
              'Encrypts tokens in FlutterSecureStorage with serialized write operations so older background refreshes never overwrite newer credentials.',
          },
          {
            label: 'Walk-Back Streak Engine',
            detail:
              'Evaluates daily reading continuity backward in time with automatic Streak Freeze consumption and multi-canon chapter mapping.',
          },
        ],
      },
    },
    {
      id: 'proj-ezquela',
      slug: 'ezquela',
      title: 'Ezquela',
      subtitle: 'Face Recognition Attendance & Institution Portal',
      category: 'AI & Web',
      projectType: 'academic',
      featured: true,
      sortOrder: 2,
      summary:
        'Real-time attendance and campus operations system powered by OpenCV Haar Cascade detection and LBPH face recognition with Flask, MySQL connection pooling, and Docker Compose.',
      architectureHighlights: [
        'Live webcam recognition using Haar Cascade + LBPH with automatic model retraining when new student photos are uploaded.',
        'Session-level validation matching recognized IDs against active timetable metadata with hourly deduplication and live AJAX rosters.',
        'Three role-based portals (Admin, Teacher, Student) with timetable generation, leave approvals, and attendance-shortage alerts.',
      ],
      stack: [
        'Python',
        'Flask',
        'OpenCV (LBPH)',
        'Haar Cascade',
        'MySQL',
        'DBUtils PooledDB',
        'Docker Compose',
      ],
      repositoryUrl: 'https://github.com/ShaijoGeorge/Ezquela-Attendance',
      diagramKey: 'ezquela',
      caseStudy: {
        problem:
          'Manual roll calls waste lecture time while naive camera scripts duplicate entries or mark students present outside their scheduled session.',
        solution:
          'Coupled an LBPH recognizer with timetable-aware session validation, hourly deduplication, MySQL PooledDB concurrency, and containerized deployment.',
        keyMechanisms: [
          {
            label: 'Auto-Retraining LBPH Pipeline',
            detail:
              'Detects faces via Haar Cascade, matches against active class rosters, and retrains incrementally on photo uploads.',
          },
          {
            label: 'Session & Deduplication Guard',
            detail:
              'Verifies active schedule slot before writing attendance and blocks repeat scans within the same hourly window.',
          },
          {
            label: 'Three Role Portals',
            detail:
              'Dedicated dashboards for Admin scheduling, Teacher live roster monitoring, and Student leave/attendance tracking.',
          },
        ],
      },
    },
    {
      id: 'proj-parampara',
      slug: 'parampara',
      title: 'Parampara',
      subtitle: 'Sovereign Family Tree Lineage Canvas',
      category: 'AI & Web',
      projectType: 'personal',
      featured: false,
      sortOrder: 3,
      summary:
        'Offline-first interactive genealogy canvas built with React 19, TypeScript, and @xyflow/react. Stores entire multi-generational trees privately in browser IndexedDB via Dexie.js with interactive pan/zoom and archival print output.',
      architectureHighlights: [
        'Top-down Descendants Flow layout positioning ancestors, side-by-side spouses, and centered offspring dynamically.',
        '100% sovereign on-device persistence in IndexedDB via Dexie.js with portable JSON time-capsule export/import.',
        'Interactive pan/pinch/zoom node canvas powered by @xyflow/react, Tailwind CSS v4, and Framer Motion.',
      ],
      stack: [
        'React 19',
        'TypeScript',
        'Vite 8',
        '@xyflow/react',
        'Dexie.js (IndexedDB)',
        'Tailwind CSS v4',
      ],
      repositoryUrl: 'https://github.com/ShaijoGeorge/Parampara',
      diagramKey: 'parampara',
      caseStudy: {
        problem:
          'Conventional genealogy tools lock sensitive family history behind cloud accounts and struggle to render clean, legible generational graphs with spouses and branching lineages.',
        solution:
          'Designed a sovereign browser-native workspace combining @xyflow/react graph layout with Dexie.js IndexedDB persistence and exportable JSON time-capsules.',
        keyMechanisms: [
          {
            label: 'Descendants Flow Graph',
            detail:
              'Computes deterministic hierarchical node coordinates keeping generations aligned, spouses paired, and offspring centered.',
          },
          {
            label: 'Zero-Server Persistence',
            detail:
              'All nodes, edges, and lineage metadata live inside IndexedDB via Dexie.js with instant JSON archive export.',
          },
          {
            label: 'Archival Print Canvas',
            detail:
              'Renders high-contrast lineage trees ready for zooming on screen or printing as keepsake family posters.',
          },
        ],
      },
    },
    {
      id: 'proj-jocaptcha',
      slug: 'jocaptcha',
      title: 'JoCAPTCHA',
      subtitle: 'Multi-Modal Human Verification & Playground',
      category: 'AI & Web',
      projectType: 'personal',
      featured: false,
      sortOrder: 4,
      summary:
        'Human-friendly CAPTCHA platform replacing distorted text with interactive Odd-One-Out, Drag & Drop, and Rotate challenges backed by FastAPI, Redis, and signed JWT verification.',
      architectureHighlights: [
        'Multi-modal interactive challenge suite with behavioral timing telemetry and signed JWT verification tokens.',
        'FastAPI backend with Redis challenge-state caching and a live developer console playground.',
      ],
      stack: ['React', 'FastAPI', 'Redis', 'Tailwind CSS', 'JWT'],
      repositoryUrl: 'https://github.com/ShaijoGeorge/JoCAPTCHA',
      liveUrl: 'https://jo-captcha.vercel.app',
      coverMedia: {
        id: 'media-jocaptcha',
        url: '/assets/jocaptcha.webp',
        altText: 'JoCAPTCHA interactive drag challenge widget and developer verification console',
        width: 1600,
        height: 800,
      },
      caseStudy: {
        problem:
          'Legacy distorted-text CAPTCHAs frustrate legitimate users while automated OCR solvers defeat them easily.',
        solution:
          'Built an interactive spatial/visual challenge engine paired with Redis ephemeral state and a developer playground exposing live latency and JWT payload inspection.',
        keyMechanisms: [
          {
            label: 'Multi-Modal Challenges',
            detail:
              'Supports Drag & Drop, Odd-One-Out, and Rotate tasks configurable from the live admin playground.',
          },
          {
            label: 'Redis & Signed JWT Flow',
            detail:
              'Tracks short-lived challenge tokens in Redis and returns cryptographically signed JWT proofs upon verification.',
          },
        ],
      },
    },
    {
      id: 'proj-letscooktogether',
      slug: 'letscooktogether',
      title: "Let's Cook Together",
      subtitle: 'Gesture-Driven Focus Clock & Pomodoro Timer',
      category: 'Mobile',
      projectType: 'personal',
      featured: false,
      sortOrder: 5,
      summary:
        'Minimal distraction-free Flutter focus timer controlled entirely via full-screen tap, double-tap, and long-press gestures with wake-lock persistence and audio cues.',
      architectureHighlights: [
        'Zero-chrome full-screen interface driven by tap, double-tap, and long-press gestures.',
        'Wakelock Plus screen persistence and custom audio notifications for uninterrupted deep-work sessions.',
      ],
      stack: ['Flutter', 'Dart', 'Audio Players', 'Wakelock Plus'],
      repositoryUrl: 'https://github.com/ShaijoGeorge/letscooktogether',
      caseStudy: {
        problem:
          'Cluttered productivity timers tempt users to tinker with buttons and notifications instead of staying in deep focus.',
        solution:
          'Stripped the interface down to typography, gesture controls, screen wake-lock, and subtle session audio chimes.',
        keyMechanisms: [
          {
            label: 'Gesture-Only Control',
            detail:
              'Single tap pauses/resumes, double-tap switches interval mode, and long-press resets without visual clutter.',
          },
        ],
      },
    },
  ],
  experience: [
    {
      id: 'exp-cofso-se',
      roleTitle: 'Software Engineer',
      company: 'COFSO Technologies',
      employmentType: 'Full-time',
      location: 'Kochi, India',
      endDate: '2026-10',
      isCurrent: false,
      periodLabel: 'Approx. Jun 2025 – Oct 2026',
      summary:
        'Owned multi-tenant isolation, access control, and franchise REST architectures for a production B2B ERP SaaS platform.',
      highlights: [
        'Designed and implemented a multi-tenant data isolation layer on a shared database with organization-level and franchise-level filtering.',
        'Built Role-Based Access Control (RBAC) and audit logging pipelines to satisfy enterprise security and compliance requirements.',
        'Engineered franchise-based business workflows and custom REST APIs connecting core domain logic with backend services.',
        'Resolved complex production ERP defects, led peer code reviews, and mentored an incoming engineering intern.',
      ],
      stack: ['PHP', 'Symfony', 'Doctrine ORM', 'REST APIs', 'RBAC', 'Audit Logging', 'MySQL'],
      sortOrder: 0,
    },
    {
      id: 'exp-cofso-jse',
      roleTitle: 'Junior Software Engineer',
      company: 'COFSO Technologies',
      employmentType: 'Full-time',
      location: 'Kochi, India',
      startDate: '2024-09',
      isCurrent: false,
      periodLabel: 'Sep 2024 – Approx. Jun 2025',
      summary:
        'Built and optimized core B2B ERP modules across Symfony controllers, Doctrine queries, and EasyAdmin workflows.',
      highlights: [
        'Developed and maintained core modules of a multi-organization B2B ERP web application using PHP, Symfony, and EasyAdmin.',
        'Optimized database retrieval and custom filtering across Symfony controllers, Doctrine ORM, and Twig templates.',
        'Collaborated in an agile cross-functional team using Jira, Bitbucket peer reviews, and Dockerized environments while contributing to product UI design.',
      ],
      stack: ['PHP', 'Symfony', 'EasyAdmin', 'Twig', 'Docker', 'Bitbucket', 'Jira'],
      sortOrder: 1,
    },
  ],
  skillCategories: [
    {
      id: 'cat-backend',
      name: 'Backend & Languages',
      description: 'Production server architectures, financial logic, and multi-tenant APIs.',
      sortOrder: 0,
      skills: [
        'PHP 8.4',
        'Symfony',
        'Doctrine ORM',
        'EasyAdmin',
        'Python',
        'FastAPI',
        'Flask',
        'Dart',
        'TypeScript',
        'JavaScript',
        'SQL',
        'Java',
        'C / C++',
        'Go',
      ].map((name, idx) => ({
        id: `skill-backend-${idx}`,
        name,
        sortOrder: idx,
      })),
    },
    {
      id: 'cat-frontend-mobile',
      name: 'Frontend & Mobile',
      description: 'Offline-first mobile applications and responsive interactive web interfaces.',
      sortOrder: 1,
      skills: [
        'Flutter',
        'Riverpod',
        'Material 3',
        'React 19',
        'Vue.js',
        'Tailwind CSS',
        'Vite',
        '@xyflow/react',
        'Twig',
        'Bootstrap',
        'HTML5 / CSS3',
      ].map((name, idx) => ({
        id: `skill-frontend-${idx}`,
        name,
        sortOrder: idx,
      })),
    },
    {
      id: 'cat-data-devops',
      name: 'Data, Security & DevOps',
      description: 'Row-level isolation, relational/local storage, CI/CD, and containerized runtime.',
      sortOrder: 2,
      skills: [
        'PostgreSQL',
        'MySQL',
        'SQLite (Drift)',
        'Supabase',
        'Redis',
        'IndexedDB (Dexie)',
        'RBAC & Audit Logs',
        'Multi-Tenant SQLFilter',
        'JWT',
        'Docker',
        'GitHub Actions',
        'Nginx',
        'Linux / Bash',
        'Jira & Bitbucket',
      ].map((name, idx) => ({
        id: `skill-data-${idx}`,
        name,
        sortOrder: idx,
      })),
    },
  ],
  education: [
    {
      id: 'edu-be-cse',
      degree: 'Bachelor of Engineering in Computer Science & Engineering',
      institution: 'Dr. A. P. J. Abdul Kalam University',
      fieldOfStudy: 'Computer Science & Engineering',
      location: 'Indore, India',
      periodLabel: '2020 – 2024',
      sortOrder: 0,
    },
  ],
  certifications: [
    {
      id: 'cert-accenture-analytics',
      title: 'Data Analytics & Visualization Job Simulation',
      issuer: 'Accenture / Forage',
      issueDate: '2025-03',
      displayDate: '03/2025',
      focus: 'Data modeling & insight presentation',
      sortOrder: 0,
    },
    {
      id: 'cert-google-cybersecurity',
      title: 'Google Cybersecurity Professional Certificate',
      issuer: 'Google (Coursera)',
      issueDate: '2024-12',
      displayDate: '12/2024',
      focus: 'Security controls, risk, & network defense',
      sortOrder: 1,
    },
    {
      id: 'cert-freecodecamp-rwd',
      title: 'Responsive Web Design',
      issuer: 'freeCodeCamp',
      issueDate: '2024-11',
      displayDate: '11/2024',
      focus: 'Semantic layout & accessible CSS systems',
      sortOrder: 2,
    },
    {
      id: 'cert-upenn-java',
      title: 'Introduction to Java & Object-Oriented Programming',
      issuer: 'University of Pennsylvania (Coursera)',
      issueDate: '2023-09',
      displayDate: '09/2023',
      focus: 'OOP architecture & software testing',
      sortOrder: 3,
    },
    {
      id: 'cert-google-genai',
      title: 'Generative AI with Google Cloud',
      issuer: 'Google for Developers',
      issueDate: '2023-09',
      displayDate: '09/2023',
      focus: 'Applied LLM workflows & cloud tooling',
      sortOrder: 4,
    },
    {
      id: 'cert-google-tensorflow',
      title: 'Machine Learning with TensorFlow',
      issuer: 'Google for Developers',
      issueDate: '2023-09',
      displayDate: '09/2023',
      focus: 'Neural models & training pipelines',
      sortOrder: 5,
    },
    {
      id: 'cert-ict-ml-ai',
      title: 'Virtual Internship in Machine Learning & Artificial Intelligence',
      issuer: 'ICT Academy of Kerala',
      issueDate: '2022-05',
      displayDate: '05/2022',
      focus: 'Applied ML foundations & Python workflows',
      sortOrder: 6,
    },
  ],
  articles: [],
  socialLinks: [
    {
      id: 'social-github',
      label: 'GitHub',
      platform: 'GitHub',
      url: 'https://github.com/ShaijoGeorge',
      iconKey: 'github',
      sortOrder: 0,
      enabled: true,
    },
    {
      id: 'social-linkedin',
      label: 'LinkedIn',
      platform: 'LinkedIn',
      url: 'https://www.linkedin.com/in/shaijogeorge',
      iconKey: 'linkedin',
      sortOrder: 1,
      enabled: true,
    },
    {
      id: 'social-medium',
      label: 'Medium',
      platform: 'Medium',
      url: 'https://medium.com/@shaijokuttikkatt',
      iconKey: 'medium',
      sortOrder: 2,
      enabled: true,
    },
  ],
  contactLinks: [
    {
      id: 'contact-github',
      label: 'GitHub',
      platform: 'GitHub',
      url: 'https://github.com/ShaijoGeorge',
      iconKey: 'github',
      sortOrder: 0,
      enabled: true,
    },
    {
      id: 'contact-linkedin',
      label: 'LinkedIn',
      platform: 'LinkedIn',
      url: 'https://www.linkedin.com/in/shaijogeorge',
      iconKey: 'linkedin',
      sortOrder: 1,
      enabled: true,
    },
    {
      id: 'contact-medium',
      label: 'Medium',
      platform: 'Medium',
      url: 'https://medium.com/@shaijokuttikkatt',
      iconKey: 'medium',
      sortOrder: 2,
      enabled: true,
    },
  ],
  sectionConfiguration: DEFAULT_SECTION_CONFIGURATION,
};
