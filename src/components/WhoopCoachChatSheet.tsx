import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  X,
  Send,
  Sparkles,
  RotateCcw,
  Key,
  Check,
  Zap,
  Mic,
  MicOff,
  Copy,
  Volume2,
  Wind,
  Vibrate,
  Moon,
  BookOpen,
  Activity,
  Dumbbell,
  Heart,
  Flame,
  ShieldAlert,
  Coffee,
} from 'lucide-react';
import type { LiveMetrics, UserSettings, SleepMetrics } from '../types/whoop';
import { WhoopEmblemIcon } from './WhoopLogo';
import { useLanguage } from '../i18n/LanguageContext';
import { SheetBackdrop, SheetPanel } from './motion/Sheet';
import {
  askWhoopCoach,
  generateWelcomeMessage,
  type WhoopCoachContext,
  type SuggestedAction,
} from '../services/whoopCoachEngine';
import { motion, AnimatePresence } from 'framer-motion';
import { hapticLight, hapticMedium, hapticSuccess } from '../utils/haptics';

export type CoachActionType =
  | 'breathe'
  | 'alarm'
  | 'sleep_planner'
  | 'journal'
  | 'health_monitor'
  | 'strength';

export interface WhoopCoachChatSheetProps {
  isOpen: boolean;
  onClose: () => void;
  metrics: LiveMetrics;
  sleepData?: SleepMetrics | null;
  isStrapConnected?: boolean;
  settings: UserSettings;
  onTriggerAction?: (action: CoachActionType) => void;
}

interface ChatMessage {
  id: string;
  sender: 'user' | 'coach';
  text: string;
  timestamp: string;
  source?: 'cloud_gemini' | 'offline_engine';
  suggestedActions?: SuggestedAction[];
}

type PromptCategory = 'all' | 'training' | 'sleep' | 'recovery' | 'nutrition' | 'vitals';

