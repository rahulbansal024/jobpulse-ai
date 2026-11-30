import { useEffect, useState } from 'react';
import { Bell, CheckCheck, Mail, Menu, Sparkles, X } from 'lucide-react';
import { apiClient } from './services/api';
import { getTimeAwareGreeting } from './utils/voiceCoach';
import { DEFAULT_USER_PROFILE } from './data/defaultProfile';
import { SAMPLE_JOBS } from './data/sampleJobs';
import {
  INITIAL_APPLICATIONS,
  INITIAL_CALENDAR_EVENTS,
  INITIAL_NOTIFICATIONS,
  INITIAL_STUDY_TASKS,
  INITIAL_TOPIC_MASTERY,
  PRACTICE_QUESTIONS,
  VERIFIED_RESOURCES,
} from './data/samplePrep';
import {
  ApplicationRecord,
  ApplicationStatus,
  CalendarEvent,
  JobRecord,
  NavPage,
  NotificationItem,
  QuizQuestion,
  ResourceItem,
  StudyTask,
  TopicMastery,
  UserProfile,
} from './types';
import { Sidebar } from './components/layout/Sidebar';
import { CopilotPanel } from './components/layout/CopilotPanel';
import { DashboardPage } from './pages/DashboardPage';
import { JobsPage } from './pages/JobsPage';
import { JobDetailPage } from './pages/JobDetailPage';
import { GovJobsPage } from './pages/GovJobsPage';
import { PrepCenterPage } from './pages/PrepCenterPage';
import { StudyMentorPage } from './pages/StudyMentorPage';
import { ApplicationsPage } from './pages/ApplicationsPage';
import { CalendarPage } from './pages/CalendarPage';
import { AnalyticsPage } from './pages/AnalyticsPage';
import { ProfilePage } from './pages/ProfilePage';

