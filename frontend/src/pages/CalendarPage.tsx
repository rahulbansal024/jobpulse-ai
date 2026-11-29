import React, { useState } from 'react';
import { CalendarDays, List, Plus } from 'lucide-react';
import { CalendarEvent } from '../types';

interface CalendarPageProps {
  events: CalendarEvent[];
  onAddEvent: (ev: CalendarEvent) => void;
}

export const CalendarPage: React.FC<CalendarPageProps> = ({
  events,
  onAddEvent,
}) => {
  const [view, setView] = useState<'list' | 'grid'>('list');
  const [gridMonth, setGridMonth] = useState<'2026-11' | '2026-12'>('2026-12');
  const [typeFilter, setTypeFilter] = useState<string>('All');
  const [title, setTitle] = useState('');
  const [date, setDate] = useState('2026-12-10');
  const [eventType, setEventType] = useState<CalendarEvent['eventType']>('Study Task');

  const visible = events
    .filter((e) => typeFilter === 'All' || e.eventType === typeFilter)
    .sort((a, b) => a.date.localeCompare(b.date));

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    onAddEvent({
      id: `cal-${Date.now()}`,
      title: title.trim(),
      eventType,
      date,
      isVerifiedDate: true,
      note: 'User added event',
    });
    setTitle('');
  };

  const dayCount = gridMonth === '2026-11' ? 30 : 31;
  const leadingBlanks = gridMonth === '2026-11' ? 0 : 2; // Nov 1 2026 = Sun, Dec 1 2026 = Tue
  const days = Array.from({ length: dayCount }, (_, i) => i + 1);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold text-slate-900 dark:text-white">
            Deadline & Exam Calendar
          </h1>
          <p className="mt-0.5 text-xs text-slate-500">
            Tracks application deadlines, exams, interviews, and study tasks.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
          >
            <option value="All">All Types</option>
            <option value="Deadline">Deadlines</option>
            <option value="Exam">Exams</option>
            <option value="Interview">Interviews</option>
            <option value="Study Task">Study Tasks</option>
          </select>

          <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 dark:border-slate-700 dark:bg-slate-900">
            <button
              type="button"
              onClick={() => setView('list')}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium ${
                view === 'list' ? 'bg-slate-100 text-slate-900 dark:bg-slate-800 dark:text-white' : 'text-slate-500'
              }`}
            >
              <List className="h-3.5 w-3.5" />
              List
            </button>
            <button
              type="button"
              onClick={() => setView('grid')}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium ${
                view === 'grid' ? 'bg-slate-100 text-slate-900 dark:bg-slate-800 dark:text-white' : 'text-slate-500'
              }`}
            >
              <CalendarDays className="h-3.5 w-3.5" />
              Grid
            </button>
          </div>
        </div>
      </div>

      {/* Add Reminder Form */}
      <form
        onSubmit={handleAdd}
        className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900"
      >
        <input
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Add deadline, exam date, or revision reminder..."
          className="min-w-[200px] flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
        />
        <select
          value={eventType}
          onChange={(e) => setEventType(e.target.value as CalendarEvent['eventType'])}
          className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
        >
          <option value="Study Task">Study Task</option>
          <option value="Deadline">Deadline</option>
          <option value="Exam">Exam</option>
          <option value="Interview">Interview</option>
          <option value="Admit Card">Admit Card</option>
        </select>
        <input
          type="date"
          value={date}
          onChange={(e) => setDate(e.target.value)}
          className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
        />
        <button
          type="submit"
          className="inline-flex items-center gap-1 rounded-lg bg-brand-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-700"
        >
          <Plus className="h-3.5 w-3.5" />
          Add Event
        </button>
      </form>

      {view === 'list' ? (
        <div className="space-y-2.5">
          {visible.map((ev) => (
            <div
              key={ev.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3.5 shadow-card dark:border-slate-800 dark:bg-slate-900"
            >
              <div>
                <div className="flex items-center gap-2">
                  <span className="rounded bg-blue-50 px-2 py-0.5 text-[10px] font-semibold text-brand-600 dark:bg-blue-950/60 dark:text-blue-300">
                    {ev.eventType}
                  </span>
                  <h2 className="text-xs font-semibold text-slate-900 dark:text-white">
                    {ev.title}
                  </h2>
                </div>
                <p className="mt-1 text-[11px] text-slate-500">
                  {ev.note} · {ev.isVerifiedDate ? 'Verified / User Scheduled' : 'Sample Preview Date'}
                </p>
              </div>
              <span className="rounded-lg bg-slate-100 px-3 py-1 text-xs font-bold text-slate-800 dark:bg-slate-800 dark:text-slate-100">
                {ev.date}
              </span>
            </div>
          ))}
        </div>
      ) : (
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-3 flex items-center justify-between">
            <span className="text-xs font-bold text-slate-800 dark:text-slate-100">
              {gridMonth === '2026-11' ? 'November 2026' : 'December 2026'}
            </span>
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={() => setGridMonth('2026-11')}
                className={`rounded px-2 py-0.5 text-[11px] font-medium ${
                  gridMonth === '2026-11' ? 'bg-brand-600 text-white' : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                Nov 2026
              </button>
              <button
                type="button"
                onClick={() => setGridMonth('2026-12')}
                className={`rounded px-2 py-0.5 text-[11px] font-medium ${
                  gridMonth === '2026-12' ? 'bg-brand-600 text-white' : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                Dec 2026
              </button>
            </div>
          </div>
          <div className="grid grid-cols-7 gap-2 text-center text-[11px] font-semibold text-slate-400 pb-2">
            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
              <div key={d}>{d}</div>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-2">
            {Array.from({ length: leadingBlanks }).map((_, i) => (
              <div key={`blank-${i}`} className="h-20 rounded-lg bg-slate-50/40 dark:bg-slate-800/20" />
            ))}
            {days.map((day) => {
              const iso = `${gridMonth}-${String(day).padStart(2, '0')}`;
              const dayEvents = visible.filter((e) => e.date === iso);
              return (
                <div
                  key={day}
                  className="min-h-[80px] rounded-lg border border-slate-100 p-1.5 text-left dark:border-slate-800"
                >
                  <span className="text-[11px] font-semibold text-slate-500">
                    {day}
                  </span>
                  <div className="mt-1 space-y-1">
                    {dayEvents.map((ev) => (
                      <div
                        key={ev.id}
                        className="truncate rounded bg-blue-50 px-1.5 py-0.5 text-[10px] font-medium text-brand-700 dark:bg-blue-950/60 dark:text-blue-300"
                        title={ev.title}
                      >
                        {ev.title}
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
