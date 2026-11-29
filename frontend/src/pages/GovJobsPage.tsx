import React, { useState } from 'react';
import {
  CheckSquare,
  ExternalLink,
  FileSearch,
  FileText,
  FileUp,
  Landmark,
  ListChecks,
  Send,
  ShieldAlert,
  X,
} from 'lucide-react';
import { JobRecord, UserProfile } from '../types';
import { computeJobMatch, evaluateEligibility } from '../utils/matching';
import { resolveGovPortalGuide } from '../utils/govGuides';
import { ProvenanceBadge } from '../components/common/ProvenanceBadge';
import { apiClient } from '../services/api';

interface GovJobsPageProps {
  jobs: JobRecord[];
  profile: UserProfile;
  onOpenJobDetail: (job: JobRecord) => void;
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

export const GovJobsPage: React.FC<GovJobsPageProps> = ({
  jobs,
  profile,
  onOpenJobDetail,
}) => {
  const govJobs = jobs.filter((j) => j.sector !== 'Private');
  const [lifecycleFilter, setLifecycleFilter] = useState<string>('All');
  const [drawerJob, setDrawerJob] = useState<JobRecord | null>(null);
  const [uploadedFileName, setUploadedFileName] = useState<string | null>(null);
  const [pdfUrlInput, setPdfUrlInput] = useState('');
  const [analyzingPdf, setAnalyzingPdf] = useState(false);
  const [pdfError, setPdfError] = useState<string | null>(null);
  const [analyzedPdf, setAnalyzedPdf] = useState<AnalyzedPdfState | null>(null);
  const [qaQuestion, setQaQuestion] = useState('');
  const [qaAnswer, setQaAnswer] = useState<string | null>(null);
  const [qaCitations, setQaCitations] = useState<string[]>([]);

  const visibleGov = govJobs.filter(
    (j) =>
      lifecycleFilter === 'All' || j.govMeta?.lifecycleStatus === lifecycleFilter
  );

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
              Government Recruitment Intelligence
            </h1>
          </div>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Official portal references for Central, Banking, PSU, and Rajasthan IT/Technical exams.
          </p>
        </div>

        <select
          value={lifecycleFilter}
          onChange={(e) => setLifecycleFilter(e.target.value)}
          className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium dark:border-slate-700 dark:bg-slate-900"
        >
          <option value="All">All Statuses</option>
          <option value="Active">Active</option>
          <option value="Admit Card">Admit Card</option>
          <option value="Interview Scheduled">Interview Scheduled</option>
          <option value="Result Announced">Result Announced</option>
          <option value="Deadline Approaching">Deadline Approaching</option>
          <option value="Upcoming">Upcoming</option>
          <option value="Exam Scheduled">Exam Scheduled</option>
          <option value="Closed">Closed</option>
        </select>
      </div>

      {/* Gov Cards */}
      <div className="space-y-3">
        {visibleGov.map((job) => {
          const match = computeJobMatch(job, profile);
          const elig = evaluateEligibility(job, profile);
          const guide = resolveGovPortalGuide(job);
          const notificationUrl = job.officialNotificationUrl ?? job.sourceUrl ?? job.officialApplyUrl;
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
                    <ProvenanceBadge tag={job.provenance} />
                    {job.govMeta && (
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                          job.govMeta.lifecycleStatus === 'Result Announced'
                            ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                            : job.govMeta.lifecycleStatus === 'Admit Card'
                              ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300'
                              : job.govMeta.lifecycleStatus === 'Interview Scheduled'
                                ? 'bg-purple-50 text-purple-700 dark:bg-purple-950/60 dark:text-purple-300'
                                : 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                        }`}
                      >
                        {job.govMeta.lifecycleStatus}
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    Conducting Body: <strong className="text-slate-700 dark:text-slate-200">{job.organization}</strong> · Portal:{' '}
                    {guide.portalName}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setDrawerJob(job)}
                    className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-brand-700 hover:bg-blue-100 dark:border-blue-800 dark:bg-blue-950/50 dark:text-blue-300"
                  >
                    <ListChecks className="h-3.5 w-3.5" />
                    View Full Details & How to Apply ({match.overallScore}%)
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
                    {job.degreeRequirements.join(', ') || 'Check Official PDF'}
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
            </div>
          );
        })}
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

        {/* Structured Separation Preview / Live Result */}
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

        {/* Ask Questions about Notification */}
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
        const notifUrl = drawerJob.officialNotificationUrl ?? drawerJob.sourceUrl ?? drawerJob.officialApplyUrl;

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

              {/* b) Direct Portal CTAs */}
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
                    onOpenJobDetail(target);
                  }}
                  className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  Open Syllabus & Prep Plan
                </button>
              </div>

              {/* a) Full JD & Eligibility Breakdown */}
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
                      {drawerJob.degreeRequirements.join(', ') || 'Check Official PDF'}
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

              {/* c) Numbered Step-by-Step How to Apply */}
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

              {/* d) Documents to Keep Ready Checklist */}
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
