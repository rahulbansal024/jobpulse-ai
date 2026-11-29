import React from 'react';
import { BarChart3, Info } from 'lucide-react';
import { JobRecord, UserProfile } from '../types';
import { InsightsBarChart, InsightTabConfig } from '../components/charts/InsightsBarChart';

interface AnalyticsPageProps {
  jobs: JobRecord[];
  profile: UserProfile;
}

export const AnalyticsPage: React.FC<AnalyticsPageProps> = ({
  jobs,
  profile,
}) => {
  const safeJobs = jobs.filter((j) => j.trustRiskLevel !== 'High Risk');

  // Compute skill frequency directly from dataset
  const skillCounts: Record<string, number> = {};
  safeJobs.forEach((j) => {
    [...j.requiredSkills, ...j.preferredSkills].forEach((s) => {
      skillCounts[s] = (skillCounts[s] ?? 0) + 1;
    });
  });

  const topSkills = Object.entries(skillCounts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 7);

  const remoteCount = safeJobs.filter((j) => j.workMode === 'Remote').length;
  const hybridCount = safeJobs.filter((j) => j.workMode === 'Hybrid').length;
  const onsiteCount = safeJobs.filter((j) => j.workMode === 'Onsite').length;
  const govCount = safeJobs.filter((j) => j.sector !== 'Private').length;
  const privateCount = safeJobs.filter((j) => j.sector === 'Private').length;

  const tabs: InsightTabConfig[] = [
    {
      id: 'skills',
      label: 'Demanded Skills',
      summary: `Frequency of requested skills across ${safeJobs.length} current sample records (excludes high-risk demo listings).`,
      linkLabel: 'Compare against profile',
      defaultActiveIndex: 0,
      points: topSkills.map(([skill, count]) => ({
        label: skill.slice(0, 8),
        value: count,
        tooltip: `${skill}: ${count} roles`,
      })),
    },
    {
      id: 'modes',
      label: 'Work Modes & Sector',
      summary: `Distribution across Remote (${remoteCount}), Hybrid (${hybridCount}), and Onsite (${onsiteCount}) opportunities.`,
      linkLabel: 'Filter jobs',
      defaultActiveIndex: 2,
      points: [
        { label: 'Remote', value: remoteCount, tooltip: `${remoteCount} Remote` },
        { label: 'Hybrid', value: hybridCount, tooltip: `${hybridCount} Hybrid` },
        { label: 'Onsite', value: onsiteCount, tooltip: `${onsiteCount} Onsite` },
        { label: 'Private', value: privateCount, tooltip: `${privateCount} Private` },
        { label: 'Gov/Bank', value: govCount, tooltip: `${govCount} Gov/Bank` },
      ],
    },
  ];

  return (
    <div className="space-y-5">
      <div>
        <div className="flex items-center gap-2">
          <BarChart3 className="h-5 w-5 text-brand-600" />
          <h1 className="text-lg font-bold text-slate-900 dark:text-white">
            Career Trend Analytics
          </h1>
        </div>
        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
          Transparent market metrics computed strictly from collected records.
        </p>
      </div>

      {/* Mandatory Sample Size & Transparency Disclosure */}
      <div className="flex items-start gap-2.5 rounded-xl border border-blue-100 bg-blue-50/70 p-3.5 text-xs text-blue-900 dark:border-blue-900/50 dark:bg-blue-950/30 dark:text-blue-200">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" />
        <div>
          <strong>Dataset Disclosure:</strong> Active dataset size <code>n = {safeJobs.length}</code>. Market trends reflect currently collected and reference records—run Discovery on the Jobs page to expand live volume.
        </div>
      </div>

      <InsightsBarChart
        tabs={tabs}
        sampleNote={`n=${safeJobs.length} · 2026-11-29`}
      />

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-card dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
            Skill Coverage vs Your Profile
          </h2>
          <div className="mt-3 space-y-2.5">
            {topSkills.map(([skill, count]) => {
              const hasSkill = profile.skills.some(
                (s) => s.toLowerCase() === skill.toLowerCase()
              );
              const pct = Math.round((count / Math.max(safeJobs.length, 1)) * 100);
              return (
                <div key={skill}>
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-700 dark:text-slate-200">
                      {skill}{' '}
                      <span
                        className={`ml-1 rounded px-1.5 py-0.5 text-[10px] ${
                          hasSkill
                            ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                            : 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300'
                        }`}
                      >
                        {hasSkill ? 'In Profile' : 'Gap'}
                      </span>
                    </span>
                    <span className="text-slate-500">
                      {count}/{safeJobs.length} ({pct}%)
                    </span>
                  </div>
                  <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                    <div
                      className={`h-full rounded-full ${hasSkill ? 'bg-brand-600' : 'bg-amber-500'}`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-card dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
            Sector & Fresher Breakdown
          </h2>
          <div className="mt-3 grid grid-cols-2 gap-3 text-xs">
            <div className="rounded-lg bg-slate-50 p-3 dark:bg-slate-800/60">
              <p className="text-slate-500">Private Roles</p>
              <p className="mt-1 text-lg font-bold text-slate-900 dark:text-white">{privateCount}</p>
            </div>
            <div className="rounded-lg bg-slate-50 p-3 dark:bg-slate-800/60">
              <p className="text-slate-500">Gov / Banking Roles</p>
              <p className="mt-1 text-lg font-bold text-slate-900 dark:text-white">{govCount}</p>
            </div>
            <div className="rounded-lg bg-slate-50 p-3 dark:bg-slate-800/60">
              <p className="text-slate-500">Remote Openings</p>
              <p className="mt-1 text-lg font-bold text-slate-900 dark:text-white">{remoteCount}</p>
            </div>
            <div className="rounded-lg bg-slate-50 p-3 dark:bg-slate-800/60">
              <p className="text-slate-500">Fresher Eligible</p>
              <p className="mt-1 text-lg font-bold text-slate-900 dark:text-white">
                {safeJobs.filter((j) => j.fresherEligible).length}
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
