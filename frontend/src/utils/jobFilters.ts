import { JobRecord } from '../types';

const NOISE_TITLE_RE =
  /\b(office\s+assistant|wordpress|photoshop|telecaller|tele[-\s]*sales|data\s+entry|back\s+office|receptionist|front\s+desk|field\s+sales|bpo|voice\s+process|graphic\s+designer|video\s+editor|content\s+writer|delivery\s+partner|driver|peon|housekeeping|security\s+guard)\b/i;

const SENIOR_TITLE_RE =
  /\b(senior\s+|sr\.?\s+|principal\s+|staff\s+|director\s+|vp\s+|head\s+of\s+|architect\b|(?:5|6|7|8|9|10)\+?\s*(?:to\s*\d+\s*)?years?)\b/i;

const TARGET_ANALYST_TECH_RE =
  /\b(data\s*analyst|business\s*analyst|product\s*analyst|sql\s*(?:\/\s*)?(?:bi\s*)?analyst|bi\s*analyst|business\s*intelligence|mis\s*analyst|analytics|ai\b|ml\b|machine\s*learning|data\s*science|software|python|developer|full\s*stack|cloud)\b/i;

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
