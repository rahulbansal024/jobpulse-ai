import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Bot,
  CalendarPlus,
  CheckCircle2,
  CheckSquare,
  Clock,
  ExternalLink,
  FileSearch,
  Languages,
  MessageSquare,
  Play,
  RotateCcw,
  Send,
  Sparkles,
  Square,
  Target,
  TrendingUp,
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
import { VoiceCoachTab } from '../components/prep/VoiceCoachTab';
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

type PrepTab =
  | 'syllabus'
  | 'pyq'
  | 'assistant'
  | 'voice'
  | 'mock'
  | 'interview'
  | 'planner'
  | 'resources';

interface PyqAnalysisPayload {
  jobId: string;
  title: string;
  educationTier: string;
  provider: string;
  officialArchiveUrl: string;
  previousYearPapers: Array<{
    year: number;
    title: string;
    officialArchiveUrl: string;
    pdfSearchUrl: string;
    solvedPracticeUrl: string;
  }>;
  topicAnalysis: {
    highPriorityTopics: Array<{ topic: string; weightagePct: string; reason: string }>;
    mediumPriorityTopics: Array<{ topic: string; weightagePct: string; reason: string }>;
    recurringPatterns: string[];
    commonMistakes: string[];
  };
}

interface PrepAssistantMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  meta?: string;
}

interface PrepCenterPageProps {
  jobs: JobRecord[];
  resources: ResourceItem[];
  tasks: StudyTask[];
  questions: QuizQuestion[];
  profile: UserProfile;
  initialTargetId?: string | null;
  initialTab?: PrepTab;
  onRefreshStudyTasks?: () => Promise<void>;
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
  onRefreshStudyTasks,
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

  // PYQ Papers & Topic Analysis state
  const [pyqData, setPyqData] = useState<PyqAnalysisPayload | null>(null);
  const [pyqLoading, setPyqLoading] = useState(false);
  const [smartPlanLoading, setSmartPlanLoading] = useState(false);
  const [smartPlanDays, setSmartPlanDays] = useState<
    Array<{ id: string; day: number; title: string; scheduledDate: string; durationMins: number }>
  >([]);

  // Prep Chatbot Assistant state
  const [chatLanguage, setChatLanguage] = useState<'Simple English' | 'Hinglish'>('Simple English');
  const [chatInput, setChatInput] = useState('');
  const [chatLoading, setChatLoading] = useState(false);
  const [chatMessages, setChatMessages] = useState<PrepAssistantMessage[]>([
    {
      id: 'prep-welcome',
      role: 'assistant',
      text: 'Hey Rahul! Ask me any exam, SQL, Python, or analytics doubt in Simple English or Hinglish. I automatically use your active exam syllabus as context.',
      meta: 'Prep Tutor · Ready',
    },
  ]);

