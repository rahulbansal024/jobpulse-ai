import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  FileText,
  HelpCircle,
  Send,
  ShieldCheck,
  Sparkles,
  Target,
  X,
} from 'lucide-react';
import { CopilotMessage, JobRecord, NavPage, UserProfile } from '../../types';
import { computeJobMatch, evaluateEligibility } from '../../utils/matching';
import { getFirstName } from '../../utils/voiceCoach';
import { apiClient } from '../../services/api';

interface CopilotPanelProps {
  selectedJob: JobRecord | null;
  allJobs: JobRecord[];
  profile: UserProfile;
  copilotTrigger?: { job: JobRecord; ts: number } | null;
  onNavigate: (page: NavPage) => void;
  onSelectJob: (job: JobRecord) => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export const CopilotPanel: React.FC<CopilotPanelProps> = ({
  selectedJob,
  allJobs,
  profile,
  copilotTrigger,
  onNavigate,
  onSelectJob,
  mobileOpen,
  onCloseMobile,
}) => {
  const [input, setInput] = useState('');
  const [history, setHistory] = useState<CopilotMessage[]>([]);

  const activeJob = selectedJob ?? allJobs[0];
  const match = activeJob ? computeJobMatch(activeJob, profile) : null;
  const eligibility = activeJob ? evaluateEligibility(activeJob, profile) : null;

  useEffect(() => {
    if (!copilotTrigger) return;
    const job = copilotTrigger.job;
    const m = computeJobMatch(job, profile);
    const now = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    setHistory((prev) => [
      ...prev,
      { id: `u-${copilotTrigger.ts}`, sender: 'user', text: `AI Fit: ${job.title}`, timestamp: now },
      {
        id: `a-${copilotTrigger.ts}`,
        sender: 'assistant',
        text: `Alignment breakdown for ${job.title} at ${job.company}:`,
        cardTitle: `Match Analysis (${m.overallScore}% Alignment)`,
        badges: [`Skills: ${m.skillsScore}%`, `Edu: ${m.educationScore}%`, `Fresher: ${m.experienceScore}%`],
        bullets: [
          `Matched skills: ${m.matchedSkills.join(', ') || 'None yet'}`,
          `Missing / gap skills: ${m.missingSkills.join(', ') || 'No critical gaps'}`,
          m.explanation,
        ],
        provenanceNote: 'Computed deterministically from your profile & JD (not a selection probability).',
        actionLabel: 'Inspect Full Job Detail',
        actionPage: 'job-detail',
        timestamp: now,
      },
    ]);
  }, [copilotTrigger, profile]);

  const handleQuickPrompt = (action: string) => {
    if (!activeJob || !match || !eligibility) return;

    const now = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    let reply: CopilotMessage;

    if (action === 'Why good fit') {
      reply = {
        id: `msg-${Date.now()}`,
        sender: 'assistant',
        text: `Alignment breakdown for ${activeJob.title} at ${activeJob.company}:`,
        cardTitle: `Match Analysis (${match.overallScore}% Alignment)`,
        badges: [`Skills: ${match.skillsScore}%`, `Edu: ${match.educationScore}%`, `Fresher: ${match.experienceScore}%`],
        bullets: [
          `Matched skills: ${match.matchedSkills.join(', ') || 'None yet'}`,
          `Missing / gap skills: ${match.missingSkills.join(', ') || 'No critical gaps'}`,
          match.explanation,
        ],
        provenanceNote: 'Computed deterministically from your profile & sample JD (not a selection probability).',
        actionLabel: 'Inspect Full Job Detail',
        actionPage: 'job-detail',
        timestamp: now,
      };
    } else if (action === 'Custom resume') {
      reply = {
        id: `msg-${Date.now()}`,
        sender: 'assistant',
        text: `ATS optimization tips for ${activeJob.title} (grounded strictly in your real profile):`,
        cardTitle: 'Resume Tailoring Tips',
        badges: match.missingSkills.slice(0, 3),
        bullets: [
          `Lead your summary with "${profile.educations[0]?.degree ?? 'MCA'} (${profile.educations[0]?.specialization ?? 'AI & DS'})" and core matched skills (${match.matchedSkills.slice(0, 4).join(', ')}).`,
          `Reference your "${profile.projects[0]?.title ?? 'analytics project'}" using measurable metrics you actually observed (no invented numbers).`,
          match.missingSkills.length > 0
            ? `Target keyword gaps only after practicing: ${match.missingSkills.join(', ')}.`
            : 'Strong keyword coverage across listed mandatory skills.',
        ],
        actionLabel: 'Explore Matching Jobs',
        actionPage: 'jobs',
        timestamp: now,
      };
    } else if (action === 'Eligibility check') {
      reply = {
        id: `msg-${Date.now()}`,
        sender: 'assistant',
        text: `Gate-based eligibility check for ${activeJob.title}:`,
        cardTitle: `Status: ${eligibility.status}`,
        bullets: [
          eligibility.explanation,
          ...eligibility.gates.map(
            (g) =>
              `${g.criterion}: ${g.passed === true ? 'Pass' : g.passed === false ? 'Fail' : 'Verify'} (Required: ${g.required})`
          ),
        ],
        provenanceNote: eligibility.citation,
        actionLabel: activeJob.sector !== 'Private' ? 'Open Gov Intelligence' : 'View Eligibility Gates',
        actionPage: activeJob.sector !== 'Private' ? 'gov' : 'job-detail',
        timestamp: now,
      };
    } else if (action === 'Study plan') {
      reply = {
        id: `msg-${Date.now()}`,
        sender: 'assistant',
        text: `Recommended ${profile.dailyStudyHours}h/day prep focus for ${activeJob.title}:`,
        cardTitle: 'Personalized Prep Plan',
        bullets: [
          ...(activeJob.syllabusTopics?.map(
            (s) => `${s.subject}${s.isEstimated ? ' (Estimated Prep)' : ''}: ${s.topics.join(', ')}`
          ) ?? [
            `Core stack focus: ${activeJob.requiredSkills.join(', ')}`,
            `Gap bridge: ${match.missingSkills.join(', ') || 'Mock interviews & timed practice'}`,
          ]),
        ],
        actionLabel: 'Open Prep Center',
        actionPage: 'prep',
        timestamp: now,
      };
    } else {
      reply = {
        id: `msg-${Date.now()}`,
        sender: 'assistant',
        text: `Interview practice focus areas for ${activeJob.title}:`,
        cardTitle: 'Interview Prep Topics (AI Practice)',
        bullets: activeJob.interviewFocus ?? [
          `Deep dive into your ${profile.projects[0]?.title ?? 'primary project'} architecture and trade-offs.`,
          `Hands-on questions covering ${activeJob.requiredSkills.slice(0, 3).join(', ')}.`,
          'Structured STAR behavioral scenarios for team problem solving.',
        ],
        provenanceNote: 'Practice guidance — not claimed as verified company-specific leaks.',
        actionLabel: 'Launch Study Mentor',
        actionPage: 'mentor',
        timestamp: now,
      };
    }

    setHistory((prev) => [
      ...prev,
      { id: `u-${Date.now()}`, sender: 'user', text: action, timestamp: now },
      reply,
    ]);
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    const query = input.trim();
    if (!query) return;

    const now = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    setInput('');
    setHistory((prev) => [...prev, { id: `u-${Date.now()}`, sender: 'user', text: query, timestamp: now }]);

    const ctxId = activeJob && !activeJob.id.startsWith('job-') ? activeJob.id : undefined;
    const remote = await apiClient.sendCopilotChat(query, ctxId);
    if (remote) {
      const hasMatches = !remote.cardTitle.includes('No Collected');
      setHistory((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          sender: 'assistant',
          text: remote.text,
          cardTitle: remote.cardTitle,
          bullets: remote.bullets,
          provenanceNote: remote.provenanceNote,
          actionLabel: hasMatches ? 'Browse Jobs' : undefined,
          actionPage: hasMatches ? 'jobs' : undefined,
          timestamp: now,
        },
      ]);
      return;
    }

    const q = query.toLowerCase();

    let matchingJobs = allJobs;
    if (q.includes('gov') || q.includes('ibps') || q.includes('nic') || q.includes('rpsc')) {
      matchingJobs = allJobs.filter((j) => j.sector !== 'Private');
    } else if (q.includes('intern')) {
      matchingJobs = allJobs.filter((j) => j.employmentType === 'Internship');
    } else if (q.includes('remote')) {
      matchingJobs = allJobs.filter((j) => j.workMode === 'Remote');
    } else if (q.includes('data') || q.includes('analyst')) {
      matchingJobs = allJobs.filter((j) =>
        `${j.title} ${j.category}`.toLowerCase().includes('data')
      );
    }

    const topMatched = matchingJobs
      .filter((j) => j.trustRiskLevel !== 'High Risk')
      .slice(0, 3)
      .map((j) => `${j.title} (${j.company}) — ${computeJobMatch(j, profile).overallScore}% fit`);

    const reply: CopilotMessage = {
      id: `a-${Date.now()}`,
      sender: 'assistant',
      text:
        topMatched.length > 0
          ? `Found ${matchingJobs.length} record(s) in the active dataset matching "${query}":`
          : `No collected records matched "${query}" directly. I never invent listings—try broadening your filter or checking official portals in Gov Vacancies.`,
      cardTitle: topMatched.length > 0 ? 'Grounded Dataset Matches' : 'No Matching Records',
      bullets:
        topMatched.length > 0
          ? topMatched
          : ['Check official portals like ncs.gov.in, ibps.in, or nic.in or run Discovery on Jobs.'],
      provenanceNote: 'Grounded strictly in collected/sample records — zero invented jobs.',
      actionLabel: topMatched.length > 0 ? 'Browse Matching Jobs' : undefined,
      actionPage: 'jobs',
      timestamp: now,
    };

    if (matchingJobs[0]) {
      onSelectJob(matchingJobs[0]);
    }

    setHistory((prev) => [
      ...prev,
      reply,
    ]);
  };

