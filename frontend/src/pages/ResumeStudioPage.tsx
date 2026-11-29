import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileText,
  FileUp,
  MessageSquareText,
  Sparkles,
} from 'lucide-react';
import { JobRecord, UserProfile } from '../types';
import { computeJobMatch } from '../utils/matching';
import { MatchRing } from '../components/common/MatchRing';
import { ProvenanceBadge } from '../components/common/ProvenanceBadge';
import { apiClient } from '../services/api';

interface ResumeStudioPageProps {
  profile: UserProfile;
  jobs: JobRecord[];
}

export const ResumeStudioPage: React.FC<ResumeStudioPageProps> = ({
  profile,
  jobs,
}) => {
  const safeJobs = jobs.filter((j) => j.trustRiskLevel !== 'High Risk');
  const [studioTab, setStudioTab] = useState<'resume' | 'interview' | 'cover'>('resume');
  const [targetJobId, setTargetJobId] = useState(safeJobs[0]?.id ?? '');
  const [uploadedName, setUploadedName] = useState<string | null>(null);
  const [resumeId, setResumeId] = useState<string | null>(null);
  const [backendSuggestions, setBackendSuggestions] = useState<string[]>([]);
  const [statusNote, setStatusNote] = useState<string | null>(null);

  const [resumeText, setResumeText] = useState(
    `${profile.fullName}
${profile.city}, ${profile.country} | ${profile.email}
Education: ${profile.educations.map((e) => `${e.degree} (${e.specialization}) - ${e.scoreValue} ${e.scoreType}`).join(' | ')}
Skills: ${profile.skills.join(', ')}
Projects:
${profile.projects.map((p) => `- ${p.title}: ${p.description} [${p.techStack.join(', ')}]`).join('\n')}
Certifications: ${profile.certifications.join('; ')}`
  );

  // Interview & Cover letter state
  const [interviewQs, setInterviewQs] = useState<
    { category: string; question: string; guidance: string }[]
  >([]);
  const [practiceAnswer, setPracticeAnswer] = useState('');
  const [answerFeedback, setAnswerFeedback] = useState<{
    clarityScore: number;
    strengths: string[];
    improvements: string[];
  } | null>(null);
  const [coverLetter, setCoverLetter] = useState<string | null>(null);

  useEffect(() => {
    if (safeJobs.length > 0 && (!targetJobId || targetJobId.startsWith('job-'))) {
      const dbFirst = safeJobs.find((j) => !j.id.startsWith('job-'));
      if (dbFirst) setTargetJobId(dbFirst.id);
    }
  }, [safeJobs, targetJobId]);

  const targetJob = safeJobs.find((j) => j.id === targetJobId) ?? safeJobs[0];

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
    if (res.parsedText) setResumeText(res.parsedText);
    setStatusNote(`Parsed "${res.filename}" cleanly via backend PDF/DOCX extractor.`);
  };

  const handleRunBackendAnalysis = async () => {
    const jobIdForApi = targetJob && !targetJob.id.startsWith('job-') ? targetJob.id : undefined;
    const res = await apiClient.analyzeResumeBackend({
      resumeId: resumeId ?? undefined,
      resumeText,
      jobId: jobIdForApi,
    });
    if (!res) {
      setStatusNote('Connect FastAPI backend (port 8000) to persist ATS analysis and export DOCX.');
      return;
    }
    setResumeId(res.resumeId);
    setBackendSuggestions(res.suggestions);
    setResumeText(res.tailoredDraftMd);
    setStatusNote(`ATS Analysis saved (Score: ${res.atsScore}%). Ready for DOCX export!`);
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
                  <input type="file" accept=".pdf,.docx,.txt" onChange={handleUpload} className="hidden" />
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
          </div>

          {analysis && targetJob && (
            <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-card lg:col-span-5 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                    ATS Keyword Coverage
                  </h2>
                  <p className="text-[11px] text-slate-500">Target: {targetJob.title}</p>
                </div>
                <MatchRing score={analysis.coveragePct} label="JD Keywords" />
              </div>

              <div className="rounded-lg bg-slate-50 p-3 text-xs dark:bg-slate-800/50">
                <p className="font-semibold text-slate-800 dark:text-slate-100">
                  Covered Keywords ({analysis.covered.length})
                </p>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {analysis.covered.map((k) => (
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
                  Missing JD Keywords ({analysis.missing.length})
                </p>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {analysis.missing.length > 0 ? (
                    analysis.missing.map((k) => (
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
                Role-Specific Practice Questions — {targetJob.title}
              </h2>
              <ProvenanceBadge tag="AI Practice" />
            </div>
            <button
              type="button"
              onClick={async () => {
                const pack = !targetJob.id.startsWith('job-')
                  ? await apiClient.generateInterviewPack(targetJob.id)
                  : null;
                if (pack) {
                  setInterviewQs(pack.questions);
                } else {
                  setInterviewQs([
                    {
                      category: 'Technical',
                      question: `How have you applied ${targetJob.requiredSkills[0] ?? 'Python'} in practice, and what edge cases did you handle?`,
                      guidance: 'Connect directly to a real project you built.',
                    },
                    {
                      category: 'Behavioral (STAR)',
                      question: 'Describe a debugging challenge you solved systematically.',
                      guidance: 'Use Situation -> Task -> Action -> Verified Result.',
                    },
                  ]);
                }
              }}
              className="rounded-lg bg-brand-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-700"
            >
              Generate Questions
            </button>
          </div>

          {interviewQs.length > 0 && (
            <div className="space-y-2.5">
              {interviewQs.map((q, idx) => (
                <div key={idx} className="rounded-lg border border-slate-100 bg-slate-50/70 p-3 text-xs dark:border-slate-800 dark:bg-slate-800/50">
                  <span className="rounded bg-blue-50 px-1.5 py-0.5 text-[10px] font-semibold text-brand-700">
                    {q.category}
                  </span>
                  <p className="mt-1 font-semibold text-slate-900 dark:text-white">{q.question}</p>
                  <p className="mt-0.5 text-[11px] text-slate-500">Tip: {q.guidance}</p>
                </div>
              ))}

              <div className="pt-2">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Practice Your Answer for Feedback
                </label>
                <textarea
                  rows={3}
                  value={practiceAnswer}
                  onChange={(e) => setPracticeAnswer(e.target.value)}
                  placeholder="Type your response to Question 1..."
                  className="mt-1.5 w-full rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                />
                <button
                  type="button"
                  onClick={async () => {
                    const fb = await apiClient.evaluateInterviewAnswer(
                      interviewQs[0].question,
                      practiceAnswer
                    );
                    if (fb) {
                      setAnswerFeedback(fb);
                    } else {
                      const words = practiceAnswer.trim().split(/\s+/).filter(Boolean).length;
                      setAnswerFeedback({
                        clarityScore: Math.min(92, 55 + Math.floor(words / 2)),
                        strengths: [words >= 30 ? 'Good level of detail.' : 'Concise answer.'],
                        improvements: ['Include concrete verification steps or observed metrics from your project.'],
                      });
                    }
                  }}
                  className="mt-2 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold hover:bg-slate-50 dark:border-slate-700"
                >
                  Evaluate Answer
                </button>
                {answerFeedback && (
                  <div className="mt-2 rounded-lg bg-emerald-50/60 p-3 text-xs text-slate-700 dark:bg-emerald-950/30 dark:text-slate-200">
                    <p className="font-semibold">Clarity Score: {answerFeedback.clarityScore}%</p>
                    <p>Strengths: {answerFeedback.strengths.join(' ')}</p>
                    <p>Improvements: {answerFeedback.improvements.join(' ')}</p>
                  </div>
                )}
              </div>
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