  useEffect(() => {
    let active = true;
    if (!selectedTarget) return;

    const buildFallbackPyq = (): PyqAnalysisPayload => {
      const encodedTitle = encodeURIComponent(selectedTarget.title);
      const isPrivate = selectedTarget.category === 'Private Analytics';
      const skills = selectedTarget.requiredSkills.slice(0, 4);
      const baseTopics =
        skills.length > 0 ? skills : ['SQL & Joins', 'Reasoning & Aptitude', 'Data Interpretation', 'Computer Fundamentals'];

      const officialUrl = isPrivate
        ? `https://www.geeksforgeeks.org/explore?search=${encodedTitle}`
        : selectedTarget.officialNotificationUrl ||
          selectedTarget.officialApplyUrl ||
          `https://www.google.com/search?q=${encodedTitle}+official+previous+year+question+paper`;

      return {
        jobId: selectedTarget.id,
        title: selectedTarget.title,
        educationTier: inferJobEducationTier(selectedTarget),
        provider: 'structured_fallback',
        officialArchiveUrl: officialUrl,
        previousYearPapers: [2025, 2024, 2023, 2022].map((yr) => ({
          year: yr,
          title: `${selectedTarget.title} — ${yr} ${isPrivate ? 'Interview Questions & Case Study' : 'Previous Year Question Paper (PDF + Solution)'}`,
          officialArchiveUrl: officialUrl,
          pdfSearchUrl: `https://www.google.com/search?q=${encodeURIComponent(
            `${selectedTarget.title} ${yr} ${isPrivate ? 'interview questions SQL Python case study PDF' : 'previous year question paper PDF with solution'}`
          )}`,
          solvedPracticeUrl: `https://www.youtube.com/results?search_query=${encodeURIComponent(
            `${selectedTarget.title} ${yr} ${isPrivate ? 'interview questions explained' : 'previous year paper solution'}`
          )}`,
        })),
        topicAnalysis: {
          highPriorityTopics: [
            {
              topic: baseTopics[0] || 'SQL & Relational Databases',
              weightagePct: '25-30%',
              reason: 'Top recurring section across recent papers and screening rounds.',
            },
            {
              topic: baseTopics[1] || 'Quantitative Aptitude & Data Interpretation',
              weightagePct: '20-25%',
              reason: 'Directly decides sectional cutoff and overall speed.',
            },
            {
              topic: baseTopics[2] || 'Computer Operations, Networking & DBMS',
              weightagePct: '15-20%',
              reason: 'High-scoring conceptual MCQs with predictable PYQ patterns.',
            },
          ],
          mediumPriorityTopics: [
            {
              topic: baseTopics[3] || 'Reasoning & Analytical Puzzles',
              weightagePct: '10-15%',
              reason: 'Quick-win marks after practicing 20–30 timed sets.',
            },
            {
              topic: 'Current Affairs & Official Notification Static GK',
              weightagePct: '10%',
              reason: 'Important for Gov merit lists and state-level RSSB/RPSC exams.',
            },
          ],
          recurringPatterns: [
            'Top 20% core topics routinely contribute 60–70% of total marks in both Tier-1 and technical screenings.',
            'Output-based SQL queries (GROUP BY + HAVING + Joins) and DI ratio tables repeat with tweaked numbers.',
            'Previous 4-year papers show increasing weightage on applied computer & analytical scenario questions.',
          ],
          commonMistakes: [
            'Attempting low-accuracy guesses despite negative marking (-0.25 or -1/3rd).',
            'Spending >2 minutes on one tricky puzzle instead of securing quick computer/SQL marks first.',
            'Skipping error-log revision after solving a PYQ set.',
          ],
        },
      };
    };

    if (selectedTarget.id.startsWith('job-')) {
      setPyqData(buildFallbackPyq());
      setSmartPlanDays([]);
      return;
    }

    setPyqLoading(true);
    apiClient.fetchPyqAnalysis(selectedTarget.id).then((res) => {
      if (!active) return;
      setPyqLoading(false);
      setSmartPlanDays([]);
      setPyqData(res ?? buildFallbackPyq());
    });
    return () => {
      active = false;
    };
  }, [selectedTarget?.id]);

  const handleGenerate7DayPlan = async () => {
    if (!selectedTarget || smartPlanLoading) return;
    setSmartPlanLoading(true);
    const res = !selectedTarget.id.startsWith('job-')
      ? await apiClient.generate7DaySmartPlan(selectedTarget.id)
      : null;
    setSmartPlanLoading(false);

    if (res && res.days.length > 0) {
      setSmartPlanDays(res.days);
      setPlanStatus(`Generated 7-Day Smart Revision Plan (${res.tasksCreated} tasks saved) for ${selectedTarget.title}!`);
      if (onRefreshStudyTasks) await onRefreshStudyTasks();
      setTimeout(() => setPlanStatus(null), 4500);
      return;
    }

    const fallbackDays = Array.from({ length: 7 }, (_, i) => {
      const dt = new Date(Date.now() + i * 86400000).toISOString().slice(0, 10);
      const topic =
        pyqData?.topicAnalysis.highPriorityTopics[i % Math.max(pyqData?.topicAnalysis.highPriorityTopics.length ?? 1, 1)]?.topic ||
        selectedTarget.requiredSkills[i % Math.max(selectedTarget.requiredSkills.length, 1)] ||
        'Core Revision';
      const title = `Day ${i + 1}: ${i === 6 ? 'Full Timed Mock + Error Analysis' : `${topic} High-Weightage Sprint`}`;
      onAddTask({
        id: `smart-day-${Date.now()}-${i}`,
        title,
        subject: topic,
        targetJobOrExam: selectedTarget.title,
        scheduledDate: dt,
        durationMins: 60,
        completed: false,
        notes: '7-Day Smart Revision Plan focus block.',
      });
      return { id: `local-day-${i + 1}`, day: i + 1, title, scheduledDate: dt, durationMins: 60 };
    });
    setSmartPlanDays(fallbackDays);
    setPlanStatus(`Added 7-Day Smart Revision Plan tasks locally for ${selectedTarget.title}!`);
    setTimeout(() => setPlanStatus(null), 4500);
  };

