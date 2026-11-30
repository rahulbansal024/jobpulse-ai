import React from 'react';
import {
  BarChart3,
  Bell,
  BookOpen,
  Bot,
  Briefcase,
  CalendarDays,
  Kanban,
  Landmark,
  LayoutDashboard,
  Moon,
  Sun,
  UserCircle2,
  X,
} from 'lucide-react';
import { NavPage, UserProfile } from '../../types';

interface SidebarProps {
  activePage: NavPage;
  onNavigate: (page: NavPage) => void;
  profile: UserProfile;
  unreadNotifications: number;
  onToggleNotifications: () => void;
  isDark: boolean;
  onToggleTheme: () => void;
  apiConnected: boolean;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const NAV_ITEMS: { id: NavPage; label: string; icon: React.FC<{ className?: string }> }[] = [
  { id: 'jobs', label: 'Private Job Search', icon: Briefcase },
  { id: 'gov', label: 'Gov Jobs & Exams', icon: Landmark },
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'prep', label: 'Prep Center', icon: BookOpen },
  { id: 'mentor', label: 'Study Mentor', icon: Bot },
  { id: 'applications', label: 'Applications', icon: Kanban },
  { id: 'calendar', label: 'Calendar', icon: CalendarDays },
  { id: 'analytics', label: 'Analytics', icon: BarChart3 },
  { id: 'profile', label: 'Profile', icon: UserCircle2 },
];

export const Sidebar: React.FC<SidebarProps> = ({
  activePage,
  onNavigate,
  profile,
  unreadNotifications,
  onToggleNotifications,
  isDark,
  onToggleTheme,
  apiConnected,
  mobileOpen,
  onCloseMobile,
}) => {
  const primaryEdu = profile.educations[0];
  const initials = profile.fullName
    .split(' ')
    .map((n) => n[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const content = (
    <aside className="flex h-full w-[236px] flex-col justify-between border-r border-slate-200 bg-white px-3.5 py-4 dark:border-slate-800 dark:bg-slate-900">
      <div>
        {/* Brand Header matching hire.io mark */}
        <div className="flex items-center justify-between px-2 pb-4">
          <button
            type="button"
            onClick={() => onNavigate('jobs')}
            className="flex items-center gap-2.5 text-left"
          >
            <div className="flex h-7 w-7 items-center justify-center rounded-full bg-brand-600 text-white shadow-sm">
              <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.2">
                <circle cx="12" cy="12" r="9" />
                <path d="M5 9h14M5 15h14M12 3a13 13 0 0 1 0 18" />
              </svg>
            </div>
            <span className="text-[14px] font-bold leading-tight tracking-tight text-slate-900 dark:text-white">
              Rahul&apos;s <span className="text-brand-600 dark:text-blue-400">JobPulse AI</span>
            </span>
          </button>
          <button
            type="button"
            onClick={onCloseMobile}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 lg:hidden dark:hover:bg-slate-800"
            aria-label="Close navigation"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* User Profile Row */}
        <button
          type="button"
          onClick={() => {
            onNavigate('profile');
            onCloseMobile();
          }}
          className="mb-4 flex w-full items-center gap-2.5 rounded-xl border border-slate-100 bg-slate-50/70 p-2 text-left transition-colors hover:border-slate-200 hover:bg-slate-100/70 dark:border-slate-800 dark:bg-slate-800/50 dark:hover:bg-slate-800"
        >
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-blue-600 to-indigo-600 text-xs font-semibold text-white">
            {initials}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
              {profile.fullName}
            </p>
            <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
              {primaryEdu ? `${primaryEdu.degree} · ${primaryEdu.specialization.split(' ')[0]}` : profile.city}
            </p>
          </div>
        </button>

        {/* Primary Navigation */}
        <nav className="space-y-0.5" aria-label="Primary Navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive =
              activePage === item.id ||
              (activePage === 'job-detail' && item.id === 'jobs');
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onNavigate(item.id);
                  onCloseMobile();
                }}
                className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] font-medium transition-colors ${
                  isActive
                    ? 'bg-slate-100 text-slate-950 dark:bg-slate-800 dark:text-white'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/60 dark:hover:text-slate-100'
                }`}
              >
                <Icon
                  className={`h-4 w-4 ${
                    isActive
                      ? 'text-brand-600 dark:text-blue-400'
                      : 'text-slate-400 dark:text-slate-500'
                  }`}
                />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      {/* Bottom Utility Links */}
      <div className="space-y-1 border-t border-slate-100 pt-3 dark:border-slate-800">
        <button
          type="button"
          onClick={onToggleNotifications}
          className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-[13px] font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/60 dark:hover:text-slate-100"
        >
          <span className="flex items-center gap-2.5">
            <Bell className="h-4 w-4 text-slate-400" />
            Notifications
          </span>
          {unreadNotifications > 0 && (
            <span className="rounded-full bg-brand-600 px-1.5 py-0.5 text-[10px] font-semibold text-white">
              {unreadNotifications}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={onToggleTheme}
          className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-[13px] font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/60 dark:hover:text-slate-100"
        >
          <span className="flex items-center gap-2.5">
            {isDark ? (
              <Sun className="h-4 w-4 text-amber-400" />
            ) : (
              <Moon className="h-4 w-4 text-slate-400" />
            )}
            {isDark ? 'Light Theme' : 'Dark Theme'}
          </span>
          <span className="text-[10px] uppercase tracking-wide text-slate-400">
            {isDark ? 'Dark' : 'Light'}
          </span>
        </button>

        <div
          className={`mt-2 rounded-lg border px-2.5 py-2 ${
            apiConnected
              ? 'border-emerald-200 bg-emerald-50/70 dark:border-emerald-900/50 dark:bg-emerald-950/30'
              : 'border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-800/50'
          }`}
        >
          <div className="flex items-center gap-1.5">
            <span
              className={`h-2 w-2 rounded-full ${
                apiConnected ? 'bg-emerald-500' : 'bg-slate-400'
              }`}
            />
            <p
              className={`text-[11px] font-semibold ${
                apiConnected
                  ? 'text-emerald-800 dark:text-emerald-300'
                  : 'text-slate-700 dark:text-slate-300'
              }`}
            >
              {apiConnected ? 'Live Backend Active' : 'Offline Preview Mode'}
            </p>
          </div>
          <p className="mt-0.5 text-[10px] leading-snug text-slate-500 dark:text-slate-400">
            {apiConnected
              ? 'Discovery, Gemini AI & DB sync enabled.'
              : 'Start FastAPI on port 8000 for live feeds.'}
          </p>
        </div>

        <div className="pt-1 text-center">
          <span className="inline-flex items-center gap-1 rounded-full border border-slate-200/80 bg-slate-50 px-2.5 py-0.5 text-[10px] font-medium text-slate-500 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-400">
            Built by Rahul Bansal
          </span>
        </div>
      </div>
    </aside>
  );

  return (
    <>
      {/* Desktop sidebar */}
      <div className="hidden lg:block lg:shrink-0">{content}</div>
      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs"
            onClick={onCloseMobile}
          />
          <div className="relative z-10 h-full">{content}</div>
        </div>
      )}
    </>
  );
};
