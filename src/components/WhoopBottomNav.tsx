import React from 'react';
import type { MainTabType } from '../types/whoop';
import {
  Home,
  ClipboardList,
  Users,
  Menu,
  Plus,
} from 'lucide-react';
import { motion } from 'framer-motion';
import { useLanguage } from '../i18n/LanguageContext';
import { hapticLight, hapticMedium } from '../utils/haptics';
import { BUTTON_SPRING, NAV_PILL_SPRING } from './motion/springs';

interface WhoopBottomNavProps {
  activeTab: MainTabType;
  onChangeTab: (tab: MainTabType) => void;
  onOpenQuickAction?: () => void;
  packetCount?: number;
}

const PlanIcon = ({ active }: { active: boolean }) => (
  <div className="relative">
    <ClipboardList className="w-5 h-5 stroke-[2.2]" />
    <span
      className={`absolute inset-0 flex items-center justify-center text-[7px] font-black font-condensed -mt-0.5 ${
        active ? 'text-white' : 'text-zinc-500'
      }`}
    >
      W
    </span>
  </div>
);

const WhoopBottomNavComponent: React.FC<WhoopBottomNavProps> = ({
  activeTab,
  onChangeTab,
  onOpenQuickAction,
}) => {
  const { t, isRtl } = useLanguage();

  const handleSelectTab = (tab: MainTabType) => {
    hapticLight();
    onChangeTab(tab);
  };

  return (
    <nav className="relative w-full shrink-0 z-40 bg-[#0B0D10]/98 border-t border-white/10 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-1.5 px-2 flex justify-between items-center shadow-[0_-10px_30px_rgba(0,0,0,0.7)] select-none">
      <div className="w-full flex items-center justify-between gap-0.5">
        {/* Tab 1: Home */}
        <motion.button
          type="button"
          data-motion="true"
          whileTap={{ scale: 0.92 }}
          transition={BUTTON_SPRING}
          onClick={() => handleSelectTab('home')}
          className={`relative flex-1 min-h-[46px] flex flex-col items-center justify-center rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-white/40 cursor-pointer transition-colors ${
            activeTab === 'home' ? 'text-white' : 'text-zinc-500 hover:text-zinc-300'
          }`}
          aria-label={t('home')}
        >
          {activeTab === 'home' && (
            <motion.span
              layoutId="bottomNavActivePill"
              transition={NAV_PILL_SPRING}
              className="pointer-events-none absolute inset-x-1.5 top-0.5 bottom-0.5 rounded-xl bg-white/[0.07] border border-white/[0.08]"
            >
              <span className="absolute top-0 left-1/2 -translate-x-1/2 h-[2px] w-5 rounded-full bg-white" />
            </motion.span>
          )}
          <motion.span
            animate={{ y: activeTab === 'home' ? -1.5 : 0, scale: activeTab === 'home' ? 1.07 : 1 }}
            transition={BUTTON_SPRING}
            className="relative z-10 flex items-center justify-center"
          >
            <Home className="w-5 h-5 stroke-[2.2]" />
          </motion.span>
          <span className="relative z-10 text-[10px] font-black uppercase tracking-wider font-condensed mt-1 leading-none">
            {t('home')}
          </span>
        </motion.button>

        {/* Tab 2: Plan */}
        <motion.button
          type="button"
          data-motion="true"
          whileTap={{ scale: 0.92 }}
          transition={BUTTON_SPRING}
          onClick={() => handleSelectTab('plan')}
          className={`relative flex-1 min-h-[46px] flex flex-col items-center justify-center rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-white/40 cursor-pointer transition-colors ${
            activeTab === 'plan' ? 'text-white' : 'text-zinc-500 hover:text-zinc-300'
          }`}
          aria-label={t('plan')}
        >
          {activeTab === 'plan' && (
            <motion.span
              layoutId="bottomNavActivePill"
              transition={NAV_PILL_SPRING}
              className="pointer-events-none absolute inset-x-1.5 top-0.5 bottom-0.5 rounded-xl bg-white/[0.07] border border-white/[0.08]"
            >
              <span className="absolute top-0 left-1/2 -translate-x-1/2 h-[2px] w-5 rounded-full bg-white" />
            </motion.span>
          )}
          <motion.span
            animate={{ y: activeTab === 'plan' ? -1.5 : 0, scale: activeTab === 'plan' ? 1.07 : 1 }}
            transition={BUTTON_SPRING}
            className="relative z-10 flex items-center justify-center"
          >
            <PlanIcon active={activeTab === 'plan'} />
          </motion.span>
          <span className="relative z-10 text-[10px] font-black uppercase tracking-wider font-condensed mt-1 leading-none">
            {t('plan')}
          </span>
        </motion.button>

        {/* Center Slot: Quick Action (+) */}
        <div className="flex-shrink-0 px-1 flex items-center justify-center">
          <motion.button
            type="button"
            data-motion="true"
            whileHover={{ scale: 1.06 }}
            whileTap={{ scale: 0.9 }}
            transition={BUTTON_SPRING}
            onClick={() => {
              hapticMedium();
              onOpenQuickAction?.();
            }}
            className="w-11 h-11 rounded-full bg-[#00A3FF] hover:bg-[#14B2FF] text-black shadow-[0_6px_18px_rgba(0,163,255,0.32)] ring-1 ring-white/20 flex items-center justify-center focus:outline-none focus-visible:ring-2 focus-visible:ring-white transition-colors cursor-pointer group"
            aria-label={isRtl ? 'إضافة نشاط سريع' : 'Quick Add Activity'}
            title={isRtl ? 'إضافة سريعة / بدء نشاط' : 'Quick Add / Start Activity'}
          >
            <Plus className="w-6 h-6 stroke-[2.5] text-black group-hover:rotate-90 transition-transform duration-300" />
          </motion.button>
        </div>

        {/* Tab 3: Community */}
        <motion.button
          type="button"
          data-motion="true"
          whileTap={{ scale: 0.92 }}
          transition={BUTTON_SPRING}
          onClick={() => handleSelectTab('community')}
          className={`relative flex-1 min-h-[46px] flex flex-col items-center justify-center rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-white/40 cursor-pointer transition-colors ${
            activeTab === 'community' ? 'text-white' : 'text-zinc-500 hover:text-zinc-300'
          }`}
          aria-label={t('community')}
        >
          {activeTab === 'community' && (
            <motion.span
              layoutId="bottomNavActivePill"
              transition={NAV_PILL_SPRING}
              className="pointer-events-none absolute inset-x-1.5 top-0.5 bottom-0.5 rounded-xl bg-white/[0.07] border border-white/[0.08]"
            >
              <span className="absolute top-0 left-1/2 -translate-x-1/2 h-[2px] w-5 rounded-full bg-white" />
            </motion.span>
          )}
          <motion.span
            animate={{ y: activeTab === 'community' ? -1.5 : 0, scale: activeTab === 'community' ? 1.07 : 1 }}
            transition={BUTTON_SPRING}
            className="relative z-10 flex items-center justify-center"
          >
            <Users className="w-5 h-5 stroke-[2.2]" />
          </motion.span>
          <span className="relative z-10 text-[10px] font-black uppercase tracking-wider font-condensed mt-1 leading-none">
            {t('community')}
          </span>
        </motion.button>

        {/* Tab 4: More */}
        <motion.button
          type="button"
          data-motion="true"
          whileTap={{ scale: 0.92 }}
          transition={BUTTON_SPRING}
          onClick={() => handleSelectTab('more')}
          className={`relative flex-1 min-h-[46px] flex flex-col items-center justify-center rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-white/40 cursor-pointer transition-colors ${
            activeTab === 'more' ? 'text-white' : 'text-zinc-500 hover:text-zinc-300'
          }`}
          aria-label={t('more')}
        >
          {activeTab === 'more' && (
            <motion.span
              layoutId="bottomNavActivePill"
              transition={NAV_PILL_SPRING}
              className="pointer-events-none absolute inset-x-1.5 top-0.5 bottom-0.5 rounded-xl bg-white/[0.07] border border-white/[0.08]"
            >
              <span className="absolute top-0 left-1/2 -translate-x-1/2 h-[2px] w-5 rounded-full bg-white" />
            </motion.span>
          )}
          <motion.span
            animate={{ y: activeTab === 'more' ? -1.5 : 0, scale: activeTab === 'more' ? 1.07 : 1 }}
            transition={BUTTON_SPRING}
            className="relative z-10 flex items-center justify-center"
          >
            <Menu className="w-5 h-5 stroke-[2.2]" />
          </motion.span>
          <span className="relative z-10 text-[10px] font-black uppercase tracking-wider font-condensed mt-1 leading-none">
            {t('more')}
          </span>
        </motion.button>
      </div>
    </nav>
  );
};

export const WhoopBottomNav = React.memo(WhoopBottomNavComponent);
export default WhoopBottomNav;
