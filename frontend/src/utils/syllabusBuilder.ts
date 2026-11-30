import { JobRecord } from '../types';
import { inferJobEducationTier } from './jobFilters';

export interface SyllabusResourceLink {
  title: string;
  provider: string;
  type: string;
  url: string;
}

export interface SyllabusModule {
  moduleId: string;
  subject: string;
  weightage: string;
  topics: string[];
  provenance: string;
  resourceLinks: SyllabusResourceLink[];
}

function buildModuleLinks(
  moduleTitle: string,
  topics: string[],
  isCsOrTech: boolean,
  examName: string
): SyllabusResourceLink[] {
  const topicQ = encodeURIComponent(`${moduleTitle} ${topics.slice(0, 2).join(' ')} tutorial`);
  const pyqQ = encodeURIComponent(`${examName} ${moduleTitle} previous year questions pdf`);
  const links: SyllabusResourceLink[] = [
    {
      title: `YouTube: ${moduleTitle} Tutorial`,
      provider: 'YouTube Free',
      type: 'YouTube',
      url: `https://www.youtube.com/results?search_query=${topicQ}`,
    },
  ];
  if (isCsOrTech) {
    const gfgQ = encodeURIComponent(`site:geeksforgeeks.org ${moduleTitle} ${topics[0] ?? ''}`);
    links.push({
      title: `GeeksforGeeks: ${moduleTitle} Notes`,
      provider: 'GeeksforGeeks',
      type: 'Notes',
      url: `https://www.google.com/search?q=${gfgQ}`,
    });
    links.push({
      title: 'NPTEL / SWAYAM CS Lectures',
      provider: 'NPTEL',
      type: 'Course',
      url: 'https://nptel.ac.in/',
    });
  } else {
    links.push({
      title: `Concept & Practice: ${moduleTitle}`,
      provider: 'IndiaBIX / GfG Free',
      type: 'Practice',
      url: `https://www.google.com/search?q=${encodeURIComponent(`${moduleTitle} practice questions answers`)}`,
    });
  }
  links.push({
    title: `PYQ Search: ${moduleTitle}`,
    provider: 'PYQ Archive Search',
    type: 'PYQ',
    url: `https://www.google.com/search?q=${pyqQ}`,
  });
  return links;
}

