import React from 'react';

interface MatchRingProps {
  score: number;
  label?: string;
  size?: number;
}

export const MatchRing: React.FC<MatchRingProps> = ({
  score,
  label,
  size = 42,
}) => {
  const clamped = Math.max(0, Math.min(100, score));
  const strokeWidth = 3.5;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (clamped / 100) * circumference;

  const strokeColor =
    clamped >= 80
      ? '#10b981' // emerald-500
      : clamped >= 65
        ? '#0066ff' // brand blue
        : '#f59e0b'; // amber-500

  const defaultLabel =
    label ??
    (clamped >= 85
      ? 'Best Match'
      : clamped >= 70
        ? 'Good Fit'
        : 'Skill Gap');

  return (
    <div className="flex items-center gap-2.5" title="Profile alignment score (not selection probability)">
      <div className="relative flex items-center justify-center" style={{ width: size, height: size }}>
        <svg width={size} height={size} className="-rotate-90 transform">
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="transparent"
            stroke="currentColor"
            strokeWidth={strokeWidth}
            className="text-slate-200 dark:text-slate-700"
          />
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="transparent"
            stroke={strokeColor}
            strokeWidth={strokeWidth}
            strokeDasharray={circumference}
            strokeDashoffset={offset}
            strokeLinecap="round"
            className="transition-all duration-500"
          />
        </svg>
        <span className="absolute text-[11px] font-semibold text-slate-800 dark:text-slate-100">
          {clamped}%
        </span>
      </div>
      <span className="text-xs font-medium text-slate-600 dark:text-slate-300 whitespace-nowrap">
        {defaultLabel}
      </span>
    </div>
  );
};
