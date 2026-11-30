import {
  EligibilityGate,
  EligibilityStatus,
  JobRecord,
  MatchResult,
  UserProfile,
} from '../types';
import {
  computeSkillRelevance,
  EDUCATION_TIERS,
  inferJobEducationTier,
} from './jobFilters';

function normalize(value: string): string {
  return value.trim().toLowerCase();
}

/**
 * Deterministic, configurable weighted job matching engine.
 * Note: Returns a profile alignment score, NOT a probability of selection.
 */
export function computeJobMatch(job: JobRecord, profile: UserProfile): MatchResult {
  const userSkills = profile.skills.map(normalize);
  const allJobSkills = [...job.requiredSkills, ...job.preferredSkills];

  const matchedSkills: string[] = [];
  const partialSkills: string[] = [];
  const missingSkills: string[] = [];

  for (const skill of allJobSkills) {
    const normSkill = normalize(skill);
    if (userSkills.some((u) => u === normSkill)) {
      matchedSkills.push(skill);
    } else if (
      userSkills.some((u) => u.includes(normSkill) || normSkill.includes(u))
    ) {
      partialSkills.push(skill);
    } else {
      missingSkills.push(skill);
    }
  }

  const totalRequired = Math.max(job.requiredSkills.length, 1);
  const reqMatched = job.requiredSkills.filter((s) =>
    matchedSkills.includes(s)
  ).length;
  const reqPartial = job.requiredSkills.filter((s) =>
    partialSkills.includes(s)
  ).length;

  const directSkillsScore = Math.min(
    100,
    Math.round(((reqMatched + reqPartial * 0.5) / totalRequired) * 100)
  );
  const skillRel = computeSkillRelevance(job, profile);
  const skillsScore = Math.max(
    directSkillsScore,
    Math.round(directSkillsScore * 0.65 + skillRel.score * 0.35)
  );

  // Education alignment across 4 tiers (10th, 12th, Graduation, MCA / CS-IT)
  const jobTier = inferJobEducationTier(job);
  const enabledTiers = profile.educationTiers?.length
    ? profile.educationTiers
    : EDUCATION_TIERS;
  const userDegrees = profile.educations.map((e) =>
    `${e.degree} ${e.specialization}`.toLowerCase()
  );
  const eduMatched =
    enabledTiers.includes(jobTier) ||
    job.degreeRequirements.some((req) => {
      const r = req.toLowerCase();
      return userDegrees.some(
        (ud) =>
          ud.includes(r) ||
          (r.includes('mca') && ud.includes('mca')) ||
          (r.includes('computer') && (ud.includes('mca') || ud.includes('bca') || ud.includes('ai'))) ||
          ((r.includes('graduate') || r.includes('10th') || r.includes('12th')) && ud.length > 0)
      );
    });
  const educationScore = eduMatched ? 100 : 55;

  // Experience & fresher suitability
  const experienceScore = job.fresherEligible || job.expMinYears === 0 ? 100 : 45;

  // Career relevance
  const titleLower = job.title.toLowerCase();
  const catLower = job.category.toLowerCase();
  const roleMatches =
    profile.preferredRoles.some(
      (r) =>
        titleLower.includes(r.toLowerCase()) ||
        r.toLowerCase().includes(titleLower) ||
        catLower.includes(r.toLowerCase())
    ) ||
    profile.govInterests.some((g) => titleLower.includes(g.toLowerCase()));
  const careerRelevanceScore = roleMatches ? 95 : 65;

  // Location & work mode preference
  const locMatched =
    job.workMode === 'Remote' ||
    profile.preferredLocations.some(
      (l) =>
        l.toLowerCase() === 'anywhere in india' ||
        job.city.toLowerCase().includes(l.toLowerCase()) ||
        job.state.toLowerCase().includes(l.toLowerCase())
    );
  const locationScore = locMatched ? 100 : 60;

  // Salary preference
  const salaryScore =
    !job.salaryMaxLpa || job.salaryMaxLpa >= profile.minSalaryLpa ? 95 : 65;

  // Job type / sector preference
  const sectorMatched =
    profile.sectorPreference === 'Both' ||
    (profile.sectorPreference === 'Private' && job.sector === 'Private') ||
    (profile.sectorPreference === 'Government' && job.sector !== 'Private');
  const jobTypeScore = sectorMatched ? 100 : 50;

  const w = profile.weights;
  const totalWeight = Math.max(
    w.skills +
      w.education +
      w.experience +
      w.careerRelevance +
      w.location +
      w.salary +
      w.jobType,
    1
  );

  const weighted =
    (skillsScore * w.skills +
      educationScore * w.education +
      experienceScore * w.experience +
      careerRelevanceScore * w.careerRelevance +
      locationScore * w.location +
      salaryScore * w.salary +
      jobTypeScore * w.jobType) /
    totalWeight;

  const overallScore = Math.round(weighted);

  const explanation =
    missingSkills.length === 0
      ? `Strong alignment across required skills (${matchedSkills.slice(0, 3).join(', ')}) and ${profile.educations[0]?.degree ?? 'degree'} qualification.`
      : `Matches ${matchedSkills.length} listed skills; bridging ${missingSkills.slice(0, 2).join(', ')} will strengthen your profile fit.`;

  const improvements = missingSkills.slice(0, 3).map(
    (skill) => `Build a verifiable mini-project or complete guided practice in ${skill}.`
  );

  return {
    overallScore,
    skillRelevanceScore: skillRel.score,
    educationTier: jobTier,
    skillsScore,
    educationScore,
    experienceScore,
    careerRelevanceScore,
    locationScore,
    salaryScore,
    jobTypeScore,
    matchedSkills,
    missingSkills,
    partialSkills,
    explanation,
    improvements,
  };
}

