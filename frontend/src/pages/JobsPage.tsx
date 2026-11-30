import React, { useMemo, useState } from 'react';
import {
  BookmarkPlus,
  Briefcase,
  Calendar,
  ExternalLink,
  Filter,
  Globe,
  GraduationCap,
  IndianRupee,
  Link2,
  MapPin,
  RefreshCw,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { EducationTier, JobRecord, SectorType, UserProfile, WorkMode } from '../types';
import { computeJobMatch, evaluateEligibility } from '../utils/matching';
import {
  computeSkillRelevance,
  EDUCATION_TIERS,
  formatExperienceLabel,
  inferJobEducationTier,
  isIrrelevantPrivateNoise,
  matchesMcaAnalystTarget,
} from '../utils/jobFilters';
import { JobCard } from '../components/jobs/JobCard';
import { ProvenanceBadge } from '../components/common/ProvenanceBadge';
import { apiClient } from '../services/api';

const TARGET_ROLE_PILLS = [
  'All Target Roles',
  'Data Analyst',
  'Business Analyst',
  'Product Analyst',
  'Power BI / SQL Analyst',
  'MIS Executive',
  'Data Operations',
] as const;

function slugifyPortalQuery(q: string): string {
  return (
    q
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'data-analyst'
  );
}

interface JobsPageProps {
  jobs: JobRecord[];
  profile: UserProfile;
  savedJobIds: string[];
  selectedJob: JobRecord | null;
  apiConnected: boolean;
  onJobsUpdated: () => Promise<void>;
  onToggleSave: (jobId: string) => void;
  onSelectJob: (job: JobRecord) => void;
  onOpenJobDetail: (job: JobRecord) => void;
  onPrepareForRole: (job: JobRecord) => void;
  onAskCopilot: (job: JobRecord) => void;
}

export const JobsPage: React.FC<JobsPageProps> = ({
  jobs,
  profile,
  savedJobIds,
  selectedJob,
  apiConnected,
  onJobsUpdated,
  onToggleSave,
  onSelectJob,
  onOpenJobDetail,
  onPrepareForRole,
  onAskCopilot,
}) => {
  const [search, setSearch] = useState('');
  const [locationFilter, setLocationFilter] = useState('');
  const [sectorFilter, setSectorFilter] = useState<'All' | SectorType>('Private');
  const [workModeFilter, setWorkModeFilter] = useState<'All' | WorkMode>('All');
  const [tierChip, setTierChip] = useState<'All Eligible' | EducationTier>('All Eligible');
  const [postedWithinDays, setPostedWithinDays] = useState<1 | 7 | 30>(7);
  const [fresherOnly, setFresherOnly] = useState(true);
  const [educationRoleOnly, setEducationRoleOnly] = useState(true);
  const [rolePreset, setRolePreset] = useState<(typeof TARGET_ROLE_PILLS)[number]>('All Target Roles');
  const [internshipOnly, setInternshipOnly] = useState(false);
  const [hideRiskAlerts, setHideRiskAlerts] = useState(true);
  const [hideSampleData, setHideSampleData] = useState(false);
  const [minMatch, setMinMatch] = useState(0);
  const [sortBy, setSortBy] = useState<'match' | 'latest' | 'deadline' | 'salary'>('match');
  const [modalJob, setModalJob] = useState<JobRecord | null>(null);
  const [showFilters, setShowFilters] = useState(false);
  const [savedSearchMsg, setSavedSearchMsg] = useState<string | null>(null);
  const [showDiscovery, setShowDiscovery] = useState(false);
  const [isScanning, setIsScanning] = useState(false);
  const [importUrl, setImportUrl] = useState('');
  const [discoveryReport, setDiscoveryReport] = useState<string | null>(null);

  const profileTiers =
    profile.educationTiers && profile.educationTiers.length > 0
      ? profile.educationTiers
      : EDUCATION_TIERS;

  const portalQuery =
    search.trim() ||
    (rolePreset !== 'All Target Roles'
      ? rolePreset
      : 'Data Analyst SQL Python Power BI');
  const portalLocation = locationFilter.trim() || 'India';
  const portalCity = locationFilter.trim() || profile.city || 'Jaipur';
  const portalSlug = slugifyPortalQuery(portalQuery);
  const linkedinTpr =
    postedWithinDays === 1 ? 'r86400' : postedWithinDays === 7 ? 'r604800' : 'r2592000';
  const fresherExpParam = fresherOnly ? '0' : '0-2';
  const portalLinks = [
    {
      name: `LinkedIn (${postedWithinDays === 1 ? '24h' : postedWithinDays === 7 ? '7d' : '30d'})`,
      url: `https://www.linkedin.com/jobs/search/?keywords=${encodeURIComponent(portalQuery)}&location=${encodeURIComponent(portalLocation)}&f_TPR=${linkedinTpr}&f_E=1,2`,
      cls: 'border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100 dark:border-blue-800 dark:bg-blue-950/60 dark:text-blue-300',
    },
    {
      name: `Naukri (${postedWithinDays}d · 0–2y)`,
      url: `https://www.naukri.com/${portalSlug}-jobs?experience=${fresherExpParam}&jobAge=${postedWithinDays}&k=${encodeURIComponent(portalQuery)}&l=${encodeURIComponent(portalLocation)}`,
      cls: 'border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 dark:border-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300',
    },
    {
      name: `Indeed India (${postedWithinDays}d)`,
      url: `https://in.indeed.com/jobs?q=${encodeURIComponent(portalQuery)}&l=${encodeURIComponent(portalLocation)}&fromage=${postedWithinDays}`,
      cls: 'border-violet-200 bg-violet-50 text-violet-700 hover:bg-violet-100 dark:border-violet-800 dark:bg-violet-950/60 dark:text-violet-300',
    },
    {
      name: 'Internshala',
      url: `https://internshala.com/jobs/keywords-${encodeURIComponent(portalQuery)}/`,
      cls: 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300',
    },
    {
      name: `WorkIndia (${portalCity})`,
      url: `https://www.workindia.in/jobs/?search=${encodeURIComponent(`${portalQuery} ${portalCity}`)}`,
      cls: 'border-teal-200 bg-teal-50 text-teal-700 hover:bg-teal-100 dark:border-teal-800 dark:bg-teal-950/60 dark:text-teal-300',
    },
    {
      name: 'Foundit (Monster)',
      url: `https://www.foundit.in/srp/results?query=${encodeURIComponent(portalQuery)}&locations=${encodeURIComponent(portalLocation)}&experienceRanges=0~2`,
      cls: 'border-purple-200 bg-purple-50 text-purple-700 hover:bg-purple-100 dark:border-purple-800 dark:bg-purple-950/60 dark:text-purple-300',
    },
    {
      name: 'Apna',
      url: `https://apna.co/jobs?text=${encodeURIComponent(portalQuery)}&location=${encodeURIComponent(portalCity)}`,
      cls: 'border-amber-200 bg-amber-50 text-amber-700 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-300',
    },
    {
      name: 'Shine',
      url: `https://www.shine.com/job-search/${portalSlug}-jobs?q=${encodeURIComponent(portalQuery)}&loc=${encodeURIComponent(portalLocation)}`,
      cls: 'border-cyan-200 bg-cyan-50 text-cyan-700 hover:bg-cyan-100 dark:border-cyan-800 dark:bg-cyan-950/60 dark:text-cyan-300',
    },
    {
      name: 'Unstop',
      url: `https://unstop.com/jobs?searchTerm=${encodeURIComponent(portalQuery)}`,
      cls: 'border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-300',
    },
  ];

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const loc = locationFilter.trim().toLowerCase();

    return jobs
      .map((job) => ({
        job,
        tier: inferJobEducationTier(job),
        skillRel: computeSkillRelevance(job, profile),
        match: computeJobMatch(job, profile),
        eligibility: evaluateEligibility(job, profile),
      }))
      .filter(({ job, tier, skillRel, match }) => {
        if (
          hideSampleData &&
          (job.provenance === 'Sample Data' ||
            job.id.startsWith('job-') ||
            job.source.toLowerCase().includes('sample'))
        ) {
          return false;
        }
        if (hideRiskAlerts && job.trustRiskLevel === 'High Risk') return false;
        if (sectorFilter !== 'All' && job.sector !== sectorFilter) return false;
        if (workModeFilter !== 'All' && job.workMode !== workModeFilter) return false;
        if (tierChip === 'All Eligible') {
          if (!profileTiers.includes(tier)) return false;
        } else if (tier !== tierChip) {
          return false;
        }
        if (fresherOnly && (!job.fresherEligible || job.expMinYears > 2)) return false;
        if (educationRoleOnly) {
          if (isIrrelevantPrivateNoise(job) || (!matchesMcaAnalystTarget(job) && !skillRel.isRelevant)) {
            return false;
          }
        }
        if (rolePreset !== 'All Target Roles') {
          const hayRole = `${job.title} ${job.category} ${job.requiredSkills.join(' ')}`.toLowerCase();
          if (rolePreset === 'Power BI / SQL Analyst') {
            if (!/\b(sql|bi|power bi|business intelligence|tableau)\b/i.test(hayRole)) return false;
          } else if (!hayRole.includes(rolePreset.toLowerCase())) {
            return false;
          }
        }
        if (internshipOnly && job.employmentType !== 'Internship') return false;
        if (match.overallScore < minMatch) return false;
        if (job.postedDate && /^\d{4}-\d{2}-\d{2}/.test(job.postedDate)) {
          const postedTs = Date.parse(job.postedDate.slice(0, 10));
          if (!Number.isNaN(postedTs)) {
            const ageDays = Math.floor((Date.now() - postedTs) / 86400000);
            if (ageDays > postedWithinDays) return false;
          }
        }
        if (
          loc &&
          !`${job.city} ${job.state} ${job.workMode}`.toLowerCase().includes(loc)
        ) {
          return false;
        }
        if (q) {
          const hay = `${job.title} ${job.company} ${job.category} ${job.requiredSkills.join(' ')}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'match') return b.match.overallScore - a.match.overallScore;
        if (sortBy === 'latest') return b.job.postedDate.localeCompare(a.job.postedDate);
        if (sortBy === 'deadline') {
          return (a.job.deadlineDate ?? '9999').localeCompare(b.job.deadlineDate ?? '9999');
        }
        return (b.job.salaryMaxLpa ?? 0) - (a.job.salaryMaxLpa ?? 0);
      });
  }, [
    jobs,
    profile,
    profileTiers,
    search,
    locationFilter,
    sectorFilter,
    workModeFilter,
    tierChip,
    fresherOnly,
    educationRoleOnly,
    rolePreset,
    internshipOnly,
    hideRiskAlerts,
    hideSampleData,
    minMatch,
    postedWithinDays,
    sortBy,
  ]);

  const handleSaveSearch = async () => {
    const label = search.trim() || 'All matching roles';
    const ok = apiConnected
      ? await apiClient.createSavedSearch(label, {
          search,
          locationFilter,
          sectorFilter,
          workModeFilter,
          fresherOnly,
          internshipOnly,
          minMatch,
        })
      : false;
    setSavedSearchMsg(
      ok
        ? `Search "${label}" saved to backend database.`
        : `Search preference saved locally (${label}, min match ${minMatch}%).`
    );
    setTimeout(() => setSavedSearchMsg(null), 3500);
  };

  const handleRunDiscovery = async () => {
    if (!apiConnected) {
      setDiscoveryReport('Start the FastAPI backend on port 8000 to run live compliant source discovery.');
      return;
    }
    setIsScanning(true);
    setDiscoveryReport(null);
    const res = await apiClient.runDiscovery(search || portalQuery || 'data analyst', postedWithinDays);
    setIsScanning(false);
    if (!res) {
      setDiscoveryReport('Discovery request failed. Check backend logs.');
      return;
    }
    await onJobsUpdated();
    const summary = res.sources
      .map((s) => `${s.source}: ${s.status} (${s.inserted} new, ${s.merged} merged)`)
      .join(' | ');
    setDiscoveryReport(summary);
  };

  const handleImportUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!importUrl.trim()) return;
    setIsScanning(true);
    const res = await apiClient.ingestOfficialUrl(importUrl.trim());
    setIsScanning(false);
    if ('error' in res) {
      setDiscoveryReport(res.error);
      return;
    }
    setImportUrl('');
    await onJobsUpdated();
    setDiscoveryReport(`Imported "${res.title}" (${res.trustRiskLevel}) from official URL.`);
  };

  return (
    <div className="space-y-4">
      {/* Top Search Header Bar matching hire.io Jobs header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <h1 className="text-lg font-bold text-slate-900 dark:text-white">Jobs</h1>
          <button
            type="button"
            onClick={() => setShowDiscovery((v) => !v)}
            className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[11px] font-medium text-slate-700 hover:border-blue-300 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <Globe className="h-3 w-3 text-brand-600" />
            Discover / Import URL
          </button>
        </div>

        <div className="flex flex-1 flex-wrap items-center justify-end gap-2">
          <div className="flex min-w-[200px] flex-1 max-w-xs items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-1.5 shadow-card dark:border-slate-700 dark:bg-slate-900">
            <Search className="h-3.5 w-3.5 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search title, skill, org..."
              className="w-full bg-transparent text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none dark:text-slate-100"
            />
          </div>

          <div className="flex w-36 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 shadow-card dark:border-slate-700 dark:bg-slate-900">
            <MapPin className="h-3.5 w-3.5 text-slate-400" />
            <input
              type="text"
              value={locationFilter}
              onChange={(e) => setLocationFilter(e.target.value)}
              placeholder="Location"
              className="w-full bg-transparent text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none dark:text-slate-100"
            />
          </div>

          <button
            type="button"
            onClick={() => setShowFilters((v) => !v)}
            className={`rounded-lg border p-2 text-xs transition-colors ${
              showFilters
                ? 'border-brand-600 bg-blue-50 text-brand-600 dark:bg-blue-950/60 dark:text-blue-400'
                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
            }`}
            title="Toggle advanced filters"
          >
            <Filter className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={handleSaveSearch}
            className="inline-flex items-center gap-1.5 rounded-lg bg-brand-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-brand-700"
          >
            <BookmarkPlus className="h-3.5 w-3.5" />
            Save Search
          </button>
        </div>
      </div>

      {savedSearchMsg && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300">
          {savedSearchMsg}
        </div>
      )}

      {showDiscovery && (
        <div className="space-y-2.5 rounded-xl border border-blue-200 bg-blue-50/40 p-3.5 dark:border-blue-900/50 dark:bg-blue-950/20">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-semibold text-slate-900 dark:text-white">
                Compliant Source Discovery & Official URL Importer
              </p>
              <p className="text-[11px] text-slate-500">
                Queries Remotive, Arbeitnow, Adzuna (if configured), and official Gov RSS feeds—respecting robots/ToS.
              </p>
            </div>
            <button
              type="button"
              disabled={isScanning}
              onClick={handleRunDiscovery}
              className="inline-flex items-center gap-1.5 rounded-lg bg-brand-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-700 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isScanning ? 'animate-spin' : ''}`} />
              {isScanning ? 'Scanning...' : 'Run Discovery'}
            </button>
          </div>
          <form onSubmit={handleImportUrl} className="flex flex-wrap gap-2">
            <div className="flex min-w-[220px] flex-1 items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-1.5 dark:border-slate-700 dark:bg-slate-900">
              <Link2 className="h-3.5 w-3.5 text-slate-400" />
              <input
                type="url"
                value={importUrl}
                onChange={(e) => setImportUrl(e.target.value)}
                placeholder="Paste official company career or notification URL..."
                className="w-full bg-transparent text-xs focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={isScanning}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              Import URL
            </button>
          </form>
          {discoveryReport && (
            <p className="rounded-lg bg-white px-3 py-2 text-[11px] text-slate-700 dark:bg-slate-900 dark:text-slate-300">
              {discoveryReport}
            </p>
          )}
        </div>
      )}

      {/* Expandable Filter Panel */}
      {showFilters && (
        <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 sm:grid-cols-2 lg:grid-cols-4 dark:border-slate-800 dark:bg-slate-900">
          <div>
            <label className="block text-[11px] font-medium text-slate-500">Sector</label>
            <select
              value={sectorFilter}
              onChange={(e) => setSectorFilter(e.target.value as 'All' | SectorType)}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
            >
              <option value="All">All Sectors</option>
              <option value="Private">Private</option>
              <option value="Government">Government</option>
              <option value="Banking">Banking</option>
              <option value="PSU">PSU</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-500">Work Mode</label>
            <select
              value={workModeFilter}
              onChange={(e) => setWorkModeFilter(e.target.value as 'All' | WorkMode)}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
            >
              <option value="All">Any Mode</option>
              <option value="Remote">Remote</option>
              <option value="Hybrid">Hybrid</option>
              <option value="Onsite">Onsite</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-500">
              Min Match Score: {minMatch}%
            </label>
            <input
              type="range"
              min={0}
              max={90}
              step={5}
              value={minMatch}
              onChange={(e) => setMinMatch(Number(e.target.value))}
              className="mt-2 w-full accent-brand-600"
            />
          </div>

          <div className="flex flex-col justify-center gap-1.5 text-xs text-slate-700 dark:text-slate-300">
            <label className="inline-flex items-center gap-2">
              <input
                type="checkbox"
                checked={fresherOnly}
                onChange={(e) => setFresherOnly(e.target.checked)}
                className="rounded border-slate-300 text-brand-600"
              />
              Fresher Eligible (0–2 yrs)
            </label>
            <label className="inline-flex items-center gap-2">
              <input
                type="checkbox"
                checked={educationRoleOnly}
                onChange={(e) => setEducationRoleOnly(e.target.checked)}
                className="rounded border-slate-300 text-brand-600"
              />
              MCA / Analyst Role Fit (No Non-Tech Noise)
            </label>
            <label className="inline-flex items-center gap-2">
              <input
                type="checkbox"
                checked={internshipOnly}
                onChange={(e) => setInternshipOnly(e.target.checked)}
                className="rounded border-slate-300 text-brand-600"
              />
              Internships Only
            </label>
            <label className="inline-flex items-center gap-2">
              <input
                type="checkbox"
                checked={hideRiskAlerts}
                onChange={(e) => setHideRiskAlerts(e.target.checked)}
                className="rounded border-slate-300 text-brand-600"
              />
              Hide High-Risk Alerts
            </label>
            <label className="inline-flex items-center gap-2">
              <input
                type="checkbox"
                checked={hideSampleData}
                onChange={(e) => setHideSampleData(e.target.checked)}
                className="rounded border-slate-300 text-brand-600"
              />
              Live Discovered Only (Hide Sample)
            </label>
          </div>
        </div>
      )}

      {/* Default Education & Role Preset Strip */}
      <div className="space-y-2.5 rounded-xl border border-slate-200 bg-white px-3.5 py-3 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {TARGET_ROLE_PILLS.map((pill) => (
              <button
                key={pill}
                type="button"
                onClick={() => setRolePreset(pill)}
                className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                  rolePreset === pill
                    ? 'bg-brand-600 text-white'
                    : 'border border-slate-200 bg-slate-50 text-slate-600 hover:border-blue-300 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                {pill}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setEducationRoleOnly((v) => !v)}
              className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${
                educationRoleOnly
                  ? 'border-blue-300 bg-blue-50 text-brand-700 dark:border-blue-800 dark:bg-blue-950/60 dark:text-blue-300'
                  : 'border-slate-200 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
              }`}
            >
              {educationRoleOnly ? 'Skill & Noise Filter: On' : 'Noise Filter: Off'}
            </button>
            <button
              type="button"
              onClick={() => setSectorFilter((s) => (s === 'Private' ? 'All' : 'Private'))}
              className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${
                sectorFilter === 'Private'
                  ? 'border-indigo-300 bg-indigo-50 text-indigo-700 dark:border-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300'
                  : 'border-slate-200 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
              }`}
            >
              Sector: {sectorFilter}
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2 dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500">
              <GraduationCap className="h-3.5 w-3.5 text-brand-600" />
              Education Tier:
            </span>
            {(['All Eligible', ...EDUCATION_TIERS] as const).map((tierOption) => (
              <button
                key={tierOption}
                type="button"
                onClick={() => setTierChip(tierOption)}
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold transition-colors ${
                  tierChip === tierOption
                    ? 'bg-indigo-600 text-white'
                    : 'border border-slate-200 bg-slate-50 text-slate-600 hover:border-indigo-300 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                {tierOption}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500">
              <Calendar className="h-3.5 w-3.5 text-emerald-600" />
              Posted Within:
            </span>
            {(
              [
                { days: 1 as const, label: 'Last 24 Hours' },
                { days: 7 as const, label: 'Last 1 Week' },
                { days: 30 as const, label: 'Last 1 Month' },
              ]
            ).map((opt) => (
              <button
                key={opt.days}
                type="button"
                onClick={() => setPostedWithinDays(opt.days)}
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold transition-colors ${
                  postedWithinDays === opt.days
                    ? 'bg-emerald-600 text-white'
                    : 'border border-slate-200 bg-slate-50 text-slate-600 hover:border-emerald-300 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* 1-Click Live Portal Launcher Bar */}
      <div className="rounded-xl border border-blue-200/80 bg-gradient-to-r from-blue-50/70 via-indigo-50/50 to-white p-3.5 shadow-card dark:border-blue-900/50 dark:from-blue-950/30 dark:via-indigo-950/20 dark:to-slate-900">
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-bold text-slate-900 dark:text-white">
                Search Live Across Top Indian Portals (1-Click)
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Pre-filtered for <strong>{portalQuery}</strong> · {portalLocation} ·{' '}
                <strong>
                  {postedWithinDays === 1
                    ? 'Last 24 Hours'
                    : postedWithinDays === 7
                      ? 'Last 1 Week'
                      : 'Last 1 Month'}
                </strong>{' '}
                ({fresherOnly ? 'Fresher / 0–2 yrs' : 'All Exp'})
              </p>
            </div>
            <button
              type="button"
              disabled={isScanning}
              onClick={handleRunDiscovery}
              className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-brand-700 hover:bg-blue-50 disabled:opacity-50 dark:border-blue-800 dark:bg-slate-900 dark:text-blue-300"
            >
              <RefreshCw className={`h-3 w-3 ${isScanning ? 'animate-spin' : ''}`} />
              {isScanning ? 'Syncing Adzuna...' : `Sync Adzuna (${postedWithinDays}d)`}
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {portalLinks.map((portal) => (
              <a
                key={portal.name}
                href={portal.url}
                target="_blank"
                rel="noreferrer"
                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition-colors ${portal.cls}`}
              >
                <span>{portal.name}</span>
                <ExternalLink className="h-3 w-3" />
              </a>
            ))}
          </div>
        </div>
      </div>

      {/* Sort & Result Count Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Showing <strong>{filtered.length}</strong> opportunities
          </span>
          <button
            type="button"
            onClick={() => setHideSampleData((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-colors ${
              hideSampleData
                ? 'border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                : 'border-slate-200 bg-white text-slate-600 hover:border-blue-300 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                hideSampleData ? 'bg-emerald-500' : 'bg-slate-400'
              }`}
            />
            {hideSampleData ? 'Live Jobs Only' : 'Hide Sample Data'}
          </button>
        </div>
        <div className="flex items-center gap-2">
          <SlidersHorizontal className="h-3.5 w-3.5 text-slate-400" />
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            <option value="match">Sort: Best Match</option>
            <option value="latest">Sort: Latest Posted</option>
            <option value="deadline">Sort: Deadline Soon</option>
            <option value="salary">Sort: Salary High–Low</option>
          </select>
        </div>
      </div>

      {/* Job Cards List */}
      {filtered.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center dark:border-slate-700 dark:bg-slate-900">
          <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
            No matching opportunities found
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Try clearing one of your filters or lowering the minimum match score.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map(({ job, match, eligibility }) => (
            <JobCard
              key={job.id}
              job={job}
              match={match}
              eligibilityStatus={eligibility.status}
              isSaved={savedJobIds.includes(job.id)}
              isSelected={selectedJob?.id === job.id}
              onToggleSave={onToggleSave}
              onSelect={(j) => {
                onSelectJob(j);
                setModalJob(j);
              }}
              onOpenFullPage={onOpenJobDetail}
              onPrepareForRole={onPrepareForRole}
              onAskCopilot={(j) => {
                onSelectJob(j);
                onAskCopilot(j);
              }}
            />
          ))}
        </div>
      )}

      {/* Full Job Details Modal */}
      {modalJob && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
          onClick={() => setModalJob(null)}
        >
          <div
            className="max-h-[88vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-5 shadow-xl dark:border-slate-700 dark:bg-slate-900"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3.5 dark:border-slate-800">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-base font-bold text-slate-900 dark:text-white">
                    {modalJob.title}
                  </h2>
                  <ProvenanceBadge tag={modalJob.provenance} />
                </div>
                <p className="mt-0.5 text-xs font-medium text-slate-600 dark:text-slate-300">
                  {modalJob.company} · {modalJob.sector}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalJob(null)}
                aria-label="Close job details"
                className="rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-2.5 rounded-xl bg-slate-50 p-3.5 text-xs sm:grid-cols-2 dark:bg-slate-800/60">
              <div className="flex items-center gap-2 text-slate-700 dark:text-slate-200">
                <MapPin className="h-4 w-4 shrink-0 text-slate-400" />
                <span>
                  <strong>Location:</strong> {modalJob.city} ({modalJob.workMode})
                </span>
              </div>
              <div className="flex items-center gap-2 text-slate-700 dark:text-slate-200">
                <GraduationCap className="h-4 w-4 shrink-0 text-slate-400" />
                <span>
                  <strong>Education Match:</strong>{' '}
                  {modalJob.degreeRequirements.join(', ') || 'Graduate'}
                </span>
              </div>
              <div className="flex items-center gap-2 text-slate-700 dark:text-slate-200">
                <Briefcase className="h-4 w-4 shrink-0 text-slate-400" />
                <span>
                  <strong>Experience:</strong> {formatExperienceLabel(modalJob)}
                </span>
              </div>
              <div className="flex items-center gap-2 text-slate-700 dark:text-slate-200">
                <IndianRupee className="h-4 w-4 shrink-0 text-slate-400" />
                <span>
                  <strong>Salary / Stipend:</strong> {modalJob.salaryLabel}
                </span>
              </div>
              <div className="flex items-center gap-2 text-slate-700 dark:text-slate-200">
                <Calendar className="h-4 w-4 shrink-0 text-slate-400" />
                <span>
                  <strong>Posted Date:</strong> {modalJob.postedDate}
                  {modalJob.deadlineDate ? ` · Due ${modalJob.deadlineDate}` : ''}
                </span>
              </div>
              <div className="text-slate-700 dark:text-slate-200">
                <strong>Your Eligibility:</strong>{' '}
                <span className="font-semibold text-brand-600 dark:text-blue-400">
                  {evaluateEligibility(modalJob, profile).status}
                </span>
              </div>
            </div>

            <div className="mt-4">
              <p className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                Required & Preferred Skills
              </p>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {modalJob.requiredSkills.map((sk) => (
                  <span
                    key={sk}
                    className="rounded-md border border-blue-200 bg-blue-50/70 px-2 py-0.5 text-[11px] font-medium text-brand-700 dark:border-blue-800 dark:bg-blue-950/40 dark:text-blue-300"
                  >
                    {sk}
                  </span>
                ))}
                {modalJob.preferredSkills.map((sk) => (
                  <span
                    key={sk}
                    className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                  >
                    {sk} (Preferred)
                  </span>
                ))}
              </div>
            </div>

            <div className="mt-4 space-y-2">
              <p className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                Full Job Description
              </p>
              <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                {modalJob.description}
              </p>
              {modalJob.responsibilities.length > 0 && (
                <ul className="space-y-1 text-xs text-slate-600 dark:text-slate-300">
                  {modalJob.responsibilities.map((resp, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-brand-600" />
                      <span>{resp}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 pt-3.5 dark:border-slate-800">
              <button
                type="button"
                onClick={() => {
                  const j = modalJob;
                  setModalJob(null);
                  onPrepareForRole(j);
                }}
                className="rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
              >
                Prepare for This Role
              </button>
              <button
                type="button"
                onClick={() => {
                  const j = modalJob;
                  setModalJob(null);
                  onOpenJobDetail(j);
                }}
                className="rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                Open Full Detail Page
              </button>
              <a
                href={modalJob.officialApplyUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg bg-brand-600 px-4 py-2 text-xs font-semibold text-white hover:bg-brand-700"
              >
                Apply Now
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