export const WhoopCoachChatSheet: React.FC<WhoopCoachChatSheetProps> = ({
  isOpen,
  onClose,
  metrics,
  sleepData,
  isStrapConnected = false,
  settings,
  onTriggerAction,
}) => {
  const { t, isRtl } = useLanguage();
  const [input, setInput] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  const [showKeyConfig, setShowKeyConfig] = useState(false);
  const [geminiKeyInput, setGeminiKeyInput] = useState(() => {
    return typeof window !== 'undefined' ? localStorage.getItem('whoop_gemini_api_key') || '' : '';
  });
  const [keySavedFeedback, setKeySavedFeedback] = useState(false);
  const [activeCategory, setActiveCategory] = useState<PromptCategory>('all');
  const [copiedMessageId, setCopiedMessageId] = useState<string | null>(null);
  const [isListening, setIsListening] = useState(false);
  const [speechSupported, setSpeechSupported] = useState(false);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const recognitionRef = useRef<any>(null);

  // Web Speech API initialization for voice input
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const SpeechRecognition =
        (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
      if (SpeechRecognition) {
        setSpeechSupported(true);
        const recognition = new SpeechRecognition();
        recognition.continuous = false;
        recognition.interimResults = false;
        recognition.lang = isRtl ? 'ar-SA' : 'en-US';

        recognition.onresult = (event: any) => {
          const transcript = event.results?.[0]?.[0]?.transcript;
          if (transcript) {
            setInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
            hapticSuccess();
          }
          setIsListening(false);
        };

        recognition.onerror = () => {
          setIsListening(false);
        };

        recognition.onend = () => {
          setIsListening(false);
        };

        recognitionRef.current = recognition;
      }
    }
  }, [isRtl]);

  const toggleVoiceInput = () => {
    if (!speechSupported || !recognitionRef.current) return;
    hapticMedium();
    if (isListening) {
      recognitionRef.current.stop();
      setIsListening(false);
    } else {
      try {
        recognitionRef.current.lang = isRtl ? 'ar-SA' : 'en-US';
        recognitionRef.current.start();
        setIsListening(true);
      } catch (e) {
        setIsListening(false);
      }
    }
  };

  // Assemble comprehensive real-time physiological context
  const coachContext: WhoopCoachContext = useMemo(() => {
    return {
      recoveryScore: metrics.recoveryScore,
      recoveryCategory: metrics.recoveryCategory,
      hrv: metrics.lockedHrv ?? metrics.currentHrv,
      rhr: metrics.restingHr,
      respiratoryRate: metrics.lockedRespiratoryRate ?? metrics.respiratoryRate,
      skinTempCelsius: metrics.skinTempCelsius,
      skinTempDelta: metrics.skinTempDelta,
      spO2: metrics.spO2,
      sleepPerformance: sleepData?.sleepPerformance ?? metrics.sleepPerformance,
      hoursAsleep: sleepData?.hoursAsleep ?? metrics.hoursAsleep,
      hoursInBed: sleepData?.hoursInBed ?? metrics.hoursInBed,
      sleepNeed: sleepData?.sleepNeedHours ?? settings.sleepNeedHours ?? 8.0,
      sleepEfficiency: sleepData?.efficiencyPercent ?? null,
      sleepStages: sleepData?.stages ?? null,
      bedtime: sleepData?.bedtime ?? null,
      wakeTime: sleepData?.wakeTime ?? settings.wakeTime ?? '07:00',
      alarmWakeTime: settings.wakeTime ?? '07:00',
      dayStrain: metrics.dailyStrain || 0,
      targetStrainMin: metrics.optimalStrainTarget?.min,
      targetStrainMax: metrics.optimalStrainTarget?.max,
      steps: metrics.steps || 0,
      calories: metrics.totalCalories || 0,
      activeCalories: metrics.activeCalories || 0,
      liveHeartRate: metrics.currentHr,
      isStrapConnected: isStrapConnected,
      language: isRtl ? 'ar' : 'en',
    };
  }, [metrics, sleepData, isStrapConnected, settings, isRtl]);

  // Initial welcome greeting with real physiological numbers
  const initialWelcome = useMemo(() => {
    return generateWelcomeMessage(coachContext, isRtl);
  }, [coachContext, isRtl]);

  const [messages, setMessages] = useState<ChatMessage[]>(() => [
    {
      id: 'welcome-init',
      sender: 'coach',
      text: generateWelcomeMessage(coachContext, isRtl),
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      source: 'offline_engine',
    },
  ]);

  // Update initial welcome message if metrics arrive after mount and user hasn't sent messages yet
  useEffect(() => {
    setMessages((prev) => {
      if (prev.length === 1 && prev[0].id === 'welcome-init') {
        return [
          {
            id: 'welcome-init',
            sender: 'coach',
            text: initialWelcome,
            timestamp: prev[0].timestamp,
            source: 'offline_engine',
          },
        ];
      }
      return prev;
    });
  }, [initialWelcome]);

  // Auto-scroll to latest message
  useEffect(() => {
    if (isOpen) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, isTyping, isOpen]);

  // Category Quick Questions
  const categorizedPrompts: Record<PromptCategory, Array<{ textAr: string; textEn: string }>> = {
    all: [
      { textAr: 'كيف يجب أن أتمرن اليوم بناءً على تعافيي؟', textEn: 'How should I train today based on my recovery?' },
      { textAr: 'متى أوقف القهوة اليوم لضمان نوم عميق؟', textEn: 'When should I cut caffeine today for optimal sleep?' },
      { textAr: 'هل رصدت أي علامات تدل على إصابتي بزكام أو مرض؟', textEn: 'Are there any early sickness or immune strain signs?' },
      { textAr: 'حلل جودة نومي ومراحله الليلة الماضية', textEn: 'Analyze my sleep quality and stages from last night' },
      { textAr: 'ماذا تعني قراءة الـ HRV ونبض الراحة اليوم؟', textEn: 'What do my HRV and RHR readings mean today?' },
      { textAr: 'ما هي العادات في السجل التي ترفع تعافيي؟', textEn: 'Which lifestyle habits boost my recovery the most?' },
    ],
    training: [
      { textAr: 'ما هو الجهد التراكمي (Strain) المستهدف لي اليوم؟', textEn: 'What is my optimal strain target today?' },
      { textAr: 'هل جسمي جاهز لتمارين الحديد الثقيلة اليوم؟', textEn: 'Is my system primed for heavy compound lifting today?' },
      { textAr: 'كم دقيقة أحتاج في كارديو المنطقة 2 (Zone 2)؟', textEn: 'How many minutes should I spend in Zone 2 cardio?' },
    ],
    sleep: [
      { textAr: 'كم أحتاج من النوم الليلة لسد فجوة الإجهاد؟', textEn: 'How much sleep do I need tonight to cover my strain?' },
      { textAr: 'ما هي نسبة النوم العميق (Slow-Wave) المطلوبة لترميم العضلات؟', textEn: 'What deep sleep percentage is needed for tissue repair?' },
      { textAr: 'كيف أضبط المنبه الصامت للاستيقاظ بنشاط؟', textEn: 'How do I use the silent haptic alarm to wake refreshed?' },
    ],
    recovery: [
      { textAr: 'نصائح عملية لرفع تباين نبض القلب (HRV) الليلة', textEn: 'Actionable protocols to elevate my HRV tonight' },
      { textAr: 'كيف يساعد تمرين التنفس بتردد 0.1Hz في تسريع التعافي؟', textEn: 'How does 0.1Hz resonance breathing accelerate recovery?' },
      { textAr: 'كيف أتعامل مع الاستشفاء في المنطقة الحمراء؟', textEn: 'How should I manage a Red recovery score today?' },
    ],
    nutrition: [
      { textAr: 'كم لتر ماء وأملاح أحتاج بعد جهدي اليوم؟', textEn: 'How much water & electrolytes do I need for today\'s strain?' },
      { textAr: 'كم غرام بروتين أحتاج اليوم لإعادة بناء الألياف؟', textEn: 'How much protein per kg should I target for muscle repair?' },
      { textAr: 'ما هي الأغذية التي تقلل الالتهابات وتدعم العصب المبهم؟', textEn: 'What foods reduce systemic inflammation and support vagal tone?' },
    ],
    vitals: [
      { textAr: 'هل معدل التنفس أثناء نومي مستقر وطبيعي؟', textEn: 'Is my sleeping respiratory rate stable and normal?' },
      { textAr: 'ماذا يعني فارق حرارة الجلد في مراقبة الصحة؟', textEn: 'What does skin temperature deviation mean in health monitoring?' },
      { textAr: 'كيف أعرف إذا كان جهازي العصبي مرهقاً مناعياً؟', textEn: 'How do I detect if my autonomic nervous system is fighting an infection?' },
    ],
  };

  const handleSend = async (userText: string) => {
    const trimmed = userText.trim();
    if (!trimmed || isTyping) return;

    hapticLight();
    const timeStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

    const userMessage: ChatMessage = {
      id: `u-${Date.now()}`,
      sender: 'user',
      text: trimmed,
      timestamp: timeStr,
    };

    setMessages((prev) => [...prev, userMessage]);
    setInput('');
    setIsTyping(true);

    // Realistic processing window (600-850ms) for clinical computation
    const processingDelay = new Promise((resolve) => setTimeout(resolve, 750));

    try {
      const [coachResult] = await Promise.all([
        askWhoopCoach(trimmed, coachContext),
        processingDelay,
      ]);

      const coachMessage: ChatMessage = {
        id: `c-${Date.now()}`,
        sender: 'coach',
        text: coachResult.text,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        source: coachResult.source,
        suggestedActions: coachResult.suggestedActions,
      };

      setMessages((prev) => [...prev, coachMessage]);
      hapticSuccess();
    } catch {
      const fallbackMsg: ChatMessage = {
        id: `c-${Date.now()}`,
        sender: 'coach',
        text: isRtl
          ? 'عذراً، حدث خطأ أثناء معالجة السؤال. يمكنك المحاولة مجدداً.'
          : 'Sorry, an error occurred while processing your question. Please try again.',
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        source: 'offline_engine',
      };
      setMessages((prev) => [...prev, fallbackMsg]);
    } finally {
      setIsTyping(false);
    }
  };

  const handleResetChat = () => {
    hapticMedium();
    setMessages([
      {
        id: `welcome-${Date.now()}`,
        sender: 'coach',
        text: generateWelcomeMessage(coachContext, isRtl),
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        source: 'offline_engine',
      },
    ]);
  };

  const handleSaveGeminiKey = (e: React.FormEvent) => {
    e.preventDefault();
    if (typeof window !== 'undefined') {
      const cleanKey = geminiKeyInput.trim();
      if (cleanKey) {
        localStorage.setItem('whoop_gemini_api_key', cleanKey);
      } else {
        localStorage.removeItem('whoop_gemini_api_key');
      }
      hapticSuccess();
      setKeySavedFeedback(true);
      setTimeout(() => setKeySavedFeedback(false), 2500);
      setShowKeyConfig(false);
    }
  };

  const copyToClipboard = (text: string, msgId: string) => {
    hapticLight();
    // Clean out action tags before copying to clipboard
    const cleanText = text.replace(/\[ACTION:[a-z_]+\]/g, '').trim();
    navigator.clipboard?.writeText(cleanText);
    setCopiedMessageId(msgId);
    setTimeout(() => setCopiedMessageId(null), 2000);
  };

  const readAloud = (text: string) => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      hapticLight();
      window.speechSynthesis.cancel();
      const cleanText = text.replace(/\[ACTION:[a-z_]+\]/g, '').replace(/[*#]/g, '').trim();
      const utterance = new SpeechSynthesisUtterance(cleanText);
      utterance.lang = isRtl ? 'ar-SA' : 'en-US';
      utterance.rate = 1.0;
      window.speechSynthesis.speak(utterance);
    }
  };

  const handleActionClick = (actionId: CoachActionType) => {
    hapticMedium();
    if (onTriggerAction) {
      onTriggerAction(actionId);
    }
  };

  // Helper to parse message text and render action buttons
  const renderMessageContent = (message: ChatMessage) => {
    const rawText = message.text;
    const actionMatches = Array.from(rawText.matchAll(/\[ACTION:([a-z_]+)\]/g));
    const extractedActionIds = actionMatches.map((m) => m[1] as CoachActionType);
    const displayText = rawText.replace(/\[ACTION:[a-z_]+\]/g, '').trim();

    // Render inline **bold** markdown cleanly without raw asterisks
    const renderFormattedText = (text: string) => {
      const parts = text.split(/(\*\*[^*]+\*\*)/g);
      return parts.map((part, i) => {
        if (part.startsWith('**') && part.endsWith('**')) {
          return (
            <strong key={i} className="font-bold text-white">
              {part.slice(2, -2)}
            </strong>
          );
        }
        return <React.Fragment key={i}>{part}</React.Fragment>;
      });
    };

    return (
      <div className="space-y-2.5">
        <div className="whitespace-pre-line font-sans leading-relaxed">{renderFormattedText(displayText)}</div>

        {/* Embedded Interactive Action Buttons */}
        {extractedActionIds.length > 0 && (
          <div className="pt-2 flex flex-wrap gap-2 border-t border-white/10">
            {extractedActionIds.map((actId) => {
              let label = '';
              let Icon = Zap;
              let bg = 'bg-[#00F0FF]/15 text-[#00F0FF] border-[#00F0FF]/30 hover:bg-[#00F0FF]/25';

              switch (actId) {
                case 'breathe':
                  label = isRtl ? '🌬️ بدء تمرين التنفس الرنيني' : '🌬️ Start 0.1Hz Breathing';
                  Icon = Wind;
                  bg = 'bg-[#00F0FF]/15 text-[#00F0FF] border-[#00F0FF]/30 hover:bg-[#00F0FF]/25';
                  break;
                case 'alarm':
                  label = isRtl ? '⏰ ضبط المنبه الصامت' : '⏰ Configure Haptic Alarm';
                  Icon = Vibrate;
                  bg = 'bg-[#FFDE00]/15 text-[#FFDE00] border-[#FFDE00]/30 hover:bg-[#FFDE00]/25';
                  break;
                case 'sleep_planner':
                  label = isRtl ? '🌙 فتح مخطط النوم' : '🌙 Open Sleep Planner';
                  Icon = Moon;
                  bg = 'bg-[#7B61FF]/15 text-[#00F0FF] border-[#7B61FF]/30 hover:bg-[#7B61FF]/25';
                  break;
                case 'journal':
                  label = isRtl ? '📖 تسجيل عادات اليوم' : '📖 Log Daily Habits';
                  Icon = BookOpen;
                  bg = 'bg-[#16EC06]/15 text-[#16EC06] border-[#16EC06]/30 hover:bg-[#16EC06]/25';
                  break;
                case 'health_monitor':
                  label = isRtl ? '🩺 فحص المؤشرات الحيوية' : '🩺 View Health Monitor';
                  Icon = Activity;
                  bg = 'bg-[#FF3344]/15 text-[#FF3344] border-[#FF3344]/30 hover:bg-[#FF3344]/25';
                  break;
                case 'strength':
                  label = isRtl ? '🏋️ بدء تدريب القوة' : '🏋️ Launch Strength Trainer';
                  Icon = Dumbbell;
                  bg = 'bg-[#00A3FF]/15 text-[#00A3FF] border-[#00A3FF]/30 hover:bg-[#00A3FF]/25';
                  break;
                default:
                  label = isRtl ? 'فتح الأداة' : 'Open Tool';
              }

              return (
                <button
                  key={actId}
                  onClick={() => handleActionClick(actId)}
                  className={`px-3 py-1.5 rounded-full text-[11px] font-condensed font-black uppercase tracking-wider border flex items-center gap-1.5 transition-all shadow-sm active:scale-95 cursor-pointer ${bg}`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  const hasConfiguredKey = Boolean(geminiKeyInput.trim());

  return (
    <SheetBackdrop isOpen={isOpen} onClose={onClose}>
      <SheetPanel
        onClose={onClose}
        enableDrag={false}
        className="h-[92vh] max-h-[92vh] bg-[#12151A] flex flex-col p-0 overflow-hidden border-t sm:border border-white/10 select-none"
      >
        {/* Header */}
        <div className="p-3.5 sm:p-4 border-b border-white/5 flex items-center justify-between bg-[#16191E]">
          <div className="flex items-center gap-2.5">
            <div className="relative">
              <WhoopEmblemIcon size={32} />
              <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-[#16EC06] border-2 border-[#16191E]" />
            </div>
            <div>
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-sm font-black uppercase tracking-wider font-condensed text-white">
                  {t('whoopCoach')}
                </span>
                <span
                  className={`text-[9px] px-1.5 py-0.5 rounded font-mono font-bold flex items-center gap-1 ${
                    hasConfiguredKey
                      ? 'bg-[#00F0FF]/15 text-[#00F0FF] border border-[#00F0FF]/30'
                      : 'bg-[#16EC06]/15 text-[#16EC06] border border-[#16EC06]/30'
                  }`}
                >
                  {hasConfiguredKey ? (
                    <>
                      <Sparkles className="w-2.5 h-2.5" />
                      <span>{isRtl ? 'سحابي (Gemini 2.5 Flash)' : 'Cloud AI'}</span>
                    </>
                  ) : (
                    <>
                      <Zap className="w-2.5 h-2.5" />
                      <span>{isRtl ? 'ذكاء حيوي سريري (Offline)' : 'Clinical AI'}</span>
                    </>
                  )}
                </span>
              </div>
              <p className="text-[10px] text-zinc-400 font-sans">
                {isRtl ? 'تحليل فسيولوجي سريري وتوجيه تدريبي فوري' : 'Real-time physiological & sports science coaching'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            {/* Configure Cloud Key Button */}
            <button
              onClick={() => {
                hapticLight();
                setShowKeyConfig(!showKeyConfig);
              }}
              className={`p-2 rounded-xl transition-colors cursor-pointer ${
                showKeyConfig
                  ? 'bg-[#00F0FF]/20 text-[#00F0FF]'
                  : 'bg-zinc-800/80 hover:bg-zinc-700 text-zinc-400 hover:text-white'
              }`}
              title={isRtl ? 'إعدادات مفتاح Google Gemini API' : 'Gemini AI Key Settings'}
            >
              <Key className="w-4 h-4" />
            </button>

            {/* Clear Chat Button */}
            <button
              onClick={handleResetChat}
              className="p-2 rounded-xl bg-zinc-800/80 hover:bg-zinc-700 text-zinc-400 hover:text-white transition-colors cursor-pointer"
              title={isRtl ? 'محادثة جديدة' : 'New Chat'}
            >
              <RotateCcw className="w-4 h-4" />
            </button>

            {/* Close Button */}
            <button
              onClick={() => {
                hapticLight();
                onClose();
              }}
              className="p-2 rounded-xl bg-zinc-800/80 hover:bg-zinc-700 text-zinc-400 hover:text-white transition-colors cursor-pointer"
              title={isRtl ? 'إغلاق' : 'Close'}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Live Telemetry Ticker Strip (Clickable biometric chips) */}
        <div className="px-3 py-2 bg-[#0C0E12] border-b border-white/5 flex flex-wrap items-center gap-1.5">
          {/* Recovery Pill */}
          <button
            onClick={() => handleSend(isRtl ? 'حلل نسبة استشفائي اليوم بالتفصيل' : 'Analyze my recovery score today in depth')}
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#16191E] border border-white/10 hover:border-[#16EC06]/50 text-[11px] font-condensed font-black uppercase text-white transition-all shrink-0 cursor-pointer active:scale-95"
          >
            <span
              className="w-2 h-2 rounded-full"
              style={{
                backgroundColor:
                  metrics.recoveryScore != null
                    ? metrics.recoveryScore >= 67
                      ? '#16EC06'
                      : metrics.recoveryScore >= 34
                      ? '#FFDE00'
                      : '#FF3344'
                    : '#71717A',
              }}
            />
            <span className="text-zinc-400">{isRtl ? 'التعافي:' : 'Rec:'}</span>
            <span className="text-white">{metrics.recoveryScore != null ? `${metrics.recoveryScore}%` : '--'}</span>
          </button>

          {/* HRV Pill */}
          <button
            onClick={() => handleSend(isRtl ? 'ماذا تعني قراءة الـ HRV الحالية لجهازي العصبي؟' : 'What does my current HRV reading mean for my nervous system?')}
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#16191E] border border-white/10 hover:border-[#00F0FF]/50 text-[11px] font-condensed font-black uppercase text-white transition-all shrink-0 cursor-pointer active:scale-95"
          >
            <Heart className="w-3 h-3 text-[#00F0FF]" />
            <span className="text-zinc-400">HRV:</span>
            <span className="text-white">{metrics.lockedHrv ?? metrics.currentHrv ?? '--'} ms</span>
          </button>

          {/* Strain Pill */}
          <button
            onClick={() => handleSend(isRtl ? 'ما هو جهدي المستهدف اليوم وكيف أصل إليه؟' : 'What is my target strain today and how do I hit it?')}
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#16191E] border border-white/10 hover:border-[#0093E9]/50 text-[11px] font-condensed font-black uppercase text-white transition-all shrink-0 cursor-pointer active:scale-95"
          >
            <Flame className="w-3 h-3 text-[#0093E9]" />
            <span className="text-zinc-400">{isRtl ? 'الجهد:' : 'Strain:'}</span>
            <span className="text-[#0093E9]">{metrics.dailyStrain.toFixed(1)}</span>
          </button>

          {/* Sleep Pill */}
          <button
            onClick={() => handleSend(isRtl ? 'حلل نومي الليلة الماضية وتوزيع مراحله' : 'Analyze last night\'s sleep and stage distribution')}
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#16191E] border border-white/10 hover:border-[#7B61FF]/50 text-[11px] font-condensed font-black uppercase text-white transition-all shrink-0 cursor-pointer active:scale-95"
          >
            <Moon className="w-3 h-3 text-[#00F0FF]" />
            <span className="text-zinc-400">{isRtl ? 'النوم:' : 'Sleep:'}</span>
            <span className="text-white">
              {metrics.hoursAsleep != null ? `${metrics.hoursAsleep.toFixed(1)}h` : '--'}
            </span>
          </button>

          {/* Caffeine Quick Button */}
          <button
            onClick={() => handleSend(isRtl ? 'متى يجب أن أتوقف عن شرب القهوة اليوم؟' : 'When should I cut caffeine today for optimal deep sleep?')}
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#16191E] border border-white/10 hover:border-[#FFDE00]/50 text-[11px] font-condensed font-black uppercase text-white transition-all shrink-0 cursor-pointer active:scale-95"
          >
            <Coffee className="w-3 h-3 text-[#FFDE00]" />
            <span className="text-[#FFDE00]">{isRtl ? 'حاسبة القهوة' : 'Caffeine Cutoff'}</span>
          </button>

          {/* Illness Warning Button */}
          <button
            onClick={() => handleSend(isRtl ? 'هل رصدت أي علامات تدل على إصابتي بزكام أو مرض؟' : 'Are there any early sickness or immune strain signs?')}
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#16191E] border border-white/10 hover:border-[#FF3344]/50 text-[11px] font-condensed font-black uppercase text-white transition-all shrink-0 cursor-pointer active:scale-95"
          >
            <ShieldAlert className="w-3 h-3 text-[#FF3344]" />
            <span className="text-[#FF3344]">{isRtl ? 'فحص المناعة' : 'Immune Check'}</span>
          </button>
        </div>

        {/* Optional Gemini API Key Drawer */}
        <AnimatePresence>
          {showKeyConfig && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              className="bg-[#0B0D10] border-b border-white/10 p-3.5 space-y-2.5 overflow-hidden text-xs"
            >
              <div className="flex items-center justify-between">
                <span className="font-bold text-white font-condensed uppercase tracking-wider flex items-center gap-1.5">
                  <Key className="w-3.5 h-3.5 text-[#00F0FF]" />
                  {isRtl ? 'إعداد مفتاح Google Gemini API (اختياري)' : 'Google Gemini API Key (Optional)'}
                </span>
                {keySavedFeedback && (
                  <span className="text-[10px] text-[#16EC06] font-bold flex items-center gap-1">
                    <Check className="w-3 h-3" /> {isRtl ? 'تم الحفظ' : 'Saved'}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-zinc-400 font-sans leading-relaxed">
                {isRtl
                  ? 'إذا تركت الحقل فارغاً، سيعمل المدرب تلقائياً بنسبة 100% دون اتصال وبلا إنترنت عبر محرك الذكاء الفسيولوجي المدمج.'
                  : 'Leave empty to run 100% offline with zero dependencies using the built-in clinical sports science engine.'}
              </p>
              <form onSubmit={handleSaveGeminiKey} className="flex gap-2">
                <input
                  type="password"
                  value={geminiKeyInput}
                  onChange={(e) => setGeminiKeyInput(e.target.value)}
                  placeholder="AIzaSy..."
                  className="flex-1 px-3 py-1.5 rounded-xl bg-zinc-900 border border-white/10 text-white font-mono text-xs focus:outline-none focus:border-[#00F0FF]"
                />
                <button
                  type="submit"
                  className="px-3.5 py-1.5 rounded-xl bg-[#00F0FF] text-black font-condensed font-bold uppercase hover:bg-cyan-300 transition-colors cursor-pointer"
                >
                  {isRtl ? 'حفظ' : 'Save'}
                </button>
              </form>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Prompt Category Filter Selector */}
        <div className="px-3 pt-2 pb-1 bg-[#101318] flex items-center gap-1.5 overflow-x-auto no-scrollbar border-b border-white/5">
          {(
            [
              { id: 'all', labelAr: 'الكل', labelEn: 'All' },
              { id: 'training', labelAr: 'التمرين 🏋️', labelEn: 'Training 🏋️' },
              { id: 'sleep', labelAr: 'النوم 🌙', labelEn: 'Sleep 🌙' },
              { id: 'recovery', labelAr: 'التعافي 🔋', labelEn: 'Recovery 🔋' },
              { id: 'nutrition', labelAr: 'التغذية 🥗', labelEn: 'Nutrition 🥗' },
              { id: 'vitals', labelAr: 'المناعة 🩺', labelEn: 'Vitals 🩺' },
            ] as Array<{ id: PromptCategory; labelAr: string; labelEn: string }>
          ).map((cat) => (
            <button
              key={cat.id}
              onClick={() => {
                hapticLight();
                setActiveCategory(cat.id);
              }}
              className={`px-3 py-1 rounded-full text-[10px] font-condensed font-black uppercase tracking-wider shrink-0 transition-all cursor-pointer ${
                activeCategory === cat.id
                  ? 'bg-white text-black shadow-sm font-black'
                  : 'bg-white/5 text-zinc-400 hover:text-white hover:bg-white/10'
              }`}
            >
              {isRtl ? cat.labelAr : cat.labelEn}
            </button>
          ))}
        </div>

        {/* Categorized Suggestion Chips */}
        <div className="p-2 pe-4 border-b border-white/5 bg-[#0F1216] overflow-x-auto flex gap-2 no-scrollbar">
          {categorizedPrompts[activeCategory].map((p, idx) => {
            const promptText = isRtl ? p.textAr : p.textEn;
            return (
              <button
                key={idx}
                onClick={() => handleSend(promptText)}
                disabled={isTyping}
                className="text-[11px] whitespace-nowrap bg-[#16191E] border border-white/10 hover:border-[#00F0FF]/40 hover:bg-[#1A1F26] px-3 py-1.5 rounded-full text-zinc-300 hover:text-white font-sans active:scale-95 transition-all text-start disabled:opacity-50 shrink-0 cursor-pointer"
              >
                {promptText}
              </button>
            );
          })}
        </div>

        {/* Message Thread */}
        <div className="flex-1 overflow-y-auto p-3.5 sm:p-4 space-y-3.5 no-scrollbar">
          {messages.map((m) => (
            <div
              key={m.id}
              className={`flex flex-col ${
                m.sender === 'user'
                  ? isRtl
                    ? 'items-start'
                    : 'items-end'
                  : isRtl
                  ? 'items-end'
                  : 'items-start'
              }`}
            >
              <div
                className={`max-w-[90%] sm:max-w-[85%] p-3.5 sm:p-4 rounded-2xl text-xs leading-relaxed text-start shadow-md ${
                  m.sender === 'user'
                    ? 'bg-gradient-to-r from-[#0093E9] to-[#00B4D8] text-white font-medium rounded-br-sm'
                    : 'bg-[#181C22] border border-white/10 text-zinc-200 rounded-bl-sm space-y-2'
                }`}
              >
                {/* Render Message Body with Interactive Action Pills */}
                {m.sender === 'coach' ? (
                  renderMessageContent(m)
                ) : (
                  <div className="whitespace-pre-line font-sans">{m.text}</div>
                )}

                {/* Source attribution and quick tools for coach response */}
                {m.sender === 'coach' && (
                  <div className="pt-2 border-t border-white/5 flex items-center justify-between text-[9px] text-zinc-500 font-mono">
                    <span className="flex items-center gap-1.5">
                      {m.source === 'cloud_gemini' ? (
                        <>
                          <Sparkles className="w-2.5 h-2.5 text-[#00F0FF]" />
                          <span className="text-[#00F0FF]">Google Gemini Flash</span>
                        </>
                      ) : (
                        <>
                          <Zap className="w-2.5 h-2.5 text-[#16EC06]" />
                          <span className="text-[#16EC06]">WHOOP Clinical Engine</span>
                        </>
                      )}
                    </span>

                    <div className="flex items-center gap-2">
                      {/* Copy message button */}
                      <button
                        onClick={() => copyToClipboard(m.text, m.id)}
                        className="hover:text-white transition-colors cursor-pointer"
                        title={isRtl ? 'نسخ الإجابة' : 'Copy'}
                      >
                        {copiedMessageId === m.id ? (
                          <Check className="w-3 h-3 text-[#16EC06]" />
                        ) : (
                          <Copy className="w-3 h-3" />
                        )}
                      </button>

                      {/* Read Aloud button */}
                      <button
                        onClick={() => readAloud(m.text)}
                        className="hover:text-white transition-colors cursor-pointer"
                        title={isRtl ? 'قراءة صوتية' : 'Read Aloud'}
                      >
                        <Volume2 className="w-3 h-3" />
                      </button>

                      <span dir="ltr">{m.timestamp}</span>
                    </div>
                  </div>
                )}
              </div>
              {m.sender === 'user' && (
                <span className="text-[9px] text-zinc-500 font-mono mt-1 px-1" dir="ltr">
                  {m.timestamp}
                </span>
              )}
            </div>
          ))}

          {/* Typing Indicator */}
          {isTyping && (
            <div className={`flex flex-col ${isRtl ? 'items-end' : 'items-start'}`}>
              <div className="p-3.5 rounded-2xl bg-[#181C22] border border-white/10 text-zinc-300 rounded-bl-sm flex items-center gap-2.5">
                <div className="flex gap-1">
                  <motion.span
                    animate={{ y: [0, -4, 0] }}
                    transition={{ repeat: Infinity, duration: 0.6, ease: 'easeInOut', delay: 0 }}
                    className="w-1.5 h-1.5 rounded-full bg-[#00F0FF]"
                  />
                  <motion.span
                    animate={{ y: [0, -4, 0] }}
                    transition={{ repeat: Infinity, duration: 0.6, ease: 'easeInOut', delay: 0.2 }}
                    className="w-1.5 h-1.5 rounded-full bg-[#16EC06]"
                  />
                  <motion.span
                    animate={{ y: [0, -4, 0] }}
                    transition={{ repeat: Infinity, duration: 0.6, ease: 'easeInOut', delay: 0.4 }}
                    className="w-1.5 h-1.5 rounded-full bg-[#FFDE00]"
                  />
                </div>
                <span className="text-[11px] font-sans text-zinc-400">
                  {isRtl ? 'WHOOP Coach يحلل بياناتك الحيوية وسجلاتك...' : 'WHOOP Coach is analyzing your live telemetry...'}
                </span>
              </div>
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>

        {/* Input Bar */}
        <div className="p-3 border-t border-white/5 bg-[#14171D]">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSend(input);
            }}
            className="flex items-center gap-2"
          >
            <div className="relative flex-1 flex items-center">
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    handleSend(input);
                  }
                }}
                disabled={isTyping}
                placeholder={
                  isListening
                    ? isRtl
                      ? '🎙️ جاري الاستماع... تحدث الآن'
                      : '🎙️ Listening... speak now'
                    : isRtl
                    ? 'اسأل مدرب WHOOP عن التمرين، النوم، القهوة...'
                    : 'Ask WHOOP about training, sleep, caffeine...'
                }
                className={`w-full ps-4 ${speechSupported ? 'pe-11' : 'pe-4'} py-2.5 rounded-full bg-[#0B0D10] border text-white text-xs placeholder:text-zinc-500 focus:outline-none text-start disabled:opacity-50 transition-colors ${
                  isListening
                    ? 'border-[#FF3344] ring-2 ring-[#FF3344]/30'
                    : 'border-white/10 focus:border-[#00F0FF]'
                }`}
              />

              {/* Speech-to-text Voice Button */}
              {speechSupported && (
                <button
                  type="button"
                  onClick={toggleVoiceInput}
                  className={`absolute end-2 p-1.5 rounded-full transition-all cursor-pointer ${
                    isListening
                      ? 'bg-[#FF3344] text-white animate-pulse shadow-md shadow-red-500/30'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                  title={isRtl ? 'إدخال صوتي' : 'Voice Input'}
                >
                  {isListening ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
                </button>
              )}
            </div>

            <button
              type="submit"
              disabled={!input.trim() || isTyping}
              className={`w-10 h-10 rounded-full flex items-center justify-center transition-all ${
                input.trim() && !isTyping
                  ? 'bg-white text-black hover:bg-zinc-200 active:scale-95 shadow-md shadow-white/10 cursor-pointer'
                  : 'bg-zinc-800 text-zinc-500 cursor-not-allowed opacity-50'
              }`}
            >
              <Send className={`w-4 h-4 stroke-[2.2] ${isRtl ? 'rotate-180' : ''}`} />
            </button>
          </form>
        </div>
      </SheetPanel>
    </SheetBackdrop>
  );
};