/**
 * Gate-based eligibility evaluator.
 * Mandatory government or degree criteria act as strict gates rather than weighted points.
 */
export function evaluateEligibility(
  job: JobRecord,
  profile: UserProfile
): {
  status: EligibilityStatus;
  explanation: string;
  conditions: string[];
  missingInfo: string[];
  gates: EligibilityGate[];
  citation: string;
} {
  if (job.eligibilityOverride) {
    return job.eligibilityOverride;
  }

  const primaryEdu = profile.educations[0];
  const completedEdus = profile.educations.filter((e) => !e.isPursuing);
  const jobTier = inferJobEducationTier(job);
  const isLowerTier = jobTier !== 'MCA / CS-IT';
  const degreeLabel = primaryEdu
    ? `${primaryEdu.degree} (${primaryEdu.specialization})${primaryEdu.isPursuing ? ' - Pursuing' : ''}`
    : 'Not specified';

  const degreeMatches =
    (isLowerTier && (completedEdus.length > 0 || profile.educations.length > 0)) ||
    job.degreeRequirements.some((req) => {
      const r = req.toLowerCase();
      return (
        r.includes('mca') ||
        r.includes('any graduate') ||
        r.includes('graduation') ||
        r.includes('10th') ||
        r.includes('12th') ||
        r.includes('computer') ||
        (primaryEdu && primaryEdu.degree.toLowerCase().includes(r))
      );
    });

  const requiresMca =
    jobTier === 'MCA / CS-IT' ||
    job.degreeRequirements.some((r) => r.toLowerCase().includes('mca'));

  const gates: EligibilityGate[] = [
    {
      criterion: 'Educational Qualification',
      required: job.degreeRequirements.join(' / '),
      userValue: degreeLabel,
      passed:
        primaryEdu?.isPursuing && job.sector !== 'Private' && (requiresMca || completedEdus.length === 0)
          ? 'unclear'
          : degreeMatches,
    },
    {
      criterion: 'Experience Gate',
      required: job.fresherEligible ? 'Fresher Eligible (0+ yrs)' : `${job.expMinYears}+ yrs`,
      userValue: 'Fresher (Early Career)',
      passed: job.fresherEligible || job.expMinYears === 0,
    },
    {
      criterion: 'Nationality',
      required: 'India / Eligible Citizen',
      userValue: profile.nationality,
      passed: profile.nationality.toLowerCase() === 'india',
    },
  ];

  if (job.govMeta?.ageLimit) {
    gates.push({
      criterion: 'Age Limit Gate',
      required: `${job.govMeta.ageLimit} (Cutoff: ${job.govMeta.ageCutoffDate ?? 'See notification'})`,
      userValue: `${profile.age} yrs (${profile.category})`,
      passed: profile.age >= 20 && profile.age <= 30 ? true : 'unclear',
    });
  }

  const hasFail = gates.some((g) => g.passed === false);
  const hasUnclear = gates.some((g) => g.passed === 'unclear');

  let status: EligibilityStatus = 'Eligible';
  let explanation = 'All structured profile gates align with listed requirements.';
  const conditions: string[] = [];
  const missingInfo: string[] = [];

  if (hasFail) {
    status = 'Not Eligible';
    explanation = 'One or more mandatory criteria (experience or degree gate) are not satisfied.';
  } else if (hasUnclear) {
    status = 'Eligibility Unclear';
    explanation =
      'Eligibility unclear – verify directly from the official notification (e.g., final-year pursuing status or exact cutoff date).';
    conditions.push('Final degree completion / provisional certificate date must meet official notification cutoff.');
    missingInfo.push('Exact final semester result declaration date');
  } else if (job.sector !== 'Private') {
    status = 'Likely Eligible';
    explanation =
      'Primary degree and age indicators align; confirm final-year and category clauses directly in the official PDF.';
    conditions.push('Subject to official document verification and exact age calculation date.');
  }

  return {
    status,
    explanation,
    conditions,
    missingInfo,
    gates,
    citation: `${job.source} (${job.provenance}) — Verified ${job.verificationTimestamp}`,
  };
}