  const handleSendPrepChat = async (customMessage?: string) => {
    const q = (customMessage ?? chatInput).trim();
    if (!q || chatLoading) return;
    if (!customMessage) setChatInput('');

    const userMsg: PrepAssistantMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: q,
      meta: chatLanguage,
    };
    setChatMessages((prev) => [...prev, userMsg]);
    setChatLoading(true);

    const historyPayload = chatMessages.slice(-6).map((m) => ({
      role: m.role,
      text: m.text,
    }));

    const remote = await apiClient.sendPrepAssistantChat({
      jobId: selectedTarget && !selectedTarget.id.startsWith('job-') ? selectedTarget.id : undefined,
      language: chatLanguage,
      message: q,
      history: historyPayload,
    });
    setChatLoading(false);

    if (remote) {
      setChatMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now() + 1}`,
          role: 'assistant',
          text: remote.reply,
          meta: `${remote.targetTitle} · ${remote.language} · ${remote.provider}`,
        },
      ]);
      return;
    }

    const activeName = selectedTarget?.title || 'your target exam';
    const fallbackReply =
      chatLanguage === 'Hinglish'
        ? `[Hinglish Study Tutor · ${activeName}]\nAapke doubt "${q}" ka simple breakdown:\n1. Core Idea: Pehle base rule ya syntax clear karo aur 1 chhota example dry-run karo.\n2. Exam Tip: PYQs mein isi topic se direct output ya conceptual traps aate hain — options eliminate karna seekho.\n3. Next Drill: Aaj is par 5 timed questions solve karo.`
        : `[Simple English Tutor · ${activeName}]\nHere is a clear breakdown of "${q}":\n1. Core Concept: Focus on the foundational rule and trace one concrete example step by step.\n2. Exam / Interview Tip: Watch for boundary cases (NULLs, duplicates, time limits, or negative-marking traps).\n3. Quick Action: Attempt 5 practice MCQs on this sub-topic right now.`;

    setChatMessages((prev) => [
      ...prev,
      {
        id: `a-${Date.now() + 1}`,
        role: 'assistant',
        text: fallbackReply,
        meta: `${activeName} · ${chatLanguage} · offline`,
      },
    ]);
  };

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
          { id: 'pyq', label: 'PYQ Papers & Topic Analysis' },
          { id: 'assistant', label: 'Prep Assistant Chat' },
          { id: 'voice', label: 'Voice & English Coach' },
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

      {/* 1B. PYQ Papers & Topic Analysis */}
      {activeTab === 'pyq' && pyqData && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-card dark:border-slate-800 dark:bg-slate-900">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <FileSearch className="h-4 w-4 text-brand-600" />
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  {pyqData.title} — Previous Year Papers & Weightage Analyzer
                </h3>
                <span className="rounded bg-blue-50 px-2 py-0.5 text-[10px] font-semibold text-blue-700 dark:bg-blue-950/60 dark:text-blue-300">
                  {pyqData.educationTier}
                </span>
              </div>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Download 2025–2022 question papers & solutions in 1 click, prioritize top 20% topics covering 60–70% of marks, and build a 7-day smart sprint.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <a
                href={pyqData.officialArchiveUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                Official Archive
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
              <button
                type="button"
                disabled={smartPlanLoading}
                onClick={handleGenerate7DayPlan}
                className="inline-flex items-center gap-1.5 rounded-lg bg-brand-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-700 disabled:opacity-60"
              >
                <Sparkles className="h-3.5 w-3.5" />
                {smartPlanLoading ? 'Building 7-Day Plan...' : 'Generate 7-Day Smart Revision Plan'}
              </button>
            </div>
          </div>

          {pyqLoading && (
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
              Analyzing PYQ archive links & important topic distribution...
            </div>
          )}

          {smartPlanDays.length > 0 && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 dark:border-emerald-900/60 dark:bg-emerald-950/20">
              <h4 className="text-xs font-bold text-emerald-800 dark:text-emerald-300">
                7-Day Smart Revision Schedule Added to Study Planner
              </h4>
              <div className="mt-2.5 grid grid-cols-1 gap-2 md:grid-cols-2 lg:grid-cols-4">
                {smartPlanDays.map((d) => (
                  <div
                    key={d.id}
                    className="rounded-lg border border-emerald-200 bg-white p-2.5 text-xs dark:border-emerald-900/50 dark:bg-slate-900"
                  >
                    <p className="font-semibold text-slate-900 dark:text-white">{d.title}</p>
                    <p className="mt-1 text-[11px] text-slate-500">
                      {d.scheduledDate} · {d.durationMins} mins
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Previous Year Papers by Year */}
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-card dark:border-slate-800 dark:bg-slate-900">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Previous Year Papers Finder (2025 – 2022)
            </h4>
            <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2">
              {pyqData.previousYearPapers.map((paper) => (
                <div
                  key={paper.year}
                  className="flex flex-col justify-between rounded-lg border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-800/40"
                >
                  <div>
                    <span className="inline-block rounded bg-indigo-50 px-2 py-0.5 text-[10px] font-bold text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
                      {paper.year} Paper
                    </span>
                    <p className="mt-1.5 text-xs font-semibold text-slate-900 dark:text-white">
                      {paper.title}
                    </p>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <a
                      href={paper.pdfSearchUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 rounded-md bg-brand-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-brand-700"
                    >
                      Search PYQ PDF + Solution
                      <ExternalLink className="h-3 w-3" />
                    </a>
                    <a
                      href={paper.solvedPracticeUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-100 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300"
                    >
                      <Youtube className="h-3 w-3" />
                      Video Walkthrough
                    </a>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Weightage Breakdown */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-card dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center gap-2">
                <TrendingUp className="h-4 w-4 text-emerald-600" />
                <h4 className="text-xs font-bold text-slate-900 dark:text-white">
                  High-Priority Topics (Top 20% → 60–70% Marks)
                </h4>
              </div>
              <div className="mt-3 space-y-2.5">
                {pyqData.topicAnalysis.highPriorityTopics.map((item, idx) => (
                  <div
                    key={idx}
                    className="rounded-lg border border-emerald-200 bg-emerald-50/50 p-2.5 dark:border-emerald-900/50 dark:bg-emerald-950/20"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-900 dark:text-white">
                        {item.topic}
                      </span>
                      <span className="rounded bg-emerald-600 px-2 py-0.5 text-[10px] font-bold text-white">
                        {item.weightagePct}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-slate-600 dark:text-slate-300">
                      {item.reason}
                    </p>
                  </div>
                ))}
              </div>

              <h5 className="mt-4 text-xs font-bold text-slate-700 dark:text-slate-200">
                Medium-Priority & Quick-Win Topics
              </h5>
              <div className="mt-2 space-y-2">
                {pyqData.topicAnalysis.mediumPriorityTopics.map((item, idx) => (
                  <div
                    key={idx}
                    className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 dark:border-slate-800 dark:bg-slate-800/40"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                        {item.topic}
                      </span>
                      <span className="rounded bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                        {item.weightagePct}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                      {item.reason}
                    </p>
                  </div>
                ))}
              </div>
            </div>

            <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 shadow-card dark:border-slate-800 dark:bg-slate-900">
              <div>
                <h4 className="text-xs font-bold text-slate-900 dark:text-white">
                  Recurring PYQ Patterns
                </h4>
                <ul className="mt-2 space-y-1.5 text-xs text-slate-700 dark:text-slate-300">
                  {pyqData.topicAnalysis.recurringPatterns.map((pat, i) => (
                    <li key={i} className="flex items-start gap-2">
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand-600" />
                      <span>{pat}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="border-t border-slate-100 pt-3 dark:border-slate-800">
                <div className="flex items-center gap-1.5">
                  <AlertTriangle className="h-4 w-4 text-amber-600" />
                  <h4 className="text-xs font-bold text-slate-900 dark:text-white">
                    Common Mistakes to Avoid
                  </h4>
                </div>
                <ul className="mt-2 space-y-1.5 text-xs text-slate-700 dark:text-slate-300">
                  {pyqData.topicAnalysis.commonMistakes.map((mistake, i) => (
                    <li key={i} className="flex items-start gap-2">
                      <span className="mt-0.5 text-amber-600">•</span>
                      <span>{mistake}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 1C. Prep Assistant Chat (English + Hinglish Study Tutor) */}
      {activeTab === 'assistant' && (
        <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 shadow-card dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3 dark:border-slate-800">
            <div>
              <div className="flex items-center gap-2">
                <Bot className="h-4 w-4 text-brand-600" />
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Prep Assistant Chat (Exam & Role Doubt Solver)
                </h3>
              </div>
              <p className="mt-0.5 text-xs text-slate-500">
                Active Context: <span className="font-semibold text-slate-700 dark:text-slate-200">{selectedTarget?.title || 'General Prep'}</span>
              </p>
            </div>

            <div className="flex items-center gap-2">
              <Languages className="h-4 w-4 text-slate-400" />
              {(['Simple English', 'Hinglish'] as const).map((lang) => (
                <button
                  key={lang}
                  type="button"
                  onClick={() => setChatLanguage(lang)}
                  className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${
                    chatLanguage === lang
                      ? 'bg-brand-600 text-white'
                      : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                  }`}
                >
                  {lang === 'Hinglish' ? 'Hinglish (Hindi + English)' : lang}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            {[
              'Explain Normalization simply',
              'Give 5 tricky SQL questions',
              'How to score high in Reasoning?',
            ].map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => handleSendPrepChat(q)}
                className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-[11px] font-medium text-slate-700 hover:border-brand-500 hover:text-brand-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                {q}
              </button>
            ))}
          </div>

          <div className="max-h-[380px] space-y-3 overflow-y-auto rounded-xl border border-slate-100 bg-slate-50/60 p-3 dark:border-slate-800 dark:bg-slate-950/40">
            {chatMessages.map((msg) => (
              <div
                key={msg.id}
                className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[85%] rounded-xl px-3.5 py-2.5 text-xs leading-relaxed ${
                    msg.role === 'user'
                      ? 'bg-brand-600 text-white'
                      : 'border border-slate-200 bg-white text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100'
                  }`}
                >
                  <p className="whitespace-pre-line">{msg.text}</p>
                  {msg.meta && (
                    <p
                      className={`mt-1 text-[10px] ${
                        msg.role === 'user' ? 'text-blue-100' : 'text-slate-400'
                      }`}
                    >
                      {msg.meta}
                    </p>
                  )}
                </div>
              </div>
            ))}
            {chatLoading && (
              <div className="text-xs text-slate-500">Thinking with your syllabus context...</div>
            )}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSendPrepChat();
            }}
            className="flex gap-2"
          >
            <input
              type="text"
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              placeholder={`Ask any doubt about ${selectedTarget?.title || 'SQL / Python / Gov Exam'} in ${chatLanguage}...`}
              className="flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs outline-none focus:border-brand-500 dark:border-slate-700 dark:bg-slate-800"
            />
            <button
              type="submit"
              disabled={chatLoading}
              className="inline-flex items-center gap-1.5 rounded-lg bg-brand-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-brand-700 disabled:opacity-60"
            >
              <Send className="h-3.5 w-3.5" />
              Ask Tutor
            </button>
          </form>
        </div>
      )}

      {/* 1D. Voice Interview & English Communication Coach */}
      {activeTab === 'voice' && (
        <VoiceCoachTab profile={profile} targetJob={selectedTarget} />
      )}
    </div>
  );
};
