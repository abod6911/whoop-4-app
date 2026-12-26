import React, { useEffect, useState } from 'react';
import { ChevronRight, CheckCircle2 } from 'lucide-react';
import { motion } from 'framer-motion';
import { streakEngine, type StreakSummary } from '../services/streakEngine';
import { getStreakMilestoneTier, getTierBracketProgress } from '../services/streakMilestoneEngine';
import { StreakFlameEmblem } from './streak/StreakFlameEmblem';
import { useLanguage } from '../i18n/LanguageContext';
import { hapticMedium } from '../utils/haptics';

interface StreakBadgeProps {
  onClick: () => void;
  className?: string;
  variant?: 'compact' | 'pill' | 'card';
}

export const StreakBadge: React.FC<StreakBadgeProps> = ({
  onClick,
  className = '',
  variant = 'compact',
}) => {
  const { isRtl } = useLanguage();
  const [streakData, setStreakData] = useState<StreakSummary>(() =>
    streakEngine.getStreakSummary()
  );

  useEffect(() => {
    return streakEngine.subscribe(setStreakData);
  }, []);

  const streak = streakData.currentStreak;
  const tier = getStreakMilestoneTier(streak);
  const bracket = getTierBracketProgress(streak);

  const handleClick = () => {
    hapticMedium();
    onClick();
  };

  // 1. Executive Card Variant for Overview / Home Tab
  if (variant === 'card') {
    return (
      <motion.button
        type="button"
        whileTap={{ scale: 0.985 }}
        onClick={handleClick}
        className={`w-full text-start rounded-[22px] bg-[#12151A] border border-white/[0.08] hover:border-white/[0.15] p-4 relative overflow-hidden cursor-pointer transition-colors duration-200 group select-none shadow-[0_8px_24px_rgba(0,0,0,0.45)] ${className}`}
      >
        {/* Top hairline accent (strictly clipped inside rounded corners) */}
        <div
          className="absolute inset-x-8 top-0 h-px pointer-events-none"
          style={{
            background: `linear-gradient(90deg, transparent 0%, ${tier.colors.primary}66 50%, transparent 100%)`,
          }}
        />

        {/* Soft internal radial glow behind the flame corner */}
        <div
          className="absolute -top-12 -start-10 w-44 h-44 rounded-full pointer-events-none blur-2xl opacity-20"
          style={{
            background: `radial-gradient(circle, ${tier.colors.primary} 0%, transparent 70%)`,
          }}
        />

        {/* Header Row */}
        <div className="relative z-10 flex items-center justify-between gap-2 pb-3 border-b border-white/[0.06]">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-full bg-white/[0.04] border border-white/[0.08] flex items-center justify-center shrink-0">
              <StreakFlameEmblem tier={tier} size={22} />
            </div>
            <div className="flex flex-col items-start gap-1 min-w-0">
              <span className="text-xs font-black uppercase tracking-[0.06em] text-white font-condensed truncate max-w-full">
                {isRtl ? 'سلسلة البيانات المتصلة' : 'DATA STREAK'}
              </span>
              <span
                className="inline-flex items-center text-[10px] leading-none font-bold font-sans px-2 py-0.5 rounded-full border"
                style={{
                  color: tier.colors.primary,
                  borderColor: `${tier.colors.primary}33`,
                  backgroundColor: `${tier.colors.primary}12`,
                }}
              >
                {isRtl ? tier.badgeLabelAr : tier.badgeLabel}
              </span>
            </div>
          </div>

          <span className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-white/[0.04] border border-white/[0.06] text-[11px] font-semibold font-sans text-zinc-300 group-hover:text-white group-hover:bg-white/[0.08] transition-colors shrink-0">
            <span>{isRtl ? 'عرض المسيرة' : 'Details'}</span>
            <ChevronRight className={`w-3.5 h-3.5 ${isRtl ? 'rotate-180' : ''}`} />
          </span>
        </div>

        {/* Hero Counter + Subtitle + Tier Progress */}
        <div className="relative z-10 pt-3.5">
          <div className="flex items-baseline justify-between gap-2">
            <div className="flex items-baseline gap-2">
              <span
                className={`text-[34px] leading-none font-black font-condensed tabular-nums tracking-tight bg-gradient-to-r ${tier.colors.textGradient} bg-clip-text text-transparent`}
              >
                {streak}
              </span>
              <span className="text-xs font-bold font-sans text-zinc-400">
                {isRtl
                  ? streak === 1
                    ? 'يوم متتالي'
                    : 'أيام متتالية'
                  : streak === 1
                  ? 'DAY STREAK'
                  : 'DAYS STREAK'}
              </span>
            </div>

            {!bracket.isMaxTier && (
              <span className="text-[11px] font-condensed font-bold text-zinc-500 tabular-nums" dir="ltr">
                {streak} / {bracket.bracketTarget}d
              </span>
            )}
          </div>

          <p className="text-xs text-zinc-400 font-sans mt-1.5 leading-relaxed">
            {streak === 0
              ? isRtl
                ? 'ابدأ ارتداء سوارك اليوم لتسجيل أول دورة'
                : 'Wear your strap today to start your streak'
              : streakData.nextMilestone
              ? isRtl
                ? `باقي ${streakData.nextMilestone.daysRemaining} أيام على محطة ${streakData.nextMilestone.titleAr}`
                : `${streakData.nextMilestone.daysRemaining} days until ${streakData.nextMilestone.title}`
              : isRtl
              ? 'اكتمال كافة محطات الرصد السنوية'
              : 'All annual cycle milestones achieved'}
          </p>

          <div className="mt-3 h-1 w-full rounded-full bg-white/[0.06] overflow-hidden">
            <div
              className={`h-full rounded-full bg-gradient-to-r ${tier.colors.progressBarGradient} transition-all duration-500`}
              style={{ width: `${Math.round(bracket.progressRatio * 100)}%` }}
            />
          </div>
        </div>

        {/* 2-Column Stat Footer */}
        <div className="relative z-10 mt-3.5 pt-3 border-t border-white/[0.06] grid grid-cols-2 gap-2.5">
          <div className="rounded-xl bg-white/[0.025] border border-white/[0.05] px-3 py-2 flex items-center justify-between gap-2">
            <span className="text-[11px] font-sans text-zinc-400">
              {isRtl ? 'أطول سلسلة' : 'Best Streak'}
            </span>
            <span className="text-xs font-black font-condensed text-white tabular-nums inline-flex items-baseline gap-1">
              <span dir="ltr">{streakData.longestStreak}</span>
              <span className="text-[10px] font-sans font-medium text-zinc-400">
                {isRtl ? 'يوم' : 'd'}
              </span>
            </span>
          </div>

          <div className="rounded-xl bg-white/[0.025] border border-white/[0.05] px-3 py-2 flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-sans text-zinc-400">
              <CheckCircle2 className="w-3.5 h-3.5 text-[#16EC06] shrink-0" />
              <span>{isRtl ? 'الانتظام' : 'Consistency'}</span>
            </span>
            <span className="text-xs font-black font-condensed text-[#16EC06] tabular-nums" dir="ltr">
              {streakData.consistencyRate}%
            </span>
          </div>
        </div>
      </motion.button>
    );
  }

  // 2. Compact Minimalist Pill for Top Header (Identical to WHOOP iOS Header)
  return (
    <button
      onClick={handleClick}
      className={`flex items-center gap-1.5 bg-[#16191E] hover:bg-[#1E222A] border px-2.5 py-1 rounded-full transition-all active:scale-95 select-none ${className}`}
      style={{
        borderColor: `${tier.colors.primary}45`,
      }}
      title={isRtl ? `سلسلة البيانات: ${streak} أيام متتالية (${tier.nameAr})` : `Data Streak: ${streak} consecutive days (${tier.name})`}
    >
      <StreakFlameEmblem tier={tier} size={15} />
      <span
        className={`text-xs font-bold font-condensed tabular-nums tracking-wide bg-gradient-to-r ${tier.colors.textGradient} bg-clip-text text-transparent`}
      >
        {streak}
      </span>
      <span className="text-[10px] font-medium font-condensed text-zinc-400 uppercase">
        {isRtl ? 'ي' : 'd'}
      </span>
    </button>
  );
};
