import React from 'react';

interface ScoreBadgeProps {
  score: number;
  size?: number;
  showLabel?: boolean;
  tone?: 'olive' | 'rose';
}

export const ScoreBadge: React.FC<ScoreBadgeProps> = ({
  score,
  size = 64,
  showLabel = true,
  tone = 'olive',
}) => {
  const isHigh = score >= 75;
  const isMedium = score >= 50 && score < 75;

  const colorClasses = isHigh
    ? 'text-[#3E5C45] bg-[#3E5C45]/10 border-[#3E5C45]'
    : isMedium
      ? 'text-[#9A6B26] bg-[#9A6B26]/10 border-[#9A6B26]'
      : tone === 'rose'
        ? 'text-[#8E3B2E] bg-[#8E3B2E]/10 border-[#8E3B2E]'
        : 'text-[#8E3B2E] bg-[#8E3B2E]/10 border-[#8E3B2E]';

  const labelColor = isHigh
    ? 'text-[#3E5C45]'
    : isMedium
      ? 'text-[#9A6B26]'
      : 'text-[#8E3B2E]';

  const label = isHigh ? 'Strong' : isMedium ? 'Developing' : 'Needs Focus';

  return (
    <div className="inline-flex flex-col items-center">
      <div
        style={{ width: size, height: size, fontSize: Math.round(size * 0.36) }}
        className={`rounded-full border-[2px] flex items-center justify-center font-editorial font-bold ${colorClasses}`}
      >
        {score.toFixed(0)}
      </div>
      {showLabel && (
        <span className={`mt-1.5 text-[11px] font-semibold tracking-wider uppercase ${labelColor}`}>
          {label}
        </span>
      )}
    </div>
  );
};

interface MetricBarProps {
  title: string;
  score: number;
  icon: React.ReactNode;
}

export const MetricBar: React.FC<MetricBarProps> = ({ title, score, icon }) => {
  const clamped = Math.max(0, Math.min(100, score));
  const barColor =
    score >= 75 ? 'bg-[#3E5C45]' : score >= 50 ? 'bg-[#9A6B26]' : 'bg-[#8E3B2E]';
  const textColor =
    score >= 75 ? 'text-[#3E5C45]' : score >= 50 ? 'text-[#9A6B26]' : 'text-[#8E3B2E]';

  return (
    <div className="py-2">
      <div className="flex items-center gap-2.5 mb-1.5">
        <span className="text-[#6E6756] flex-shrink-0">{icon}</span>
        <span className="text-sm font-semibold text-[#1F1E19] flex-1">{title}</span>
        <span className={`text-sm font-bold ${textColor}`}>{score.toFixed(0)}%</span>
      </div>
      <div className="w-full h-2.5 bg-[#EAE5D9] border border-[#DED9CC] rounded-full overflow-hidden">
        <div
          className={`h-full rounded-full transition-all duration-500 ${barColor}`}
          style={{ width: `${clamped}%` }}
        />
      </div>
    </div>
  );
};
