import React, { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  CalendarPlus,
  CheckCircle2,
  CheckSquare,
  Clock,
  ExternalLink,
  MessageSquare,
  Play,
  RotateCcw,
  Sparkles,
  Square,
  Target,
  Volume2,
  VolumeX,
  Youtube,
} from 'lucide-react';
import {
  JobRecord,
  QuizQuestion,
  ResourceItem,
  StudyTask,
  UserProfile,
} from '../types';
import { ProvenanceBadge } from '../components/common/ProvenanceBadge';
import { apiClient } from '../services/api';
import { inferJobEducationTier } from '../utils/jobFilters';
import { buildFallbackSyllabusModules, SyllabusModule } from '../utils/syllabusBuilder';
import {
  buildOpeningVoiceGreeting,
  speakCoachText,
  stopCoachSpeech,
} from '../utils/voiceCoach';

const STORAGE_KEY = 'jobpulse_syllabus_progress_v1';

function loadLocalChecklist(jobId: string): string[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as Record<string, string[]>;
    return Array.isArray(parsed[jobId]) ? parsed[jobId] : [];
  } catch {
    return [];
  }
}

function saveLocalChecklist(jobId: string, items: string[]): void {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as Record<string, string[]>) : {};
    parsed[jobId] = items;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(parsed));
  } catch {
    // ignore storage quota errors
  }
}

interface QuizFeedbackSummary {
  weakTopics: string[];
  suggestedRevisionTasks?: Array<{
    id: string;
    title: string;
    subject: string;
    scheduledDate: string;
    durationMins: number;
    reason: string;
  }>;
}

interface InterviewQuestionItem {
  category: string;
  question: string;
  guidance: string;
}

type PrepTab = 'syllabus' | 'mock' | 'interview' | 'planner' | 'resources';

interface PrepCenterPageProps {
  jobs: JobRecord[];
  resources: ResourceItem[];
  tasks: StudyTask[];
  questions: QuizQuestion[];
  profile: UserProfile;
  initialTargetId?: string | null;
  initialTab?: PrepTab;
  onToggleTask: (id: string) => void;
  onAddTask: (task: StudyTask) => void;
  onGeneratePlan?: (jobId: string) => Promise<boolean>;
  onSubmitQuiz?: (
    answers: Record<string, number>,
    responseTimes?: Record<string, number>
  ) => Promise<QuizFeedbackSummary | null>;
}

