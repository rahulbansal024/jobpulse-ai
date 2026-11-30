import React from 'react';
import {
  Bookmark,
  Briefcase,
  Calendar,
  Clock,
  ExternalLink,
  Eye,
  GraduationCap,
  IndianRupee,
  MapPin,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { EligibilityStatus, JobRecord, MatchResult } from '../../types';
import { formatExperienceLabel, inferJobEducationTier } from '../../utils/jobFilters';
import { MatchRing } from '../common/MatchRing';
import { ProvenanceBadge } from '../common/ProvenanceBadge';

interface JobCardProps {
  job: JobRecord;
  match: MatchResult;
  eligibilityStatus: EligibilityStatus;
  isSaved: boolean;
  isSelected?: boolean;
  onToggleSave: (jobId: string) => void;
  onSelect: (job: JobRecord) => void;
  onOpenFullPage?: (job: JobRecord) => void;
  onPrepareForRole?: (job: JobRecord) => void;
  onAskCopilot: (job: JobRecord) => void;
}

const ELIGIBILITY_STYLE: Record<EligibilityStatus, string> = {
  Eligible: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800',
  'Likely Eligible': 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/50 dark:text-blue-300 dark:border-blue-800',
  'Not Eligible': 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800',
  'Eligibility Unclear': 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800',
};

export const JobCard: React.FC<JobCardProps> = ({
  job,
  match,
  eligibilityStatus,
  isSaved,
  isSelected,
  onToggleSave,
  onSelect,
  onOpenFullPage,
  onPrepareForRole,
  onAskCopilot,
}) => {
  const educationLabel =
    job.degreeRequirements.length > 0 ? job.degreeRequirements.slice(0, 3).join(', ') : 'Graduate / Relevant';
  const tierLabel = match.educationTier ?? inferJobEducationTier(job);
  const visibleSkills = job.requiredSkills.slice(0, 5);
  const extraSkillCount = Math.max(0, job.requiredSkills.length - visibleSkills.length);

  return (
    <div
      onClick={() => onSelect(job)}
      className={`group cursor-pointer rounded-xl border bg-white p-4 shadow-card transition-all hover:border-blue-300 hover:shadow-soft dark:bg-slate-900 dark:hover:border-blue-700 ${
        isSelected
          ? 'border-brand-600 ring-1 ring-brand-600/20 dark:border-blue-500'
          : 'border-slate-200 dark:border-slate-800'
      }`}
    >
      {/* Top row */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-xs font-bold text-white shadow-sm ${job.logoBg}`}
          >
            {job.logoText}
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-semibold text-slate-900 group-hover:text-brand-600 dark:text-slate-100 dark:group-hover:text-blue-400">
                {job.title}
              </h3>
              <ProvenanceBadge tag={job.provenance} />
              <span className="rounded-full border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold text-indigo-700 dark:border-indigo-800 dark:bg-indigo-950/50 dark:text-indigo-300">
                {tierLabel}
              </span>
              {typeof match.skillRelevanceScore === 'number' && (
                <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300">
                  Skill Match {match.skillRelevanceScore}%
                </span>
              )}
              {job.trustRiskLevel === 'High Risk' && (
                <span className="inline-flex items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-300">
                  <ShieldAlert className="h-3 w-3" />
                  Trust Risk Alert
                </span>
              )}
            </div>
            <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span>{job.company}</span>
              <span>•</span>
              <span className="font-medium text-slate-600 dark:text-slate-300">
                {job.sector}
              </span>
              {job.govMeta && (
                <>
                  <span>•</span>
                  <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                    {job.govMeta.lifecycleStatus}
                  </span>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Right Actions */}
        <div
          className="flex items-center gap-2"
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            onClick={() => onAskCopilot(job)}
            title="Ask Pulse AI about this role"
            className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50/70 px-2.5 py-1.5 text-xs font-medium text-indigo-700 hover:bg-indigo-100 dark:border-indigo-800 dark:bg-indigo-950/50 dark:text-indigo-300"
          >
            <Sparkles className="h-3.5 w-3.5" />
            AI Fit
          </button>
          <button
            type="button"
            onClick={() => onToggleSave(job.id)}
            aria-label={isSaved ? 'Remove bookmark' : 'Save job'}
            className={`rounded-lg border p-1.5 transition-colors ${
              isSaved
                ? 'border-blue-200 bg-blue-50 text-brand-600 dark:border-blue-800 dark:bg-blue-950/60 dark:text-blue-400'
                : 'border-slate-200 bg-white text-slate-500 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400'
            }`}
          >
            <Bookmark className={`h-4 w-4 ${isSaved ? 'fill-current' : ''}`} />
          </button>
          {onOpenFullPage && (
            <button
              type="button"
              onClick={() => onOpenFullPage(job)}
              title="Open full page prep & eligibility analysis"
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:border-brand-600 hover:text-brand-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <Eye className="h-3.5 w-3.5" />
              Details
            </button>
          )}
          {onPrepareForRole && (
            <button
              type="button"
              onClick={() => onPrepareForRole(job)}
              className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-xs font-semibold text-brand-700 hover:bg-blue-100 dark:border-blue-800 dark:bg-blue-950/50 dark:text-blue-300"
            >
              Prepare for This Role
            </button>
          )}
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

      {/* Education Match, JD Preview & Skills */}
      <div className="mt-2.5 space-y-2">
        <p className="line-clamp-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
          {job.description}
        </p>

        <div className="flex flex-wrap items-center gap-1.5">
          {visibleSkills.map((sk) => (
            <span
              key={sk}
              className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              {sk}
            </span>
          ))}
          {extraSkillCount > 0 && (
            <span className="text-[11px] font-medium text-slate-400">+{extraSkillCount} more</span>
          )}
        </div>
      </div>

      {/* Bottom Metadata & Match Gauge Row */}
      <div className="mt-3.5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3 dark:border-slate-800">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-600 dark:text-slate-300">
          <span className="inline-flex items-center gap-1">
            <MapPin className="h-3.5 w-3.5 text-slate-400" />
            {job.city} ({job.workMode})
          </span>
          <span className="inline-flex items-center gap-1">
            <GraduationCap className="h-3.5 w-3.5 text-slate-400" />
            {educationLabel}
          </span>
          <span className="inline-flex items-center gap-1">
            <IndianRupee className="h-3.5 w-3.5 text-slate-400" />
            {job.salaryLabel}
          </span>
          <span className="inline-flex items-center gap-1">
            <Briefcase className="h-3.5 w-3.5 text-slate-400" />
            {formatExperienceLabel(job)}
          </span>
          <span className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-400">
            <Calendar className="h-3.5 w-3.5 text-slate-400" />
            Posted {job.postedDate}
          </span>
          {job.deadlineDate && (
            <span className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-400">
              <Clock className="h-3.5 w-3.5 text-slate-400" />
              Due {job.deadlineDate}
            </span>
          )}
          <span
            className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium ${ELIGIBILITY_STYLE[eligibilityStatus]}`}
          >
            <ShieldCheck className="h-3 w-3" />
            {eligibilityStatus}
          </span>
        </div>

        <MatchRing score={match.overallScore} />
      </div>
    </div>
  );
};
