import React, { useEffect, useState } from 'react';
import { Bot, Languages, Mic, Plus, Send, Sparkles } from 'lucide-react';
import { JobRecord, MentorMode, TopicMastery, UserProfile } from '../types';
import { ProvenanceBadge } from '../components/common/ProvenanceBadge';
import { VoiceCoachTab } from '../components/prep/VoiceCoachTab';
import { apiClient } from '../services/api';

interface StudyMentorPageProps {
  topicMastery: TopicMastery[];
  profile?: UserProfile;
  targetJob?: JobRecord | null;
}

interface MentorMessage {
  id: string;
  role: 'user' | 'mentor';
  text: string;
  meta?: string;
}

const MODES: { id: MentorMode; desc: string }[] = [
  { id: 'Learn', desc: 'Step-by-step concepts in English, Hindi, or Hinglish' },
  { id: 'Quiz', desc: 'One question at a time with instant mistake analysis' },
  { id: 'Exam', desc: 'Timed exam simulation mode' },
  { id: 'Revision', desc: 'Quick flashcards & summary notes' },
  { id: 'Weakness', desc: 'Targets your lowest-mastery topics first' },
  { id: 'Interview', desc: 'Technical, HR & project defense practice' },
  { id: 'Coding', desc: 'Algorithmic & SQL problem solving with hints' },
];

const INITIAL_WELCOME: MentorMessage = {
  id: 'm-1',
  role: 'mentor',
  text: 'Hey Rahul! Ask me any exam, SQL, Python, or analytics doubt in English or Hinglish. Replies are grounded in your profile skills, weakest tracked topics, and active target jobs.',
};

