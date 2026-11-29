import React, { useState } from 'react';
import { ChevronDown } from 'lucide-react';

export interface InsightBarPoint {
  label: string;
  value: number;
  tooltip: string;
}

export interface InsightTabConfig {
  id: string;
  label: string;
  summary: string;
  linkLabel: string;
  points: InsightBarPoint[];
  defaultActiveIndex: number;
}

interface InsightsBarChartProps {
  tabs: InsightTabConfig[];
  sampleNote: string;
  onActionLink?: (tabId: string) => void;
}

export const InsightsBarChart: React.FC<InsightsBarChartProps> = ({
  tabs,
  sampleNote,
  onActionLink,
}) => {
  const [activeTabId, setActiveTabId] = useState(tabs[0]?.id ?? '');
  const [percentilesOnly, setPercentilesOnly] = useState(true);
  const [timeframe, setTimeframe] = useState<'Weekly' | 'Monthly'>('Weekly');

  const currentTab = tabs.find((t) => t.id === activeTabId) ?? tabs[0];
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);

  if (!currentTab) return null;

  const activeIdx = hoveredIndex ?? currentTab.defaultActiveIndex;
  const maxValue = Math.max(...currentTab.points.map((p) => p.value), 1);

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-card dark:border-slate-800 dark:bg-slate-900">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3 dark:border-slate-800">
        <div className="flex items-center gap-4">
          <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Insights
          </span>
          <div className="flex items-center gap-4">
            {tabs.map((tab) => {
              const isActive = tab.id === currentTab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setActiveTabId(tab.id);
                    setHoveredIndex(null);
                  }}
                  className={`relative pb-1 text-xs font-medium transition-colors ${
                    isActive
                      ? 'text-brand-600 dark:text-blue-400'
                      : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
                  }`}
                >
                  {tab.label}
                  {isActive && (
                    <span className="absolute inset-x-0 -bottom-[13px] h-0.5 rounded-full bg-brand-600 dark:bg-blue-400" />
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Right Controls matching screenshot */}
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setPercentilesOnly((v) => !v)}
            className="flex items-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-300"
          >
            <span
              className={`inline-flex h-4 w-7 items-center rounded-full p-0.5 transition-colors ${
                percentilesOnly ? 'bg-brand-600' : 'bg-slate-300 dark:bg-slate-700'
              }`}
            >
              <span
                className={`h-3 w-3 rounded-full bg-white transition-transform ${
                  percentilesOnly ? 'translate-x-3' : 'translate-x-0'
                }`}
              />
            </span>
            Percentiles
          </button>
        </div>
      </div>

      {/* Body */}
      <div className="mt-4 grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-end">
        {/* Left Narrative */}
        <div className="lg:col-span-5 space-y-3">
          <button
            type="button"
            onClick={() => setTimeframe((t) => (t === 'Weekly' ? 'Monthly' : 'Weekly'))}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            {timeframe}
            <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
          </button>

          <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
            {currentTab.summary}
          </p>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <button
              type="button"
              onClick={() => onActionLink?.(currentTab.id)}
              className="text-xs font-medium text-brand-600 hover:underline dark:text-blue-400"
            >
              {currentTab.linkLabel}
            </button>
            <span className="text-[11px] text-slate-400">{sampleNote}</span>
          </div>
        </div>

        {/* Right Bar Chart matching screenshot */}
        <div className="lg:col-span-7">
          <div className="relative flex h-36 items-end justify-between gap-2.5 pt-8">
            {currentTab.points.map((point, idx) => {
              const heightPct = Math.max(16, Math.round((point.value / maxValue) * 100));
              const isSelected = idx === activeIdx;
              return (
                <div
                  key={point.label}
                  onMouseEnter={() => setHoveredIndex(idx)}
                  onMouseLeave={() => setHoveredIndex(null)}
                  className="group relative flex flex-1 flex-col items-center justify-end h-full cursor-pointer"
                >
                  {isSelected && (
                    <div className="absolute -top-1 z-10 whitespace-nowrap rounded-md bg-slate-900 px-2 py-1 text-[10px] font-semibold text-white shadow-sm dark:bg-slate-100 dark:text-slate-900">
                      {point.tooltip}
                    </div>
                  )}
                  <div
                    className={`w-full max-w-[30px] rounded-t-md transition-all duration-300 ${
                      isSelected
                        ? 'bg-brand-600 shadow-sm'
                        : 'bg-slate-200/80 hover:bg-blue-200 dark:bg-slate-700/80 dark:hover:bg-blue-900/60'
                    }`}
                    style={{ height: `${heightPct}%` }}
                  />
                  <span className="mt-2 text-[10px] font-medium text-slate-500 dark:text-slate-400">
                    {point.label}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
