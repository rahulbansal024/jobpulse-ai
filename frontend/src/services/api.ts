import {
  ApplicationRecord,
  CalendarEvent,
  JobRecord,
  QuizQuestion,
  ResourceItem,
  StudyTask,
  TopicMastery,
  UserProfile,
  NotificationItem,
} from '../types';

const API_BASE = import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000/api/v1';

class ApiClient {
  private token: string | null = localStorage.getItem('jobpulse_token');

  private headers(): HeadersInit {
    const h: Record<string, string> = { 'Content-Type': 'application/json' };
    if (this.token) {
      h['Authorization'] = `Bearer ${this.token}`;
    }
    return h;
  }

  async ensureDemoAuth(): Promise<boolean> {
    if (this.token) return true;
    try {
      const res = await fetch(`${API_BASE}/auth/demo-login`, { method: 'POST' });
      if (!res.ok) return false;
      const data = await res.json();
      this.token = data.access_token;
      if (this.token) localStorage.setItem('jobpulse_token', this.token);
      return true;
    } catch {
      return false;
    }
  }

  async checkHealth(): Promise<boolean> {
    try {
      const root = API_BASE.replace(/\/api\/v1$/, '');
      const res = await fetch(`${root}/health`);
      return res.ok;
    } catch {
      return false;
    }
  }

  async fetchProfile(): Promise<UserProfile | null> {
    if (!(await this.ensureDemoAuth())) return null;
    const res = await fetch(`${API_BASE}/profile`, { headers: this.headers() });
    if (!res.ok) return null;
    return res.json();
  }

  async updateProfile(profile: UserProfile): Promise<UserProfile | null> {
    if (!(await this.ensureDemoAuth())) return null;
    const res = await fetch(`${API_BASE}/profile`, {
      method: 'PUT',
      headers: this.headers(),
      body: JSON.stringify(profile),
    });
    if (!res.ok) return null;
    return res.json();
  }

  async saveGitHubUrl(githubUrl: string): Promise<{ githubUrl: string } | null> {
    if (!(await this.ensureDemoAuth())) return null;
    try {
      const res = await fetch(`${API_BASE}/profile/github`, {
        method: 'PATCH',
        headers: this.headers(),
        body: JSON.stringify({ githubUrl }),
      });
      if (!res.ok) return null;
      return res.json();
    } catch {
      return null;
    }
  }

  async fetchJobs(maxDaysOld?: number): Promise<JobRecord[] | null> {
    try {
      const qs = maxDaysOld ? `?max_days_old=${maxDaysOld}` : '';
      const res = await fetch(`${API_BASE}/jobs${qs}`);
      if (!res.ok) return null;
      return res.json();
    } catch {
      return null;
    }
  }

  async fetchApplications(): Promise<ApplicationRecord[] | null> {
    if (!(await this.ensureDemoAuth())) return null;
    const res = await fetch(`${API_BASE}/applications`, { headers: this.headers() });
    if (!res.ok) return null;
    return res.json();
  }

  async createApplication(app: Omit<ApplicationRecord, 'id'>): Promise<ApplicationRecord | null> {
    if (!(await this.ensureDemoAuth())) return null;
    const res = await fetch(`${API_BASE}/applications`, {
      method: 'POST',
      headers: this.headers(),
      body: JSON.stringify(app),
    });
    if (!res.ok) return null;
    return res.json();
  }

  async updateApplicationStatus(id: string, status: string): Promise<boolean> {
    if (!(await this.ensureDemoAuth())) return false;
    const res = await fetch(`${API_BASE}/applications/${id}`, {
      method: 'PATCH',
      headers: this.headers(),
      body: JSON.stringify({ status }),
    });
    return res.ok;
  }

  async fetchCalendarEvents(): Promise<CalendarEvent[] | null> {
    if (!(await this.ensureDemoAuth())) return null;
    const res = await fetch(`${API_BASE}/calendar/events`, { headers: this.headers() });
    if (!res.ok) return null;
    return res.json();
  }

