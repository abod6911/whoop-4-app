import React from 'react';
import { motion } from 'framer-motion';
import { Dumbbell, Moon, X, BookOpen, Clock, Activity, Wind, Vibrate, Sparkles, ChevronRight } from 'lucide-react';
import { useLanguage } from '../i18n/LanguageContext';
import { SheetBackdrop, SheetPanel } from './motion/Sheet';
import { BUTTON_SPRING } from './motion/springs';
import { hapticMedium, hapticLight } from '../utils/haptics';

export type QuickActionType =
  | 'coach'
  | 'strength'
  | 'activity'
  | 'journal'
  | 'sleep_planner'
  | 'alarm'
  | 'sleep'
  | 'breathe';

interface QuickActionModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectAction: (action: QuickActionType) => void;
}

interface ActionItemConfig {
  id: QuickActionType;
  icon: React.ReactNode;
  iconBg: string;
  iconColor: string;
  titleAr: string;
  titleEn: string;
  descAr: string;
  descEn: string;
  badge?: string;
  featured?: boolean;
}

export const QuickActionModal: React.FC<QuickActionModalProps> = ({
  isOpen,
  onClose,
  onSelectAction,
}) => {
  const { isRtl } = useLanguage();

  const actions: ActionItemConfig[] = [
    {
      id: 'coach',
      icon: <Sparkles className="w-5 h-5" />,
      iconBg: 'bg-[#00E5FF]/15 border-[#00E5FF]/30',
      iconColor: 'text-[#00E5FF]',
      titleAr: 'مدرب WHOOP الذكي',
      titleEn: 'WHOOP Coach AI',
      descAr: 'استشارات فسيولوجية فورية، تحليل النوم والجهد وتوقيت الكافيين',
      descEn: 'Instant telemetry advice, caffeine timing & sleep analysis',
      badge: 'PRO',
      featured: true,
    },
    {
      id: 'strength',
      icon: <Dumbbell className="w-5 h-5" />,
      iconBg: 'bg-[#00A3FF]/15 border-[#00A3FF]/25',
      iconColor: 'text-[#00A3FF]',
      titleAr: 'مدرب القوة والجهد العضلي',
      titleEn: 'Strength Trainer',
      descAr: 'تسجيل التكرارات والأوزان والجهد العضلي المدمج',
      descEn: 'Log reps, weights & combined muscular strain',
    },
    {
      id: 'activity',
      icon: <Activity className="w-5 h-5" />,
      iconBg: 'bg-[#00F0FF]/12 border-[#00F0FF]/25',
      iconColor: 'text-[#00F0FF]',
      titleAr: 'تمرين الكارديو ومدرب الجهد',
      titleEn: 'Cardio & Strain Coach',
      descAr: 'نبض مباشر، 5 نطاقات قلبية ومستهدف الجهد',
      descEn: 'Live heart rate, 5 zones & target strain bracket',
    },
    {
      id: 'journal',
      icon: <BookOpen className="w-5 h-5" />,
      iconBg: 'bg-[#16EC06]/12 border-[#16EC06]/25',
      iconColor: 'text-[#16EC06]',
      titleAr: 'سجل WHOOP اليومي',
      titleEn: 'Daily Journal',
      descAr: 'تسجيل السلوكيات اليومية وقياس أثرها على التعافي',
      descEn: 'Track daily behaviors & recovery impact',
    },
    {
      id: 'sleep_planner',
      icon: <Clock className="w-5 h-5" />,
      iconBg: 'bg-[#7395B7]/15 border-[#7395B7]/25',
      iconColor: 'text-[#8CB0D4]',
      titleAr: 'مخطط النوم والمنبه الذكي',
      titleEn: 'Sleep Planner',
      descAr: 'حساب وقت النوم المثالي والاستيقاظ في النوم الخفيف',
      descEn: 'Target bedtime calculator & light-sleep wake',
    },
    {
      id: 'alarm',
      icon: <Vibrate className="w-5 h-5" />,
      iconBg: 'bg-[#00A3FF]/12 border-[#00A3FF]/25',
      iconColor: 'text-[#00A3FF]',
      titleAr: 'منبه اهتزاز السوار الصامت',
      titleEn: 'Silent Haptic Alarm',
      descAr: 'وقت محدد، هدف النوم، أو الوصول للتعافي الأخضر',
      descEn: 'Exact time, sleep need %, or green recovery wake',
    },
    {
      id: 'sleep',
      icon: <Moon className="w-5 h-5" />,
      iconBg: 'bg-[#7293B2]/15 border-[#7293B2]/25',
      iconColor: 'text-[#8CB0D4]',
      titleAr: 'قفل النوم الليلي OLED',
      titleEn: 'OLED Night Lock',
      descAr: 'شاشة داكنة مانعة للإغلاق لتتبع النوم ليلاً',
      descEn: 'WakeLock pitch-black screen for overnight tracking',
    },
    {
      id: 'breathe',
      icon: <Wind className="w-5 h-5" />,
      iconBg: 'bg-[#00E5FF]/12 border-[#00E5FF]/25',
      iconColor: 'text-[#00E5FF]',
      titleAr: 'جلسة تنفس الرنين (HRV)',
      titleEn: 'HRV Breathe Pacer',
      descAr: 'تنفس موجّه بتردد 0.1 هرتز لخفض التوتر الفوري',
      descEn: '0.1 Hz guided breathing to down-regulate stress',
    },
  ];

  return (
    <SheetBackdrop isOpen={isOpen} onClose={onClose}>
      <SheetPanel onClose={onClose} className="p-5 max-h-[88vh] overflow-y-auto space-y-3">
        <div className="flex items-center justify-between border-b border-white/[0.06] pb-3">
          <h3 className="text-xs font-black uppercase tracking-wider text-white font-condensed">
            {isRtl ? 'الإجراءات السريعة والتمارين' : 'Quick Actions & Workouts'}
          </h3>
          <motion.button
            type="button"
            data-motion="true"
            whileTap={{ scale: 0.88 }}
            transition={BUTTON_SPRING}
            onClick={() => {
              hapticLight();
              onClose();
            }}
            aria-label={isRtl ? 'إغلاق' : 'Close'}
            className="w-8 h-8 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-zinc-400 hover:text-white flex items-center justify-center transition-colors"
          >
            <X className="w-4 h-4" />
          </motion.button>
        </div>

        <div className="space-y-2">
          {actions.map((item, idx) => (
            <motion.button
              key={item.id}
              type="button"
              data-motion="true"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: idx * 0.03, ...BUTTON_SPRING }}
              whileHover={{ y: -1 }}
              whileTap={{ scale: 0.97 }}
              onClick={() => {
                hapticMedium();
                onClose();
                onSelectAction(item.id);
              }}
              className={`w-full p-3 rounded-2xl border flex items-center justify-between gap-3 transition-colors group cursor-pointer ${
                item.featured
                  ? 'bg-[#151A22] hover:bg-[#1A212B] border-[#00E5FF]/30'
                  : 'bg-white/[0.025] hover:bg-white/[0.055] border-white/[0.06]'
              }`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <div
                  className={`w-10 h-10 rounded-xl border flex items-center justify-center flex-shrink-0 transition-transform duration-200 group-hover:scale-105 ${item.iconBg} ${item.iconColor}`}
                >
                  {item.icon}
                </div>
                <div className="min-w-0 text-start">
                  <div className="text-sm font-black text-white font-condensed flex items-center gap-2">
                    <span className="truncate">{isRtl ? item.titleAr : item.titleEn}</span>
                    {item.badge && (
                      <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-[#00E5FF]/15 text-[#00E5FF] border border-[#00E5FF]/25 font-bold shrink-0">
                        {item.badge}
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-zinc-400 font-sans leading-snug mt-0.5">
                    {isRtl ? item.descAr : item.descEn}
                  </div>
                </div>
              </div>
              <ChevronRight
                className={`w-4 h-4 text-zinc-600 group-hover:text-zinc-300 transition-colors shrink-0 ${
                  isRtl ? 'rotate-180' : ''
                }`}
              />
            </motion.button>
          ))}
        </div>
      </SheetPanel>
    </SheetBackdrop>
  );
};
