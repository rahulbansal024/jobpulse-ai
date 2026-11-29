import React, { useEffect, useState } from 'react';
import {
  BookOpen,
  CalendarPlus,
  CheckCircle2,
  Clock,
  ExternalLink,
  Play,
  RotateCcw,
  Sparkles,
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

interface PrepCenterPageProps {
  jobs: JobRecord[];
  resources: ResourceItem[];
  tasks: StudyTask[];
  questions: QuizQuestion[];
  profile: UserProfile;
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
  onToggleTask,
  onAddTask,
  onGeneratePlan,
  onSubmitQuiz,
}) => {
  const [activeTab, setActiveTab] = useState<'planner' | 'syllabus' | 'resources' | 'mock'>('planner');
  const [selectedTargetId, setSelectedTargetId] = useState(jobs[0]?.id ?? '');
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newTaskSubject, setNewTaskSubject] = useState('SQL & DBMS');
  const [newTaskMins, setNewTaskMins] = useState(45);
  const [planStatus, setPlanStatus] = useState<string | null>(null);

  useEffect(() => {
    if (jobs.length > 0 && (!selectedTargetId || selectedTargetId.startsWith('job-'))) {
      const dbFirst = jobs.find((j) => !j.id.startsWith('job-'));
      if (dbFirst) setSelectedTargetId(dbFirst.id);
    }
  }, [jobs, selectedTargetId]);

  // Mock quiz runner state
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [responseTimes, setResponseTimes] = useState<Record<string, number>>({});
  const [lastInteractionMs, setLastInteractionMs] = useState<number>(() => Date.now());
  const [submittedQuiz, setSubmittedQuiz] = useState(false);
  const [quizFeedback, setQuizFeedback] = useState<QuizFeedbackSummary | null>(null);
  const [jobPrepData, setJobPrepData] = useState<{
    prepType: string;
    syllabusSections: Array<{ subject: string; topics: string[]; provenance: string }>;
  } | null>(null);

  const selectedTarget = jobs.find((j) => j.id === selectedTargetId) ?? jobs[0];

  useEffect(() => {
    let active = true;
    if (!selectedTarget || selectedTarget.id.startsWith('job-')) {
      setJobPrepData(null);
      return;
    }
    apiClient.fetchJobPrep(selectedTarget.id).then((res) => {
      if (active && res) {
        setJobPrepData({
          prepType: res.prepType,
          syllabusSections: res.syllabusSections,
        });
      }
    });
    return () => {
      active = false;
    };
  }, [selectedTarget?.id]);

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

  const correctCount = questions.filter((q) => answers[q.id] === q.correctIndex).length;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold text-slate-900 dark:text-white">
            Preparation Center
          </h1>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Daily target: {profile.dailyStudyHours}h/day · Skill-based prep for private roles, exam-based prep for government exams.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedTargetId}
            onChange={(e) => setSelectedTargetId(e.target.value)}
            className="max-w-xs rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium dark:border-slate-700 dark:bg-slate-900"
          >
            {jobs
              .filter((j) => j.trustRiskLevel !== 'High Risk')
              .map((j) => (
                <option key={j.id} value={j.id}>
                  Target: {j.title}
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
          { id: 'planner', label: 'AI Study Planner' },
          { id: 'syllabus', label: 'Syllabus & Pattern' },
          { id: 'resources', label: `Free-First Resources (${resources.length})` },
          { id: 'mock', label: 'Practice & Mock Test' },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setActiveTab(t.id as typeof activeTab)}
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

      {activeTab === 'syllabus' && selectedTarget && (
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                {selectedTarget.title} — Syllabus Breakdown
              </h2>
              <p className="text-xs text-slate-500">
                {jobPrepData?.prepType
                  ? `${jobPrepData.prepType} · `
                  : selectedTarget.sector === 'Private'
                    ? 'Skill-Based Preparation · '
                    : 'Exam-Based Preparation · '}
                {selectedTarget.sector === 'Private'
                  ? 'Role skills & interview readiness (Private Sector)'
                  : `Exam stages: ${selectedTarget.govMeta?.examStages.join(' · ') ?? 'Check Official PDF'}`}
              </p>
            </div>
            <ProvenanceBadge
              tag={selectedTarget.sector === 'Private' ? 'AI-Inferred' : 'Official Portal Ref'}
            />
          </div>

          <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
            {(jobPrepData?.syllabusSections
              ? jobPrepData.syllabusSections.map((s) => ({
                  subject: s.subject,
                  topics: s.topics,
                  label: s.provenance,
                }))
              : (selectedTarget.syllabusTopics ?? [
                  {
                    subject: 'Required Skills',
                    topics: selectedTarget.requiredSkills,
                    isEstimated: true,
                  },
                  {
                    subject: 'Preferred Skills',
                    topics: selectedTarget.preferredSkills.length
                      ? selectedTarget.preferredSkills
                      : ['Project Portfolio & System Design'],
                    isEstimated: true,
                  },
                ]).map((s) => ({
                  subject: s.subject,
                  topics: s.topics,
                  label: s.isEstimated ? 'Estimated Preparation Syllabus' : 'Official Syllabus Ref',
                }))
            ).map((sec) => (
              <div
                key={sec.subject}
                className="rounded-xl border border-slate-100 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-800/50"
              >
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-bold text-slate-900 dark:text-white">
                    {sec.subject}
                  </h3>
                  <span className="text-[10px] font-medium text-amber-700 dark:text-amber-300">
                    {sec.label}
                  </span>
                </div>
                <ul className="mt-2 space-y-1 text-xs text-slate-600 dark:text-slate-300">
                  {sec.topics.map((t) => (
                    <li key={t} className="flex items-center gap-2">
                      <BookOpen className="h-3 w-3 text-brand-600" />
                      <span>{t}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      )}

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

      {activeTab === 'mock' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-violet-200 bg-violet-50/50 p-3.5 dark:border-violet-900 dark:bg-violet-950/20">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  Timed Topic Practice Set
                </h2>
                <ProvenanceBadge tag="AI-Generated Practice" />
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                Each question clearly marks AI-Generated Practice vs. Verified PYQ — practice items never claim to be official previous-year papers.
              </p>
            </div>
            {submittedQuiz && (
              <div className="flex items-center gap-3">
                <span className="text-sm font-bold text-brand-600">
                  Score: {correctCount}/{questions.length} (
                  {Math.round((correctCount / questions.length) * 100)}%)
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
            {questions.map((q, idx) => (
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
              Submit & Analyze Accuracy
            </button>
          )}
        </div>
      )}
    </div>
  );
};