  const panelBody = (
    <aside className="copilot-gradient flex h-full w-[340px] xl:w-[360px] flex-col border-l border-slate-200/80 dark:border-slate-800">
      {/* Header matching Alexa / Your AI Copilot */}
      <div className="flex items-center justify-between border-b border-slate-200/60 px-4 py-3.5 dark:border-slate-800/80">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-full bg-gradient-to-tr from-blue-600 to-indigo-500 text-white shadow-sm">
            <Sparkles className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Pulse AI
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Your AI Career Copilot
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          className="rounded-lg p-1 text-slate-500 hover:bg-white/60 xl:hidden dark:text-slate-400"
          aria-label="Close Copilot"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Scrollable Chat & Structured Cards */}
      <div className="flex-1 space-y-3 overflow-y-auto px-4 py-3.5">
        {/* Context Greeting Card */}
        <div className="rounded-xl border border-white/80 bg-white/85 p-3 shadow-card backdrop-blur-xs dark:border-slate-700/70 dark:bg-slate-900/80">
          <p className="text-xs leading-relaxed text-slate-700 dark:text-slate-200">
            Hey {getFirstName(profile.fullName)}! I see you&apos;re reviewing{' '}
            <span className="font-semibold text-slate-900 dark:text-white">
              {activeJob ? activeJob.title : 'your career dashboard'}
            </span>
            {activeJob ? ` at ${activeJob.company}` : ''}. What would you like to analyze?
          </p>
        </div>