export function buildFallbackSyllabusModules(job: JobRecord): SyllabusModule[] {
  if (job.syllabusTopics && job.syllabusTopics.length > 0 && job.syllabusTopics[0].resourceLinks?.length) {
    return job.syllabusTopics.map((s, idx) => ({
      moduleId: s.moduleId || `mod-${idx + 1}`,
      subject: s.subject,
      weightage: s.weightage || 'Core Module',
      topics: s.topics,
      provenance: s.isEstimated ? 'Estimated Preparation Syllabus' : 'Official Pattern Ref',
      resourceLinks: s.resourceLinks ?? [],
    }));
  }

  const isGov = job.sector !== 'Private';
  const tier = inferJobEducationTier(job);
  const titleL = job.title.toLowerCase();
  const skills = [...job.requiredSkills, ...job.preferredSkills];

  if (!isGov) {
    const req = job.requiredSkills.length ? job.requiredSkills : ['SQL', 'Python', 'Excel'];
    const pref = job.preferredSkills.length ? job.preferredSkills : ['Power BI DAX & Dashboards', 'KPI Storytelling'];
    return [
      {
        moduleId: 'mod-priv-core',
        subject: 'Core Technical & Querying Stack',
        weightage: 'Mandatory JD Skills',
        topics: req,
        provenance: 'Skill-Based JD Prep (Private Sector)',
        resourceLinks: buildModuleLinks('SQL Python Data Analysis', req, true, job.title),
      },
      {
        moduleId: 'mod-priv-bi',
        subject: 'BI Reporting, Analytics & Preferred Tools',
        weightage: 'Role Differentiators',
        topics: pref,
        provenance: 'Skill-Based JD Prep (Private Sector)',
        resourceLinks: buildModuleLinks('Power BI Excel Analytics', pref, true, job.title),
      },
      {
        moduleId: 'mod-priv-interview',
        subject: 'Case Studies, Portfolio & Interview Defense',
        weightage: 'Hiring Round Focus',
        topics: [
          `End-to-end ${job.title} Case Study & Funnel Metrics`,
          'SQL / Python Timed Coding Assessment',
          'STAR Behavioral & Project Architecture Walkthrough',
        ],
        provenance: 'Skill-Based JD Prep (Interview Focus)',
        resourceLinks: buildModuleLinks(`${job.title} Interview Questions`, req, false, job.title),
      },
    ];
  }

  const prov = 'Estimated Preparation Syllabus (Verify official notification PDF)';
  if (tier === '10th Pass') {
    const mods = [
      {
        moduleId: 'mod-10-computer',
        subject: 'Computer Operations & Office Basics',
        weightage: 'Core Computer Module',
        topics: skills.length ? skills : ['Computer Fundamentals', 'MS Word & Excel Basics', 'Internet & Email', 'Shortcuts'],
        isCs: true,
      },
      {
        moduleId: 'mod-10-quant',
        subject: 'Numerical & Mathematical Ability',
        weightage: 'High Weightage',
        topics: ['Number System & Simplification', 'Percentages & Ratios', 'Averages, Profit & Loss', 'Time & Work'],
        isCs: false,
      },
      {
        moduleId: 'mod-10-reasoning',
        subject: 'Reasoning & Problem Solving',
        weightage: 'High Weightage',
        topics: ['Alpha-Numeric Series', 'Coding-Decoding', 'Analogy & Classification', 'Directions & Blood Relations'],
        isCs: false,
      },
      {
        moduleId: 'mod-10-ga',
        subject: 'General Awareness & Basic English',
        weightage: 'Scoring Section',
        topics: ['Static GK & Polity', 'Current Affairs (6 Months)', 'Basic Grammar & Comprehension'],
        isCs: false,
      },
    ];
    return mods.map((m) => ({
      moduleId: m.moduleId,
      subject: m.subject,
      weightage: m.weightage,
      topics: m.topics,
      provenance: prov,
      resourceLinks: buildModuleLinks(m.subject, m.topics, m.isCs, job.title),
    }));
  }

  if (tier === '12th Pass') {
    const mods = [
      {
        moduleId: 'mod-12-computer',
        subject: 'Computer Knowledge, MS Excel & DEO Skill Test',
        weightage: 'Core DEO / LDC Module',
        topics: Array.from(new Set([...skills, 'MS Excel Formulas & Shortcuts', 'Office Automation', 'Typing Speed (35 WPM)'])),
        isCs: true,
      },
      {
        moduleId: 'mod-12-quant',
        subject: 'Quantitative Aptitude & Basic DI',
        weightage: 'Tier-I & Tier-II',
        topics: ['Percentage, Ratio & Average', 'Algebra & Geometry Basics', 'Data Interpretation Tables'],
        isCs: false,
      },
      {
        moduleId: 'mod-12-reasoning',
        subject: 'General Intelligence & Logical Reasoning',
        weightage: 'Tier-I & Tier-II',
        topics: ['Syllogism & Venn Diagrams', 'Seating Arrangement', 'Number & Figure Series'],
        isCs: false,
      },
      {
        moduleId: 'mod-12-ga',
        subject: 'General Awareness / State GK & Language',
        weightage: 'Merit Decider',
        topics: [
          titleL.includes('rajasthan') || titleL.includes('rssb')
            ? 'Rajasthan History, Geography & Polity'
            : 'Indian History, Polity & Science',
          'English / Hindi Grammar & Comprehension',
        ],
        isCs: false,
      },
    ];
    return mods.map((m) => ({
      moduleId: m.moduleId,
      subject: m.subject,
      weightage: m.weightage,
      topics: m.topics,
      provenance: prov,
      resourceLinks: buildModuleLinks(m.subject, m.topics, m.isCs, job.title),
    }));
  }

  if (tier === 'Graduation (Any Degree)') {
    const mods = [
      {
        moduleId: 'mod-grad-quant',
        subject: 'Quantitative Aptitude & Data Interpretation',
        weightage: 'Prelims + Mains',
        topics: ['Data Interpretation (Charts & Caselets)', 'Arithmetic & Ratios', 'Probability & Statistics'],
        isCs: false,
      },
      {
        moduleId: 'mod-grad-reasoning',
        subject: 'Logical Reasoning & Analytical Ability',
        weightage: 'Prelims + Mains',
        topics: ['Puzzles & Seating Arrangements', 'Syllogism & Inequalities', 'Critical Reasoning'],
        isCs: false,
      },
      {
        moduleId: 'mod-grad-computer',
        subject: 'Computer Knowledge, SQL & Excel Basics',
        weightage: 'Qualifying / Technical',
        topics: Array.from(new Set([...skills.slice(0, 4), 'DBMS & SQL Basics', 'MS Excel & Office Suite', 'Networking & Cyber Security'])),
        isCs: true,
      },
      {
        moduleId: 'mod-grad-ga',
        subject: 'English & General / Banking / State Awareness',
        weightage: 'Merit Section',
        topics: [
          job.sector === 'Banking' ? 'Banking & Financial Awareness' : 'Current Affairs & Static GK',
          'Reading Comprehension & Grammar',
        ],
        isCs: false,
      },
    ];
    return mods.map((m) => ({
      moduleId: m.moduleId,
      subject: m.subject,
      weightage: m.weightage,
      topics: m.topics,
      provenance: prov,
      resourceLinks: buildModuleLinks(m.subject, m.topics, m.isCs, job.title),
    }));
  }

  const mcaMods = [
    {
      moduleId: 'mod-mca-dbms',
      subject: 'DBMS, Normalization & SQL',
      weightage: 'High Weightage (20-25%)',
      topics: ['ER Diagrams & Relational Algebra', 'Normalization (1NF to BCNF)', 'SQL Joins, CTEs & Views', 'Transactions & ACID'],
      isCs: true,
    },
    {
      moduleId: 'mod-mca-cn',
      subject: 'Computer Networks & Security',
      weightage: 'High Weightage (18-22%)',
      topics: ['OSI & TCP/IP Layers', 'IPv4 CIDR Subnetting', 'Routing, TCP & HTTP/TLS', 'Network Security'],
      isCs: true,
    },
    {
      moduleId: 'mod-mca-os',
      subject: 'Operating Systems & Architecture',
      weightage: 'Core CS (15-20%)',
      topics: ['CPU Scheduling', 'Deadlocks & Semaphores', 'Virtual Memory & Paging', 'Digital Logic & COA'],
      isCs: true,
    },
    {
      moduleId: 'mod-mca-dsa',
      subject: 'Data Structures, Algorithms & Software Engineering',
      weightage: 'Core CS (20%)',
      topics: ['Trees, Graphs & Hashing', 'Sorting & Complexity', 'OOP (Python / Java / C++)', 'SDLC & Testing'],
      isCs: true,
    },
    {
      moduleId: 'mod-mca-generic',
      subject: 'Exam Pattern, Generic Aptitude & Stages',
      weightage: 'Screening / Paper-I',
      topics: job.govMeta?.examStages?.length ? job.govMeta.examStages : ['Quantitative Aptitude', 'Logical Reasoning', 'Technical Interview'],
      isCs: false,
    },
  ];
  return mcaMods.map((m) => ({
    moduleId: m.moduleId,
    subject: m.subject,
    weightage: m.weightage,
    topics: m.topics,
    provenance: prov,
    resourceLinks: buildModuleLinks(m.subject, m.topics, m.isCs, job.title),
  }));
}