  async createCalendarEvent(ev: Omit<CalendarEvent, 'id'>): Promise<CalendarEvent | null> {
    if (!(await this.ensureDemoAuth())) return null;
    const res = await fetch(`${API_BASE}/calendar/events`, {
      method: 'POST',
      headers: this.headers(),
      body: JSON.stringify(ev),
    });
    if (!res.ok) return null;
    return res.json();
  }

  async runDiscovery(query: string, maxDaysOld?: number): Promise<{
    total_inserted: number;
    total_merged: number;
    sources: { source: string; status: string; fetched: number; inserted: number; merged: number; message: string }[];
  } | null> {
    if (!(await this.ensureDemoAuth())) return null;
    const res = await fetch(`${API_BASE}/discovery/run`, {
      method: 'POST',
      headers: this.headers(),
      body: JSON.stringify({
        query,
        limit_per_source: 8,
        ...(maxDaysOld ? { max_days_old: maxDaysOld } : {}),
      }),
    });
    if (!res.ok) return null;
    return res.json();
  }

  async ingestOfficialUrl(url: string): Promise<JobRecord | { error: string }> {
    if (!(await this.ensureDemoAuth())) {
      return { error: 'Backend API unavailable. Start FastAPI on port 8000.' };
    }
    const res = await fetch(`${API_BASE}/jobs/ingest-url`, {
      method: 'POST',
      headers: this.headers(),
      body: JSON.stringify({ url }),
    });
    const data = await res.json();
    if (!res.ok) {
      return { error: data.detail || 'Failed to import URL.' };
    }
    return data as JobRecord;
  }

  async semanticAnalyzeJob(jobId: string): Promise<{
    provider: string;
    model: string;
    provenance: string;
    summary: string;
    mandatory_skills?: string[];
    preferred_skills?: string[];
    soft_skills?: string[];
  } | null> {
    if (!(await this.ensureDemoAuth())) return null;
    try {
      const res = await fetch(`${API_BASE}/jobs/${jobId}/semantic-analyze`, {
        method: 'POST',
        headers: this.headers(),
      });
      if (!res.ok) return null;
      return res.json();
    } catch {
      return null;
    }
  }

