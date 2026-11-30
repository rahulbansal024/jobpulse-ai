import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  CheckSquare,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  FileSearch,
  FileText,
  FileUp,
  GraduationCap,
  Landmark,
  ListChecks,
  Send,
  ShieldAlert,
  Sparkles,
  X,
} from 'lucide-react';
import { EducationTier, GovRegion, JobRecord, UserProfile } from '../types';
import { computeJobMatch, evaluateEligibility } from '../utils/matching';
import { resolveGovPortalGuide } from '../utils/govGuides';
import {
  computeSkillRelevance,
  EDUCATION_TIERS,
  inferJobEducationTier,
  inferJobRegion,
} from '../utils/jobFilters';
import { buildFallbackSyllabusModules } from '../utils/syllabusBuilder';
import { ProvenanceBadge } from '../components/common/ProvenanceBadge';
import { apiClient } from '../services/api';

interface GovJobsPageProps {
  jobs: JobRecord[];
  profile: UserProfile;
  onOpenJobDetail: (job: JobRecord) => void;
  onPrepareForExam: (job: JobRecord) => void;
}

interface AnalyzedPdfState {
  id: string;
  filename: string;
  ocrStatus: string;
  pageCount: number;
  extractedOfficial: Record<string, string>;
  pageCitations: Record<string, string>;
  unverifiedFields: string[];
  aiSummary: string;
  aiInferredGuidance: string[];
}

const REGION_OPTIONS: GovRegion[] = [
  'All India',
  'Rajasthan RPSC & RSSB',
  'Central & Banking',
];

const TIER_BADGE_STYLE: Record<EducationTier, string> = {
  '10th Pass': 'border-teal-200 bg-teal-50 text-teal-700 dark:border-teal-800 dark:bg-teal-950/60 dark:text-teal-300',
  '12th Pass': 'border-sky-200 bg-sky-50 text-sky-700 dark:border-sky-800 dark:bg-sky-950/60 dark:text-sky-300',
  'Graduation (Any Degree)': 'border-indigo-200 bg-indigo-50 text-indigo-700 dark:border-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300',
  'MCA / CS-IT': 'border-violet-200 bg-violet-50 text-violet-700 dark:border-violet-800 dark:bg-violet-950/60 dark:text-violet-300',
};

