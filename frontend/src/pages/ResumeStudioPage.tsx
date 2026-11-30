import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileText,
  FileUp,
  FolderGit2,
  MessageSquareText,
  Sparkles,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { JobRecord, UserProfile } from '../types';
import { computeJobMatch } from '../utils/matching';
import { MatchRing } from '../components/common/MatchRing';
import { ProvenanceBadge } from '../components/common/ProvenanceBadge';
import { apiClient } from '../services/api';
import {
  buildOpeningVoiceGreeting,
  speakCoachText,
  stopCoachSpeech,
} from '../utils/voiceCoach';

interface ResumeStudioPageProps {
  profile: UserProfile;
  jobs: JobRecord[];
  onSaveGitHubUrl?: (githubUrl: string) => Promise<void> | void;
}

function pickBestDefaultJob(safeJobs: JobRecord[]): JobRecord | undefined {
  if (safeJobs.length === 0) return undefined;
  const fullDbJobs = safeJobs.filter(
    (j) =>
      !j.id.startsWith('job-') &&
      j.requiredSkills.length >= 2 &&
      j.description.length >= 80 &&
      !j.description.toLowerCase().startsWith('official notice link from')
  );
  if (fullDbJobs.length > 0) {
    return [...fullDbJobs].sort(
      (a, b) =>
        b.requiredSkills.length * 20 +
        b.description.length -
        (a.requiredSkills.length * 20 + a.description.length)
    )[0];
  }
  const anyFull = safeJobs.find((j) => j.requiredSkills.length >= 2 && j.description.length >= 80);
  return anyFull ?? safeJobs.find((j) => !j.id.startsWith('job-')) ?? safeJobs[0];
}

