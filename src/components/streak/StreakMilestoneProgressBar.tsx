import React from 'react';
import {
  type StreakTierConfig,
  getTierBracketProgress,
} from '../../services/streakMilestoneEngine';
import { useLanguage } from '../../i18n/LanguageContext';
import { Crown, Sparkles } from 'lucide-react';

interface StreakMilestoneProgressBarProps {
  days: number;
  tier: StreakTierConfig;
  className?: string;
}

export const StreakMilestoneProgressBar: React.FC<StreakMilestoneProgressBarProps> = ({
  days,
  tier,
  className = '',
}) => {
  const { isRtl } = useLanguage();
  const bracket = getTierBracketProgress(days);

  if (bracket.isMaxTier) {
    return (
      <div className={`w-full rounded-2xl bg-white/[0.04] border border-[#FFE57F]/30 p-3 select-none ${className}`}>
        <div className="flex items-center justify-between text-xs font-condensed">
          <div className="flex items-center gap-1.5 text-[#FFE57F] font-black uppercase tracking-wider">
            <Crown className="w-4 h-4 text-[#FFE57F]" />
            <span>{isRtl ? 'المحطة الأسطورية المئوية مكتملة' : 'CENTURION 100 PRESTIGE MAXED'}</span>
          </div>
          <span className="text-[10px] font-mono text-zinc-400 bg-[#FFE57F]/10 px-2 py-0.5 rounded-full border border-[#FFE57F]/20 text-[#FFE57F]">
            {isRtl ? `${days} دورة متتالية` : `${days} CONSECUTIVE CYCLES`}
          </span>
        </div>
        {/* Full Shimmering Gold Bar */}
        <div className="w-full h-2 rounded-full bg-black/40 overflow-hidden mt-2 relative p-0.5">
          <div
            className="h-full rounded-full bg-gradient-to-r from-[#FFE57F] via-[#FFFFFF] to-[#00F0FF] bg-[length:200%_100%] animate-shimmer shadow-[0_0_12px_rgba(255,229,127,0.8)]"
            style={{ width: '100%' }}
          />
        </div>
      </div>
    );
  }

  const nextTier = bracket.nextTier;
  const progressPercent = Math.round(bracket.progressRatio * 100);

  return (
    <div className={`w-full rounded-2xl bg-white/[0.03] border border-white/5 p-3 select-none ${className}`}>
      {/* Top Labels */}
      <div className="flex items-center justify-between gap-2 text-[11px] font-condensed mb-1.5">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="text-zinc-300 font-bold truncate">
            {isRtl ? bracket.currentTier.nameAr : bracket.currentTier.name}
          </span>
          <span className="text-zinc-500 font-mono text-[10px] shrink-0" dir="ltr">
            ({bracket.bracketMin}d)
          </span>
        </div>

        {nextTier && (
          <div className="flex items-center gap-1.5 text-[10px] font-sans text-zinc-400 shrink-0 whitespace-nowrap">
            <span>{isRtl ? 'باقي للمستوى القادم' : 'Next target'}</span>
            <span className="inline-flex items-baseline gap-0.5 text-white font-bold px-1.5 py-0.5 rounded-md bg-white/[0.06] border border-white/[0.08]">
              <strong className="font-condensed tabular-nums" dir="ltr">{bracket.daysRemaining}</strong>
              <span className="text-[9px] font-sans text-zinc-400">{isRtl ? 'يوم' : 'd'}</span>
            </span>
          </div>
        )}
      </div>

      {/* Progress Track */}
      <div className="relative w-full h-2 rounded-full bg-black/40 overflow-hidden">
        {/* Fill bar with clean gradient (no bloated outer glow) */}
        <div
          className={`h-full rounded-full transition-all duration-700 bg-gradient-to-r ${tier.colors.progressBarGradient} relative`}
          style={{
            width: `${Math.max(4, Math.min(100, progressPercent))}%`,
          }}
        >
          {/* Leading edge dot */}
          <div
            className="absolute top-1/2 end-0 -translate-y-1/2 w-2 h-2 rounded-full bg-white"
          />
        </div>
      </div>

      {/* Bottom Track Bracket Numbers */}
      <div className="flex items-center justify-between gap-2 text-[10px] text-zinc-500 mt-1.5">
        <span className="font-mono shrink-0" dir="ltr">{bracket.bracketMin}d</span>
        <span className="inline-flex items-center gap-1.5 text-zinc-400 font-sans font-medium truncate">
          <span className="truncate">
            {isRtl
              ? `التقدم نحو ${nextTier?.nameAr || 'المستوى التالي'}`
              : `Towards ${nextTier?.name || 'Next Tier'}`}
          </span>
          <span className="font-condensed font-bold text-white tabular-nums shrink-0" dir="ltr">
            {progressPercent}%
          </span>
        </span>
        <span className="font-mono shrink-0" dir="ltr">{bracket.bracketTarget}d</span>
      </div>
    </div>
  );
};