export const PrepCenterPage: React.FC<PrepCenterPageProps> = ({
  jobs,
  resources,
  tasks,
  questions,
  profile,
  initialTargetId,
  initialTab = 'syllabus',
  onToggleTask,
  onAddTask,
  onGeneratePlan,
  onSubmitQuiz,
}) => {
  const [activeTab, setActiveTab] = useState<PrepTab>(initialTab);
  const [selectedTargetId, setSelectedTargetId] = useState(initialTargetId || jobs[0]?.id || '');
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newTaskSubject, setNewTaskSubject] = useState('SQL & DBMS');
  const [newTaskMins, setNewTaskMins] = useState(45);
  const [planStatus, setPlanStatus] = useState<string | null>(null);

  useEffect(() => {
    if (initialTargetId) {
      setSelectedTargetId(initialTargetId);
      setActiveTab(initialTab);
    }
  }, [initialTargetId, initialTab]);

  useEffect(() => {
    if (!initialTargetId && jobs.length > 0 && (!selectedTargetId || selectedTargetId.startsWith('job-'))) {
      const dbFirst = jobs.find((j) => !j.id.startsWith('job-'));
      if (dbFirst) setSelectedTargetId(dbFirst.id);
    }
  }, [jobs, selectedTargetId, initialTargetId]);

  const selectedTarget = jobs.find((j) => j.id === selectedTargetId) ?? jobs[0];

  // Syllabus & Checklist state
  const [jobPrepData, setJobPrepData] = useState<{
    prepType: string;
    educationTier?: string;
    syllabusSections: SyllabusModule[];
  } | null>(null);
  const [completedChecklist, setCompletedChecklist] = useState<string[]>([]);

  // Exam Mode (MCQs) state
  const [activeQuestions, setActiveQuestions] = useState<QuizQuestion[]>(questions);
  const [mcqProvider, setMcqProvider] = useState<string>('default_bank');
  const [mcqTopicFocus, setMcqTopicFocus] = useState('');
  const [generatingMcqs, setGeneratingMcqs] = useState(false);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [responseTimes, setResponseTimes] = useState<Record<string, number>>({});
  const [lastInteractionMs, setLastInteractionMs] = useState<number>(() => Date.now());
  const [submittedQuiz, setSubmittedQuiz] = useState(false);
  const [quizFeedback, setQuizFeedback] = useState<QuizFeedbackSummary | null>(null);

  // Interview Mode state
  const [interviewQuestions, setInterviewQuestions] = useState<InterviewQuestionItem[]>([]);
  const [interviewLoading, setInterviewLoading] = useState(false);
  const [practiceAnswers, setPracticeAnswers] = useState<Record<number, string>>({});
  const [evalFeedback, setEvalFeedback] = useState<
    Record<number, { clarityScore: number; strengths: string[]; improvements: string[] }>
  >({});
  const [mockSession, setMockSession] = useState<{
    sessionId: string;
    roundType: string;
    turnNumber: number;
    totalTurns: number;
    isCompleted: boolean;
    turns: Array<{ turn: number; role: 'interviewer' | 'candidate'; category?: string; text: string }>;
    finalFeedback?: {
      overallScore: number;
      technicalAccuracyScore: number;
      communicationClarityScore: number;
      strengths: string[];
      weakAreas: string[];
      nextSteps: string[];
    } | null;
  } | null>(null);
  const [mockAnswerInput, setMockAnswerInput] = useState('');
  const [mockRoundType, setMockRoundType] = useState<'Mixed' | 'Technical' | 'Behavioral'>('Mixed');
  const [voiceCoachEnabled, setVoiceCoachEnabled] = useState(true);

  useEffect(() => {
    if (questions.length > 0 && mcqProvider === 'default_bank') {
      setActiveQuestions(questions);
    }
  }, [questions, mcqProvider]);

  useEffect(() => {
    let active = true;
    if (!selectedTarget) return;

    // Load local checklist immediately, then sync backend if connected
    setCompletedChecklist(loadLocalChecklist(selectedTarget.id));

    if (selectedTarget.id.startsWith('job-')) {
      setJobPrepData(null);
      return;
    }

    apiClient.fetchJobPrep(selectedTarget.id).then((res) => {
      if (active && res) {
        setJobPrepData({
          prepType: res.prepType,
          educationTier: res.educationTier,
          syllabusSections: res.syllabusSections.map((s, idx) => ({
            moduleId: s.moduleId || `mod-${idx + 1}`,
            subject: s.subject,
            weightage: s.weightage || 'Core Module',
            topics: s.topics,
            provenance: s.provenance,
            resourceLinks: s.resourceLinks ?? [],
          })),
        });
      }
    });

    apiClient.fetchPrepChecklist(selectedTarget.id).then((remoteItems) => {
      if (active && remoteItems && remoteItems.length > 0) {
        const merged = Array.from(new Set([...loadLocalChecklist(selectedTarget.id), ...remoteItems]));
        setCompletedChecklist(merged);
        saveLocalChecklist(selectedTarget.id, merged);
      }
    });

    return () => {
      active = false;
    };
  }, [selectedTarget?.id]);

  // Build fallback interview pack when target changes
  useEffect(() => {
    let active = true;
    if (!selectedTarget) return;
    const buildFallbackPack = (): InterviewQuestionItem[] => {
      const skills = selectedTarget.requiredSkills.slice(0, 3);
      const proj = profile.projects[0]?.title || 'your analytics project';
      const items: InterviewQuestionItem[] = skills.map((sk) => ({
        category: 'Technical',
        question: `How have you applied ${sk} in practice for ${selectedTarget.title}, and what edge cases did you verify?`,
        guidance: `Explain concrete usage of ${sk} from your coursework or ${proj}, including performance or accuracy checks.`,
      }));
      items.push(
        {
          category: 'Project Deep-Dive',
          question: `Walk through the workflow, data cleaning/architecture, and verification steps in '${proj}'.`,
          guidance: 'Cover Problem -> Design/Tools -> Validation Checks -> Measurable Outcome.',
        },
        {
          category: 'HR & Role Motivation',
          question: `Why are you targeting ${selectedTarget.title} at ${selectedTarget.organization}, and how do your computer/data skills fit?`,
          guidance: 'Connect your core skills (SQL, Python, BI, CS fundamentals) directly to the role responsibilities.',
        }
      );
      return items;
    };

    if (selectedTarget.id.startsWith('job-')) {
      setInterviewQuestions(buildFallbackPack());
      return;
    }

    setInterviewLoading(true);
    apiClient.generateInterviewPack(selectedTarget.id).then((pack) => {
      if (!active) return;
      setInterviewLoading(false);
      if (pack && pack.questions.length > 0) {
        setInterviewQuestions(pack.questions);
      } else {
        setInterviewQuestions(buildFallbackPack());
      }
    });
    return () => {
      active = false;
    };
  }, [selectedTarget?.id, profile.projects]);

  const activeSyllabusModules: SyllabusModule[] = useMemo(() => {
    if (!selectedTarget) return [];
    if (jobPrepData?.syllabusSections && jobPrepData.syllabusSections.length > 0) {
      return jobPrepData.syllabusSections;
    }
    return buildFallbackSyllabusModules(selectedTarget);
  }, [selectedTarget, jobPrepData]);

  const totalTopicCount = useMemo(
    () => activeSyllabusModules.reduce((acc, m) => acc + m.topics.length, 0),
    [activeSyllabusModules]
  );

  const completedTopicCount = useMemo(() => {
    const validKeys = new Set<string>();
    activeSyllabusModules.forEach((m) =>
      m.topics.forEach((t) => validKeys.add(`${m.moduleId}::${t}`))
    );
    return completedChecklist.filter((k) => validKeys.has(k)).length;
  }, [activeSyllabusModules, completedChecklist]);

  const checklistPct =
    totalTopicCount > 0 ? Math.round((completedTopicCount / totalTopicCount) * 100) : 0;

  const toggleChecklistItem = async (key: string) => {
    if (!selectedTarget) return;
    const exists = completedChecklist.includes(key);
    const next = exists
      ? completedChecklist.filter((k) => k !== key)
      : [...completedChecklist, key];
    setCompletedChecklist(next);
    saveLocalChecklist(selectedTarget.id, next);
    if (!selectedTarget.id.startsWith('job-')) {
      await apiClient.savePrepChecklist(selectedTarget.id, next);
    }
  };

  const handleGenerateMcqs = async () => {
    if (!selectedTarget) return;
    setGeneratingMcqs(true);
    setAnswers({});
    setResponseTimes({});
    setSubmittedQuiz(false);
    setQuizFeedback(null);
    setLastInteractionMs(Date.now());

    if (!selectedTarget.id.startsWith('job-')) {
      const res = await apiClient.generatePrepMcqs(
        selectedTarget.id,
        5,
        mcqTopicFocus.trim() || undefined
      );
      setGeneratingMcqs(false);
      if (res && res.questions.length > 0) {
        setActiveQuestions(res.questions);
        setMcqProvider(res.provider);
        return;
      }
    }
    setGeneratingMcqs(false);
    setActiveQuestions(questions);
    setMcqProvider('offline_fallback');
  };

  const handleCreateTask = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTaskTitle.trim()) return;
    onAddTask({
      id: `task-${Date.now()}`,
      title: newTaskTitle.trim(),
      subject: newTaskSubject,
      targetJobOrExam: selectedTarget?.title ?? 'General Prep',
      scheduledDate: '2026-12-01',
      durationMins: newTaskMins,
      completed: false,
      notes: 'Added from Study Planner',
    });
    setNewTaskTitle('');
  };

  const correctCount = activeQuestions.filter((q) => answers[q.id] === q.correctIndex).length;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold text-slate-900 dark:text-white">
            Preparation Center
          </h1>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Daily target: {profile.dailyStudyHours}h/day · Interactive syllabus checklist, free module resources, Gemini MCQs &amp; Interview prep.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedTargetId}
            onChange={(e) => setSelectedTargetId(e.target.value)}
            aria-label="Target job or exam"
            className="max-w-xs rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium dark:border-slate-700 dark:bg-slate-900"
          >
            {jobs
              .filter((j) => j.trustRiskLevel !== 'High Risk')
              .map((j) => (
                <option key={j.id} value={j.id}>
                  Target: {j.title} ({inferJobEducationTier(j)})
                </option>
              ))}
          </select>
          <button
            type="button"
            onClick={async () => {
              if (!onGeneratePlan || !selectedTarget) return;
              if (selectedTarget.id.startsWith('job-')) {
                onAddTask({
                  id: `task-${Date.now()}`,
                  title: `${selectedTarget.requiredSkills.slice(0, 2).join(' & ') || 'Core Topics'} — Practice Sprint`,
                  subject: selectedTarget.category,
                  targetJobOrExam: selectedTarget.title,
                  scheduledDate: '2026-12-01',
                  durationMins: 60,
                  completed: false,
                  notes: 'Generated locally for sample preview role.',
                });
                setPlanStatus(`Added starter study task for ${selectedTarget.title}!`);
                setTimeout(() => setPlanStatus(null), 3500);
                return;
              }
              const ok = await onGeneratePlan(selectedTarget.id);
              setPlanStatus(
                ok
                  ? `Generated personalized plan for ${selectedTarget.title}!`
                  : 'Connect FastAPI backend (port 8000) to persist generated plans.'
              );
              setTimeout(() => setPlanStatus(null), 3500);
            }}
            className="inline-flex items-center gap-1 rounded-lg bg-brand-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-700"
          >
            <Sparkles className="h-3.5 w-3.5" />
            Generate Plan
          </button>
        </div>
      </div>

      {planStatus && (
        <div className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-800 dark:border-blue-800 dark:bg-blue-950/40 dark:text-blue-300">
          {planStatus}
        </div>
      )}

      {/* Sub-navigation */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-2 dark:border-slate-800">
        {[
          { id: 'syllabus', label: `Syllabus & Study Links (${checklistPct}%)` },
          { id: 'mock', label: 'Exam Mode (MCQs)' },
          { id: 'interview', label: 'Interview Mode (Tech & HR)' },
          { id: 'planner', label: `AI Study Planner (${tasks.length})` },
          { id: 'resources', label: `Free Library (${resources.length})` },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setActiveTab(t.id as PrepTab)}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
              activeTab === t.id
                ? 'bg-brand-600 text-white'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* 1. Interactive Syllabus & Per-Module Free Study Resources */}
      {activeTab === 'syllabus' && selectedTarget && (
        <div className="space-y-4">
          <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                    {selectedTarget.title} — Module-by-Module Syllabus Checklist
                  </h2>
                  <span className="rounded-full border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold text-indigo-700 dark:border-indigo-800 dark:bg-indigo-950/50 dark:text-indigo-300">
                    {jobPrepData?.educationTier || inferJobEducationTier(selectedTarget)}
                  </span>
                  <ProvenanceBadge
                    tag={selectedTarget.sector === 'Private' ? 'AI-Inferred' : 'Official Portal Ref'}
                  />
                </div>
                <p className="mt-0.5 text-xs text-slate-500">
                  {jobPrepData?.prepType ||
                    (selectedTarget.sector === 'Private'
                      ? 'Skill-Based Preparation'
                      : 'Exam-Based Preparation')}{' '}
                  · Check off topics as you master them (auto-saved locally &amp; synced to backend).
                </p>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('mock');
                    handleGenerateMcqs();
                  }}
                  className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
                >
                  <Play className="h-3.5 w-3.5" />
                  Launch Exam MCQs
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('interview')}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  <Target className="h-3.5 w-3.5 text-brand-600" />
                  Interview Mode
                </button>
              </div>
            </div>

            {/* Progress Bar */}
            <div className="mt-4 rounded-lg bg-slate-50 p-3 dark:bg-slate-800/50">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-700 dark:text-slate-200">
                  Syllabus Completion Progress
                </span>
                <span className="font-bold text-brand-600 dark:text-blue-400">
                  {completedTopicCount}/{totalTopicCount} topics ({checklistPct}%)
                </span>
              </div>
              <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
                <div
                  className="h-full rounded-full bg-emerald-500 transition-all"
                  style={{ width: `${checklistPct}%` }}
                />
              </div>
            </div>

            {/* Module Cards */}
            <div className="mt-4 grid grid-cols-1 gap-3.5 md:grid-cols-2">
              {activeSyllabusModules.map((mod) => {
                const modDone = mod.topics.filter((t) =>
                  completedChecklist.includes(`${mod.moduleId}::${t}`)
                ).length;
                return (
                  <div
                    key={mod.moduleId}
                    className="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50/60 p-4 dark:border-slate-800 dark:bg-slate-800/40"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <h3 className="text-xs font-bold text-slate-900 dark:text-white">
                            {mod.subject}
                          </h3>
                          <p className="text-[10px] font-medium text-indigo-600 dark:text-indigo-300">
                            {mod.weightage} · {modDone}/{mod.topics.length} done
                          </p>
                        </div>
                        <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium text-amber-700 dark:bg-amber-950/60 dark:text-amber-300">
                          {mod.provenance.includes('Official') ? 'Official Ref' : 'Prep Module'}
                        </span>
                      </div>

                      <ul className="mt-3 space-y-1.5">
                        {mod.topics.map((topic) => {
                          const key = `${mod.moduleId}::${topic}`;
                          const checked = completedChecklist.includes(key);
                          return (
                            <li key={key}>
                              <button
                                type="button"
                                onClick={() => toggleChecklistItem(key)}
                                className={`flex w-full items-start gap-2 rounded-lg border px-2.5 py-1.5 text-left text-xs transition-colors ${
                                  checked
                                    ? 'border-emerald-200 bg-emerald-50/70 text-emerald-800 line-through dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-300'
                                    : 'border-slate-200 bg-white text-slate-700 hover:border-blue-300 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
                                }`}
                              >
                                {checked ? (
                                  <CheckSquare className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                                ) : (
                                  <Square className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
                                )}
                                <span>{topic}</span>
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    </div>

                    {/* Auto-attached Free Study Resource Links per Module */}
                    {mod.resourceLinks && mod.resourceLinks.length > 0 && (
                      <div className="mt-3 border-t border-slate-200 pt-2.5 dark:border-slate-700">
                        <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                          Free Module Study Links
                        </p>
                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                          {mod.resourceLinks.map((lnk) => (
                            <a
                              key={lnk.url + lnk.title}
                              href={lnk.url}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[10px] font-semibold text-brand-700 hover:border-brand-600 dark:border-slate-700 dark:bg-slate-900 dark:text-blue-300"
                            >
                              {lnk.type === 'YouTube' ? (
                                <Youtube className="h-3 w-3 text-rose-600" />
                              ) : (
                                <BookOpen className="h-3 w-3 text-emerald-600" />
                              )}
                              <span>{lnk.provider} · {lnk.type}</span>
                              <ExternalLink className="h-2.5 w-2.5" />
                            </a>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* 2. Exam Mode (Gemini MCQs + Offline Fallback) */}
      {activeTab === 'mock' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-violet-200 bg-violet-50/50 p-4 dark:border-violet-900 dark:bg-violet-950/20">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  Exam Mode — {selectedTarget?.title || 'Timed Practice Set'}
                </h2>
                <ProvenanceBadge tag="AI-Generated Practice" />
                <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-semibold text-violet-700 dark:bg-slate-800 dark:text-violet-300">
                  Engine: {mcqProvider === 'gemini' ? 'Gemini AI' : mcqProvider === 'offline_fallback' ? 'Offline Fallback Bank' : 'Default Bank'}
                </span>
              </div>
              <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
                Generate role/exam-tailored MCQs via Gemini (with deterministic offline fallback) — never falsely labeled as official previous-year papers.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={mcqTopicFocus}
                onChange={(e) => setMcqTopicFocus(e.target.value)}
                placeholder="Optional topic (e.g., SQL Joins, DBMS)..."
                className="w-48 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
              />
              <button
                type="button"
                disabled={generatingMcqs}
                onClick={handleGenerateMcqs}
                className="inline-flex items-center gap-1.5 rounded-lg bg-brand-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-700 disabled:opacity-50"
              >
                <Sparkles className="h-3.5 w-3.5" />
                {generatingMcqs ? 'Generating MCQs...' : 'Generate Exam MCQs'}
              </button>
              {submittedQuiz && (
                <div className="flex items-center gap-2">
                  <span className="text-sm font-bold text-brand-600">
                    Score: {correctCount}/{activeQuestions.length} (
                    {Math.round((correctCount / Math.max(activeQuestions.length, 1)) * 100)}%)
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setAnswers({});
                      setResponseTimes({});
                      setLastInteractionMs(Date.now());
                      setQuizFeedback(null);
                      setSubmittedQuiz(false);
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium dark:border-slate-700 dark:bg-slate-800"
                  >
                    <RotateCcw className="h-3 w-3" />
                    Retry
                  </button>
                </div>
              )}
            </div>
          </div>

          {submittedQuiz && quizFeedback && quizFeedback.weakTopics.length > 0 && (
            <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3.5 text-xs dark:border-amber-900/60 dark:bg-amber-950/30">
              <p className="font-bold text-amber-900 dark:text-amber-200">
                Adaptive Weak Topic Alert: {quizFeedback.weakTopics.join(', ')}
              </p>
              {quizFeedback.suggestedRevisionTasks && quizFeedback.suggestedRevisionTasks.length > 0 && (
                <ul className="mt-1.5 list-disc space-y-0.5 pl-4 text-amber-800 dark:text-amber-300">
                  {quizFeedback.suggestedRevisionTasks.map((st) => (
                    <li key={st.id}>
                      Added to AI Study Planner: <strong>{st.title}</strong> ({st.durationMins}m · {st.reason})
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          <div className="space-y-3">
            {activeQuestions.map((q, idx) => (
              <div
                key={q.id}
                className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="flex items-center justify-between text-[11px] text-slate-500">
                  <span>
                    Q{idx + 1} · {q.subject} · {q.topic}
                  </span>
                  <span>
                    {q.sourceLabel} · {q.difficulty}
                  </span>
                </div>
                <p className="mt-1.5 text-xs font-semibold text-slate-900 dark:text-white">
                  {q.question}
                </p>
                <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {q.options.map((opt, oIdx) => {
                    const chosen = answers[q.id] === oIdx;
                    const isCorrect = q.correctIndex === oIdx;
                    let cls =
                      'border-slate-200 bg-slate-50 text-slate-700 hover:border-blue-300 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200';
                    if (submittedQuiz) {
                      if (isCorrect) {
                        cls = 'border-emerald-500 bg-emerald-50 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300';
                      } else if (chosen && !isCorrect) {
                        cls = 'border-rose-500 bg-rose-50 text-rose-800 dark:bg-rose-950/50 dark:text-rose-300';
                      }
                    } else if (chosen) {
                      cls = 'border-brand-600 bg-blue-50 text-brand-700 dark:bg-blue-950/50 dark:text-blue-300';
                    }

                    return (
                      <button
                        key={opt}
                        type="button"
                        disabled={submittedQuiz}
                        onClick={() => {
                          const now = Date.now();
                          const elapsedSec = Math.max(5, Math.min(300, Math.round((now - lastInteractionMs) / 1000)));
                          setLastInteractionMs(now);
                          setResponseTimes((prev) => ({
                            ...prev,
                            [q.id]: prev[q.id] ?? elapsedSec,
                          }));
                          setAnswers((prev) => ({ ...prev, [q.id]: oIdx }));
                        }}
                        className={`rounded-lg border px-3 py-2 text-left text-xs font-medium transition-colors ${cls}`}
                      >
                        {opt}
                      </button>
                    );
                  })}
                </div>
                {submittedQuiz && (
                  <p className="mt-2.5 rounded-lg bg-slate-50 p-2.5 text-xs text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                    <strong>Explanation:</strong> {q.explanation}
                  </p>
                )}
              </div>
            ))}
          </div>

          {!submittedQuiz && (
            <button
              type="button"
              onClick={async () => {
                setSubmittedQuiz(true);
                if (onSubmitQuiz) {
                  const res = await onSubmitQuiz(answers, responseTimes);
                  if (res) setQuizFeedback(res);
                }
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-brand-600 px-4 py-2 text-xs font-semibold text-white hover:bg-brand-700"
            >
              <Play className="h-3.5 w-3.5" />
              Submit &amp; Analyze Accuracy
            </button>
          )}
        </div>
      )}

      {/* 3. Interview Mode (Role-specific Technical + HR Q&A + Mock Round) */}
      {activeTab === 'interview' && selectedTarget && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-indigo-200 bg-indigo-50/50 p-4 dark:border-indigo-900 dark:bg-indigo-950/20">
            <div>
              <div className="flex items-center gap-2">
                <MessageSquare className="h-4 w-4 text-indigo-600" />
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  Interview Mode — {selectedTarget.title}
                </h2>
                <ProvenanceBadge tag="AI Practice" />
              </div>
              <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
                Role-specific Technical, Project Deep-Dive, Behavioral (STAR) &amp; HR Q&amp;A with instant clarity scoring.
              </p>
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
                    ? 'border-indigo-200 bg-white text-indigo-700 dark:border-indigo-800 dark:bg-slate-900 dark:text-indigo-300'
                    : 'border-slate-200 bg-slate-100 text-slate-500 dark:border-slate-700 dark:bg-slate-800'
                }`}
                title="Toggle Voice Interview & English Coach TTS"
              >
                {voiceCoachEnabled ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
                Voice Coach {voiceCoachEnabled ? 'On' : 'Muted'}
              </button>
              <select
                value={mockRoundType}
                onChange={(e) => setMockRoundType(e.target.value as typeof mockRoundType)}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium dark:border-slate-700 dark:bg-slate-900"
              >
                <option value="Mixed">Mixed Round</option>
                <option value="Technical">Technical Round</option>
                <option value="Behavioral">Behavioral / HR</option>
              </select>
              <button
                type="button"
                onClick={async () => {
                  const openingVoice = buildOpeningVoiceGreeting(profile.fullName, selectedTarget.title);
                  if (selectedTarget.id.startsWith('job-')) {
                    const firstQ = `${openingVoice} How have you applied ${selectedTarget.requiredSkills[0] || 'SQL'} in your project and validated edge cases?`;
                    setMockSession({
                      sessionId: 'local-mock',
                      roundType: mockRoundType,
                      turnNumber: 1,
                      totalTurns: 4,
                      isCompleted: false,
                      turns: [
                        {
                          turn: 1,
                          role: 'interviewer',
                          category: mockRoundType,
                          text: firstQ,
                        },
                      ],
                    });
                    speakCoachText(firstQ, voiceCoachEnabled);
                    return;
                  }
                  const started = await apiClient.startMockInterview(selectedTarget.id, mockRoundType);
                  if (started) {
                    setMockSession({
                      sessionId: started.sessionId,
                      roundType: started.roundType,
                      turnNumber: started.turnNumber,
                      totalTurns: started.totalTurns,
                      isCompleted: started.isCompleted,
                      turns: started.turns,
                    });
                    const firstMsg = started.interviewerMessage || openingVoice;
                    speakCoachText(
                      firstMsg.toLowerCase().includes('welcome') ? firstMsg : `${openingVoice} ${firstMsg}`,
                      voiceCoachEnabled
                    );
                  }
                }}
                className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
              >
                <Sparkles className="h-3.5 w-3.5" />
                Start 4-Turn Mock Interview
              </button>
            </div>
          </div>

          {mockSession && (
            <div className="space-y-3 rounded-xl border border-indigo-200 bg-white p-4 shadow-card dark:border-indigo-900 dark:bg-slate-900">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-indigo-700 dark:text-indigo-300">
                  Interactive Mock Session ({mockSession.roundType} · Turn {mockSession.turnNumber}/{mockSession.totalTurns})
                </span>
                <button
                  type="button"
                  onClick={() => setMockSession(null)}
                  className="text-[11px] text-slate-500 hover:underline"
                >
                  Close Mock
                </button>
              </div>
              <div className="max-h-60 space-y-2 overflow-y-auto">
                {mockSession.turns.map((t, idx) => (
                  <div
                    key={idx}
                    className={`rounded-lg p-2.5 text-xs ${
                      t.role === 'interviewer'
                        ? 'bg-slate-50 text-slate-800 dark:bg-slate-800 dark:text-slate-200'
                        : 'bg-brand-600 text-white'
                    }`}
                  >
                    <p className="text-[10px] font-semibold opacity-75">
                      {t.role === 'interviewer' ? `Interviewer (${t.category || 'Q'})` : 'Your Answer'}
                    </p>
                    <p className="mt-0.5">{t.text}</p>
                  </div>
                ))}
              </div>
              {mockSession.finalFeedback ? (
                <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-3 text-xs dark:border-emerald-900 dark:bg-emerald-950/30">
                  <p className="font-bold text-emerald-800 dark:text-emerald-300">
                    Mock Scorecard: {mockSession.finalFeedback.overallScore}% Overall (Tech{' '}
                    {mockSession.finalFeedback.technicalAccuracyScore}% · Clarity{' '}
                    {mockSession.finalFeedback.communicationClarityScore}%)
                  </p>
                  <p className="mt-1 text-slate-700 dark:text-slate-300">
                    Next Steps: {mockSession.finalFeedback.nextSteps.join(' | ')}
                  </p>
                </div>
              ) : (
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={mockAnswerInput}
                    onChange={(e) => setMockAnswerInput(e.target.value)}
                    placeholder="Type your interview answer (45+ words with verification steps)..."
                    className="flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      const ans = mockAnswerInput.trim();
                      if (!ans) return;
                      setMockAnswerInput('');
                      if (mockSession.sessionId === 'local-mock') {
                        setMockSession({
                          ...mockSession,
                          isCompleted: true,
                          turns: [
                            ...mockSession.turns,
                            { turn: 1, role: 'candidate', text: ans },
                          ],
                          finalFeedback: {
                            overallScore: 78,
                            technicalAccuracyScore: 80,
                            communicationClarityScore: 76,
                            strengths: ['Grounded response in project work'],
                            weakAreas: [],
                            nextSteps: ['Keep quantifying test & query checks'],
                          },
                        });
                        return;
                      }
                      const res = await apiClient.submitMockInterviewTurn(mockSession.sessionId, ans, false);
                      if (res) {
                        setMockSession({
                          sessionId: res.sessionId,
                          roundType: mockSession.roundType,
                          turnNumber: res.turnNumber,
                          totalTurns: res.totalTurns,
                          isCompleted: res.isCompleted,
                          turns: res.turns,
                          finalFeedback: res.finalFeedback,
                        });
                      }
                    }}
                    className="rounded-lg bg-brand-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-700"
                  >
                    Submit Turn
                  </button>
                </div>
              )}
            </div>
          )}

          {interviewLoading ? (
            <p className="text-xs text-slate-500">Loading tailored interview questions...</p>
          ) : (
            <div className="space-y-3">
              {interviewQuestions.map((iq, idx) => (
                <div
                  key={idx}
                  className="rounded-xl border border-slate-200 bg-white p-4 shadow-card dark:border-slate-800 dark:bg-slate-900"
                >
                  <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
                    {iq.category}
                  </span>
                  <p className="mt-1.5 text-xs font-bold text-slate-900 dark:text-white">
                    {iq.question}
                  </p>
                  <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                    <strong>Framework Hint:</strong> {iq.guidance}
                  </p>

                  <div className="mt-2.5 flex flex-wrap gap-2">
                    <textarea
                      rows={2}
                      value={practiceAnswers[idx] || ''}
                      onChange={(e) =>
                        setPracticeAnswers((prev) => ({ ...prev, [idx]: e.target.value }))
                      }
                      placeholder="Draft your answer here to check clarity & technical depth..."
                      className="min-w-[240px] flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                    />
                    <button
                      type="button"
                      onClick={async () => {
                        const ans = (practiceAnswers[idx] || '').trim();
                        if (!ans) return;
                        const remote = await apiClient.evaluateInterviewAnswer(iq.question, ans);
                        if (remote) {
                          setEvalFeedback((prev) => ({ ...prev, [idx]: remote }));
                        } else {
                          const words = ans.split(/\s+/).length;
                          setEvalFeedback((prev) => ({
                            ...prev,
                            [idx]: {
                              clarityScore: Math.min(92, 55 + Math.floor(words / 2)),
                              strengths: words >= 35 ? ['Good technical context and depth.'] : ['Clear direct start.'],
                              improvements: words < 35 ? ['Aim for 45–80 words with concrete verification steps.'] : ['Keep concise and metric-backed.'],
                            },
                          }));
                        }
                      }}
                      className="self-end rounded-lg border border-brand-600 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-brand-700 hover:bg-blue-100 dark:bg-blue-950/40 dark:text-blue-300"
                    >
                      Evaluate Answer
                    </button>
                  </div>

                  {evalFeedback[idx] && (
                    <div className="mt-2 rounded-lg bg-slate-50 p-2.5 text-[11px] text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                      <span className="font-bold text-emerald-700 dark:text-emerald-400">
                        Clarity Score: {evalFeedback[idx].clarityScore}%
                      </span>{' '}
                      · Strengths: {evalFeedback[idx].strengths.join(' ')} · Improve:{' '}
                      {evalFeedback[idx].improvements.join(' ')}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 4. AI Study Planner */}
      {activeTab === 'planner' && (
        <div className="space-y-4">
          <form
            onSubmit={handleCreateTask}
            className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900"
          >
            <input
              type="text"
              value={newTaskTitle}
              onChange={(e) => setNewTaskTitle(e.target.value)}
              placeholder="Add study topic (e.g., SQL Recursive CTEs, OS Deadlocks)..."
              className="min-w-[200px] flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
            />
            <input
              type="text"
              value={newTaskSubject}
              onChange={(e) => setNewTaskSubject(e.target.value)}
              className="w-36 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
            />
            <input
              type="number"
              min={15}
              max={240}
              step={15}
              value={newTaskMins}
              onChange={(e) => setNewTaskMins(Number(e.target.value))}
              className="w-20 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1 rounded-lg bg-brand-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-700"
            >
              <CalendarPlus className="h-3.5 w-3.5" />
              Add Task
            </button>
          </form>

          <div className="space-y-2.5">
            {tasks.map((task) => (
              <div
                key={task.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3.5 shadow-card dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="flex items-start gap-3">
                  <button
                    type="button"
                    onClick={() => onToggleTask(task.id)}
                    className={`mt-0.5 flex h-5 w-5 items-center justify-center rounded-full border ${
                      task.completed
                        ? 'border-emerald-500 bg-emerald-500 text-white'
                        : 'border-slate-300 dark:border-slate-600'
                    }`}
                    aria-label="Toggle task completion"
                  >
                    {task.completed && <CheckCircle2 className="h-3.5 w-3.5" />}
                  </button>
                  <div>
                    <p
                      className={`text-xs font-semibold ${
                        task.completed
                          ? 'text-slate-400 line-through'
                          : 'text-slate-900 dark:text-white'
                      }`}
                    >
                      {task.title}
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-500">
                      {task.subject} · Target: {task.targetJobOrExam} · {task.notes}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 text-xs text-slate-500">
                  <span className="inline-flex items-center gap-1 rounded bg-slate-100 px-2 py-0.5 dark:bg-slate-800">
                    <Clock className="h-3 w-3" />
                    {task.durationMins}m
                  </span>
                  <span className="rounded bg-slate-100 px-2 py-0.5 dark:bg-slate-800">
                    {task.scheduledDate}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 5. Free-First Resources Library */}
      {activeTab === 'resources' && (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {resources.map((res) => (
            <div
              key={res.id}
              className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 shadow-card dark:border-slate-800 dark:bg-slate-900"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="rounded-md bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                    {res.isFree ? 'Free' : 'Paid'} · {res.verificationStatus}
                  </span>
                  <span className="text-[11px] text-slate-400">
                    {res.difficulty} · {res.resourceType}
                  </span>
                </div>
                <h3 className="mt-2 text-xs font-bold text-slate-900 dark:text-white">
                  {res.title}
                </h3>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                  {res.description}
                </p>
              </div>
              <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-2.5 text-[11px] dark:border-slate-800">
                <span className="font-medium text-slate-500">
                  {res.provider} · {res.subject}
                </span>
                <a
                  href={res.url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 font-semibold text-brand-600 hover:underline dark:text-blue-400"
                >
                  Open Resource
                  <ExternalLink className="h-3 w-3" />
                </a>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