function upsertVerifiedGithubSection(baseText: string, bullets: string[]): string {
  const cleanBase = baseText.replace(/\n*## Verified GitHub Projects[\s\S]*?(?=\n## |\s*$)/i, '').trim();
  if (bullets.length === 0) return cleanBase;
  const formatted = bullets
    .map((b) => (b.trim().startsWith('-') ? b.trim() : `- ${b.trim()}`))
    .join('\n');
  return `${cleanBase}\n\n## Verified GitHub Projects\n${formatted}`;
}

function extractShortUsername(val: string): string {
  const cleaned = (val || '').trim().replace(/^@/, '').replace(/\/+$/, '');
  if (!cleaned) return '';
  const m = cleaned.match(/github\.com\/([A-Za-z0-9-]+)/i);
  return m ? m[1] : cleaned;
}

export const ResumeStudioPage: React.FC<ResumeStudioPageProps> = ({
  profile,
  jobs,
  onSaveGitHubUrl,
}) => {
  const safeJobs = jobs.filter((j) => j.trustRiskLevel !== 'High Risk');
  const [studioTab, setStudioTab] = useState<'resume' | 'interview' | 'cover'>('resume');
  const [targetJobId, setTargetJobId] = useState(() => pickBestDefaultJob(safeJobs)?.id ?? '');
  const [uploadedName, setUploadedName] = useState<string | null>(null);
  const [resumeId, setResumeId] = useState<string | null>(null);
  const [backendSuggestions, setBackendSuggestions] = useState<string[]>([]);
  const [backendAtsResult, setBackendAtsResult] = useState<{
    atsScore: number;
    readabilityScore?: number;
    keywordCoverage: number;
    coveredKeywords?: string[];
    missingKeywords: string[];
    bulletRewrites?: Array<{
      original: string;
      suggested: string;
      reason: string;
      zeroFabricationRule: string;
    }>;
    ats90Audit?: {
      totalScore: number;
      maxScore: number;
      passes90Target: boolean;
      criteria: Array<{
        name: string;
        score: number;
        maxScore: number;
        status: 'Pass' | 'Warning' | 'Needs Work';
        details: string;
        recommendations: string[];
      }>;
      weaknesses: string[];
      recommendations: string[];
    };
    integrityNote?: string;
  } | null>(null);
  const [statusNote, setStatusNote] = useState<string | null>(null);

  // GitHub saved profile & verified metrics importer state
  const storedInitialGithub =
    (profile.githubUrl || '').trim() || localStorage.getItem('jobpulse_github_url') || '';
  const [savedGithubUrl, setSavedGithubUrl] = useState(storedInitialGithub);
  const [editingGithub, setEditingGithub] = useState(!storedInitialGithub);
  const [githubProfileInput, setGithubProfileInput] = useState(storedInitialGithub);
  const [githubTopK, setGithubTopK] = useState<2 | 3>(3);
  const [matchingProfile, setMatchingProfile] = useState(false);
  const [autoMatchedKey, setAutoMatchedKey] = useState<string>('');
  const [githubUrlsInput, setGithubUrlsInput] = useState('');
  const [extractingGithub, setExtractingGithub] = useState(false);
  const [githubRateNote, setGithubRateNote] = useState<string | null>(null);
  const [githubProjects, setGithubProjects] = useState<
    Array<{
      repoUrl: string;
      repo: string;
      purpose?: string;
      relevanceReason?: string;
      toolsDetected: string[];
      verifiedFacts: string[];
      editedBullet: string;
      included: boolean;
      warning?: string;
      error?: string;
    }>
  >([]);

  const [resumeText, setResumeText] = useState(
    `${profile.fullName}
${profile.city}, ${profile.country} | ${profile.email}
Education: ${profile.educations.map((e) => `${e.degree} (${e.specialization}) - ${e.scoreValue} ${e.scoreType}`).join(' | ')}
Skills: ${profile.skills.join(', ')}
Projects:
${profile.projects.map((p) => `- ${p.title}: ${p.description} [${p.techStack.join(', ')}]`).join('\n')}
Certifications: ${profile.certifications.join('; ')}`
  );

  // Multi-Turn Mock Interview & Cover letter state
  const [roundType, setRoundType] = useState<'Mixed' | 'Technical' | 'Behavioral'>('Mixed');
  const [mockSessionId, setMockSessionId] = useState<string | null>(null);
  const [mockTurns, setMockTurns] = useState<
    Array<{ turn: number; role: 'interviewer' | 'candidate'; category?: string; text: string }>
  >([]);
  const [mockTurnNumber, setMockTurnNumber] = useState(0);
  const [mockTotalTurns, setMockTotalTurns] = useState(4);
  const [mockCompleted, setMockCompleted] = useState(false);
  const [mockAnswer, setMockAnswer] = useState('');
  const [mockCoachNotes, setMockCoachNotes] = useState<string[]>([]);
  const [mockFinalFeedback, setMockFinalFeedback] = useState<{
    overallScore: number;
    technicalAccuracyScore: number;
    communicationClarityScore: number;
    turnsCompleted: number;
    totalTurns: number;
    strengths: string[];
    weakAreas: string[];
    nextSteps: string[];
  } | null>(null);
  const [mockBusy, setMockBusy] = useState(false);
  const [voiceCoachEnabled, setVoiceCoachEnabled] = useState(true);
  const [coverLetter, setCoverLetter] = useState<string | null>(null);

  useEffect(() => {
    const best = pickBestDefaultJob(safeJobs);
    if (!best) return;
    const current = safeJobs.find((j) => j.id === targetJobId);
    const currentIsPoor =
      !current ||
      current.id.startsWith('job-') ||
      current.requiredSkills.length === 0 ||
      current.description.toLowerCase().startsWith('official notice link from');
    if (currentIsPoor && best.id !== targetJobId) {
      setTargetJobId(best.id);
    }
  }, [safeJobs, targetJobId]);

  useEffect(() => {
    const incoming = (profile.githubUrl || '').trim();
    if (incoming && !savedGithubUrl) {
      setSavedGithubUrl(incoming);
      setGithubProfileInput(incoming);
      setEditingGithub(false);
      localStorage.setItem('jobpulse_github_url', incoming);
    }
  }, [profile.githubUrl, savedGithubUrl]);

  const targetJob = safeJobs.find((j) => j.id === targetJobId) ?? pickBestDefaultJob(safeJobs);

  const analysis = useMemo(() => {
    if (!targetJob) return null;
    const textLower = resumeText.toLowerCase();
    const keywords = [...targetJob.requiredSkills, ...targetJob.preferredSkills];
    const covered = keywords.filter((k) => textLower.includes(k.toLowerCase()));
    const missing = keywords.filter((k) => !textLower.includes(k.toLowerCase()));
    const coveragePct = Math.round((covered.length / Math.max(keywords.length, 1)) * 100);
    const match = computeJobMatch(targetJob, profile);

    return {
      covered,
      missing,
      coveragePct,
      atsReadability: resumeText.length > 180 ? 92 : 65,
      profileScore: match.overallScore,
    };
  }, [resumeText, targetJob, profile]);

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    setUploadedName(f.name);
    const res = await apiClient.uploadResumeFile(f);
    if ('error' in res) {
      setStatusNote(res.error);
      return;
    }
    setResumeId(res.id);
    setBackendAtsResult(null);
    if (res.parsedText) setResumeText(res.parsedText);
    setStatusNote(
      `Parsed "${res.filename}" (${res.format ?? 'FILE'} · ${res.wordCount ?? res.parsedText.split(/\s+/).length} words) cleanly via backend PDF/DOCX extractor.`
    );
  };

  const handleMatchGithubProfile = async (overrideUsername?: string, autoTrigger = false) => {
    const uname = (overrideUsername ?? githubProfileInput ?? savedGithubUrl).trim();
    if (!uname || !targetJob) return;
    setMatchingProfile(true);
    setGithubRateNote(null);

    if (!autoTrigger || !savedGithubUrl) {
      setSavedGithubUrl(uname);
      setEditingGithub(false);
      localStorage.setItem('jobpulse_github_url', uname);
      if (onSaveGitHubUrl) {
        await onSaveGitHubUrl(uname);
      }
    }

    const jobIdForApi = !targetJob.id.startsWith('job-') ? targetJob.id : undefined;
    const fullJdText = [
      targetJob.title,
      targetJob.requiredSkills.length ? `Required Skills: ${targetJob.requiredSkills.join(', ')}` : '',
      targetJob.preferredSkills.length ? `Preferred Skills: ${targetJob.preferredSkills.join(', ')}` : '',
      targetJob.description,
      targetJob.responsibilities.join('. '),
    ]
      .filter(Boolean)
      .join('\n');

    const res = await apiClient.matchGitHubProfileToJd({
      githubUsername: uname,
      jobId: jobIdForApi,
      jdText: fullJdText,
      topK: githubTopK,
    });
    setMatchingProfile(false);
    if (!res) {
      setGithubRateNote('Connect FastAPI backend (port 8000) to scan GitHub profile.');
      return;
    }
    if (res.error && res.results.length === 0) {
      setGithubRateNote(res.error);
      setGithubProjects([]);
      return;
    }

    const mapped = res.results.map((r) => ({
      repoUrl: r.repoUrl,
      repo: r.repo || r.repoUrl,
      purpose: r.purpose,
      relevanceReason: r.relevanceReason,
      toolsDetected: r.toolsDetected ?? [],
      verifiedFacts: r.verifiedFacts ?? [],
      editedBullet: r.suggestedBullet ?? '',
      included: !r.error && Boolean(r.suggestedBullet),
      warning: r.warning,
      error: r.error,
    }));
    setGithubProjects(mapped);

    // Automatically inject top 2-3 JD-matched verified project metrics into Resume Draft
    const autoBullets = mapped
      .filter((p) => p.included && p.editedBullet.trim() && !p.error)
      .map((p) => p.editedBullet.trim());
    if (autoBullets.length > 0) {
      setResumeText((prev) => upsertVerifiedGithubSection(prev, autoBullets));
      setStatusNote(
        `Auto-matched & inserted top ${autoBullets.length} verified GitHub project(s) for ${targetJob.title}.`
      );
    }

    const rl = res.rateLimitStatus;
    const cacheTag = rl.cacheHit ? ' · 30m cache hit (0 API calls)' : '';
    const remTxt = rl.remaining !== null && rl.remaining !== undefined ? ` · Remaining: ${rl.remaining}` : '';
    const resetTxt = rl.resetAt ? ` · Resets: ${rl.resetAt}` : '';
    setGithubRateNote(
      `Matched top ${res.matchedCount} of ${res.nonForkCandidates} non-fork repos for ${targetJob.title} · ${rl.limitTier}${cacheTag}${remTxt}${resetTxt}`
    );
  };

  useEffect(() => {
    const uname = savedGithubUrl.trim();
    if (!uname || !targetJob) return;
    const key = `${uname.toLowerCase()}::${targetJob.id}::${githubTopK}`;
    if (autoMatchedKey === key) return;
    setAutoMatchedKey(key);
    handleMatchGithubProfile(uname, true);
  }, [savedGithubUrl, targetJob?.id, githubTopK]);

  const handleExtractGithub = async () => {
    const rawUrls = githubUrlsInput
      .split(/[\n,;]+/)
      .map((u) => u.trim())
      .filter(Boolean);
    if (rawUrls.length === 0) return;
    setExtractingGithub(true);
    setGithubRateNote(null);
    const res = await apiClient.extractGitHubMetrics(rawUrls);
    setExtractingGithub(false);
    if (!res) {
      setGithubRateNote('Connect FastAPI backend (port 8000) to extract verified GitHub metrics.');
      return;
    }
    setGithubProjects(
      res.results.map((r) => ({
        repoUrl: r.repoUrl,
        repo: r.repo || r.repoUrl,
        purpose: r.purpose,
        toolsDetected: r.toolsDetected ?? [],
        verifiedFacts: r.verifiedFacts ?? [],
        editedBullet: r.suggestedBullet ?? '',
        included: !r.error && Boolean(r.suggestedBullet),
        warning: r.warning,
        error: r.error,
      }))
    );
    const rl = res.rateLimitStatus;
    const remTxt = rl.remaining !== null && rl.remaining !== undefined ? ` · Remaining: ${rl.remaining}` : '';
    const resetTxt = rl.resetAt ? ` · Resets: ${rl.resetAt}` : '';
    setGithubRateNote(
      `${rl.limitTier}${remTxt}${resetTxt}${rl.rateLimited ? ' (Fallback mode used for rate-limited call)' : ''}`
    );
  };

  const handleInsertGithubIntoDraft = () => {
    const chosen = githubProjects
      .filter((p) => p.included && p.editedBullet.trim() && !p.error)
      .map((p) => p.editedBullet.trim());
    if (chosen.length === 0) return;
    setResumeText((prev) => upsertVerifiedGithubSection(prev, chosen));
    setStatusNote(`Inserted ${chosen.length} verified GitHub project bullet(s) into your draft.`);
  };

  const handleRunBackendAnalysis = async () => {
    const jobIdForApi = targetJob && !targetJob.id.startsWith('job-') ? targetJob.id : undefined;
    const verifiedGithubBullets = githubProjects
      .filter((p) => p.included && p.editedBullet.trim() && !p.error)
      .map((p) => p.editedBullet.trim());
    const res = await apiClient.analyzeResumeBackend({
      resumeId: resumeId ?? undefined,
      resumeText,
      jobId: jobIdForApi,
      verifiedGithubBullets: verifiedGithubBullets.length > 0 ? verifiedGithubBullets : undefined,
    });
    if (!res) {
      setStatusNote('Connect FastAPI backend (port 8000) to persist ATS analysis and export DOCX.');
      return;
    }
    setResumeId(res.resumeId);
    setBackendSuggestions(res.suggestions);
    setBackendAtsResult(res);
    setResumeText(res.tailoredDraftMd);
    setStatusNote(
      `ATS Analysis saved (Overall ATS: ${res.atsScore}% · Audit: ${res.ats90Audit?.totalScore ?? res.atsScore}/100). Ready for single-page DOCX export!`
    );
  };

  const handleExportDocx = async () => {
    if (resumeId) {
      const ok = await apiClient.downloadResumeDocx(resumeId);
      if (ok) return;
    }
    const blob = new Blob([resumeText], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${profile.fullName.replace(/\s+/g, '_')}_ATS_Draft.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <FileText className="h-5 w-5 text-brand-600" />
            <h1 className="text-lg font-bold text-slate-900 dark:text-white">
              Resume Optimizer & Interview Studio
            </h1>
          </div>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Compares your verified profile/resume against a JD, exports ATS-ready DOCX, and prepares interviews & cover letters.
          </p>
        </div>

        <select
          value={targetJobId}
          onChange={(e) => setTargetJobId(e.target.value)}
          className="max-w-xs rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium dark:border-slate-700 dark:bg-slate-900"
        >
          {safeJobs.map((j) => (
            <option key={j.id} value={j.id}>
              Target: {j.title}
            </option>
          ))}
        </select>
      </div>

      {/* Sub-tabs */}
      <div className="flex gap-2 border-b border-slate-200 pb-2 dark:border-slate-800">
        {[
          { id: 'resume', label: 'ATS Resume Optimizer & DOCX Export' },
          { id: 'interview', label: 'AI Interview Prep & Feedback' },
          { id: 'cover', label: 'Cover Letter Assistant' },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setStudioTab(t.id as typeof studioTab)}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
              studioTab === t.id
                ? 'bg-brand-600 text-white'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {studioTab === 'resume' && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-card lg:col-span-7 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-xs font-bold uppercase tracking-wide text-slate-500">
                Resume Draft / Upload PDF or DOCX
              </h2>
              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                  <FileUp className="h-3.5 w-3.5" />
                  {uploadedName ?? 'Upload PDF/DOCX'}
                  <input type="file" accept=".pdf,.docx,.txt,.md" onChange={handleUpload} className="hidden" />
                </label>
                <button
                  type="button"
                  onClick={handleRunBackendAnalysis}
                  className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs font-semibold text-brand-700 hover:bg-blue-100"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  Analyze & Tailor
                </button>
                <button
                  type="button"
                  onClick={handleExportDocx}
                  className="inline-flex items-center gap-1 rounded-lg bg-brand-600 px-3 py-1 text-xs font-semibold text-white hover:bg-brand-700"
                >
                  <Download className="h-3.5 w-3.5" />
                  {resumeId ? 'Export DOCX' : 'Export MD'}
                </button>
              </div>
            </div>

            {statusNote && (
              <p className="rounded-lg bg-blue-50 px-3 py-1.5 text-[11px] text-blue-800 dark:bg-blue-950/40 dark:text-blue-300">
                {statusNote}
              </p>
            )}

            <textarea
              rows={13}
              value={resumeText}
              onChange={(e) => setResumeText(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 p-3 font-mono text-xs leading-relaxed text-slate-800 focus:border-brand-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
            />

            {/* Import Verified GitHub Project Metrics */}
            <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/40">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <FolderGit2 className="h-4 w-4 text-brand-600" />
                  <h3 className="text-xs font-bold text-slate-800 dark:text-slate-100">
                    Import GitHub Project Metrics
                  </h3>
                  <ProvenanceBadge tag="AI-Extracted" />
                </div>
                <div className="flex items-center gap-2">
                  {githubProjects.some((p) => p.included && !p.error) && (
                    <button
                      type="button"
                      onClick={handleInsertGithubIntoDraft}
                      className="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-100"
                    >
                      Insert Selected into Draft
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={extractingGithub || !githubUrlsInput.trim()}
                    onClick={handleExtractGithub}
                    className="rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-brand-600"
                  >
                    {extractingGithub ? 'Scanning Repo...' : 'Extract Verified Metrics'}
                  </button>
                </div>
              </div>

              {/* Saved GitHub Connection Badge OR Connect Profile Form */}
              <div className="space-y-2 rounded-lg border border-blue-100 bg-white p-2.5 dark:border-blue-900/40 dark:bg-slate-900">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                    Auto-Match Top 2–3 Projects from GitHub (30-min cache · skips forks)
                  </p>
                  {savedGithubUrl && !editingGithub && (
                    <div className="flex items-center gap-2">
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                        Connected: {extractShortUsername(savedGithubUrl)}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setGithubProfileInput(savedGithubUrl);
                          setEditingGithub(true);
                        }}
                        className="text-[11px] font-medium text-brand-600 hover:underline dark:text-blue-400"
                      >
                        [Change]
                      </button>
                      <select
                        value={githubTopK}
                        onChange={(e) => setGithubTopK(Number(e.target.value) === 2 ? 2 : 3)}
                        className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[11px] font-medium dark:border-slate-700 dark:bg-slate-950"
                      >
                        <option value={3}>Top 3</option>
                        <option value={2}>Top 2</option>
                      </select>
                      <button
                        type="button"
                        disabled={matchingProfile}
                        onClick={() => handleMatchGithubProfile(savedGithubUrl, false)}
                        className="inline-flex items-center gap-1 rounded-lg bg-brand-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-brand-700 disabled:opacity-50"
                      >
                        <Sparkles className="h-3 w-3" />
                        {matchingProfile ? 'Matching...' : 'Re-Match for JD'}
                      </button>
                    </div>
                  )}
                </div>

                {(!savedGithubUrl || editingGithub) && (
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={githubProfileInput}
                      onChange={(e) => setGithubProfileInput(e.target.value)}
                      placeholder="GitHub username or URL (e.g. rahulbansal024)"
                      className="min-w-[180px] flex-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                    />
                    <select
                      value={githubTopK}
                      onChange={(e) => setGithubTopK(Number(e.target.value) === 2 ? 2 : 3)}
                      className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-xs font-medium dark:border-slate-700 dark:bg-slate-950"
                    >
                      <option value={3}>Top 3</option>
                      <option value={2}>Top 2</option>
                    </select>
                    <button
                      type="button"
                      disabled={matchingProfile || !githubProfileInput.trim()}
                      onClick={() => handleMatchGithubProfile()}
                      className="inline-flex items-center gap-1 rounded-lg bg-brand-600 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-brand-700 disabled:opacity-50"
                    >
                      <Sparkles className="h-3 w-3" />
                      {matchingProfile ? 'Scanning Profile...' : 'Save & Find Top 2–3 Projects'}
                    </button>
                    {savedGithubUrl && editingGithub && (
                      <button
                        type="button"
                        onClick={() => setEditingGithub(false)}
                        className="text-[11px] text-slate-500 hover:underline"
                      >
                        Cancel
                      </button>
                    )}
                  </div>
                )}
              </div>

              <div className="space-y-1.5">
                <p className="text-[11px] font-medium text-slate-500">
                  Or extract specific repository URL(s) manually:
                </p>
                <textarea
                  rows={2}
                  value={githubUrlsInput}
                  onChange={(e) => setGithubUrlsInput(e.target.value)}
                  placeholder="Paste public GitHub repo URL(s), e.g. https://github.com/rahulbansal024/jobpulse-ai (one per line)"
                  className="w-full rounded-lg border border-slate-200 bg-white p-2 text-xs dark:border-slate-700 dark:bg-slate-900"
                />
              </div>

              {githubRateNote && (
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {githubRateNote}
                </p>
              )}

              {githubProjects.length > 0 && (
                <div className="space-y-2">
                  {githubProjects.map((proj, idx) => (
                    <div
                      key={`${proj.repoUrl}-${idx}`}
                      className="rounded-lg border border-slate-200 bg-white p-2.5 text-xs dark:border-slate-800 dark:bg-slate-900"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <label className="flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-100">
                          <input
                            type="checkbox"
                            checked={proj.included}
                            disabled={Boolean(proj.error)}
                            onChange={(e) =>
                              setGithubProjects((prev) =>
                                prev.map((item, i) => (i === idx ? { ...item, included: e.target.checked } : item))
                              )
                            }
                          />
                          {proj.repo}
                        </label>
                        <div className="flex flex-wrap gap-1">
                          {proj.toolsDetected.slice(0, 4).map((t) => (
                            <span
                              key={t}
                              className="rounded bg-blue-50 px-1.5 py-0.5 text-[10px] font-medium text-brand-700 dark:bg-blue-950/60 dark:text-blue-300"
                            >
                              {t}
                            </span>
                          ))}
                        </div>
                      </div>

                      {proj.relevanceReason && (
                        <p className="mt-1 text-[11px] font-medium text-indigo-700 dark:text-indigo-300">
                          JD Match: {proj.relevanceReason}
                        </p>
                      )}
                      {proj.verifiedFacts.length > 0 && (
                        <p className="mt-1 text-[11px] text-emerald-700 dark:text-emerald-300">
                          Verified facts: {proj.verifiedFacts.join(' · ')}
                        </p>
                      )}
                      {(proj.error || proj.warning) && (
                        <p className="mt-1 text-[11px] text-amber-700 dark:text-amber-300">
                          {proj.error || proj.warning}
                        </p>
                      )}

                      {!proj.error && (
                        <textarea
                          rows={2}
                          value={proj.editedBullet}
                          onChange={(e) =>
                            setGithubProjects((prev) =>
                              prev.map((item, i) =>
                                i === idx ? { ...item, editedBullet: e.target.value } : item
                              )
                            )
                          }
                          className="mt-1.5 w-full rounded border border-slate-200 bg-slate-50 p-1.5 font-mono text-[11px] dark:border-slate-700 dark:bg-slate-950"
                        />
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {analysis && targetJob && (
            <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-card lg:col-span-5 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                    {backendAtsResult ? 'Verified ATS Match Score' : 'ATS Keyword Coverage'}
                  </h2>
                  <p className="text-[11px] text-slate-500">
                    Target: {targetJob.title}
                    {backendAtsResult?.readabilityScore !== undefined &&
                      ` · Readability ${backendAtsResult.readabilityScore}% · Keywords ${backendAtsResult.keywordCoverage}%`}
                  </p>
                </div>
                <MatchRing
                  score={backendAtsResult ? backendAtsResult.atsScore : analysis.coveragePct}
                  label={backendAtsResult ? 'ATS Score' : 'JD Keywords'}
                />
              </div>

              <div className="rounded-lg bg-slate-50 p-3 text-xs dark:bg-slate-800/50">
                <p className="font-semibold text-slate-800 dark:text-slate-100">
                  Matched Keywords ({(backendAtsResult?.coveredKeywords ?? analysis.covered).length})
                </p>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {(backendAtsResult?.coveredKeywords ?? analysis.covered).map((k) => (
                    <span
                      key={k}
                      className="inline-flex items-center gap-1 rounded bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
                    >
                      <CheckCircle2 className="h-3 w-3" />
                      {k}
                    </span>
                  ))}
                </div>
              </div>

              <div className="rounded-lg bg-slate-50 p-3 text-xs dark:bg-slate-800/50">
                <p className="font-semibold text-slate-800 dark:text-slate-100">
                  Missing JD Keywords ({(backendAtsResult?.missingKeywords ?? analysis.missing).length})
                </p>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {(backendAtsResult?.missingKeywords ?? analysis.missing).length > 0 ? (
                    (backendAtsResult?.missingKeywords ?? analysis.missing).map((k) => (
                      <span
                        key={k}
                        className="inline-flex items-center gap-1 rounded bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-700 dark:bg-amber-950/60 dark:text-amber-300"
                      >
                        <AlertCircle className="h-3 w-3" />
                        {k}
                      </span>
                    ))
                  ) : (
                    <span className="text-slate-500">All listed JD keywords covered!</span>
                  )}
                </div>
              </div>

              {backendAtsResult?.bulletRewrites && backendAtsResult.bulletRewrites.length > 0 && (
                <div className="rounded-lg border border-indigo-100 bg-indigo-50/40 p-3 text-xs dark:border-indigo-900/50 dark:bg-indigo-950/20">
                  <p className="font-semibold text-indigo-800 dark:text-indigo-300">
                    Zero-Fabrication Bullet Rewrites
                  </p>
                  <div className="mt-1.5 space-y-2">
                    {backendAtsResult.bulletRewrites.map((rw, idx) => (
                      <div key={idx} className="rounded bg-white/80 p-2 dark:bg-slate-900/70">
                        <p className="text-[11px] text-slate-500 line-through">{rw.original}</p>
                        <p className="mt-0.5 font-medium text-slate-800 dark:text-slate-100">
                          {rw.suggested}
                        </p>
                        <p className="mt-0.5 text-[10px] text-indigo-700 dark:text-indigo-300">
                          Why: {rw.reason}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {backendAtsResult?.ats90Audit && (
                <div className="rounded-lg border border-emerald-100 bg-emerald-50/40 p-3 text-xs dark:border-emerald-900/50 dark:bg-emerald-950/20">
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-semibold text-emerald-900 dark:text-emerald-200">
                      ATS 90+ Audit Checklist ({backendAtsResult.ats90Audit.totalScore}/100)
                    </p>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        backendAtsResult.ats90Audit.passes90Target
                          ? 'bg-emerald-600 text-white'
                          : 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-200'
                      }`}
                    >
                      {backendAtsResult.ats90Audit.passes90Target ? '90+ Target Ready' : 'Polish for 90+'}
                    </span>
                  </div>
                  <div className="mt-2 space-y-1.5">
                    {backendAtsResult.ats90Audit.criteria.map((c) => (
                      <div key={c.name} className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="text-slate-700 dark:text-slate-200">{c.name}</span>
                        <span
                          className={`font-semibold ${
                            c.status === 'Pass'
                              ? 'text-emerald-700 dark:text-emerald-300'
                              : c.status === 'Warning'
                                ? 'text-amber-700 dark:text-amber-300'
                                : 'text-rose-700 dark:text-rose-300'
                          }`}
                        >
                          {c.score}/{c.maxScore} ({c.status})
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="rounded-lg border border-blue-100 bg-blue-50/50 p-3 text-xs dark:border-blue-900/50 dark:bg-blue-950/20">
                <p className="font-semibold text-blue-800 dark:text-blue-300">
                  Honest ATS Suggestions
                </p>
                <ul className="mt-1.5 space-y-1 text-slate-600 dark:text-slate-300">
                  {(backendSuggestions.length > 0
                    ? backendSuggestions
                    : [
                        'Add measurable outcomes from your own projects (never invent numbers).',
                        `ATS Readability Score: ${analysis.atsReadability}%.`,
                      ]
                  ).map((s, i) => (
                    <li key={i}>• {s}</li>
                  ))}
                </ul>
                {backendAtsResult?.integrityNote && (
                  <p className="mt-2 border-t border-blue-100 pt-1.5 text-[10px] font-medium text-blue-700 dark:border-blue-900/40 dark:text-blue-300">
                    {backendAtsResult.integrityNote}
                  </p>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {studioTab === 'interview' && targetJob && (
        <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-card dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <MessageSquareText className="h-4 w-4 text-brand-600" />
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                Interactive Mock Interviewer — {targetJob.title}
              </h2>
              <ProvenanceBadge tag="AI-Generated Practice" />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const next = !voiceCoachEnabled;
                  setVoiceCoachEnabled(next);
                  if (!next) stopCoachSpeech();
                }}
                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium ${
                  voiceCoachEnabled
                    ? 'border-indigo-200 bg-indigo-50 text-indigo-700 dark:border-indigo-800 dark:bg-indigo-950/50 dark:text-indigo-300'
                    : 'border-slate-200 bg-slate-100 text-slate-500 dark:border-slate-700 dark:bg-slate-800'
                }`}
                title="Toggle Voice Interview & English Coach TTS"
              >
                {voiceCoachEnabled ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
                Voice Coach {voiceCoachEnabled ? 'On' : 'Muted'}
              </button>
              <select
                value={roundType}
                onChange={(e) => setRoundType(e.target.value as typeof roundType)}
                className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium dark:border-slate-700 dark:bg-slate-800"
              >
                <option value="Mixed">Mixed (4 Turns)</option>
                <option value="Technical">Technical Deep-Dive</option>
                <option value="Behavioral">Behavioral (STAR)</option>
              </select>
              <button
                type="button"
                disabled={mockBusy}
                onClick={async () => {
                  setMockBusy(true);
                  setMockFinalFeedback(null);
                  setMockCoachNotes([]);
                  setMockAnswer('');
                  setMockCompleted(false);
                  const openingVoice = buildOpeningVoiceGreeting(profile.fullName, targetJob.title);
                  const res = !targetJob.id.startsWith('job-')
                    ? await apiClient.startMockInterview(targetJob.id, roundType)
                    : null;
                  setMockBusy(false);
                  if (res) {
                    setMockSessionId(res.sessionId);
                    setMockTurns(res.turns);
                    setMockTurnNumber(res.turnNumber);
                    setMockTotalTurns(res.totalTurns);
                    const firstMsg = res.interviewerMessage || openingVoice;
                    speakCoachText(
                      firstMsg.toLowerCase().includes('welcome') ? firstMsg : `${openingVoice} ${firstMsg}`,
                      voiceCoachEnabled
                    );
                  } else {
                    const firstQ = `${openingVoice} How have you applied ${targetJob.requiredSkills[0] ?? 'Python'} in a real project, and what edge cases did you verify?`;
                    setMockSessionId('local-mock');
                    setMockTurnNumber(1);
                    setMockTotalTurns(4);
                    setMockTurns([
                      {
                        turn: 1,
                        role: 'interviewer',
                        category: 'Technical Core',
                        text: firstQ,
                      },
                    ]);
                    speakCoachText(firstQ, voiceCoachEnabled);
                  }
                }}
                className="rounded-lg bg-brand-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-700 disabled:opacity-60"
              >
                {mockTurns.length > 0 ? 'Restart Mock Interview' : 'Start Mock Interview'}
              </button>
            </div>
          </div>

          {mockTurns.length === 0 ? (
            <p className="rounded-lg bg-slate-50 p-3 text-xs text-slate-600 dark:bg-slate-800/50 dark:text-slate-300">
              Start a 4-turn interactive mock interview tailored to <strong>{targetJob.title}</strong>. After your answers, you receive structured scoring on technical accuracy, communication clarity, weak areas, and next steps.
            </p>
          ) : (
            <div className="space-y-3">
              <div className="flex items-center justify-between text-[11px] font-medium text-slate-500">
                <span>
                  {mockCompleted
                    ? `Completed (${mockFinalFeedback?.turnsCompleted ?? mockTurnNumber}/${mockTotalTurns} turns)`
                    : `Turn ${mockTurnNumber} of ${mockTotalTurns}`}
                </span>
                {mockCoachNotes.length > 0 && (
                  <span className="text-indigo-600 dark:text-indigo-400">
                    Latest Coach Note: {mockCoachNotes[mockCoachNotes.length - 1]}
                  </span>
                )}
              </div>

              <div className="max-h-72 space-y-2.5 overflow-y-auto rounded-xl border border-slate-100 bg-slate-50/60 p-3 dark:border-slate-800 dark:bg-slate-950/40">
                {mockTurns.map((t, idx) => (
                  <div
                    key={idx}
                    className={`flex ${t.role === 'candidate' ? 'justify-end' : 'justify-start'}`}
                  >
                    <div
                      className={`max-w-[85%] rounded-xl px-3 py-2 text-xs leading-relaxed ${
                        t.role === 'candidate'
                          ? 'bg-brand-600 text-white'
                          : 'border border-slate-200 bg-white text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                      }`}
                    >
                      <div className="mb-0.5 text-[10px] font-bold opacity-75">
                        {t.role === 'candidate'
                          ? `You (Turn ${t.turn})`
                          : `Interviewer · ${t.category ?? `Turn ${t.turn}`}`}
                      </div>
                      {t.text}
                    </div>
                  </div>
                ))}
              </div>

              {!mockCompleted && (
                <div className="space-y-2">
                  <textarea
                    rows={3}
                    value={mockAnswer}
                    onChange={(e) => setMockAnswer(e.target.value)}
                    placeholder={`Answer Turn ${mockTurnNumber} with concrete technical reasoning and verified outcomes...`}
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                  />
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={mockBusy || !mockAnswer.trim()}
                      onClick={async () => {
                        const ans = mockAnswer.trim();
                        if (!ans || !mockSessionId) return;
                        setMockBusy(true);
                        setMockAnswer('');
                        if (mockSessionId !== 'local-mock') {
                          const res = await apiClient.submitMockInterviewTurn(mockSessionId, ans, false);
                          setMockBusy(false);
                          if (res) {
                            setMockTurns(res.turns);
                            setMockTurnNumber(res.turnNumber);
                            setMockTotalTurns(res.totalTurns);
                            setMockCompleted(res.isCompleted);
                            if (res.coachNote) setMockCoachNotes((prev) => [...prev, res.coachNote!]);
                            if (res.finalFeedback) setMockFinalFeedback(res.finalFeedback);
                          }
                        } else {
                          setMockBusy(false);
                          setMockTurns((prev) => [
                            ...prev,
                            { turn: mockTurnNumber, role: 'candidate', text: ans },
                          ]);
                          setMockCompleted(true);
                          setMockFinalFeedback({
                            overallScore: 76,
                            technicalAccuracyScore: 78,
                            communicationClarityScore: 74,
                            turnsCompleted: 1,
                            totalTurns: 4,
                            strengths: ['Direct response grounded in coursework/projects.'],
                            weakAreas: ['Connect backend FastAPI for full 4-turn adaptive scoring.'],
                            nextSteps: ['Elaborate on verified edge cases and testing metrics.'],
                          });
                        }
                      }}
                      className="rounded-lg bg-brand-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-brand-700 disabled:opacity-50"
                    >
                      {mockBusy ? 'Evaluating...' : 'Submit Answer'}
                    </button>
                    <button
                      type="button"
                      disabled={mockBusy || mockSessionId === 'local-mock'}
                      onClick={async () => {
                        if (!mockSessionId || mockSessionId === 'local-mock') return;
                        setMockBusy(true);
                        const res = await apiClient.submitMockInterviewTurn(mockSessionId, mockAnswer.trim(), true);
                        setMockAnswer('');
                        setMockBusy(false);
                        if (res) {
                          setMockTurns(res.turns);
                          setMockCompleted(true);
                          if (res.finalFeedback) setMockFinalFeedback(res.finalFeedback);
                        }
                      }}
                      className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
                    >
                      End & Get Scorecard
                    </button>
                  </div>
                </div>
              )}

              {mockFinalFeedback && (
                <div className="space-y-2.5 rounded-xl border border-emerald-200 bg-emerald-50/50 p-4 text-xs dark:border-emerald-900/50 dark:bg-emerald-950/20">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-emerald-900 dark:text-emerald-200">
                      Final Mock Interview Scorecard
                    </h3>
                    <div className="flex flex-wrap gap-2 font-bold">
                      <span className="rounded bg-white px-2 py-0.5 text-brand-700 dark:bg-slate-900 dark:text-blue-300">
                        Overall: {mockFinalFeedback.overallScore}%
                      </span>
                      <span className="rounded bg-white px-2 py-0.5 text-emerald-700 dark:bg-slate-900 dark:text-emerald-300">
                        Technical: {mockFinalFeedback.technicalAccuracyScore}%
                      </span>
                      <span className="rounded bg-white px-2 py-0.5 text-indigo-700 dark:bg-slate-900 dark:text-indigo-300">
                        Clarity: {mockFinalFeedback.communicationClarityScore}%
                      </span>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 gap-2 md:grid-cols-3">
                    <div>
                      <p className="font-semibold text-slate-800 dark:text-slate-100">Strengths</p>
                      <ul className="mt-1 list-disc space-y-0.5 pl-4 text-slate-600 dark:text-slate-300">
                        {mockFinalFeedback.strengths.map((s, i) => (
                          <li key={i}>{s}</li>
                        ))}
                      </ul>
                    </div>
                    <div>
                      <p className="font-semibold text-amber-800 dark:text-amber-300">Weak Areas</p>
                      <ul className="mt-1 list-disc space-y-0.5 pl-4 text-slate-600 dark:text-slate-300">
                        {mockFinalFeedback.weakAreas.map((w, i) => (
                          <li key={i}>{w}</li>
                        ))}
                      </ul>
                    </div>
                    <div>
                      <p className="font-semibold text-blue-800 dark:text-blue-300">Next Steps</p>
                      <ul className="mt-1 list-disc space-y-0.5 pl-4 text-slate-600 dark:text-slate-300">
                        {mockFinalFeedback.nextSteps.map((n, i) => (
                          <li key={i}>{n}</li>
                        ))}
                      </ul>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {studioTab === 'cover' && targetJob && (
        <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 shadow-card dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                Review-First Cover Letter Draft — {targetJob.title}
              </h2>
              <p className="text-xs text-slate-500">
                JobPulse AI prepares application materials for your review and never auto-submits without approval.
              </p>
            </div>
            <button
              type="button"
              onClick={async () => {
                const res = !targetJob.id.startsWith('job-')
                  ? await apiClient.draftCoverLetter(targetJob.id)
                  : null;
                if (res) {
                  setCoverLetter(res.coverLetter);
                } else {
                  setCoverLetter(
                    `Dear Hiring Team at ${targetJob.organization},\n\nI am writing to express my interest in the ${targetJob.title} role. With an MCA (${profile.educations[0]?.specialization ?? 'AI & DS'}) background and hands-on skills in ${profile.skills.slice(0, 5).join(', ')}, I would welcome the chance to contribute.\n\nSincerely,\n${profile.fullName}`
                  );
                }
              }}
              className="rounded-lg bg-brand-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-700"
            >
              Generate Draft
            </button>
          </div>
          {coverLetter && (
            <textarea
              rows={9}
              value={coverLetter}
              onChange={(e) => setCoverLetter(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs leading-relaxed dark:border-slate-700 dark:bg-slate-950"
            />
          )}
        </div>
      )}
    </div>
  );
};
