import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Mic,
  MicOff,
  RefreshCw,
  Sparkles,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { JobRecord, UserProfile } from '../../types';
import { apiClient } from '../../services/api';
import { ProvenanceBadge } from '../common/ProvenanceBadge';
import {
  buildOpeningVoiceGreeting,
  getFirstName,
  speakCoachText,
  stopCoachSpeech,
} from '../../utils/voiceCoach';

const VOICE_MODES = [
  'HR & Introduction',
  'Technical (SQL / Python / Analytics / CS)',
  'Daily English Fluency Practice',
] as const;

type VoiceMode = (typeof VOICE_MODES)[number];

interface SpeechRecInstance {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((ev: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

interface VoiceCoachEvalResult {
  mode: string;
  provider: string;
  overallScoreOutOf10: number;
  contentScoreOutOf10: number;
  englishFluencyScoreOutOf10: number;
  fillerAnalysis: {
    totalFillers: number;
    counts: Record<string, number>;
    wordCount: number;
    paceNote: string;
  };
  grammarCorrections: Array<{ original: string; improved: string; reason: string }>;
  modelAnswer: string;
  coachSummary: string;
}

interface VoiceCoachTabProps {
  profile?: UserProfile;
  targetJob?: JobRecord;
}

function localFallbackEvaluate(
  mode: VoiceMode,
  transcript: string,
  profile?: UserProfile,
  targetJob?: JobRecord
): VoiceCoachEvalResult {
  const text = transcript.trim();
  const words = text.split(/\s+/).filter(Boolean).length;
  const fillerTerms = ['um', 'uh', 'like', 'actually', 'basically', 'you know', 'sort of', 'kind of', 'literally'];
  const counts: Record<string, number> = {};
  let totalFillers = 0;
  for (const fw of fillerTerms) {
    const matches = text.toLowerCase().match(new RegExp(`\\b${fw}\\b`, 'g'));
    if (matches && matches.length > 0) {
      counts[fw] = matches.length;
      totalFillers += matches.length;
    }
  }
  const contentScore = Math.min(9.2, Math.max(3.0, Number((4.5 + words / 22).toFixed(1))));
  const fluencyScore = Math.min(9.2, Math.max(3.0, Number((5.5 + words / 24 - totalFillers * 0.7).toFixed(1))));
  const firstName = getFirstName(profile?.fullName);
  const roleTitle = targetJob?.title || 'Data Analyst';

  return {
    mode,
    provider: 'offline_fallback',
    overallScoreOutOf10: Number(((contentScore + fluencyScore) / 2).toFixed(1)),
    contentScoreOutOf10: contentScore,
    englishFluencyScoreOutOf10: fluencyScore,
    fillerAnalysis: {
      totalFillers,
      counts,
      wordCount: words,
      paceNote:
        words < 20
          ? 'Too brief — aim for 45–90 words for clear structure.'
          : 'Good length and steady interview pacing.',
    },
    grammarCorrections: [
      {
        original: text.slice(0, 60) + (text.length > 60 ? '...' : ''),
        improved: 'Start with a direct thesis sentence, then give 1 concrete example and verified outcome.',
        reason: 'Structured signposting improves clarity and confidence.',
      },
    ],
    modelAnswer: `I am ${profile?.fullName || firstName}, an MCA candidate focused on ${roleTitle} with hands-on SQL, Python, and Power BI experience. In my analytics project, I cleaned raw operational data, wrote optimized queries, and verified every KPI metric before presenting insights.`,
    coachSummary: `Content ${contentScore}/10 · Fluency ${fluencyScore}/10 · ${totalFillers} filler word(s) across ${words} words.`,
  };
}

export const VoiceCoachTab: React.FC<VoiceCoachTabProps> = ({
  profile,
  targetJob,
}) => {
  const firstName = getFirstName(profile?.fullName);
  const [mode, setMode] = useState<VoiceMode>('HR & Introduction');
  const [questionIndex, setQuestionIndex] = useState(0);
  const [question, setQuestion] = useState(
    `Hi ${firstName}, welcome to your mock interview. Please introduce yourself, your MCA/academic background, and why you're excited about ${targetJob?.title || 'your target role'}.`
  );
  const [tip, setTip] = useState(
    'Aim for 45–75 seconds: Present (Education & skills) -> Past (Key project) -> Future (Why this role).'
  );
  const [voiceOn, setVoiceOn] = useState(true);
  const [isListening, setIsListening] = useState(false);
  const [micSupported, setMicSupported] = useState(true);
  const [transcript, setTranscript] = useState('');
  const [evaluating, setEvaluating] = useState(false);
  const [result, setResult] = useState<VoiceCoachEvalResult | null>(null);
  const [micError, setMicError] = useState<string | null>(null);
  const recRef = useRef<SpeechRecInstance | null>(null);

  useEffect(() => {
    const hasSpeech =
      typeof window !== 'undefined' &&
      Boolean(
        (window as unknown as { SpeechRecognition?: unknown }).SpeechRecognition ||
          (window as unknown as { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition
      );
    setMicSupported(hasSpeech);
    return () => {
      try {
        recRef.current?.stop();
      } catch {
        // ignore
      }
      stopCoachSpeech();
    };
  }, []);

  const loadQuestion = async (nextMode: VoiceMode, nextIdx: number, speak = true) => {
    setMode(nextMode);
    setQuestionIndex(nextIdx);
    setResult(null);
    setTranscript('');
    setMicError(null);

    const dbJobId = targetJob && !targetJob.id.startsWith('job-') ? targetJob.id : undefined;
    const remote = await apiClient.fetchVoiceCoachQuestion(nextMode, dbJobId, nextIdx);
    if (remote) {
      setQuestion(remote.question);
      setTip(remote.tip);
      if (speak) {
        const prefix = nextIdx === 0 && !remote.question.toLowerCase().includes('welcome')
          ? `${remote.openingVoicePrompt} `
          : '';
        speakCoachText(`${prefix}${remote.question}`, voiceOn);
      }
      return;
    }

    const opening = buildOpeningVoiceGreeting(profile?.fullName, targetJob?.title);
    const localQ =
      nextMode === 'Technical (SQL / Python / Analytics / CS)'
        ? `${opening} Explain how you applied ${targetJob?.requiredSkills[0] || 'SQL'} in a real project and how you checked edge cases.`
        : nextMode === 'Daily English Fluency Practice'
          ? `Hi ${firstName}! Describe your daily preparation routine and one technical concept you mastered this week in 4–5 clear sentences.`
          : `${opening} Please introduce yourself and explain why you are a strong fit for ${targetJob?.title || 'this role'}.`;
    setQuestion(localQ);
    setTip('Speak clearly without filler words like "um", "actually", or "basically".');
    if (speak) speakCoachText(localQ, voiceOn);
  };

  const handleToggleListening = () => {
    setMicError(null);
    if (isListening) {
      try {
        recRef.current?.stop();
      } catch {
        // ignore
      }
      setIsListening(false);
      return;
    }

    const w = window as unknown as {
      SpeechRecognition?: new () => SpeechRecInstance;
      webkitSpeechRecognition?: new () => SpeechRecInstance;
    };
    const SpeechRec = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!SpeechRec) {
      setMicSupported(false);
      setMicError('Browser microphone SpeechRecognition is unavailable here — type your answer below instead.');
      return;
    }

    try {
      stopCoachSpeech();
      const rec = new SpeechRec();
      rec.continuous = true;
      rec.interimResults = true;
      rec.lang = 'en-IN';
      rec.onresult = (event) => {
        let combined = '';
        for (let i = 0; i < event.results.length; i += 1) {
          combined += `${event.results[i][0]?.transcript || ''} `;
        }
        setTranscript(combined.trim());
      };
      rec.onerror = (ev) => {
        setMicError(`Mic capture notice (${ev.error || 'unavailable'}). You can edit or type your answer below.`);
        setIsListening(false);
      };
      rec.onend = () => {
        setIsListening(false);
      };
      recRef.current = rec;
      rec.start();
      setIsListening(true);
    } catch {
      setMicError('Could not start microphone — please type your answer in the transcript box below.');
      setIsListening(false);
    }
  };

  const handleEvaluate = async () => {
    const clean = transcript.trim();
    if (!clean) return;
    if (isListening) {
      try {
        recRef.current?.stop();
      } catch {
        // ignore
      }
      setIsListening(false);
    }
    setEvaluating(true);
    const dbJobId = targetJob && !targetJob.id.startsWith('job-') ? targetJob.id : undefined;
    const remote = await apiClient.evaluateVoiceCoachAnswer({
      mode,
      question,
      transcript: clean,
      jobId: dbJobId,
    });
    setEvaluating(false);
    if (remote) {
      setResult(remote);
    } else {
      setResult(localFallbackEvaluate(mode, clean, profile, targetJob));
    }
  };

  return (
    <div className="space-y-4">
      {/* Header & Mode Selector */}
      <div className="rounded-xl border border-indigo-200 bg-gradient-to-r from-indigo-50/70 via-blue-50/40 to-white p-4 dark:border-indigo-900 dark:from-indigo-950/30 dark:via-blue-950/20 dark:to-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <Mic className="h-4 w-4 text-indigo-600" />
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                Voice Interview &amp; English Communication Coach
              </h2>
              <ProvenanceBadge tag="AI Practice" />
            </div>
            <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
              AI asks aloud → Speak (or type) your answer → Get Content + Fluency scores out of 10, grammar polish, filler check &amp; model audio.
            </p>
          </div>

          <button
            type="button"
            onClick={() => {
              const next = !voiceOn;
              setVoiceOn(next);
              if (!next) stopCoachSpeech();
            }}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold ${
              voiceOn
                ? 'border-indigo-200 bg-white text-indigo-700 dark:border-indigo-800 dark:bg-slate-900 dark:text-indigo-300'
                : 'border-slate-200 bg-slate-100 text-slate-500 dark:border-slate-700 dark:bg-slate-800'
            }`}
          >
            {voiceOn ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
            {voiceOn ? 'AI Voice: ON' : 'AI Voice: Muted'}
          </button>
        </div>

        <div className="mt-3 flex flex-wrap gap-2">
          {VOICE_MODES.map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => loadQuestion(m, 0, true)}
              className={`rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                mode === m
                  ? 'bg-indigo-600 text-white'
                  : 'border border-slate-200 bg-white text-slate-700 hover:border-indigo-300 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
              }`}
            >
              {m}
            </button>
          ))}
        </div>
      </div>

      {/* Question Prompt Card */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-card dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="rounded-full bg-blue-50 px-2.5 py-0.5 text-[11px] font-semibold text-brand-700 dark:bg-blue-950/60 dark:text-blue-300">
            {mode} · Question {questionIndex + 1}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => speakCoachText(question, true)}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <Volume2 className="h-3.5 w-3.5 text-brand-600" />
              Speak Question
            </button>
            <button
              type="button"
              onClick={() => loadQuestion(mode, questionIndex + 1, true)}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Next Question
            </button>
          </div>
        </div>

        <p className="mt-2.5 text-sm font-semibold text-slate-900 dark:text-white">
          {question}
        </p>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          <strong>Coach Tip:</strong> {tip}
        </p>

        {/* Mic + Live Transcript Area */}
        <div className="mt-4 space-y-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleToggleListening}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold text-white transition-colors ${
                isListening
                  ? 'bg-rose-600 hover:bg-rose-700'
                  : 'bg-emerald-600 hover:bg-emerald-700'
              }`}
            >
              {isListening ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
              {isListening ? 'Stop Speaking' : 'Start Speaking'}
            </button>
            {!micSupported && (
              <span className="text-[11px] text-amber-600">
                Mic capture unsupported in this browser — type your answer below.
              </span>
            )}
            {isListening && (
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-600">
                <span className="h-2 w-2 animate-ping rounded-full bg-rose-500" />
                Listening... speak clearly
              </span>
            )}
          </div>

          {micError && (
            <p className="rounded-lg bg-amber-50 px-3 py-1.5 text-[11px] text-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
              {micError}
            </p>
          )}

          <textarea
            rows={4}
            value={transcript}
            onChange={(e) => setTranscript(e.target.value)}
            placeholder="Your live voice transcript appears here (or type/edit your answer directly)..."
            className="w-full rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-800 focus:border-brand-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          />

          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] text-slate-500">
              Word count: {transcript.trim().split(/\s+/).filter(Boolean).length} words
            </span>
            <button
              type="button"
              disabled={evaluating || !transcript.trim()}
              onClick={handleEvaluate}
              className="inline-flex items-center gap-1.5 rounded-lg bg-brand-600 px-4 py-2 text-xs font-semibold text-white hover:bg-brand-700 disabled:opacity-50"
            >
              <Sparkles className="h-3.5 w-3.5" />
              {evaluating ? 'Evaluating Answer...' : 'Evaluate My Answer'}
            </button>
          </div>
        </div>
      </div>

      {/* Structured Evaluation Scorecard */}
      {result && (
        <div className="space-y-3 rounded-xl border border-emerald-200 bg-white p-5 shadow-card dark:border-emerald-900 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-5 w-5 text-emerald-600" />
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Communication &amp; Content Scorecard
              </h3>
            </div>
            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[10px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
              Engine: {result.provider === 'gemini' ? 'Gemini AI' : 'Offline Coach'}
            </span>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-lg border border-blue-200 bg-blue-50/60 p-3 text-center dark:border-blue-900 dark:bg-blue-950/30">
              <p className="text-[11px] font-medium text-slate-500">Overall Score</p>
              <p className="mt-0.5 text-xl font-bold text-brand-700 dark:text-blue-300">
                {result.overallScoreOutOf10} / 10
              </p>
            </div>
            <div className="rounded-lg border border-indigo-200 bg-indigo-50/60 p-3 text-center dark:border-indigo-900 dark:bg-indigo-950/30">
              <p className="text-[11px] font-medium text-slate-500">Technical / Content</p>
              <p className="mt-0.5 text-xl font-bold text-indigo-700 dark:text-indigo-300">
                {result.contentScoreOutOf10} / 10
              </p>
            </div>
            <div className="rounded-lg border border-emerald-200 bg-emerald-50/60 p-3 text-center dark:border-emerald-900 dark:bg-emerald-950/30">
              <p className="text-[11px] font-medium text-slate-500">English Fluency</p>
              <p className="mt-0.5 text-xl font-bold text-emerald-700 dark:text-emerald-300">
                {result.englishFluencyScoreOutOf10} / 10
              </p>
            </div>
          </div>

          <p className="text-xs text-slate-700 dark:text-slate-300">{result.coachSummary}</p>

          {/* Filler Word & Pace Check */}
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs dark:border-slate-700 dark:bg-slate-800/50">
            <p className="font-bold text-slate-900 dark:text-white">
              Filler Word &amp; Pace Check ({result.fillerAnalysis.totalFillers} filler(s) · {result.fillerAnalysis.wordCount} words)
            </p>
            <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-300">
              {result.fillerAnalysis.paceNote}
            </p>
            {Object.keys(result.fillerAnalysis.counts).length > 0 && (
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {Object.entries(result.fillerAnalysis.counts).map(([word, cnt]) => (
                  <span
                    key={word}
                    className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-800 dark:bg-amber-950/60 dark:text-amber-300"
                  >
                    &quot;{word}&quot; × {cnt}
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Grammar & Sentence Corrections */}
          <div className="space-y-2">
            <p className="text-xs font-bold text-slate-900 dark:text-white">
              Grammar &amp; Professional Phrasing Upgrades
            </p>
            {result.grammarCorrections.map((gc, idx) => (
              <div
                key={idx}
                className="rounded-lg border border-slate-200 bg-slate-50/70 p-2.5 text-xs dark:border-slate-700 dark:bg-slate-800/40"
              >
                <p className="text-[11px] text-rose-700 dark:text-rose-300">
                  <strong>What you said:</strong> {gc.original}
                </p>
                <p className="mt-0.5 text-[11px] text-emerald-700 dark:text-emerald-300">
                  <strong>Better professional English:</strong> {gc.improved}
                </p>
                <p className="mt-0.5 text-[10px] text-slate-500">{gc.reason}</p>
              </div>
            ))}
          </div>

          {/* Stronger Model Answer + Hear Model Answer TTS */}
          <div className="rounded-xl border border-indigo-200 bg-indigo-50/50 p-3.5 dark:border-indigo-900 dark:bg-indigo-950/20">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-bold text-indigo-900 dark:text-indigo-200">
                Stronger Model Answer
              </p>
              <button
                type="button"
                onClick={() => speakCoachText(result.modelAnswer, true)}
                className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1 text-[11px] font-semibold text-white hover:bg-indigo-700"
              >
                <Volume2 className="h-3.5 w-3.5" />
                Hear Model Answer
              </button>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-700 dark:text-slate-200">
              {result.modelAnswer}
            </p>
          </div>
        </div>
      )}
    </div>
  );
};