        {/* 2-Column Quick Prompt Pills matching screenshot */}
        <div className="grid grid-cols-2 gap-2">
          {[
            { label: 'Why good fit', icon: CheckCircle2, color: 'text-emerald-600' },
            { label: 'Custom resume', icon: FileText, color: 'text-amber-600' },
            { label: 'Eligibility check', icon: ShieldCheck, color: 'text-blue-600' },
            { label: 'Study plan', icon: BookOpen, color: 'text-indigo-600' },
            { label: 'Interview tips', icon: Target, color: 'text-rose-600' },
            { label: 'Skill gaps', icon: HelpCircle, color: 'text-violet-600' },
          ].map((chip) => {
            const Icon = chip.icon;
            return (
              <button
                key={chip.label}
                type="button"
                onClick={() =>
                  handleQuickPrompt(chip.label === 'Skill gaps' ? 'Why good fit' : chip.label)
                }
                className="flex items-center gap-1.5 rounded-full border border-white/90 bg-white/90 px-3 py-1.5 text-left text-[11px] font-medium text-slate-700 shadow-card transition-all hover:border-blue-200 hover:bg-white dark:border-slate-700 dark:bg-slate-900/90 dark:text-slate-200 dark:hover:border-blue-700"
              >
                <Icon className={`h-3.5 w-3.5 shrink-0 ${chip.color}`} />
                <span className="truncate">{chip.label}</span>
              </button>
            );
          })}
        </div>

