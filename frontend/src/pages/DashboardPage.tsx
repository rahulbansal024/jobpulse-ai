import React, { useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  Landmark,
  SlidersHorizontal,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import {
  ApplicationRecord,
  CalendarEvent,
  JobRecord,
  NavPage,
  StudyTask,
  TopicMastery,
  UserProfile,
} from '../types';
import { computeJobMatch, evaluateEligibility } from '../utils/matching';
import { getTimeAwareGreeting } from '../utils/voiceCoach';
import { InsightsBarChart, InsightTabConfig } from '../components/charts/InsightsBarChart';
import { JobCard } from '../components/jobs/JobCard';

interface DashboardPageProps {
  jobs: JobRecord[];
  profile: UserProfile;
  applications: ApplicationRecord[];
  studyTasks: StudyTask[];
  topicMastery: TopicMastery[];
  calendarEvents: CalendarEvent[];
  savedJobIds: string[];
  selectedJob: JobRecord | null;
  onToggleSave: (jobId: string) => void;
  onSelectJob: (job: JobRecord) => void;
  onOpenJobDetail: (job: JobRecord) => void;
  onPrepareForRole?: (job: JobRecord) => void;
  onAskCopilot: (job: JobRecord) => void;
  onNavigate: (page: NavPage) => void;
}

export const DashboardPage: React.FC<DashboardPageProps> = ({
  jobs,
  profile,
  applications,
  studyTasks,
  topicMastery,
  calendarEvents,
  savedJobIds,
  selectedJob,
  onToggleSave,
  onSelectJob,
  onOpenJobDetail,
  onPrepareForRole,
  onAskCopilot,
  onNavigate,
}) => {
  const [showCustomize, setShowCustomize] = useState(false);
  const [visibleWidgets, setVisibleWidgets] = useState({
    insights: true,
    topMatches: true,
    govAndInternships: true,
    prepAndDeadlines: true,
  });

  const safeJobs = jobs.filter((j) => j.trustRiskLevel !== 'High Risk');
  const scoredJobs = safeJobs
    .map((job) => ({
      job,
      match: computeJobMatch(job, profile),
      eligibility: evaluateEligibility(job, profile),
    }))
    .sort((a, b) => b.match.overallScore - a.match.overallScore);

  const govJobs = scoredJobs.filter((x) => x.job.sector !== 'Private');
  const internships = scoredJobs.filter((x) => x.job.employmentType === 'Internship');
  const avgMatch = Math.round(
    scoredJobs.reduce((acc, x) => acc + x.match.overallScore, 0) /
      Math.max(scoredJobs.length, 1)
  );
  const completedTasks = studyTasks.filter((t) => t.completed).length;
  const avgMastery = Math.round(
    topicMastery.reduce((acc, t) => acc + t.masteryScore, 0) /
      Math.max(topicMastery.length, 1)
  );

  const insightTabs: InsightTabConfig[] = [
    {
      id: 'compensation',
      label: 'Compensation',
      summary:
        'Compensation distribution across current sample fresher & entry-level openings aligned with your MCA (AI & DS) profile.',
      linkLabel: 'View full analytics',
      defaultActiveIndex: 3,
      points: [
        { label: '3-4L', value: 18, tooltip: '₹3–4 LPA · Intern/Trainee' },
        { label: '4-6L', value: 36, tooltip: '₹4.8–6.5 LPA' },
        { label: '6-8L', value: 64, tooltip: '₹6–8 LPA' },
        { label: '8-11L', value: 88, tooltip: 'Median Gov/AI: ₹8.5L' },
        { label: '11-14L', value: 52, tooltip: 'NIC L-10: ₹10.5–13L' },
        { label: '14L+', value: 20, tooltip: 'Senior/Outliers' },
      ],
    },
    {
      id: 'match-dist',
      label: 'Match Distribution',
      summary:
        'Deterministic profile alignment across skills (40%), education (20%), and fresher suitability (15%) on collected records.',
      linkLabel: 'Adjust match weights',
      defaultActiveIndex: 4,
      points: [
        { label: '<50%', value: 12, tooltip: '12% low fit' },
        { label: '50-65%', value: 24, tooltip: '24% skill gap' },
        { label: '65-75%', value: 42, tooltip: '42% moderate' },
        { label: '75-85%', value: 68, tooltip: '68% strong' },
        { label: '85%+', value: 90, tooltip: `${scoredJobs.filter((s) => s.match.overallScore >= 80).length} top roles` },
      ],
    },
    {
      id: 'skill-demand',
      label: 'Skill Gaps',
      summary:
        'Most frequently requested skills across your target openings compared against your active profile skill list.',
      linkLabel: 'Open Prep Center',
      defaultActiveIndex: 2,
      points: [
        { label: 'SQL', value: 92, tooltip: 'SQL · Matched' },
        { label: 'Python', value: 88, tooltip: 'Python · Matched' },
        { label: 'Power BI', value: 72, tooltip: 'Power BI · Matched' },
        { label: 'Docker', value: 54, tooltip: 'Docker · Gap to learn' },
        { label: 'PyTorch', value: 46, tooltip: 'PyTorch · Gap to learn' },
        { label: 'Java', value: 40, tooltip: 'Java · RPSC/OOP' },
      ],
    },
  ];

  const greeting = getTimeAwareGreeting(profile.fullName);

  return (
    <div className="space-y-5">
      {/* Time-Aware Personal Greeting Banner */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-blue-200/80 bg-gradient-to-r from-blue-50 via-indigo-50/70 to-white px-4 py-3 shadow-card dark:border-blue-900/50 dark:from-blue-950/40 dark:via-indigo-950/30 dark:to-slate-900">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-600 text-xs font-bold text-white shadow-sm">
            RB
          </div>
          <div>
            <p className="text-sm font-bold text-slate-900 dark:text-white">
              {greeting.headline}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Rahul&apos;s JobPulse AI · Multi-level matching across 10th, 12th, Graduation &amp; MCA/CS-IT
            </p>
          </div>
        </div>
        <span className="rounded-full border border-blue-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-brand-700 dark:border-blue-800 dark:bg-slate-900 dark:text-blue-300">
          {profile.dailyStudyHours}h/day Prep Target
        </span>
      </div>

      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-lg font-bold text-slate-900 dark:text-white">
              Career Overview
            </h1>
            <span className="rounded-full border border-slate-200 bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
              Active Roles (n={safeJobs.length})
            </span>
          </div>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Tailored for {profile.fullName} · {profile.educations[0]?.degree} ({profile.educations[0]?.specialization})
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowCustomize((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            Customize
          </button>
          <button
            type="button"
            onClick={() => onNavigate('jobs')}
            className="inline-flex items-center gap-1.5 rounded-lg bg-brand-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-brand-700"
          >
            Find Jobs
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Customizable Dashboard Toggles */}
      {showCustomize && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-blue-200 bg-blue-50/50 p-3 dark:border-blue-900/50 dark:bg-blue-950/20">
          <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
            Visible Sections:
          </span>
          {[
            { key: 'insights', label: 'Insights Chart' },
            { key: 'topMatches', label: 'Top Matching Jobs' },
            { key: 'govAndInternships', label: 'Gov & Internships' },
            { key: 'prepAndDeadlines', label: 'Prep & Deadlines' },
          ].map((item) => {
            const k = item.key as keyof typeof visibleWidgets;
            return (
              <label key={item.key} className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={visibleWidgets[k]}
                  onChange={() =>
                    setVisibleWidgets((prev) => ({ ...prev, [k]: !prev[k] }))
                  }
                  className="rounded border-slate-300 text-brand-600 focus:ring-brand-600"
                />
                {item.label}
              </label>
            );
          })}
        </div>
      )}

      {/* Overview Stat Pills matching hire.io Overview row */}
      <div>
        <p className="mb-2 text-xs font-semibold text-slate-700 dark:text-slate-300">
          Overview
        </p>
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
          {[
            { label: 'Active Sample Jobs', value: safeJobs.length, onClick: () => onNavigate('jobs') },
            { label: 'Avg Match', value: `${avgMatch}%`, onClick: () => onNavigate('analytics') },
            { label: 'Gov Vacancies', value: govJobs.length, onClick: () => onNavigate('gov') },
            { label: 'Internships', value: internships.length, onClick: () => onNavigate('jobs') },
            { label: 'Saved / Applied', value: `${savedJobIds.length}/${applications.length}`, onClick: () => onNavigate('applications') },
            { label: 'Prep Mastery', value: `${avgMastery}%`, onClick: () => onNavigate('prep') },
          ].map((stat) => (
            <button
              key={stat.label}
              type="button"
              onClick={stat.onClick}
              className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50/80 px-3 py-2.5 text-left transition-colors hover:border-blue-200 hover:bg-white dark:border-slate-800 dark:bg-slate-900 dark:hover:border-blue-800"
            >
              <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                {stat.label}
              </span>
              <span className="text-sm font-bold text-slate-900 dark:text-white">
                {stat.value}
              </span>
            </button>
          ))}
        </div>
      </div>

      {/* Insights Chart Widget */}
      {visibleWidgets.insights && (
        <InsightsBarChart
          tabs={insightTabs}
          sampleNote={`Dataset · ${safeJobs.length} active-view roles`}
          onActionLink={(tabId) => {
            if (tabId === 'match-dist') onNavigate('profile');
            else if (tabId === 'skill-demand') onNavigate('prep');
            else onNavigate('analytics');
          }}
        />
      )}

      {/* Top Matching Jobs */}
      {visibleWidgets.topMatches && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              Today&apos;s Top Matching Opportunities
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('jobs')}
              className="text-xs font-medium text-brand-600 hover:underline dark:text-blue-400"
            >
              View all ({safeJobs.length})
            </button>
          </div>
          <div className="space-y-2.5">
            {scoredJobs.slice(0, 3).map(({ job, match, eligibility }) => (
              <JobCard
                key={job.id}
                job={job}
                match={match}
                eligibilityStatus={eligibility.status}
                isSaved={savedJobIds.includes(job.id)}
                isSelected={selectedJob?.id === job.id}
                onToggleSave={onToggleSave}
                onSelect={(j) => onOpenJobDetail(j)}
                onPrepareForRole={onPrepareForRole}
                onAskCopilot={(j) => {
                  onSelectJob(j);
                  onAskCopilot(j);
                }}
              />
            ))}
          </div>
        </div>
      )}

      {/* Gov Opportunities & Internships */}
      {visibleWidgets.govAndInternships && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-card dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Landmark className="h-4 w-4 text-emerald-600" />
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Government IT & Banking Track
                </h3>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('gov')}
                className="text-xs font-medium text-brand-600 hover:underline dark:text-blue-400"
              >
                Gov Hub
              </button>
            </div>
            <div className="mt-3 space-y-2.5">
              {govJobs.map(({ job, eligibility }) => (
                <div
                  key={job.id}
                  onClick={() => onOpenJobDetail(job)}
                  className="cursor-pointer rounded-lg border border-slate-100 bg-slate-50/70 p-2.5 hover:border-blue-200 dark:border-slate-800 dark:bg-slate-800/50"
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                      {job.title}
                    </p>
                    <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium text-amber-700 dark:bg-amber-950/60 dark:text-amber-300">
                      {job.govMeta?.lifecycleStatus ?? 'Active'}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                    {job.organization} · {eligibility.status}
                  </p>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-card dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-indigo-600" />
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  AI Career Recommendations
                </h3>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('prep')}
                className="text-xs font-medium text-brand-600 hover:underline dark:text-blue-400"
              >
                Prep Plan
              </button>
            </div>
            <ul className="mt-3 space-y-2 text-xs text-slate-600 dark:text-slate-300">
              <li className="flex items-start gap-2 rounded-lg bg-slate-50 p-2.5 dark:bg-slate-800/50">
                <TrendingUp className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand-600" />
                <span>
                  <strong>Top Skill Gap:</strong> Practice <em>Docker</em> and <em>PyTorch</em> to boost AI/Full-Stack match scores above 92%.
                </span>
              </li>
              <li className="flex items-start gap-2 rounded-lg bg-slate-50 p-2.5 dark:bg-slate-800/50">
                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                <span>
                  <strong>Gov Gate Check:</strong> Verify MCA 2026 final result cutoff dates directly on <code>ibps.in</code> before submitting fees.
                </span>
              </li>
              <li className="flex items-start gap-2 rounded-lg bg-slate-50 p-2.5 dark:bg-slate-800/50">
                <BookOpen className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
                <span>
                  <strong>Weakest Topic:</strong> IPv4 Subnetting & OSI (50% mastery) — scheduled for revision in Study Mentor.
                </span>
              </li>
            </ul>
          </div>
        </div>
      )}

      {/* Prep Progress & Upcoming Deadlines */}
      {visibleWidgets.prepAndDeadlines && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-card dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Study & Preparation Progress
              </h3>
              <span className="text-xs font-medium text-slate-500">
                {completedTasks}/{studyTasks.length} tasks done
              </span>
            </div>
            <div className="mt-3 space-y-2.5">
              {topicMastery.map((tm) => (
                <div key={tm.id}>
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-700 dark:text-slate-200">
                      {tm.topic}
                    </span>
                    <span className="font-semibold text-slate-900 dark:text-white">
                      {tm.masteryScore}%
                    </span>
                  </div>
                  <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                    <div
                      className={`h-full rounded-full ${
                        tm.masteryScore >= 80
                          ? 'bg-emerald-500'
                          : tm.masteryScore >= 60
                            ? 'bg-brand-600'
                            : 'bg-amber-500'
                      }`}
                      style={{ width: `${tm.masteryScore}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-card dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <CalendarClock className="h-4 w-4 text-brand-600" />
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Upcoming Deadlines & Tasks
                </h3>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('calendar')}
                className="text-xs font-medium text-brand-600 hover:underline dark:text-blue-400"
              >
                Full Calendar
              </button>
            </div>
            <div className="mt-3 space-y-2">
              {calendarEvents.slice(0, 4).map((ev) => (
                <div
                  key={ev.id}
                  className="flex items-center justify-between rounded-lg border border-slate-100 px-3 py-2 text-xs dark:border-slate-800"
                >
                  <div className="min-w-0 pr-2">
                    <p className="truncate font-medium text-slate-800 dark:text-slate-100">
                      {ev.title}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {ev.eventType} · {ev.isVerifiedDate ? 'User Scheduled' : 'Sample Preview Date'}
                    </p>
                  </div>
                  <span className="shrink-0 rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                    {ev.date}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
