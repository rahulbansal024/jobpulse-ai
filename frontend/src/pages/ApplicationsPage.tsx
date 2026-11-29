import React, { useState } from 'react';
import { Kanban, Plus, Table2 } from 'lucide-react';
import { ApplicationRecord, ApplicationStatus } from '../types';

interface ApplicationsPageProps {
  applications: ApplicationRecord[];
  onUpdateStatus: (id: string, status: ApplicationStatus) => void;
  onAddApplication: (app: ApplicationRecord) => void;
}

const ALL_STATUSES: ApplicationStatus[] = [
  'Saved',
  'To Apply',
  'Applied',
  'Assessment',
  'Interview',
  'Offer',
  'Rejected',
  'Withdrawn',
];

export const ApplicationsPage: React.FC<ApplicationsPageProps> = ({
  applications,
  onUpdateStatus,
  onAddApplication,
}) => {
  const [view, setView] = useState<'kanban' | 'table'>('kanban');
  const [showAdd, setShowAdd] = useState(false);
  const [title, setTitle] = useState('');
  const [company, setCompany] = useState('');
  const [status, setStatus] = useState<ApplicationStatus>('To Apply');
  const [notes, setNotes] = useState('');

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !company.trim()) return;
    onAddApplication({
      id: `app-${Date.now()}`,
      jobId: 'custom',
      jobTitle: title.trim(),
      company: company.trim(),
      status,
      appliedDate: status === 'Applied' ? '2026-11-29' : undefined,
      resumeUsed: 'Rahul_Resume_v1.pdf',
      notes: notes.trim() || 'Added manually',
    });
    setTitle('');
    setCompany('');
    setNotes('');
    setShowAdd(false);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold text-slate-900 dark:text-white">
            Application Tracker
          </h1>
          <p className="mt-0.5 text-xs text-slate-500">
            Track saved jobs, submissions, assessments, interviews, and follow-ups.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 dark:border-slate-700 dark:bg-slate-900">
            <button
              type="button"
              onClick={() => setView('kanban')}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium ${
                view === 'kanban' ? 'bg-slate-100 text-slate-900 dark:bg-slate-800 dark:text-white' : 'text-slate-500'
              }`}
            >
              <Kanban className="h-3.5 w-3.5" />
              Kanban
            </button>
            <button
              type="button"
              onClick={() => setView('table')}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium ${
                view === 'table' ? 'bg-slate-100 text-slate-900 dark:bg-slate-800 dark:text-white' : 'text-slate-500'
              }`}
            >
              <Table2 className="h-3.5 w-3.5" />
              Table
            </button>
          </div>

          <button
            type="button"
            onClick={() => setShowAdd((v) => !v)}
            className="inline-flex items-center gap-1 rounded-lg bg-brand-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-700"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Application
          </button>
        </div>
      </div>

      {showAdd && (
        <form
          onSubmit={handleAdd}
          className="grid grid-cols-1 gap-2.5 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-4 dark:border-slate-800 dark:bg-slate-900"
        >
          <input
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Job Title"
            className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
          />
          <input
            type="text"
            required
            value={company}
            onChange={(e) => setCompany(e.target.value)}
            placeholder="Company / Org"
            className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
          />
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value as ApplicationStatus)}
            className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
          >
            {ALL_STATUSES.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
          <button
            type="submit"
            className="rounded-lg bg-brand-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-700"
          >
            Save Entry
          </button>
        </form>
      )}

      {view === 'kanban' ? (
        <div className="flex gap-3 overflow-x-auto pb-2">
          {ALL_STATUSES.map((col) => {
            const items = applications.filter((a) => a.status === col);
            return (
              <div
                key={col}
                className="w-60 shrink-0 rounded-xl border border-slate-200 bg-slate-50/80 p-3 dark:border-slate-800 dark:bg-slate-900/60"
              >
                <div className="flex items-center justify-between pb-2">
                  <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
                    {col}
                  </span>
                  <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-500 shadow-xs dark:bg-slate-800">
                    {items.length}
                  </span>
                </div>
                <div className="space-y-2">
                  {items.map((app) => (
                    <div
                      key={app.id}
                      className="rounded-lg border border-slate-200 bg-white p-2.5 shadow-card dark:border-slate-700 dark:bg-slate-900"
                    >
                      <p className="text-xs font-semibold text-slate-900 dark:text-white">
                        {app.jobTitle}
                      </p>
                      <p className="text-[11px] text-slate-500">{app.company}</p>
                      <p className="mt-1.5 text-[11px] text-slate-600 dark:text-slate-300">
                        {app.notes}
                      </p>
                      <select
                        value={app.status}
                        onChange={(e) =>
                          onUpdateStatus(app.id, e.target.value as ApplicationStatus)
                        }
                        className="mt-2 w-full rounded border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] dark:border-slate-700 dark:bg-slate-800"
                      >
                        {ALL_STATUSES.map((s) => (
                          <option key={s} value={s}>{s}</option>
                        ))}
                      </select>
                    </div>
                  ))}
                  {items.length === 0 && (
                    <p className="py-4 text-center text-[11px] text-slate-400">
                      No entries
                    </p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-100 bg-slate-50 text-[11px] uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-800/60">
              <tr>
                <th className="px-4 py-2.5">Role</th>
                <th className="px-4 py-2.5">Organization</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5">Deadline / Date</th>
                <th className="px-4 py-2.5">Notes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {applications.map((app) => (
                <tr key={app.id}>
                  <td className="px-4 py-2.5 font-semibold text-slate-900 dark:text-white">
                    {app.jobTitle}
                  </td>
                  <td className="px-4 py-2.5 text-slate-600 dark:text-slate-300">
                    {app.company}
                  </td>
                  <td className="px-4 py-2.5">
                    <select
                      value={app.status}
                      onChange={(e) =>
                        onUpdateStatus(app.id, e.target.value as ApplicationStatus)
                      }
                      className="rounded border border-slate-200 bg-slate-50 px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-800"
                    >
                      {ALL_STATUSES.map((s) => (
                        <option key={s} value={s}>{s}</option>
                      ))}
                    </select>
                  </td>
                  <td className="px-4 py-2.5 text-slate-500">
                    {app.interviewDate ?? app.deadlineDate ?? app.appliedDate ?? '—'}
                  </td>
                  <td className="px-4 py-2.5 text-slate-600 dark:text-slate-300">
                    {app.notes}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