  async analyzeGovPdf(payload: { file?: File; pdfUrl?: string }): Promise<
    | {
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
    | { error: string }
  > {
    if (!(await this.ensureDemoAuth())) {
      return { error: 'Backend API unavailable. Start FastAPI on port 8000.' };
    }
    const form = new FormData();
    if (payload.file) form.append('file', payload.file);
    if (payload.pdfUrl) form.append('pdf_url', payload.pdfUrl);

    const headers: Record<string, string> = {};
    if (this.token) headers['Authorization'] = `Bearer ${this.token}`;

    const res = await fetch(`${API_BASE}/gov-notifications/analyze-pdf`, {
      method: 'POST',
      headers,
      body: form,
    });
    const data = await res.json();
    if (!res.ok) return { error: data.detail || 'Failed to analyze PDF.' };
    return data;
  }

  async askGovDocument(
    docId: string,
    question: string
  ): Promise<{ answer: string; citations: string[] } | null> {
    if (!(await this.ensureDemoAuth())) return null;
    const res = await fetch(`${API_BASE}/gov-notifications/documents/${docId}/ask`, {
      method: 'POST',
      headers: this.headers(),
      body: JSON.stringify({ question }),
    });
    if (!res.ok) return null;
    return res.json();
  }

  async fetchResources(): Promise<ResourceItem[] | null> {
    try {
      const res = await fetch(`${API_BASE}/resources`);
      if (!res.ok) return null;
      return res.json();
    } catch {
      return null;
    }
  }

  async fetchStudyTasks(): Promise<StudyTask[] | null> {
    if (!(await this.ensureDemoAuth())) return null;
    const res = await fetch(`${API_BASE}/study-tasks`, { headers: this.headers() });
    if (!res.ok) return null;
    return res.json();
  }

  async createStudyTask(task: Omit<StudyTask, 'id' | 'completed'>): Promise<StudyTask | null> {
    if (!(await this.ensureDemoAuth())) return null;
    const res = await fetch(`${API_BASE}/study-tasks`, {
      method: 'POST',
      headers: this.headers(),
      body: JSON.stringify(task),
    });
    if (!res.ok) return null;
    return res.json();
  }

  async toggleStudyTask(id: string, completed: boolean): Promise<boolean> {
    if (!(await this.ensureDemoAuth())) return false;
    const res = await fetch(`${API_BASE}/study-tasks/${id}`, {
      method: 'PATCH',
      headers: this.headers(),
      body: JSON.stringify({ completed }),
    });
    return res.ok;
  }

  async generateStudyPlan(jobId: string, dailyHours?: number): Promise<{ planId: string; tasksCreated: number } | null> {
    if (!(await this.ensureDemoAuth())) return null;
    const res = await fetch(`${API_BASE}/study-plans/generate`, {
      method: 'POST',
      headers: this.headers(),
      body: JSON.stringify({ jobId, dailyHours }),
    });
    if (!res.ok) return null;
    return res.json();
  }

  async fetchQuizQuestions(): Promise<QuizQuestion[] | null> {
    try {
      const res = await fetch(`${API_BASE}/quizzes/questions`);
      if (!res.ok) return null;
      return res.json();
    } catch {
      return null;
    }
  }

  async fetchJobPrep(jobId: string): Promise<{
    jobId: string;
    title: string;
    educationTier?: string;
    prepType: string;
    syllabusSections: Array<{
      moduleId?: string;
      subject: string;
      weightage?: string;
      topics: string[];
      provenance: string;
      resourceLinks?: Array<{ title: string; provider: string; type: string; url: string }>;
    }>;
    recommendedResources: ResourceItem[];
  } | null> {
    try {
      const res = await fetch(`${API_BASE}/prep/${jobId}`);
      if (!res.ok) return null;
      return res.json();
    } catch {
      return null;
    }
  }

  async fetchPrepChecklist(jobId: string): Promise<string[] | null> {
    if (!(await this.ensureDemoAuth())) return null;
    try {
      const res = await fetch(`${API_BASE}/prep/${jobId}/checklist`, { headers: this.headers() });
      if (!res.ok) return null;
      const data = await res.json();
      return data.completedItems ?? [];
    } catch {
      return null;
    }
  }

  async savePrepChecklist(jobId: string, completedItems: string[]): Promise<boolean> {
    if (!(await this.ensureDemoAuth())) return false;
    try {
      const res = await fetch(`${API_BASE}/prep/${jobId}/checklist`, {
        method: 'PUT',
        headers: this.headers(),
        body: JSON.stringify({ completedItems }),
      });
      return res.ok;
    } catch {
      return false;
    }
  }

  async generatePrepMcqs(
    jobId: string,
    count = 5,
    topicFocus?: string
  ): Promise<{
    jobId: string;
    title: string;
    educationTier: string;
    provider: string;
    provenance: string;
    questions: QuizQuestion[];
  } | null> {
    if (!(await this.ensureDemoAuth())) return null;
    try {
      const res = await fetch(`${API_BASE}/prep/generate-mcqs`, {
        method: 'POST',
        headers: this.headers(),
        body: JSON.stringify({ jobId, count, topicFocus }),
      });
      if (!res.ok) return null;
      return res.json();
    } catch {
      return null;
    }
  }

  async fetchPyqAnalysis(jobId: string): Promise<{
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
  } | null> {
    try {
      const res = await fetch(`${API_BASE}/prep/${jobId}/pyq-analysis`);
      if (!res.ok) return null;
      return res.json();
    } catch {
      return null;
    }
  }

  async generate7DaySmartPlan(jobId: string): Promise<{
    planId: string;
    title: string;
    tasksCreated: number;
    days: Array<{ id: string; day: number; title: string; scheduledDate: string; durationMins: number }>;
  } | null> {
    if (!(await this.ensureDemoAuth())) return null;
    try {
      const res = await fetch(`${API_BASE}/prep/${jobId}/smart-revision-plan`, {
        method: 'POST',
        headers: this.headers(),
      });
      if (!res.ok) return null;
      return res.json();
    } catch {
      return null;
    }
  }

  async sendPrepAssistantChat(payload: {
    jobId?: string;
    language: 'Simple English' | 'Hinglish';
    message: string;
    history?: Array<{ role: string; text: string }>;
  }): Promise<{
    jobId?: string | null;
    targetTitle: string;
    language: string;
    provider: string;
    reply: string;
    syllabusContextUsed: string;
  } | null> {
    if (!(await this.ensureDemoAuth())) return null;
    try {
      const res = await fetch(`${API_BASE}/prep/assistant-chat`, {
        method: 'POST',
        headers: this.headers(),
        body: JSON.stringify(payload),
      });
      if (!res.ok) return null;
      return res.json();
    } catch {
      return null;
    }
  }

  async fetchVoiceCoachQuestion(
    mode: string,
    jobId?: string,
    questionIndex = 0
  ): Promise<{
    mode: string;
    questionIndex: number;
    question: string;
    openingVoicePrompt: string;
    tip: string;
  } | null> {
    if (!(await this.ensureDemoAuth())) return null;
    try {
      const res = await fetch(`${API_BASE}/interviews/voice-coach/question`, {
        method: 'POST',
        headers: this.headers(),
        body: JSON.stringify({ mode, jobId, questionIndex }),
      });
      if (!res.ok) return null;
      return res.json();
    } catch {
      return null;
    }
  }

  async evaluateVoiceCoachAnswer(payload: {
    mode: string;
    question: string;
    transcript: string;
    jobId?: string;
  }): Promise<{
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
  } | null> {
    if (!(await this.ensureDemoAuth())) return null;
    try {
      const res = await fetch(`${API_BASE}/interviews/voice-coach/evaluate`, {
        method: 'POST',
        headers: this.headers(),
        body: JSON.stringify(payload),
      });
      if (!res.ok) return null;
      return res.json();
    } catch {
      return null;
    }
  }

  async submitQuiz(
    answers: Record<string, number>,
    title = 'Practice Set',
    responseTimes?: Record<string, number>
  ): Promise<{
    attemptId: string;
    totalQuestions: number;
    correctCount: number;
    accuracyPct: number;
    weakTopics: string[];
    suggestedRevisionTasks?: Array<{
      id: string;
      title: string;
      subject: string;
      scheduledDate: string;
      durationMins: number;
      reason: string;
    }>;
  } | null> {
    if (!(await this.ensureDemoAuth())) return null;
    try {
      const res = await fetch(`${API_BASE}/quizzes/submit`, {
        method: 'POST',
        headers: this.headers(),
        body: JSON.stringify({ title, answers, responseTimes }),
      });
      if (!res.ok) return null;
      return res.json();
    } catch {
      return null;
    }
  }

  async fetchTopicMastery(): Promise<TopicMastery[] | null> {
    if (!(await this.ensureDemoAuth())) return null;
    const res = await fetch(`${API_BASE}/progress/mastery`, { headers: this.headers() });
    if (!res.ok) return null;
    return res.json();
  }

  async sendMentorChat(
    mode: string,
    language: string,
    message: string,
    sessionId?: string
  ): Promise<{
    sessionId?: string;
    mode?: string;
    language?: string;
    reply: string;
    provider: string;
    contextUsed?: { weakTopics: string[]; targetJobs: string[]; skillsCount: number };
  } | null> {
    if (!(await this.ensureDemoAuth())) return null;
    try {
      const res = await fetch(`${API_BASE}/mentor/chat`, {
        method: 'POST',
        headers: this.headers(),
        body: JSON.stringify({ mode, language, message, sessionId }),
      });
      if (!res.ok) return null;
      return res.json();
    } catch {
      return null;
    }
  }

  async fetchMentorSessions(): Promise<Array<{
    id: string;
    mode: string;
    title: string;
    messageCount: number;
    updatedAt: string;
  }> | null> {
    if (!(await this.ensureDemoAuth())) return null;
    try {
      const res = await fetch(`${API_BASE}/mentor/sessions`, { headers: this.headers() });
      if (!res.ok) return null;
      const data = await res.json();
      return data.sessions ?? [];
    } catch {
      return null;
    }
  }

  async fetchMentorSession(sessionId: string): Promise<{
    id: string;
    mode: string;
    title: string;
    messages: Array<{ role: 'user' | 'assistant'; text: string; mode?: string; language?: string }>;
  } | null> {
    if (!(await this.ensureDemoAuth())) return null;
    try {
      const res = await fetch(`${API_BASE}/mentor/sessions/${sessionId}`, { headers: this.headers() });
      if (!res.ok) return null;
      return res.json();
    } catch {
      return null;
    }
  }

  async sendCopilotChat(query: string, contextJobId?: string): Promise<{
    cardTitle: string;
    text: string;
    bullets: string[];
    provenanceNote: string;
  } | null> {
    if (!(await this.ensureDemoAuth())) return null;
    try {
      const res = await fetch(`${API_BASE}/copilot/chat`, {
        method: 'POST',
        headers: this.headers(),
        body: JSON.stringify({ query, contextJobId }),
      });
      if (!res.ok) return null;
      return res.json();
    } catch {
      return null;
    }
  }

  async uploadResumeFile(file: File): Promise<{
    id: string;
    filename: string;
    format?: string;
    charCount?: number;
    wordCount?: number;
    parsedText: string;
  } | { error: string }> {
    if (!(await this.ensureDemoAuth())) {
      return { error: 'Backend API unavailable.' };
    }
    const form = new FormData();
    form.append('file', file);
    const headers: Record<string, string> = {};
    if (this.token) headers['Authorization'] = `Bearer ${this.token}`;
    const res = await fetch(`${API_BASE}/resumes/upload`, {
      method: 'POST',
      headers,
      body: form,
    });
    const data = await res.json();
    if (!res.ok) return { error: data.detail || 'Upload failed.' };
    return data;
  }

  async analyzeResumeBackend(payload: {
    resumeId?: string;
    resumeText?: string;
    jobId?: string;
    verifiedGithubBullets?: string[];
  }): Promise<{
    resumeId: string;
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
    suggestions: string[];
    tailoredDraftMd: string;
    integrityNote?: string;
  } | null> {
    if (!(await this.ensureDemoAuth())) return null;
    const res = await fetch(`${API_BASE}/resumes/analyze`, {
      method: 'POST',
      headers: this.headers(),
      body: JSON.stringify(payload),
    });
    if (!res.ok) return null;
    return res.json();
  }

  async extractGitHubMetrics(urls: string[]): Promise<{
    results: Array<{
      repoUrl: string;
      owner: string;
      repo: string;
      title?: string;
      purpose?: string;
      toolsDetected: string[];
      verifiedFacts: string[];
      filesScanned?: string[];
      suggestedBullet: string;
      relevanceScore?: number;
      relevanceReason?: string;
      rateLimited: boolean;
      rateLimitRemaining?: number | null;
      rateLimitResetAt?: string | null;
      warning?: string;
      error?: string;
    }>;
    combinedBullets: string[];
    tokenConfigured: boolean;
    rateLimitStatus: {
      rateLimited: boolean;
      cacheHit?: boolean;
      remaining?: number | null;
      resetAt?: string | null;
      limitTier: string;
    };
  } | null> {
    if (!(await this.ensureDemoAuth())) return null;
    try {
      const res = await fetch(`${API_BASE}/resume/github-extract`, {
        method: 'POST',
        headers: this.headers(),
        body: JSON.stringify({ urls }),
      });
      if (!res.ok) return null;
      return res.json();
    } catch {
      return null;
    }
  }

  async matchGitHubProfileToJd(payload: {
    githubUsername: string;
    jobId?: string;
    jdText?: string;
    topK?: number;
  }): Promise<{
    username: string;
    totalPublicScanned: number;
    nonForkCandidates: number;
    matchedCount: number;
    results: Array<{
      repoUrl: string;
      owner: string;
      repo: string;
      title?: string;
      purpose?: string;
      toolsDetected: string[];
      verifiedFacts: string[];
      suggestedBullet: string;
      relevanceScore?: number;
      relevanceReason?: string;
      rateLimited: boolean;
      rateLimitRemaining?: number | null;
      rateLimitResetAt?: string | null;
      warning?: string;
      error?: string;
    }>;
    combinedBullets: string[];
    tokenConfigured: boolean;
    rateLimitStatus: {
      rateLimited: boolean;
      cacheHit?: boolean;
      remaining?: number | null;
      resetAt?: string | null;
      limitTier: string;
    };
    warning?: string;
    error?: string;
  } | null> {
    if (!(await this.ensureDemoAuth())) return null;
    try {
      const res = await fetch(`${API_BASE}/resume/github-match-profile`, {
        method: 'POST',
        headers: this.headers(),
        body: JSON.stringify({
          github_username: payload.githubUsername,
          job_id: payload.jobId,
          jd_text: payload.jdText,
          top_k: payload.topK ?? 3,
        }),
      });
      if (!res.ok) return null;
      return res.json();
    } catch {
      return null;
    }
  }

  async downloadResumeDocx(resumeId: string): Promise<boolean> {
    if (!(await this.ensureDemoAuth())) return false;
    const res = await fetch(`${API_BASE}/resumes/${resumeId}/export?format=docx`, {
      headers: this.headers(),
    });
    if (!res.ok) return false;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'JobPulse_ATS_Resume.docx';
    a.click();
    URL.revokeObjectURL(url);
    return true;
  }

  async generateInterviewPack(jobId: string): Promise<{
    questions: { category: string; question: string; guidance: string }[];
    provenance: string;
  } | null> {
    if (!(await this.ensureDemoAuth())) return null;
    const res = await fetch(`${API_BASE}/interviews/generate`, {
      method: 'POST',
      headers: this.headers(),
      body: JSON.stringify({ jobId }),
    });
    if (!res.ok) return null;
    return res.json();
  }

  async evaluateInterviewAnswer(question: string, answer: string): Promise<{
    clarityScore: number;
    strengths: string[];
    improvements: string[];
  } | null> {
    if (!(await this.ensureDemoAuth())) return null;
    const res = await fetch(`${API_BASE}/interviews/feedback`, {
      method: 'POST',
      headers: this.headers(),
      body: JSON.stringify({ question, answer }),
    });
    if (!res.ok) return null;
    return res.json();
  }

  async startMockInterview(jobId: string, roundType = 'Mixed'): Promise<{
    sessionId: string;
    roleTitle: string;
    company: string;
    roundType: string;
    turnNumber: number;
    totalTurns: number;
    isCompleted: boolean;
    interviewerMessage: string;
    category: string;
    turns: Array<{ turn: number; role: 'interviewer' | 'candidate'; category?: string; text: string }>;
    provenance: string;
  } | null> {
    if (!(await this.ensureDemoAuth())) return null;
    try {
      const res = await fetch(`${API_BASE}/interviews/mock/start`, {
        method: 'POST',
        headers: this.headers(),
        body: JSON.stringify({ jobId, roundType }),
      });
      if (!res.ok) return null;
      return res.json();
    } catch {
      return null;
    }
  }

  async submitMockInterviewTurn(
    sessionId: string,
    answer: string,
    finishEarly = false
  ): Promise<{
    sessionId: string;
    coachNote?: string;
    nextQuestion?: string | null;
    nextCategory?: string | null;
    turnNumber: number;
    totalTurns: number;
    isCompleted: boolean;
    turns: Array<{ turn: number; role: 'interviewer' | 'candidate'; category?: string; text: string }>;
    finalFeedback?: {
      overallScore: number;
      technicalAccuracyScore: number;
      communicationClarityScore: number;
      turnsCompleted: number;
      totalTurns: number;
      strengths: string[];
      weakAreas: string[];
      nextSteps: string[];
    } | null;
  } | null> {
    if (!(await this.ensureDemoAuth())) return null;
    try {
      const res = await fetch(`${API_BASE}/interviews/mock/turn`, {
        method: 'POST',
        headers: this.headers(),
        body: JSON.stringify({ sessionId, answer, finishEarly }),
      });
      if (!res.ok) return null;
      return res.json();
    } catch {
      return null;
    }
  }

  async draftCoverLetter(jobId: string): Promise<{ coverLetter: string; reviewReminder: string } | null> {
    if (!(await this.ensureDemoAuth())) return null;
    const res = await fetch(`${API_BASE}/applications/cover-letter`, {
      method: 'POST',
      headers: this.headers(),
      body: JSON.stringify({ jobId }),
    });
    if (!res.ok) return null;
    return res.json();
  }

  async fetchNotifications(): Promise<NotificationItem[] | null> {
    if (!(await this.ensureDemoAuth())) return null;
    const res = await fetch(`${API_BASE}/notifications`, { headers: this.headers() });
    if (!res.ok) return null;
    const data = await res.json();
    return data.map((n: { id: string; category: NotificationItem['category']; title: string; message: string; targetPage: NotificationItem['targetPage']; isRead: boolean; createdAt: string }) => ({
      id: n.id,
      category: n.category,
      title: n.title,
      message: n.message,
      targetPage: n.targetPage,
      isRead: n.isRead,
      timestamp: n.createdAt.slice(0, 10),
    }));
  }

  async markNotificationRead(id: string): Promise<boolean> {
    if (!(await this.ensureDemoAuth())) return false;
    const res = await fetch(`${API_BASE}/notifications/${id}/read`, {
      method: 'PATCH',
      headers: this.headers(),
    });
    return res.ok;
  }

  async previewDigest(frequency: 'daily' | 'weekly' = 'daily'): Promise<{
    summary: string;
    newAlertsGenerated: number;
    emailStatus: string;
  } | null> {
    if (!(await this.ensureDemoAuth())) return null;
    const res = await fetch(`${API_BASE}/notifications/digest/preview?frequency=${frequency}`, {
      method: 'POST',
      headers: this.headers(),
    });
    if (!res.ok) return null;
    return res.json();
  }

  async sendTestEmail(recipientEmail?: string): Promise<{
    sent: boolean;
    smtpConfigured: boolean;
    status: string;
    recipient: string;
    message: string;
  } | null> {
    if (!(await this.ensureDemoAuth())) return null;
    try {
      const res = await fetch(`${API_BASE}/notifications/test-email`, {
        method: 'POST',
        headers: this.headers(),
        body: JSON.stringify({ recipientEmail: recipientEmail?.trim() || undefined }),
      });
      if (!res.ok) return null;
      return res.json();
    } catch {
      return null;
    }
  }

  async fetchAutomationStatus(): Promise<{
    running: boolean;
    quotaProtected: boolean;
    quotaProtectedSources: string[];
    smtpConfigured: boolean;
    smtpHost: string;
    emailToHint: string;
  } | null> {
    try {
      const res = await fetch(`${API_BASE}/automation/status`);
      if (!res.ok) return null;
      return res.json();
    } catch {
      return null;
    }
  }

  async createSavedSearch(name: string, filters: Record<string, unknown>): Promise<boolean> {
    if (!(await this.ensureDemoAuth())) return false;
    const res = await fetch(`${API_BASE}/saved-searches`, {
      method: 'POST',
      headers: this.headers(),
      body: JSON.stringify({ name, filters, alertFrequency: 'daily' }),
    });
    return res.ok;
  }
}

export const apiClient = new ApiClient();