export function App() {
  const [activePage, setActivePage] = useState<NavPage>('jobs');
  const [isDark, setIsDark] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [mobileCopilotOpen, setMobileCopilotOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [testEmailStatus, setTestEmailStatus] = useState<string | null>(null);
  const [sendingTestEmail, setSendingTestEmail] = useState(false);

  const [profile, setProfile] = useState<UserProfile>(DEFAULT_USER_PROFILE);
  const [jobs, setJobs] = useState<JobRecord[]>(SAMPLE_JOBS);
  const [selectedJob, setSelectedJob] = useState<JobRecord | null>(SAMPLE_JOBS[0]);
  const [savedJobIds, setSavedJobIds] = useState<string[]>(['job-da-1', 'job-gov-ibps-so']);
  const [applications, setApplications] = useState<ApplicationRecord[]>(INITIAL_APPLICATIONS);
  const [studyTasks, setStudyTasks] = useState<StudyTask[]>(INITIAL_STUDY_TASKS);
  const [resources, setResources] = useState<ResourceItem[]>(VERIFIED_RESOURCES);
  const [quizQuestions, setQuizQuestions] = useState<QuizQuestion[]>(PRACTICE_QUESTIONS);
  const [topicMastery, setTopicMastery] = useState<TopicMastery[]>(INITIAL_TOPIC_MASTERY);
  const [calendarEvents, setCalendarEvents] = useState<CalendarEvent[]>(INITIAL_CALENDAR_EVENTS);
  const [notifications, setNotifications] = useState<NotificationItem[]>(INITIAL_NOTIFICATIONS);
  const [apiConnected, setApiConnected] = useState(false);
  const [copilotTrigger, setCopilotTrigger] = useState<{ job: JobRecord; ts: number } | null>(null);
  const [prepTargetJobId, setPrepTargetJobId] = useState<string | null>(null);
  const [prepInitialTab, setPrepInitialTab] = useState<
    'syllabus' | 'pyq' | 'assistant' | 'voice' | 'mock' | 'interview' | 'planner' | 'resources'
  >('syllabus');

  useEffect(() => {
    let active = true;
    async function syncFromBackend() {
      const ok = await apiClient.checkHealth();
      if (!ok || !active) return;
      setApiConnected(true);
      const [
        remoteProfile,
        remoteApps,
        remoteEvents,
        remoteJobs,
        remoteTasks,
        remoteResources,
        remoteQuiz,
        remoteMastery,
        remoteNotifs,
      ] = await Promise.all([
        apiClient.fetchProfile(),
        apiClient.fetchApplications(),
        apiClient.fetchCalendarEvents(),
        apiClient.fetchJobs(),
        apiClient.fetchStudyTasks(),
        apiClient.fetchResources(),
        apiClient.fetchQuizQuestions(),
        apiClient.fetchTopicMastery(),
        apiClient.fetchNotifications(),
      ]);
      if (!active) return;
      if (remoteProfile) setProfile(remoteProfile);
      if (remoteApps && remoteApps.length > 0) setApplications(remoteApps);
      if (remoteEvents && remoteEvents.length > 0) setCalendarEvents(remoteEvents);
      if (remoteTasks && remoteTasks.length > 0) setStudyTasks(remoteTasks);
      if (remoteResources && remoteResources.length > 0) setResources(remoteResources);
      if (remoteQuiz && remoteQuiz.length > 0) setQuizQuestions(remoteQuiz);
      if (remoteMastery && remoteMastery.length > 0) setTopicMastery(remoteMastery);
      if (remoteNotifs && remoteNotifs.length > 0) setNotifications(remoteNotifs);
      if (remoteJobs && remoteJobs.length > 0) {
        const seenTitles = new Set(remoteJobs.map((j) => j.title.toLowerCase()));
        const merged = [...remoteJobs, ...SAMPLE_JOBS.filter((s) => !seenTitles.has(s.title.toLowerCase()))];
        setJobs(merged);
        setSelectedJob((prev) => (prev && prev.id.startsWith('job-') ? remoteJobs[0] : prev));
      }
    }
    syncFromBackend();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    if (isDark) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [isDark]);

  const toggleSaveJob = (jobId: string) => {
    setSavedJobIds((prev) =>
      prev.includes(jobId) ? prev.filter((id) => id !== jobId) : [...prev, jobId]
    );
  };

  const openJobDetail = (job: JobRecord) => {
    setSelectedJob(job);
    setActivePage('job-detail');
  };

  const openJobInPrep = (
    job: JobRecord,
    tab: 'syllabus' | 'pyq' | 'assistant' | 'voice' | 'mock' | 'interview' | 'planner' | 'resources' = 'syllabus'
  ) => {
    setSelectedJob(job);
    setPrepTargetJobId(job.id);
    setPrepInitialTab(tab);
    setActivePage('prep');
  };

  const addJobToTracker = async (job: JobRecord) => {
    if (applications.some((a) => a.jobId === job.id)) return;
    const draft: Omit<ApplicationRecord, 'id'> = {
      jobId: job.id,
      jobTitle: job.title,
      company: job.company,
      status: 'To Apply',
      deadlineDate: job.deadlineDate,
      resumeUsed: 'Profile Draft',
      notes: `Added from ${job.source}`,
    };
    const created = apiConnected ? await apiClient.createApplication(draft) : null;
    setApplications((prev) => [
      created ?? { id: `app-${Date.now()}`, ...draft },
      ...prev,
    ]);
  };

  const refreshJobs = async () => {
    const remoteJobs = await apiClient.fetchJobs();
    if (remoteJobs && remoteJobs.length > 0) {
      const seenTitles = new Set(remoteJobs.map((j) => j.title.toLowerCase()));
      setJobs([...remoteJobs, ...SAMPLE_JOBS.filter((s) => !seenTitles.has(s.title.toLowerCase()))]);
    }
  };

  const unreadCount = notifications.filter((n) => !n.isRead).length;

  return (
    <div className="flex h-screen w-full overflow-hidden bg-slate-100/70 p-0 lg:p-3 dark:bg-slate-950">
      {/* Rounded SaaS Frame matching the saved screenshot */}
      <div className="relative flex h-full w-full overflow-hidden bg-white shadow-soft lg:rounded-2xl lg:border lg:border-slate-200 dark:bg-slate-900 dark:lg:border-slate-800">
        {/* Left Navigation Sidebar */}
        <Sidebar
          activePage={activePage}
          onNavigate={(p) => setActivePage(p)}
          profile={profile}
          unreadNotifications={unreadCount}
          onToggleNotifications={() => setNotifOpen((v) => !v)}
          isDark={isDark}
          onToggleTheme={() => setIsDark((d) => !d)}
          apiConnected={apiConnected}
          mobileOpen={mobileNavOpen}
          onCloseMobile={() => setMobileNavOpen(false)}
        />

        {/* Center Main Workspace */}
        <div className="flex min-w-0 flex-1 flex-col bg-white dark:bg-slate-950/60">
          {/* Mobile/Tablet Compact Top Bar */}
          <header className="flex items-center justify-between border-b border-slate-200 px-4 py-2.5 xl:hidden dark:border-slate-800">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setMobileNavOpen(true)}
                className="rounded-lg border border-slate-200 p-1.5 text-slate-600 lg:hidden dark:border-slate-700 dark:text-slate-300"
                aria-label="Open menu"
              >
                <Menu className="h-4 w-4" />
              </button>
              <span className="text-sm font-bold text-slate-900 dark:text-white">
                Rahul&apos;s JobPulse AI
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setNotifOpen((v) => !v)}
                className="relative rounded-lg border border-slate-200 p-1.5 text-slate-600 dark:border-slate-700 dark:text-slate-300"
                aria-label="Notifications"
              >
                <Bell className="h-4 w-4" />
                {unreadCount > 0 && (
                  <span className="absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full bg-brand-600" />
                )}
              </button>
              <button
                type="button"
                onClick={() => setMobileCopilotOpen(true)}
                className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 px-2.5 py-1.5 text-xs font-semibold text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300"
              >
                <Sparkles className="h-3.5 w-3.5" />
                Pulse AI
              </button>
            </div>
          </header>

          {/* Main Scrollable Page Area */}
          <main className="flex-1 overflow-y-auto px-4 py-5 sm:px-6">
            {activePage !== 'dashboard' && (
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-gradient-to-r from-blue-50/70 via-indigo-50/40 to-white px-3.5 py-2 text-xs dark:border-slate-800 dark:from-blue-950/30 dark:via-indigo-950/20 dark:to-slate-900">
                <span className="font-semibold text-slate-800 dark:text-slate-100">
                  {getTimeAwareGreeting(profile.fullName).headline}
                </span>
                <span className="text-[11px] font-medium text-brand-600 dark:text-blue-400">
                  Rahul&apos;s JobPulse AI
                </span>
              </div>
            )}
            {activePage === 'dashboard' && (
              <DashboardPage
                jobs={jobs}
                profile={profile}
                applications={applications}
                studyTasks={studyTasks}
                topicMastery={topicMastery}
                calendarEvents={calendarEvents}
                savedJobIds={savedJobIds}
                selectedJob={selectedJob}
                onToggleSave={toggleSaveJob}
                onSelectJob={setSelectedJob}
                onOpenJobDetail={openJobDetail}
                onPrepareForRole={(j) => openJobInPrep(j, 'syllabus')}
                onAskCopilot={(j) => {
                  setSelectedJob(j);
                  setCopilotTrigger({ job: j, ts: Date.now() });
                  setMobileCopilotOpen(true);
                }}
                onNavigate={setActivePage}
              />
            )}

            {activePage === 'jobs' && (
              <JobsPage
                jobs={jobs}
                profile={profile}
                savedJobIds={savedJobIds}
                selectedJob={selectedJob}
                apiConnected={apiConnected}
                onJobsUpdated={refreshJobs}
                onToggleSave={toggleSaveJob}
                onSelectJob={setSelectedJob}
                onOpenJobDetail={openJobDetail}
                onPrepareForRole={(j) => openJobInPrep(j, 'syllabus')}
                onAskCopilot={(j) => {
                  setSelectedJob(j);
                  setCopilotTrigger({ job: j, ts: Date.now() });
                  setMobileCopilotOpen(true);
                }}
              />
            )}

            {activePage === 'job-detail' && selectedJob && (
              <JobDetailPage
                job={selectedJob}
                allJobs={jobs}
                profile={profile}
                isSaved={savedJobIds.includes(selectedJob.id)}
                onToggleSave={toggleSaveJob}
                onBack={() => setActivePage('jobs')}
                onAddToTracker={addJobToTracker}
                onSelectSimilar={(j) => setSelectedJob(j)}
                onPrepareForJob={(j) => openJobInPrep(j, 'syllabus')}
                onNavigate={setActivePage}
              />
            )}

            {activePage === 'gov' && (
              <GovJobsPage
                jobs={jobs}
                profile={profile}
                onOpenJobDetail={openJobDetail}
                onPrepareForExam={(j) => openJobInPrep(j, 'syllabus')}
              />
            )}

            {activePage === 'prep' && (
              <PrepCenterPage
                jobs={jobs}
                resources={resources}
                tasks={studyTasks}
                questions={quizQuestions}
                profile={profile}
                initialTargetId={prepTargetJobId}
                initialTab={prepInitialTab}
                onRefreshStudyTasks={async () => {
                  if (!apiConnected) return;
                  const refreshed = await apiClient.fetchStudyTasks();
                  if (refreshed) setStudyTasks(refreshed);
                }}
                onToggleTask={async (id) => {
                  const target = studyTasks.find((t) => t.id === id);
                  const nextState = target ? !target.completed : true;
                  setStudyTasks((prev) =>
                    prev.map((t) => (t.id === id ? { ...t, completed: nextState } : t))
                  );
                  if (apiConnected) await apiClient.toggleStudyTask(id, nextState);
                }}
                onAddTask={async (task) => {
                  const created = apiConnected ? await apiClient.createStudyTask(task) : null;
                  setStudyTasks((prev) => [created ?? task, ...prev]);
                }}
                onGeneratePlan={async (jobId) => {
                  if (!apiConnected) return false;
                  const res = await apiClient.generateStudyPlan(jobId, profile.dailyStudyHours);
                  if (!res) return false;
                  const refreshed = await apiClient.fetchStudyTasks();
                  if (refreshed) setStudyTasks(refreshed);
                  return true;
                }}
                onSubmitQuiz={async (answers, responseTimes) => {
                  if (!apiConnected) return null;
                  const result = await apiClient.submitQuiz(
                    answers,
                    'Prep Center Practice Set',
                    responseTimes
                  );
                  if (result) {
                    const [updatedMastery, updatedTasks] = await Promise.all([
                      apiClient.fetchTopicMastery(),
                      apiClient.fetchStudyTasks(),
                    ]);
                    if (updatedMastery) setTopicMastery(updatedMastery);
                    if (updatedTasks) setStudyTasks(updatedTasks);
                  }
                  return result;
                }}
              />
            )}

            {activePage === 'mentor' && (
              <StudyMentorPage topicMastery={topicMastery} profile={profile} targetJob={selectedJob} />
            )}

            {activePage === 'applications' && (
              <ApplicationsPage
                applications={applications}
                onUpdateStatus={async (id, status: ApplicationStatus) => {
                  setApplications((prev) =>
                    prev.map((a) => (a.id === id ? { ...a, status } : a))
                  );
                  if (apiConnected) {
                    await apiClient.updateApplicationStatus(id, status);
                  }
                }}
                onAddApplication={async (app) => {
                  const created = apiConnected
                    ? await apiClient.createApplication(app)
                    : null;
                  setApplications((prev) => [created ?? app, ...prev]);
                }}
              />
            )}

            {activePage === 'calendar' && (
              <CalendarPage
                events={calendarEvents}
                onAddEvent={async (ev) => {
                  const created = apiConnected
                    ? await apiClient.createCalendarEvent(ev)
                    : null;
                  setCalendarEvents((prev) => [created ?? ev, ...prev]);
                }}
              />
            )}

            {activePage === 'analytics' && (
              <AnalyticsPage jobs={jobs} profile={profile} />
            )}

            {activePage === 'profile' && (
              <ProfilePage
                profile={profile}
                onUpdateProfile={async (next) => {
                  setProfile(next);
                  if (apiConnected) {
                    const updated = await apiClient.updateProfile(next);
                    if (updated) setProfile(updated);
                  }
                }}
              />
            )}
          </main>
        </div>

        {/* Right AI Copilot Panel */}
        <CopilotPanel
          selectedJob={selectedJob}
          allJobs={jobs}
          profile={profile}
          copilotTrigger={copilotTrigger}
          onNavigate={setActivePage}
          onSelectJob={setSelectedJob}
          mobileOpen={mobileCopilotOpen}
          onCloseMobile={() => setMobileCopilotOpen(false)}
        />

        {/* Notifications Slide-Over Center */}
        {notifOpen && (
          <div className="absolute left-4 bottom-16 z-40 w-80 rounded-xl border border-slate-200 bg-white p-3.5 shadow-soft dark:border-slate-700 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2 dark:border-slate-800">
              <span className="text-xs font-bold text-slate-900 dark:text-white">
                Notification Center
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    if (!apiConnected) return;
                    await apiClient.previewDigest('daily');
                    const updated = await apiClient.fetchNotifications();
                    if (updated) setNotifications(updated);
                  }}
                  className="text-[11px] font-medium text-indigo-600 hover:underline"
                >
                  Sync Alerts
                </button>
                <button
                  type="button"
                  disabled={sendingTestEmail}
                  onClick={async () => {
                    if (!apiConnected) {
                      setTestEmailStatus('Connect FastAPI backend (port 8000) to test SMTP.');
                      return;
                    }
                    setSendingTestEmail(true);
                    const res = await apiClient.sendTestEmail();
                    setSendingTestEmail(false);
                    if (res) {
                      setTestEmailStatus(res.message);
                      const updated = await apiClient.fetchNotifications();
                      if (updated) setNotifications(updated);
                    } else {
                      setTestEmailStatus('Test email check failed.');
                    }
                  }}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-600 hover:underline disabled:opacity-50"
                >
                  <Mail className="h-3 w-3" />
                  {sendingTestEmail ? 'Testing...' : 'Send Test Email'}
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const unreadIds = notifications.filter((n) => !n.isRead).map((n) => n.id);
                    setNotifications((prev) =>
                      prev.map((n) => ({ ...n, isRead: true }))
                    );
                    if (apiConnected) {
                      await Promise.all(unreadIds.map((id) => apiClient.markNotificationRead(id)));
                    }
                  }}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-brand-600 hover:underline"
                >
                  <CheckCheck className="h-3 w-3" />
                  Mark all read
                </button>
                <button
                  type="button"
                  onClick={() => setNotifOpen(false)}
                  className="text-slate-400 hover:text-slate-600"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
            {testEmailStatus && (
              <div className="mt-2 rounded-lg bg-slate-50 px-2.5 py-1.5 text-[11px] text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                {testEmailStatus}
              </div>
            )}
            <div className="mt-2.5 max-h-64 space-y-2 overflow-y-auto">
              {notifications.map((n) => (
                <button
                  key={n.id}
                  type="button"
                  onClick={async () => {
                    setNotifications((prev) =>
                      prev.map((item) =>
                        item.id === n.id ? { ...item, isRead: true } : item
                      )
                    );
                    if (apiConnected && !n.isRead) {
                      await apiClient.markNotificationRead(n.id);
                    }
                    setActivePage(n.targetPage);
                    setNotifOpen(false);
                  }}
                  className={`w-full rounded-lg border p-2.5 text-left transition-colors ${
                    n.isRead
                      ? 'border-slate-100 bg-white dark:border-slate-800 dark:bg-slate-900'
                      : 'border-blue-100 bg-blue-50/50 dark:border-blue-900/50 dark:bg-blue-950/20'
                  }`}
                >
                  <div className="flex items-center justify-between text-[10px] text-slate-400">
                    <span className="font-semibold text-brand-600">{n.category}</span>
                    <span>{n.timestamp}</span>
                  </div>
                  <p className="mt-0.5 text-xs font-semibold text-slate-800 dark:text-slate-100">
                    {n.title}
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-500">{n.message}</p>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default App;
