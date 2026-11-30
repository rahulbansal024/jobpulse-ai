import React, { useState } from 'react';
import {
  ArrowLeft,
  Bookmark,
  CheckCircle2,
  ExternalLink,
  Kanban,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  XCircle,
  AlertTriangle,
} from 'lucide-react';
import { JobRecord, NavPage, UserProfile } from '../types';
import { computeJobMatch, evaluateEligibility } from '../utils/matching';
import { MatchRing } from '../components/common/MatchRing';
import { ProvenanceBadge } from '../components/common/ProvenanceBadge';
import { apiClient } from '../services/api';

interface JobDetailPageProps {
  job: JobRecord;
  allJobs: JobRecord[];
  profile: UserProfile;
  isSaved: boolean;
  onToggleSave: (jobId: string) => void;
  onBack: () => void;
  onAddToTracker: (job: JobRecord) => void;
  onSelectSimilar: (job: JobRecord) => void;
  onPrepareForJob?: (job: JobRecord) => void;
  onNavigate: (page: NavPage) => void;
}

export const JobDetailPage: React.FC<JobDetailPageProps> = ({
  job,
  allJobs,
  profile,
  isSaved,
  onToggleSave,
  onBack,
  onAddToTracker,
  onSelectSimilar,
  onPrepareForJob,
  onNavigate,
}) => {
  const [tab, setTab] = useState<'overview' | 'eligibility' | 'prep' | 'trust'>('overview');
  const [trackedNotice, setTrackedNotice] = useState(false);
  const [semanticInfo, setSemanticInfo] = useState<{
    provider: string;
    provenance: string;
    summary: string;
    soft_skills?: string[];
  } | null>(null);
  const [semanticMsg, setSemanticMsg] = useState<string | null>(null);

  const handleRunSemantic = async () => {
    if (job.id.startsWith('job-')) {
      setSemanticInfo({
        provider: 'client_deterministic',
        provenance: 'Sample Preview Breakdown',
        summary: job.description,
      });
      setSemanticMsg(null);
      return;
    }
    setSemanticMsg('Analyzing JD...');
    const res = await apiClient.semanticAnalyzeJob(job.id);
    if (!res) {
      setSemanticMsg('Local deterministic analysis active (connect FastAPI backend for DB-persisted & LLM-backed JD breakdown).');
      return;
    }
    setSemanticInfo(res);
    setSemanticMsg(null);
  };

  const match = computeJobMatch(job, profile);
  const eligibility = evaluateEligibility(job, profile);
  const similarJobs = allJobs
    .filter((j) => j.id !== job.id && j.trustRiskLevel !== 'High Risk')
    .slice(0, 2);

  return (
    <div className="space-y-4">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Back to opportunities
      </button>

      {/* Hero Card */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-card dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div
              className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl text-sm font-bold text-white ${job.logoBg}`}
            >
              {job.logoText}
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-lg font-bold text-slate-900 dark:text-white">
                  {job.title}
                </h1>
                <ProvenanceBadge tag={job.provenance} />
              </div>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                {job.organization} · {job.city} ({job.workMode}) · {job.employmentType}
              </p>
              <div className="mt-2 flex flex-wrap gap-2 text-xs">
                <span className="rounded-md bg-slate-100 px-2 py-0.5 font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                  {job.salaryLabel}
                </span>
                <span className="rounded-md bg-slate-100 px-2 py-0.5 font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                  {job.expMinYears === 0 && job.expMaxYears <= 2
                    ? `Fresher (0–${Math.max(job.expMaxYears, 2)} yrs)`
                    : `${job.expMinYears}–${job.expMaxYears} yrs exp`}
                </span>
                <span className="rounded-md bg-slate-100 px-2 py-0.5 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                  Education: {job.degreeRequirements.join(', ') || 'Graduate'}
                </span>
                <span className="rounded-md bg-slate-100 px-2 py-0.5 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                  Posted: {job.postedDate}
                </span>
                {job.deadlineDate && (
                  <span className="rounded-md bg-amber-50 px-2 py-0.5 font-medium text-amber-700 dark:bg-amber-950/50 dark:text-amber-300">
                    Deadline: {job.deadlineDate}
                  </span>
                )}
              </div>
              {job.requiredSkills.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {job.requiredSkills.map((sk) => (
                    <span
                      key={sk}
                      className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                    >
                      {sk}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-col items-end gap-2.5">
            <MatchRing score={match.overallScore} size={48} />
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => onToggleSave(job.id)}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
              >
                <Bookmark className={`h-3.5 w-3.5 ${isSaved ? 'fill-brand-600 text-brand-600' : ''}`} />
                {isSaved ? 'Saved' : 'Save'}
              </button>
              <button
                type="button"
                onClick={() => {
                  onAddToTracker(job);
                  setTrackedNotice(true);
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-brand-600 hover:bg-blue-100 dark:border-blue-800 dark:bg-blue-950/50 dark:text-blue-300"
              >
                <Kanban className="h-3.5 w-3.5" />
                {trackedNotice ? 'Added to Tracker' : 'Track Application'}
              </button>
              <a
                href={job.officialApplyUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 rounded-lg bg-brand-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-brand-700"
              >
                Apply Now
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </div>
          </div>
        </div>

        {/* Sub-Navigation Tabs */}
        <div className="mt-5 flex flex-wrap gap-4 border-b border-slate-100 pb-2 dark:border-slate-800">
          {[
            { id: 'overview', label: 'Overview & Skill Gap' },
            { id: 'eligibility', label: `Eligibility (${eligibility.status})` },
            { id: 'prep', label: 'Prep Plan & Interview' },
            { id: 'trust', label: `Trust Check (${job.trustRiskLevel})` },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id as typeof tab)}
              className={`relative pb-1.5 text-xs font-semibold ${
                tab === t.id
                  ? 'text-brand-600 dark:text-blue-400'
                  : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
              }`}
            >
              {t.label}
              {tab === t.id && (
                <span className="absolute inset-x-0 -bottom-[9px] h-0.5 rounded-full bg-brand-600" />
              )}
            </button>
          ))}
        </div>
      </div>

      {/* Tab Body */}
      {tab === 'overview' && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-7">
            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                Role Description & Responsibilities
              </h2>
              <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                {job.description}
              </p>
              <ul className="mt-3 space-y-1.5 text-xs text-slate-600 dark:text-slate-300">
                {job.responsibilities.map((r, i) => (
                  <li key={i} className="flex items-start gap-2">
                    <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-brand-600" />
                    <span>{r}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                Qualifications & Source Metadata
              </h2>
              <div className="mt-2 space-y-1.5 text-xs text-slate-600 dark:text-slate-300">
                <p>
                  <strong>Accepted Degrees:</strong> {job.degreeRequirements.join(', ')}
                </p>
                {job.minPercentageOrCgpa && (
                  <p>
                    <strong>Minimum Score:</strong> {job.minPercentageOrCgpa}
                  </p>
                )}
                <p>
                  <strong>Source Verification:</strong> {job.source} ({job.verificationTimestamp})
                </p>
              </div>
            </div>
          </div>

          <div className="space-y-4 lg:col-span-5">
            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                Skill Gap & Match Breakdown
              </h2>
              <p className="mt-1 text-[11px] text-slate-500">
                {match.explanation}
              </p>
              <div className="mt-3 space-y-2 text-xs">
                <div>
                  <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                    Matched ({match.matchedSkills.length}):
                  </span>
                  <div className="mt-1 flex flex-wrap gap-1.5">
                    {match.matchedSkills.map((s) => (
                      <span key={s} className="rounded-md bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
                        {s}
                      </span>
                    ))}
                  </div>
                </div>
                <div>
                  <span className="font-semibold text-amber-700 dark:text-amber-400">
                    Missing / Gap ({match.missingSkills.length}):
                  </span>
                  <div className="mt-1 flex flex-wrap gap-1.5">
                    {match.missingSkills.length > 0 ? (
                      match.missingSkills.map((s) => (
                        <span key={s} className="rounded-md bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-700 dark:bg-amber-950/50 dark:text-amber-300">
                          {s}
                        </span>
                      ))
                    ) : (
                      <span className="text-slate-500">None</span>
                    )}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={handleRunSemantic}
                className="mt-2 inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50/70 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 dark:border-indigo-800 dark:bg-indigo-950/40 dark:text-indigo-300"
              >
                <Sparkles className="h-3.5 w-3.5" />
                Run Semantic JD Breakdown
              </button>
              {semanticMsg && (
                <p className="mt-2 text-[11px] text-slate-500">{semanticMsg}</p>
              )}
              {semanticInfo && (
                <div className="mt-2.5 rounded-lg bg-slate-50 p-2.5 text-[11px] text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                  <p className="font-semibold text-slate-800 dark:text-slate-100">
                    {semanticInfo.provenance} ({semanticInfo.provider})
                  </p>
                  <p className="mt-1">{semanticInfo.summary}</p>
                </div>
              )}
              <button
                type="button"
                onClick={() => (onPrepareForJob ? onPrepareForJob(job) : onNavigate('prep'))}
                className="mt-2 inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <Sparkles className="h-3.5 w-3.5 text-brand-600" />
                {job.sector === 'Private' ? 'Prepare for This Role' : 'Prepare for This Exam'}
              </button>
            </div>
          </div>
        </div>
      )}

      {tab === 'eligibility' && (
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                Gate-Based Eligibility Analysis: {eligibility.status}
              </h2>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                {eligibility.explanation}
              </p>
            </div>
            <ShieldCheck className="h-5 w-5 text-brand-600" />
          </div>

          <div className="mt-4 space-y-2.5">
            {eligibility.gates.map((gate) => (
              <div
                key={gate.criterion}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-100 bg-slate-50/80 p-3 text-xs dark:border-slate-800 dark:bg-slate-800/50"
              >
                <div>
                  <p className="font-semibold text-slate-800 dark:text-slate-100">
                    {gate.criterion}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    Required: {gate.required} · Your Profile: {gate.userValue}
                  </p>
                </div>
                <span className="inline-flex items-center gap-1 font-semibold">
                  {gate.passed === true ? (
                    <>
                      <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                      <span className="text-emerald-700 dark:text-emerald-400">Pass</span>
                    </>
                  ) : gate.passed === false ? (
                    <>
                      <XCircle className="h-4 w-4 text-rose-600" />
                      <span className="text-rose-700 dark:text-rose-400">Not Met</span>
                    </>
                  ) : (
                    <>
                      <AlertTriangle className="h-4 w-4 text-amber-600" />
                      <span className="text-amber-700 dark:text-amber-400">Verify Official PDF</span>
                    </>
                  )}
                </span>
              </div>
            ))}
          </div>

          <p className="mt-3 text-[11px] text-slate-400">
            Citation: {eligibility.citation}. Never treat automated checks as a guarantee—always verify against the official notification.
          </p>
        </div>
      )}

      {tab === 'prep' && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              Preparation Syllabus & Topics
            </h2>
            <div className="mt-3 space-y-3">
              {(job.syllabusTopics ?? [
                {
                  subject: 'Core Skills Focus',
                  topics: job.requiredSkills,
                  isEstimated: true,
                },
              ]).map((s) => (
                <div key={s.subject} className="rounded-lg bg-slate-50 p-3 dark:bg-slate-800/50">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                      {s.subject}
                    </p>
                    <span className="text-[10px] font-medium text-amber-600">
                      {s.isEstimated ? 'Estimated Prep Syllabus' : 'Official Pattern Ref'}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                    {s.topics.join(' · ')}
                  </p>
                </div>
              ))}
            </div>
            <button
              type="button"
              onClick={() => (onPrepareForJob ? onPrepareForJob(job) : onNavigate('prep'))}
              className="mt-3 rounded-lg bg-brand-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-700"
            >
              {job.sector === 'Private' ? 'Prepare for This Role' : 'Prepare for This Exam'}
            </button>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              Interview Preparation Focus
            </h2>
            <ul className="mt-3 space-y-2 text-xs text-slate-600 dark:text-slate-300">
              {(job.interviewFocus ?? [
                `Walkthrough of ${profile.projects[0]?.title ?? 'your core project'}`,
                `Problem solving with ${job.requiredSkills.slice(0, 3).join(', ')}`,
                'Behavioral & role motivation questions',
              ]).map((q, i) => (
                <li key={i} className="rounded-lg border border-slate-100 p-2.5 dark:border-slate-800">
                  {q}
                </li>
              ))}
            </ul>
            <button
              type="button"
              onClick={() => onNavigate('mentor')}
              className="mt-3 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 dark:border-indigo-800 dark:bg-indigo-950/50 dark:text-indigo-300"
            >
              Practice in AI Study Mentor
            </button>
          </div>
        </div>
      )}

      {tab === 'trust' && (
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2">
            {job.trustRiskLevel === 'High Risk' ? (
              <ShieldAlert className="h-5 w-5 text-rose-600" />
            ) : (
              <ShieldCheck className="h-5 w-5 text-emerald-600" />
            )}
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              Job Scam & Trust Analyzer — {job.trustRiskLevel}
            </h2>
          </div>
          <ul className="mt-3 space-y-1.5 text-xs text-slate-600 dark:text-slate-300">
            {job.trustIndicators.map((ind, i) => (
              <li key={i} className="flex items-start gap-2">
                <span className="mt-1.5 h-1.5 w-1.5 rounded-full bg-slate-400" />
                <span>{ind}</span>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-[11px] text-slate-400">
            Note: Risk scoring surfaces verification indicators and never claims absolute certainty. Always verify domain ownership before sharing sensitive documents or paying any fee.
          </p>
        </div>
      )}

      {/* Similar Opportunities */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
          Similar Opportunities
        </h2>
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
          {similarJobs.map((sj) => (
            <button
              key={sj.id}
              type="button"
              onClick={() => onSelectSimilar(sj)}
              className="flex items-center justify-between rounded-lg border border-slate-100 p-3 text-left hover:border-blue-200 dark:border-slate-800"
            >
              <div>
                <p className="text-xs font-semibold text-slate-900 dark:text-white">{sj.title}</p>
                <p className="text-[11px] text-slate-500">{sj.company} · {sj.workMode}</p>
              </div>
              <span className="text-xs font-bold text-brand-600">
                {computeJobMatch(sj, profile).overallScore}%
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