        {/* Default Structured Insights Card when history is empty (mirrors mockup) */}
        {history.length === 0 && activeJob && match && (
          <div className="space-y-2.5">
            <div className="flex justify-end">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-white/80 bg-white/90 px-3 py-1 text-[11px] font-medium text-slate-700 shadow-card dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200">
                <FileText className="h-3 w-3 text-slate-500" />
                Resume & Fit Tips
              </span>
            </div>

            <div className="rounded-xl border border-white/90 bg-white/95 p-3.5 shadow-card dark:border-slate-700/80 dark:bg-slate-900/90">
              <h3 className="text-xs font-semibold text-slate-900 dark:text-white">
                Snapshot: {activeJob.title}
              </h3>
              <p className="mt-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Summary & Keyword Alignment ({match.overallScore}%)
              </p>
              <ul className="mt-2 space-y-1.5 text-xs text-slate-600 dark:text-slate-300">
                <li className="flex items-start gap-1.5">
                  <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-brand-600" />
                  <span>
                    <strong>Matched:</strong>{' '}
                    {match.matchedSkills.slice(0, 4).join(', ') || 'Core academic profile'}
                  </span>
                </li>
                <li className="flex items-start gap-1.5">
                  <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-amber-500" />
                  <span>
                    <strong>Gap Focus:</strong>{' '}
                    {match.missingSkills.slice(0, 3).join(', ') || 'No major gaps'}
                  </span>
                </li>
              </ul>

              <div className="mt-3 flex flex-wrap gap-1.5">
                {activeJob.requiredSkills.slice(0, 4).map((skill) => (
                  <span
                    key={skill}
                    className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300"
                  >
                    {skill}
                  </span>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-white/90 bg-white/95 p-3.5 shadow-card dark:border-slate-700/80 dark:bg-slate-900/90">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold text-slate-900 dark:text-white">
                    Eligibility Gate
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {eligibility?.status} · {activeJob.provenance}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('job-detail')}
                  className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-semibold text-brand-600 hover:bg-blue-100 dark:border-blue-800 dark:bg-blue-950/60 dark:text-blue-400"
                >
                  Inspect
                  <ArrowRight className="h-3 w-3" />
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Interactive Message Thread */}
        {history.map((msg) =>
          msg.sender === 'user' ? (
            <div key={msg.id} className="flex justify-end">
              <span className="max-w-[85%] rounded-2xl border border-white/80 bg-white/90 px-3 py-1.5 text-xs font-medium text-slate-800 shadow-card dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100">
                {msg.text}
              </span>
            </div>
          ) : (
            <div
              key={msg.id}
              className="rounded-xl border border-white/90 bg-white/95 p-3.5 shadow-card dark:border-slate-700/80 dark:bg-slate-900/95"
            >
              {msg.cardTitle && (
                <p className="text-xs font-semibold text-slate-900 dark:text-white">
                  {msg.cardTitle}
                </p>
              )}
              <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                {msg.text}
              </p>
              {msg.badges && msg.badges.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1">
                  {msg.badges.map((b) => (
                    <span
                      key={b}
                      className="rounded-md bg-blue-50 px-2 py-0.5 text-[10px] font-medium text-blue-700 dark:bg-blue-950/50 dark:text-blue-300"
                    >
                      {b}
                    </span>
                  ))}
                </div>
              )}
              {msg.bullets && (
                <ul className="mt-2 space-y-1 text-xs text-slate-600 dark:text-slate-300">
                  {msg.bullets.map((b, i) => (
                    <li key={i} className="flex items-start gap-1.5">
                      <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-brand-600" />
                      <span>{b}</span>
                    </li>
                  ))}
                </ul>
              )}
              {msg.provenanceNote && (
                <p className="mt-2 text-[10px] text-slate-400">{msg.provenanceNote}</p>
              )}
              {msg.actionLabel && msg.actionPage && (
                <button
                  type="button"
                  onClick={() => onNavigate(msg.actionPage!)}
                  className="mt-2.5 inline-flex items-center gap-1 rounded-lg bg-brand-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-brand-700"
                >
                  {msg.actionLabel}
                  <ArrowRight className="h-3 w-3" />
                </button>
              )}
            </div>
          )
        )}
      </div>

      {/* Pinned Ask me anything bar */}
      <form
        onSubmit={handleSend}
        className="border-t border-slate-200/60 p-3 dark:border-slate-800/80"
      >
        <div className="flex items-center gap-2 rounded-xl border border-white/90 bg-white/95 px-3 py-2 shadow-card dark:border-slate-700 dark:bg-slate-900">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask me anything..."
            className="w-full bg-transparent text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none dark:text-slate-100"
          />
          <button
            type="submit"
            aria-label="Send prompt"
            className="rounded-lg bg-blue-50 p-1.5 text-brand-600 hover:bg-blue-100 dark:bg-blue-950/60 dark:text-blue-400"
          >
            <Send className="h-3.5 w-3.5" />
          </button>
        </div>
      </form>
    </aside>
  );

  return (
    <>
      <div className="hidden xl:block xl:shrink-0">{panelBody}</div>
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex justify-end xl:hidden">
          <div
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs"
            onClick={onCloseMobile}
          />
          <div className="relative z-10 h-full">{panelBody}</div>
        </div>
      )}
    </>
  );
};