export const StudyMentorPage: React.FC<StudyMentorPageProps> = ({
  topicMastery,
  profile,
  targetJob,
}) => {
  const [section, setSection] = useState<'mentor' | 'voice'>('mentor');
  const [mode, setMode] = useState<MentorMode>('Learn');
  const [language, setLanguage] = useState<'English' | 'Hindi' | 'Hinglish'>('English');
  const [prompt, setPrompt] = useState('');
  const [sending, setSending] = useState(false);
  const [sessionId, setSessionId] = useState<string | undefined>(undefined);
  const [sessions, setSessions] = useState<
    Array<{ id: string; mode: string; title: string; messageCount: number }>
  >([]);
  const [contextNote, setContextNote] = useState<string | null>(null);
  const [messages, setMessages] = useState<MentorMessage[]>([INITIAL_WELCOME]);

  const weakest = [...topicMastery].sort((a, b) => a.masteryScore - b.masteryScore)[0];

  const loadSession = async (id: string) => {
    const detail = await apiClient.fetchMentorSession(id);
    if (!detail) return;
    setSessionId(detail.id);
    if (MODES.some((m) => m.id === detail.mode)) {
      setMode(detail.mode as MentorMode);
    }
    setMessages(
      detail.messages.map((m, idx) => ({
        id: `${detail.id}-${idx}`,
        role: m.role === 'user' ? 'user' : 'mentor',
        text: m.text,
        meta: m.mode && m.language ? `${m.mode} · ${m.language}` : undefined,
      }))
    );
  };

  useEffect(() => {
    let active = true;
    apiClient.fetchMentorSessions().then((list) => {
      if (!active || !list) return;
      setSessions(list);
      if (list.length > 0 && !sessionId) {
        loadSession(list[0].id);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const sendPrompt = async (customText?: string) => {
    const q = (customText ?? prompt).trim();
    if (!q || sending) return;
    if (!customText) setPrompt('');

    const userMsgId = `u-${Date.now()}`;
    setMessages((prev) => [
      ...prev,
      { id: userMsgId, role: 'user', text: q, meta: `${mode} · ${language}` },
    ]);
    setSending(true);

    const remote = await apiClient.sendMentorChat(mode, language, q, sessionId);
    setSending(false);
    if (remote) {
      if (remote.sessionId) {
        setSessionId(remote.sessionId);
        apiClient.fetchMentorSessions().then((list) => {
          if (list) setSessions(list);
        });
      }
      if (remote.contextUsed) {
        setContextNote(
          `Grounded in ${remote.contextUsed.skillsCount} skills · Weak focus: ${
            remote.contextUsed.weakTopics[0] ?? 'None'
          } · Engine: ${remote.provider}`
        );
      }
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now() + 1}`,
          role: 'mentor',
          text: remote.reply,
          meta: `${remote.mode ?? mode} · ${remote.language ?? language} · ${remote.provider}`,
        },
      ]);
      return;
    }

    let response = '';
    if (mode === 'Learn') {
      response =
        language === 'Hinglish'
          ? `[Learn Mode · Hinglish] "${q}" ko simple steps mein samajhte hain: Sabse pehle core concept clear karo, phir ek real dataset ya table example dekho.`
          : language === 'Hindi'
            ? `[Learn Mode · Hindi] "${q}" को सरल चरणों में समझें: पहले मूल सिद्धांत समझें और फिर एक व्यावहारिक उदाहरण के साथ अभ्यास करें।`
            : `[Learn Mode · English] Let's break down "${q}" step by step: (1) Core intuition, (2) Formal rule/syntax, (3) Common pitfall in fresher interviews & IBPS/NIC exams.`;
    } else if (mode === 'Weakness') {
      response = `[Weakness Mode] Targeting "${weakest?.topic ?? 'IPv4 Subnetting'}" (${weakest?.masteryScore ?? 50}% mastery). Practice drill: Calculate the broadcast address of 192.168.10.64/26.`;
    } else if (mode === 'Interview') {
      response = `[Interview Mode · AI-Generated Practice] Technical Prompt: Walk me through how you cleaned missing/duplicate order rows in your Restaurant Analytics project.`;
    } else if (mode === 'Coding') {
      response = `[Coding Mode · AI-Generated Practice] SQL Challenge: Write a query to find the top 2 highest-selling menu items per category using DENSE_RANK().`;
    } else {
      response = `[${mode} Mode · AI-Generated Practice] Generated focused prompt for "${q}". AI practice questions are never presented as official previous-year papers.`;
    }

    setMessages((prev) => [
      ...prev,
      { id: `a-${Date.now() + 1}`, role: 'mentor', text: response },
    ]);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Bot className="h-5 w-5 text-brand-600" />
            <h1 className="text-lg font-bold text-slate-900 dark:text-white">
              AI Study Mentor
            </h1>
            <ProvenanceBadge tag="AI-Generated Practice" />
          </div>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            7 specialized mentoring modes with adaptive weakness tracking.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-700 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => setSection('mentor')}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-semibold ${
                section === 'mentor'
                  ? 'bg-white text-brand-600 shadow-sm dark:bg-slate-900 dark:text-blue-300'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <Bot className="h-3.5 w-3.5" />
              7-Mode Study Mentor
            </button>
            <button
              type="button"
              onClick={() => setSection('voice')}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-semibold ${
                section === 'voice'
                  ? 'bg-white text-brand-600 shadow-sm dark:bg-slate-900 dark:text-blue-300'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <Mic className="h-3.5 w-3.5" />
              Voice & English Coach
            </button>
          </div>
          {section === 'mentor' && sessions.length > 0 && (
            <select
              value={sessionId ?? ''}
              onChange={(e) => {
                if (e.target.value) loadSession(e.target.value);
              }}
              aria-label="Mentor Session History"
              className="max-w-[200px] rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium dark:border-slate-700 dark:bg-slate-900"
            >
              <option value="">Recent Sessions ({sessions.length})</option>
              {sessions.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.title} ({s.messageCount})
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            onClick={() => {
              setSessionId(undefined);
              setContextNote(null);
              setMessages([INITIAL_WELCOME]);
            }}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            <Plus className="h-3.5 w-3.5" />
            New Chat
          </button>
          <Languages className="h-4 w-4 text-slate-400" />
          <select
            value={language}
            onChange={(e) => setLanguage(e.target.value as typeof language)}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium dark:border-slate-700 dark:bg-slate-900"
          >
            <option value="English">English</option>
            <option value="Hinglish">Hinglish</option>
            <option value="Hindi">Hindi</option>
          </select>
        </div>
      </div>

      {/* Voice & English Communication Coach */}
      {section === 'voice' ? (
        <VoiceCoachTab profile={profile} targetJob={targetJob ?? undefined} />
      ) : (
        <>
          {/* Mode Selector Grid */}
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
        {MODES.map((m) => (
          <button
            key={m.id}
            type="button"
            onClick={() => setMode(m.id)}
            title={m.desc}
            className={`rounded-xl border px-3 py-2 text-left transition-all ${
              mode === m.id
                ? 'border-brand-600 bg-blue-50 text-brand-700 dark:border-blue-500 dark:bg-blue-950/60 dark:text-blue-300'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300'
            }`}
          >
            <p className="text-xs font-bold">{m.id}</p>
            <p className="mt-0.5 line-clamp-1 text-[10px] opacity-75">{m.desc}</p>
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Conversation Area */}
        <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 shadow-card lg:col-span-8 dark:border-slate-800 dark:bg-slate-900">
          {contextNote && (
            <div className="mb-2 rounded-lg bg-slate-50 px-2.5 py-1 text-[11px] text-slate-500 dark:bg-slate-800/70 dark:text-slate-400">
              {contextNote}
            </div>
          )}
          <div className="max-h-[360px] space-y-3 overflow-y-auto pr-1">
            {messages.map((m) => (
              <div
                key={m.id}
                className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[85%] rounded-xl px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-wrap ${
                    m.role === 'user'
                      ? 'bg-brand-600 text-white'
                      : 'border border-slate-100 bg-slate-50 text-slate-800 dark:border-slate-800 dark:bg-slate-800 dark:text-slate-200'
                  }`}
                >
                  {m.meta && (
                    <div className="mb-1 text-[10px] font-semibold opacity-75">
                      {m.meta}
                    </div>
                  )}
                  {m.text}
                </div>
              </div>
            ))}
            {sending && (
              <div className="text-[11px] italic text-slate-400">
                Mentor is thinking ({mode} · {language})...
              </div>
            )}
          </div>

          <div className="mt-4 space-y-2 border-t border-slate-100 pt-3 dark:border-slate-800">
            <div className="flex flex-wrap gap-1.5">
              {[
                'Explain BCNF with example',
                'Quiz me on SQL Joins',
                'Drill my weakest topic',
                'Mock Data Analyst interview question',
              ].map((quick) => (
                <button
                  key={quick}
                  type="button"
                  onClick={() => sendPrompt(quick)}
                  className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:border-blue-300 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                >
                  <Sparkles className="h-3 w-3 text-brand-600" />
                  {quick}
                </button>
              ))}
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                sendPrompt();
              }}
              className="flex gap-2"
            >
              <input
                type="text"
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder={`Ask in ${mode} mode (${language})...`}
                className="flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-800"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1 rounded-lg bg-brand-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-brand-700"
              >
                <Send className="h-3.5 w-3.5" />
                Send
              </button>
            </form>
          </div>
        </div>

        {/* Adaptive Weakness Sidebar */}
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-card lg:col-span-4 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">
            Adaptive Topic Mastery
          </h2>
          <p className="mt-0.5 text-[11px] text-slate-500">
            Tracks accuracy, response time & revision loops.
          </p>
          <div className="mt-3 space-y-3">
            {topicMastery.map((tm) => (
              <div
                key={tm.id}
                className="rounded-lg border border-slate-100 bg-slate-50/70 p-2.5 dark:border-slate-800 dark:bg-slate-800/50"
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-800 dark:text-slate-100">
                    {tm.topic}
                  </span>
                  <span
                    className={`font-bold ${
                      tm.masteryScore < 65 ? 'text-amber-600' : 'text-emerald-600'
                    }`}
                  >
                    {tm.masteryScore}%
                  </span>
                </div>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  {tm.correct}/{tm.attempted} ({tm.accuracyPct ?? Math.round((tm.correct / Math.max(tm.attempted, 1)) * 100)}%) · Avg {tm.avgTimeSec}s · Revised {tm.lastRevised}
                </p>
              </div>
            ))}
          </div>
        </div>
      </div>
        </>
      )}
    </div>
  );
};
