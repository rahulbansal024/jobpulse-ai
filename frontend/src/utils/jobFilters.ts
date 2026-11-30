import { EducationTier, GovRegion, JobRecord, UserProfile } from '../types';

export const EDUCATION_TIERS: EducationTier[] = [
  '10th Pass',
  '12th Pass',
  'Graduation (Any Degree)',
  'MCA / CS-IT',
];

const NOISE_TITLE_RE =
  /\b(office\s+assistant|wordpress|photoshop|telecaller|tele[-\s]*sales|data\s+entry|back\s+office|receptionist|front\s+desk|field\s+sales|bpo|voice\s+process|graphic\s+designer|video\s+editor|content\s+writer|delivery\s+partner|driver|peon|housekeeping|security\s+guard)\b/i;

const SENIOR_TITLE_RE =
  /\b(senior\s+|sr\.?\s+|principal\s+|staff\s+|director\s+|vp\s+|head\s+of\s+|architect\b|(?:5|6|7|8|9|10)\+?\s*(?:to\s*\d+\s*)?years?)\b/i;

const TARGET_ANALYST_TECH_RE =
  /\b(data\s*analyst|business\s*analyst|product\s*analyst|sql\s*(?:\/\s*)?(?:bi\s*)?analyst|bi\s*analyst|business\s*intelligence|mis\s*(?:analyst|executive)|data\s*operations|analytics|ai\b|ml\b|machine\s*learning|data\s*science|software|python|developer|full\s*stack|cloud)\b/i;

const CORE_COMPUTER_TERMS = [
  'sql',
  'python',
  'power bi',
  'excel',
  'ms excel',
  'data analysis',
  'data analytics',
  'data operations',
  'computer operations',
  'computer knowledge',
  'computer fundamentals',
  'office automation',
  'ms office',
  'dbms',
  'database',
  'computer networks',
  'networking',
  'operating systems',
  'linux',
  'pandas',
  'numpy',
  'tableau',
  'mis',
  'deo',
  'data entry operator',
  'typing',
  'informatics',
  'programmer',
  'it officer',
  'software',
  'data structures',
  'algorithms',
  'cyber security',
  'cloud',
  'fastapi',
  'react',
  'typescript',
  'java',
  'c++',
  'machine learning',
  'statistics',
  'reporting',
  'analytics',
  'rscit',
  'copa',
];

const NON_COMPUTER_UNRELATED_RE =
  /\b(driver|peon|housekeeping|sweeper|cook|gardener|mali|constable\s+gd|security\s+guard|chowkidar|delivery\s+partner|field\s+sales|telecaller|wireman|plumber|carpenter|mason)\b/i;

export function inferJobEducationTier(job: JobRecord): EducationTier {
  if (job.educationTier && EDUCATION_TIERS.includes(job.educationTier)) {
    return job.educationTier;
  }
  const hay = `${job.title} ${job.degreeRequirements.join(' ')} ${job.description}`.toLowerCase();
  if (/\b(10th|matriculation|ssc mts|court attendant|copa|computer apprentice)\b/.test(hay)) {
    return '10th Pass';
  }
  if (/\b(12th|10\+2|higher secondary|chsl|ldc|ntpc 12th|cet \(12th|12th level)\b/.test(hay)) {
    return '12th Pass';
  }
  if (/\b(ssc cgl|cgl|ibps po|ibps clerk|ntpc graduate|cet \(grad|graduate level|informatics assistant|suchna sahayak|mis executive)\b/.test(hay)) {
    return 'Graduation (Any Degree)';
  }
  if (/\b(mca|b\.tech|b\.e\.|m\.sc \(cs|m\.sc \(it|scientist|programmer|it officer|computer instructor|c-dac|cdac|psu it|full stack|machine learning)\b/.test(hay)) {
    return 'MCA / CS-IT';
  }
  return 'Graduation (Any Degree)';
}

export function inferJobRegion(job: JobRecord): GovRegion {
  if (job.region === 'Rajasthan RPSC & RSSB' || job.region === 'Central & Banking' || job.region === 'All India') {
    return job.region;
  }
  const hay = `${job.title} ${job.company} ${job.organization} ${job.state}`.toLowerCase();
  if (hay.includes('rajasthan') || hay.includes('rpsc') || hay.includes('rssb') || hay.includes('rsmssb')) {
    return 'Rajasthan RPSC & RSSB';
  }
  if (
    job.sector === 'Banking' ||
    job.sector === 'PSU' ||
    /\b(ibps|sbi|rbi|ssc|rrb|upsc|nic|nielit|isro|drdo|c-dac|cdac|central)\b/.test(hay)
  ) {
    return 'Central & Banking';
  }
  return 'All India';
}

export function computeSkillRelevance(
  job: JobRecord,
  profile: UserProfile
): { score: number; matchedCore: string[]; isRelevant: boolean } {
  const hay = `${job.title} ${job.category} ${job.description} ${job.requiredSkills.join(' ')} ${job.preferredSkills.join(' ')}`.toLowerCase();
  if (
    NON_COMPUTER_UNRELATED_RE.test(job.title) &&
    !['computer', 'sql', 'python', 'excel', 'data', 'it ', 'mis', 'deo'].some((t) => hay.includes(t))
  ) {
    return { score: 15, matchedCore: [], isRelevant: false };
  }

  const matchedCore = CORE_COMPUTER_TERMS.filter((term) => hay.includes(term));
  const userHits = profile.skills.filter((sk) => hay.includes(sk.toLowerCase()));

  let score = 25;
  if (matchedCore.length > 0) score += Math.min(45, matchedCore.length * 11);
  if (userHits.length > 0) score += Math.min(30, userHits.length * 8);

  return {
    score: Math.min(100, score),
    matchedCore: matchedCore.slice(0, 6),
    isRelevant: matchedCore.length > 0 || userHits.length > 0,
  };
}

export function isIrrelevantPrivateNoise(job: JobRecord): boolean {
  if (job.sector !== 'Private') return false;
  if (NOISE_TITLE_RE.test(job.title)) return true;
  if (job.expMinYears > 2) return true;
  if (SENIOR_TITLE_RE.test(job.title)) return true;
  if (/\b(?:minimum|at\s+least|requires?)\s+(?:[5-9]|1\d)\+?\s*years?\b/i.test(job.description)) {
    return true;
  }
  return false;
}

export function matchesMcaAnalystTarget(job: JobRecord): boolean {
  if (job.sector !== 'Private') return true;
  if (isIrrelevantPrivateNoise(job)) return false;
  const hay = `${job.title} ${job.category} ${job.requiredSkills.join(' ')} ${job.degreeRequirements.join(' ')}`;
  return TARGET_ANALYST_TECH_RE.test(hay);
}

export function formatExperienceLabel(job: JobRecord): string {
  if (job.expMinYears === 0 && job.expMaxYears <= 2) {
    return job.expMaxYears === 0 ? 'Fresher (0 yrs)' : `Fresher (0–${job.expMaxYears} yrs)`;
  }
  if (job.fresherEligible && job.expMinYears <= 1) {
    return `Fresher / ${job.expMinYears}–${Math.max(job.expMaxYears, 2)} yrs`;
  }
  return `${job.expMinYears}–${job.expMaxYears} yrs`;
}