export const GovJobsPage: React.FC<GovJobsPageProps> = ({
  jobs,
  profile,
  onOpenJobDetail,
  onPrepareForExam,
}) => {
  const govJobs = jobs.filter((j) => j.sector !== 'Private');
  const profileTiers =
    profile.educationTiers && profile.educationTiers.length > 0
      ? profile.educationTiers
      : EDUCATION_TIERS;

  const [singleTierChip, setSingleTierChip] = useState<'All Eligible' | EducationTier>('All Eligible');
  const [statusFilter, setStatusFilter] = useState<string>('All');
  const [regionFilter, setRegionFilter] = useState<GovRegion>('All India');
  const [skillPriorityOnly, setSkillPriorityOnly] = useState<boolean>(true);
  const [expandedSyllabusJobId, setExpandedSyllabusJobId] = useState<string | null>(null);
  const [drawerJob, setDrawerJob] = useState<JobRecord | null>(null);
  const [uploadedFileName, setUploadedFileName] = useState<string | null>(null);
  const [pdfUrlInput, setPdfUrlInput] = useState('');
  const [analyzingPdf, setAnalyzingPdf] = useState(false);
  const [pdfError, setPdfError] = useState<string | null>(null);
  const [analyzedPdf, setAnalyzedPdf] = useState<AnalyzedPdfState | null>(null);
  const [qaQuestion, setQaQuestion] = useState('');
  const [qaAnswer, setQaAnswer] = useState<string | null>(null);
  const [qaCitations, setQaCitations] = useState<string[]>([]);

  const visibleGov = useMemo(() => {
    return govJobs
      .map((job) => {
        const tier = inferJobEducationTier(job);
        const region = inferJobRegion(job);
        const match = computeJobMatch(job, profile);
        const elig = evaluateEligibility(job, profile);
        const skillRel = computeSkillRelevance(job, profile);
        return { job, tier, region, match, elig, skillRel };
      })
      .filter(({ job, tier, region, skillRel }) => {
        if (singleTierChip === 'All Eligible') {
          if (!profileTiers.includes(tier)) return false;
        } else if (tier !== singleTierChip) {
          return false;
        }

        if (regionFilter !== 'All India' && region !== regionFilter) {
          return false;
        }

        const lifecycle = job.govMeta?.lifecycleStatus ?? 'Active';
        if (statusFilter === 'Active') {
          if (lifecycle !== 'Active' && lifecycle !== 'Deadline Approaching') return false;
        } else if (statusFilter !== 'All' && lifecycle !== statusFilter) {
          return false;
        }

        if (skillPriorityOnly && !skillRel.isRelevant) {
          return false;
        }

        return true;
      })
      .sort((a, b) => {
        if (skillPriorityOnly && b.skillRel.score !== a.skillRel.score) {
          return b.skillRel.score - a.skillRel.score;
        }
        return b.match.overallScore - a.match.overallScore;
      });
  }, [govJobs, profile, profileTiers, singleTierChip, regionFilter, statusFilter, skillPriorityOnly]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadedFileName(file.name);
    setAnalyzingPdf(true);
    setPdfError(null);
    const res = await apiClient.analyzeGovPdf({ file });
    setAnalyzingPdf(false);
    if ('error' in res) {
      setPdfError(res.error);
      return;
    }
    setAnalyzedPdf(res);
  };

  const handleAnalyzeUrl = async () => {
    if (!pdfUrlInput.trim()) return;
    setAnalyzingPdf(true);
    setPdfError(null);
    const res = await apiClient.analyzeGovPdf({ pdfUrl: pdfUrlInput.trim() });
    setAnalyzingPdf(false);
    if ('error' in res) {
      setPdfError(res.error);
      return;
    }
    setAnalyzedPdf(res);
  };

  const handleAskNotification = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = qaQuestion.trim();
    if (!q) return;

    if (analyzedPdf) {
      const res = await apiClient.askGovDocument(analyzedPdf.id, q);
      if (res) {
        setQaAnswer(res.answer);
        setQaCitations(res.citations);
        setQaQuestion('');
        return;
      }
    }

    setQaAnswer(
      `No uploaded PDF analyzed yet for "${uploadedFileName ?? (pdfUrlInput || 'Notification')}". Upload an official PDF above (with FastAPI running on port 8000) to query exact clauses with page citations.`
    );
    setQaCitations([]);
    setQaQuestion('');
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Landmark className="h-5 w-5 text-emerald-600" />
            <h1 className="text-lg font-bold text-slate-900 dark:text-white">
              Gov Jobs & Upcoming Exams (10th, 12th, Grad & MCA)
            </h1>
          </div>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Skill-matched across Computer Operations, SQL, Data Analysis & CS/IT — covering SSC, RRB, IBPS, NIC, ISRO, DRDO, C-DAC, RPSC & RSSB.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setSkillPriorityOnly((v) => !v)}
          className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition-colors ${
            skillPriorityOnly
              ? 'border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
              : 'border-slate-200 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
          }`}
        >
          <Sparkles className="h-3.5 w-3.5" />
          {skillPriorityOnly ? 'Computer/Data/IT Skill Filter: ON' : 'Skill Filter: OFF'}
        </button>
      </div>

      {/* Multi-Level Education, Status & Region Filter Bar */}
      <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-3.5 shadow-card dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500">
              <GraduationCap className="h-3.5 w-3.5 text-brand-600" />
              Education Tier:
            </span>
            {(['All Eligible', ...EDUCATION_TIERS] as const).map((tierOption) => (
              <button
                key={tierOption}
                type="button"
                onClick={() => setSingleTierChip(tierOption)}
                className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                  singleTierChip === tierOption
                    ? 'bg-brand-600 text-white'
                    : 'border border-slate-200 bg-slate-50 text-slate-600 hover:border-blue-300 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                {tierOption}
              </button>
            ))}
          </div>

          <span className="text-[11px] font-medium text-slate-500">
            Showing <strong>{visibleGov.length}</strong> exams ({profileTiers.length}/4 tiers enabled in Profile)
          </span>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-semibold text-slate-500">Status:</span>
            {['All', 'Active', 'Upcoming'].map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                  statusFilter === st
                    ? 'bg-emerald-600 text-white'
                    : 'border border-slate-200 bg-slate-50 text-slate-600 hover:border-emerald-300 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                {st}
              </button>
            ))}
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              aria-label="Filter by lifecycle status"
              className="rounded-lg border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium dark:border-slate-700 dark:bg-slate-800"
            >
              <option value="All">All Lifecycles</option>
              <option value="Active">Active (Incl. Deadline Soon)</option>
              <option value="Upcoming">Upcoming</option>
              <option value="Admit Card">Admit Card</option>
              <option value="Interview Scheduled">Interview Scheduled</option>
              <option value="Result Announced">Result Announced</option>
              <option value="Deadline Approaching">Deadline Approaching</option>
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-semibold text-slate-500">Region:</span>
            {REGION_OPTIONS.map((reg) => (
              <button
                key={reg}
                type="button"
                onClick={() => setRegionFilter(reg)}
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                  regionFilter === reg
                    ? 'bg-indigo-600 text-white'
                    : 'border border-slate-200 bg-slate-50 text-slate-600 hover:border-indigo-300 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                {reg}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Gov Cards */}
      <div className="space-y-3">
        {visibleGov.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center dark:border-slate-700 dark:bg-slate-900">
            <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
              No government exams matched your selected filters
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Try switching Education Tier to &quot;All Eligible&quot;, Status to &quot;All&quot;, or Region to &quot;All India&quot;.
            </p>
          </div>
        ) : (
          visibleGov.map(({ job, tier, region, elig, skillRel }) => {
            const guide = resolveGovPortalGuide(job);
            const notificationUrl = job.officialNotificationUrl ?? job.sourceUrl ?? job.officialApplyUrl;
            const syllabusModules = buildFallbackSyllabusModules(job);
            const syllabusExpanded = expandedSyllabusJobId === job.id;

            return (
              <div
                key={job.id}
                className="rounded-xl border border-slate-200 bg-white p-4 shadow-card dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                        {job.title}
                      </h2>
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${TIER_BADGE_STYLE[tier]}`}
                      >
                        {tier}
                      </span>
                      <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                        Skill Match {skillRel.score}%
                      </span>
                      <ProvenanceBadge tag={job.provenance} />
                      {job.govMeta && (
                        <span
                          className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                            job.govMeta.lifecycleStatus === 'Result Announced'
                              ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                              : job.govMeta.lifecycleStatus === 'Admit Card'
                                ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300'
                                : job.govMeta.lifecycleStatus === 'Upcoming'
                                  ? 'bg-sky-50 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300'
                                  : 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                          }`}
                        >
                          {job.govMeta.lifecycleStatus}
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      Conducting Body: <strong className="text-slate-700 dark:text-slate-200">{job.organization}</strong> ·{' '}
                      Region: <strong className="text-slate-700 dark:text-slate-200">{region}</strong> · Portal: {guide.portalName}
                    </p>
                    {job.requiredSkills.length > 0 && (
                      <div className="mt-1.5 flex flex-wrap gap-1">
                        {job.requiredSkills.slice(0, 5).map((sk) => (
                          <span
                            key={sk}
                            className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] font-medium text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                          >
                            {sk}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onPrepareForExam(job)}
                      className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
                    >
                      <BookOpen className="h-3.5 w-3.5" />
                      Prepare for This Exam
                    </button>
                    <button
                      type="button"
                      onClick={() => setDrawerJob(job)}
                      className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-xs font-semibold text-brand-700 hover:bg-blue-100 dark:border-blue-800 dark:bg-blue-950/50 dark:text-blue-300"
                    >
                      <ListChecks className="h-3.5 w-3.5" />
                      How to Apply & Details
                    </button>
                    <a
                      href={notificationUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                    >
                      <FileText className="h-3.5 w-3.5" />
                      Notification
                    </a>
                    <a
                      href={job.officialApplyUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 rounded-lg bg-brand-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-700"
                    >
                      Apply Now
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                </div>

                <div className="mt-3 grid grid-cols-1 gap-2.5 rounded-lg bg-slate-50 p-3 text-xs sm:grid-cols-2 lg:grid-cols-4 dark:bg-slate-800/50">
                  <div>
                    <span className="text-[11px] text-slate-400">Education Eligibility</span>
                    <p className="font-medium text-slate-800 dark:text-slate-200">
                      {job.degreeRequirements.join(', ') || tier}
                    </p>
                  </div>
                  <div>
                    <span className="text-[11px] text-slate-400">Age Limit</span>
                    <p className="font-medium text-slate-800 dark:text-slate-200">
                      {guide.defaultAge}
                    </p>
                  </div>
                  <div>
                    <span className="text-[11px] text-slate-400">Vacancies & Pay Scale</span>
                    <p className="font-medium text-slate-800 dark:text-slate-200">
                      {job.govMeta?.vacancyCount ?? 'Check PDF'} · {job.govMeta?.payLevel ?? job.salaryLabel}
                    </p>
                  </div>
                  <div>
                    <span className="text-[11px] text-slate-400">Application Fee</span>
                    <p className="font-medium text-slate-800 dark:text-slate-200">
                      {guide.defaultFee}
                    </p>
                  </div>
                  <div className="sm:col-span-2">
                    <span className="text-[11px] text-slate-400">Selection Process</span>
                    <p className="font-medium text-slate-800 dark:text-slate-200">
                      {guide.defaultSelection.join(' -> ')}
                    </p>
                  </div>
                  <div>
                    <span className="text-[11px] text-slate-400">Important Dates</span>
                    <p className="font-medium text-slate-800 dark:text-slate-200">
                      Posted {job.postedDate} · {job.deadlineDate ? `Due ${job.deadlineDate}` : 'Check Official PDF'}
                    </p>
                  </div>
                  <div>
                    <span className="text-[11px] text-slate-400">Gate Eligibility</span>
                    <p className="font-semibold text-amber-700 dark:text-amber-300">
                      {elig.status}
                    </p>
                  </div>
                </div>

                {/* Inline Expandable Syllabus & Step-by-Step Guide Preview */}
                <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 text-[11px] dark:border-slate-800">
                  <span className="text-slate-500">
                    <strong>Syllabus Modules ({syllabusModules.length}):</strong>{' '}
                    {syllabusModules.map((m) => m.subject).join(' · ')}
                  </span>
                  <button
                    type="button"
                    onClick={() => setExpandedSyllabusJobId(syllabusExpanded ? null : job.id)}
                    className="inline-flex items-center gap-1 font-semibold text-brand-600 hover:underline dark:text-blue-400"
                  >
                    {syllabusExpanded ? (
                      <>
                        Hide Syllabus & Steps <ChevronUp className="h-3.5 w-3.5" />
                      </>
                    ) : (
                      <>
                        Preview Syllabus & Apply Steps <ChevronDown className="h-3.5 w-3.5" />
                      </>
                    )}
                  </button>
                </div>

                {syllabusExpanded && (
                  <div className="mt-3 space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-700 dark:bg-slate-800/40">
                    <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
                      {syllabusModules.map((mod) => (
                        <div
                          key={mod.moduleId}
                          className="rounded-lg border border-slate-200 bg-white p-2.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-slate-900 dark:text-white">{mod.subject}</span>
                            <span className="text-[10px] font-medium text-indigo-600 dark:text-indigo-300">
                              {mod.weightage}
                            </span>
                          </div>
                          <p className="mt-1 text-[11px] text-slate-600 dark:text-slate-300">
                            {mod.topics.join(' · ')}
                          </p>
                        </div>
                      ))}
                    </div>
                    <div className="rounded-lg border border-blue-200 bg-white p-2.5 text-xs dark:border-blue-900/50 dark:bg-slate-900">
                      <p className="font-bold text-slate-900 dark:text-white">
                        Quick How-to-Apply Steps ({guide.portalName}):
                      </p>
                      <ol className="mt-1.5 list-decimal space-y-1 pl-4 text-[11px] text-slate-600 dark:text-slate-300">
                        {guide.howToApplySteps.slice(0, 4).map((st, idx) => (
                          <li key={idx}>{st}</li>
                        ))}
                      </ol>
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Government Notification PDF Analyzer Workspace */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-card dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-2">
          <FileSearch className="h-5 w-5 text-brand-600" />
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">
            Government Notification PDF Analyzer
          </h2>
          <ProvenanceBadge tag="AI-Extracted" />
        </div>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          Upload an official notification PDF or supply a permitted official PDF URL. Missing or scanned fields are marked Unverified rather than guessed.
        </p>

        <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
          <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50/70 p-4 text-center hover:border-brand-600 dark:border-slate-700 dark:bg-slate-800/40">
            <FileUp className="h-5 w-5 text-brand-600" />
            <span className="mt-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
              {uploadedFileName ? `Selected: ${uploadedFileName}` : 'Upload Official Notification PDF'}
            </span>
            <span className="mt-0.5 text-[11px] text-slate-400">
              {analyzingPdf ? 'Extracting PDF & checking citations...' : 'Max 15 MB · Page-cited pypdf + OCR detection'}
            </span>
            <input type="file" accept=".pdf" onChange={handleFileChange} className="hidden" />
          </label>

          <div className="flex flex-col justify-between rounded-xl border border-slate-200 p-4 dark:border-slate-800">
            <div>
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                Or Official PDF URL (Permitted Official Domains)
              </label>
              <div className="mt-2 flex gap-2">
                <input
                  type="url"
                  value={pdfUrlInput}
                  onChange={(e) => setPdfUrlInput(e.target.value)}
                  placeholder="https://www.ibps.in/..."
                  className="flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                />
                <button
                  type="button"
                  disabled={analyzingPdf}
                  onClick={handleAnalyzeUrl}
                  className="rounded-lg bg-brand-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-700 disabled:opacity-50"
                >
                  Analyze
                </button>
              </div>
            </div>
            <div className="mt-3 flex items-center gap-2 text-[11px] text-amber-700 dark:text-amber-300">
              <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
              <span>
                {pdfError
                  ? pdfError
                  : analyzedPdf
                    ? `Analyzed ${analyzedPdf.filename} (${analyzedPdf.pageCount} pages · ${analyzedPdf.ocrStatus})`
                    : 'Unextracted or scanned fields are marked Unverified rather than guessed.'}
              </span>
            </div>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-3">
          <div className="rounded-lg border border-emerald-200 bg-emerald-50/50 p-3 text-xs dark:border-emerald-900 dark:bg-emerald-950/20">
            <p className="font-semibold text-emerald-800 dark:text-emerald-300">
              1. Extracted Official Info
            </p>
            {analyzedPdf ? (
              <div className="mt-1.5 space-y-1 text-[11px] text-slate-700 dark:text-slate-300">
                {Object.entries(analyzedPdf.extractedOfficial)
                  .filter(([k]) => !analyzedPdf.unverifiedFields.includes(k))
                  .slice(0, 6)
                  .map(([k, v]) => (
                    <p key={k}>
                      <strong>{k.replace(/_/g, ' ')}:</strong> {v}{' '}
                      <span className="text-emerald-700">({analyzedPdf.pageCitations[k]})</span>
                    </p>
                  ))}
                {analyzedPdf.unverifiedFields.length > 0 && (
                  <p className="text-amber-700 dark:text-amber-300">
                    Unverified fields ({analyzedPdf.unverifiedFields.length}):{' '}
                    {analyzedPdf.unverifiedFields.slice(0, 4).join(', ')}
                  </p>
                )}
              </div>
            ) : (
              <p className="mt-1 text-slate-600 dark:text-slate-300">
                Organization, Post Names, Age Limit, Qualification & Application Dates with page citations (e.g., Page 1).
              </p>
            )}
          </div>
          <div className="rounded-lg border border-blue-200 bg-blue-50/50 p-3 text-xs dark:border-blue-900 dark:bg-blue-950/20">
            <p className="font-semibold text-blue-800 dark:text-blue-300">
              2. AI-Generated Summary
            </p>
            <p className="mt-1 text-slate-600 dark:text-slate-300">
              {analyzedPdf
                ? analyzedPdf.aiSummary
                : 'Plain-English breakdown of selection stages, fee waivers, and document checklist.'}
            </p>
          </div>
          <div className="rounded-lg border border-amber-200 bg-amber-50/50 p-3 text-xs dark:border-amber-900 dark:bg-amber-950/20">
            <p className="font-semibold text-amber-800 dark:text-amber-300">
              3. AI-Inferred Prep Guidance
            </p>
            {analyzedPdf ? (
              <ul className="mt-1 space-y-1 text-[11px] text-slate-600 dark:text-slate-300">
                {analyzedPdf.aiInferredGuidance.map((g, idx) => (
                  <li key={idx}>• {g}</li>
                ))}
              </ul>
            ) : (
              <p className="mt-1 text-slate-600 dark:text-slate-300">
                Recommended daily study split & topic priority based on exam weightage.
              </p>
            )}
          </div>
        </div>

        <form onSubmit={handleAskNotification} className="mt-4 flex gap-2">
          <input
            type="text"
            value={qaQuestion}
            onChange={(e) => setQaQuestion(e.target.value)}
            placeholder="Ask about this notification (e.g. Is final-year MCA eligible?)..."
            className="flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
          />
          <button
            type="submit"
            className="inline-flex items-center gap-1 rounded-lg bg-brand-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-brand-700"
          >
            <Send className="h-3.5 w-3.5" />
            Ask
          </button>
        </form>
        {qaAnswer && (
          <div className="mt-2.5 rounded-lg bg-slate-50 p-3 text-xs text-slate-700 dark:bg-slate-800 dark:text-slate-200">
            <p>{qaAnswer}</p>
            {qaCitations.length > 0 && (
              <ul className="mt-1.5 space-y-0.5 text-[11px] text-slate-500">
                {qaCitations.map((c, idx) => (
                  <li key={idx}>• {c}</li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>

      {/* Gov Job Full Details & Step-by-Step How to Apply Drawer/Modal */}
      {drawerJob && (() => {
        const guide = resolveGovPortalGuide(drawerJob);
        const elig = evaluateEligibility(drawerJob, profile);
        const tier = inferJobEducationTier(drawerJob);
        const notifUrl = drawerJob.officialNotificationUrl ?? drawerJob.sourceUrl ?? drawerJob.officialApplyUrl;
        const syllabusModules = buildFallbackSyllabusModules(drawerJob);

        return (
          <div
            className="fixed inset-0 z-50 flex justify-end bg-slate-950/60 backdrop-blur-xs"
            onClick={() => setDrawerJob(null)}
          >
            <div
              className="h-full w-full max-w-2xl overflow-y-auto border-l border-slate-200 bg-white p-5 shadow-2xl dark:border-slate-700 dark:bg-slate-900"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3.5 dark:border-slate-800">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-base font-bold text-slate-900 dark:text-white">
                      {drawerJob.title}
                    </h2>
                    <span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${TIER_BADGE_STYLE[tier]}`}>
                      {tier}
                    </span>
                    <ProvenanceBadge tag={drawerJob.provenance} />
                  </div>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    Conducting Body: <strong className="text-slate-700 dark:text-slate-200">{drawerJob.organization}</strong>
                  </p>
                  <p className="mt-0.5 text-[11px] font-medium text-brand-600 dark:text-blue-400">
                    {guide.portalName}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setDrawerJob(null)}
                  aria-label="Close recruitment guide"
                  className="rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-2 rounded-xl border border-blue-200 bg-blue-50/60 p-3 dark:border-blue-900/50 dark:bg-blue-950/20">
                <a
                  href={drawerJob.officialApplyUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-brand-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-brand-700"
                >
                  Apply on Official Portal
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
                <a
                  href={notifUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  <FileText className="h-3.5 w-3.5" />
                  Official Notification
                </a>
                <button
                  type="button"
                  onClick={() => {
                    const target = drawerJob;
                    setDrawerJob(null);
                    onPrepareForExam(target);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
                >
                  <BookOpen className="h-3.5 w-3.5" />
                  Prepare for This Exam
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const target = drawerJob;
                    setDrawerJob(null);
                    onOpenJobDetail(target);
                  }}
                  className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  Job Detail Page
                </button>
              </div>

              {/* Full JD & Eligibility Breakdown */}
              <div className="mt-4 space-y-3">
                <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  Full JD & Eligibility Breakdown
                </h3>
                <div className="grid grid-cols-1 gap-2.5 rounded-xl bg-slate-50 p-3.5 text-xs sm:grid-cols-2 dark:bg-slate-800/50">
                  <div>
                    <span className="text-[11px] text-slate-400">Post Name</span>
                    <p className="font-semibold text-slate-800 dark:text-slate-100">{drawerJob.title}</p>
                  </div>
                  <div>
                    <span className="text-[11px] text-slate-400">Conducting Body</span>
                    <p className="font-semibold text-slate-800 dark:text-slate-100">{drawerJob.organization}</p>
                  </div>
                  <div>
                    <span className="text-[11px] text-slate-400">Education Eligibility</span>
                    <p className="font-medium text-slate-800 dark:text-slate-200">
                      {drawerJob.degreeRequirements.join(', ') || tier}
                    </p>
                  </div>
                  <div>
                    <span className="text-[11px] text-slate-400">Age Limit</span>
                    <p className="font-medium text-slate-800 dark:text-slate-200">{guide.defaultAge}</p>
                  </div>
                  <div>
                    <span className="text-[11px] text-slate-400">Vacancies</span>
                    <p className="font-medium text-slate-800 dark:text-slate-200">
                      {drawerJob.govMeta?.vacancyCount ?? 'Verify count in Official Notification'}
                    </p>
                  </div>
                  <div>
                    <span className="text-[11px] text-slate-400">Pay Scale</span>
                    <p className="font-medium text-slate-800 dark:text-slate-200">
                      {drawerJob.govMeta?.payLevel ?? drawerJob.salaryLabel}
                    </p>
                  </div>
                  <div>
                    <span className="text-[11px] text-slate-400">Application Fee</span>
                    <p className="font-medium text-slate-800 dark:text-slate-200">{guide.defaultFee}</p>
                  </div>
                  <div>
                    <span className="text-[11px] text-slate-400">Important Dates</span>
                    <p className="font-medium text-slate-800 dark:text-slate-200">
                      Posted: {drawerJob.postedDate}
                      {drawerJob.deadlineDate ? ` · Last Date: ${drawerJob.deadlineDate}` : ' · Verify dates on portal'}
                      {drawerJob.examDate ? ` · Exam: ${drawerJob.examDate}` : ''}
                    </p>
                  </div>
                  <div className="sm:col-span-2">
                    <span className="text-[11px] text-slate-400">Selection Process</span>
                    <p className="font-medium text-slate-800 dark:text-slate-200">
                      {guide.defaultSelection.join(' -> ')}
                    </p>
                  </div>
                </div>

                <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                  {drawerJob.description}
                </p>

                <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-3 text-xs dark:border-amber-900/50 dark:bg-amber-950/20">
                  <p className="font-semibold text-amber-800 dark:text-amber-300">
                    Your Profile Gate Status: {elig.status}
                  </p>
                  <p className="mt-1 text-slate-700 dark:text-slate-300">{elig.explanation}</p>
                  {elig.gates.length > 0 && (
                    <div className="mt-2 space-y-1">
                      {elig.gates.map((g, idx) => (
                        <div key={idx} className="text-[11px] text-slate-600 dark:text-slate-300">
                          <strong>{g.criterion}:</strong> {g.required} (You: {g.userValue})
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Full Module-by-Module Syllabus */}
              <div className="mt-5 space-y-2.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <BookOpen className="h-4 w-4 text-indigo-600" />
                    <h3 className="text-xs font-bold uppercase tracking-wide text-slate-700 dark:text-slate-200">
                      Full Module-by-Module Syllabus
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const target = drawerJob;
                      setDrawerJob(null);
                      onPrepareForExam(target);
                    }}
                    className="text-xs font-semibold text-indigo-600 hover:underline dark:text-indigo-400"
                  >
                    Open Interactive Checklist in Prep Center →
                  </button>
                </div>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {syllabusModules.map((mod) => (
                    <div
                      key={mod.moduleId}
                      className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 text-xs dark:border-slate-800 dark:bg-slate-800/50"
                    >
                      <p className="font-bold text-slate-900 dark:text-white">{mod.subject}</p>
                      <p className="text-[10px] font-medium text-indigo-600 dark:text-indigo-300">{mod.weightage}</p>
                      <ul className="mt-1.5 space-y-0.5 text-[11px] text-slate-600 dark:text-slate-300">
                        {mod.topics.map((t) => (
                          <li key={t}>• {t}</li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              </div>

              {/* Numbered Step-by-Step How to Apply */}
              <div className="mt-5 space-y-2.5">
                <div className="flex items-center gap-2">
                  <ListChecks className="h-4 w-4 text-brand-600" />
                  <h3 className="text-xs font-bold uppercase tracking-wide text-slate-700 dark:text-slate-200">
                    How to Apply (Step-by-Step)
                  </h3>
                </div>
                <ol className="space-y-2">
                  {guide.howToApplySteps.map((stepText, idx) => (
                    <li
                      key={idx}
                      className="flex items-start gap-2.5 rounded-lg border border-slate-200 bg-slate-50/70 p-2.5 text-xs text-slate-700 dark:border-slate-800 dark:bg-slate-800/50 dark:text-slate-200"
                    >
                      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand-600 text-[11px] font-bold text-white">
                        {idx + 1}
                      </span>
                      <span className="leading-relaxed">{stepText}</span>
                    </li>
                  ))}
                </ol>
              </div>

              {/* Documents to Keep Ready Checklist */}
              <div className="mt-5 space-y-2">
                <div className="flex items-center gap-2">
                  <CheckSquare className="h-4 w-4 text-emerald-600" />
                  <h3 className="text-xs font-bold uppercase tracking-wide text-slate-700 dark:text-slate-200">
                    Documents to Keep Ready
                  </h3>
                </div>
                <ul className="space-y-1.5 rounded-xl border border-emerald-200 bg-emerald-50/40 p-3 text-xs text-slate-700 dark:border-emerald-900/50 dark:bg-emerald-950/20 dark:text-slate-200">
                  {guide.documentsChecklist.map((doc, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <CheckSquare className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                      <span>{doc}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
};
