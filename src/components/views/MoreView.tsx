import React, { useState } from 'react';
import type { UserSettings, SessionRecord, DeviceMetadata, GattServiceInfo, RawBlePacket } from '../../types/whoop';
import { storageService } from '../../services/StorageService';
import { StrapLabView } from './StrapLabView';
import {
  ChevronRight,
  ChevronLeft,
  Smartphone,
  User,
  Sliders,
  ShieldCheck,
  HelpCircle,
  Info,
  Download,
  Upload,
  RotateCcw,
  Save,
  Bell,
  CheckCircle2,
  Globe,
  Users,
  LogOut,
  Plus,
  X,
  Shield,
  Bluetooth,
  Sparkles,
  Wind,
  BookOpen,
  Moon,
  Vibrate,
  Cloud,
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { whoopBleEngine } from '../../services/whoopBleEngine';
import { useLanguage } from '../../i18n/LanguageContext';
import { useAuth } from '../../context/AuthContext';
import { whoopDb } from '../../services/whoopDatabase';
import { localDateKey } from '../../utils/dateKey';
import { getAthleteInitials } from '../../utils/initials';

interface MoreViewProps {
  settings: UserSettings;
  sessions: SessionRecord[];
  metadata: DeviceMetadata;
  services: GattServiceInfo[];
  packets: RawBlePacket[];
  onConnectBle: (mode?: 'filtered' | 'all') => void;
  onDisconnectBle: () => void;
  onClearPackets: () => void;
  onSaveSettings: (settings: UserSettings) => void;
  onResetDayCounters: () => void;
  onRefreshSessions: () => void;
  onOpenNotifications?: () => void;
  onAddAccount?: () => void;
  onOpenCoachChat?: () => void;
  onOpenBreathePacer?: () => void;
  onOpenDailyJournal?: () => void;
  onOpenSleepPlanner?: () => void;
  onOpenHapticAlarm?: () => void;
  onOpenCloudSync?: () => void;
}

type SubScreen = 'menu' | 'device' | 'account' | 'app_settings' | 'privacy' | 'tutorials' | 'about';

const MoreViewComponent: React.FC<MoreViewProps> = ({
  settings,
  sessions,
  metadata,
  services,
  packets,
  onConnectBle,
  onDisconnectBle,
  onClearPackets,
  onSaveSettings,
  onResetDayCounters,
  onRefreshSessions,
  onOpenNotifications,
  onAddAccount,
  onOpenCoachChat,
  onOpenBreathePacer,
  onOpenDailyJournal,
  onOpenSleepPlanner,
  onOpenHapticAlarm,
  onOpenCloudSync,
}) => {
  const { language, setLanguage, t, isRtl } = useLanguage();
  const { currentUser, profiles, switchUser, logout } = useAuth();
  const [subScreen, setSubScreen] = useState<SubScreen>('menu');
  const [form, setForm] = useState<UserSettings>({ ...settings });
  const [saveStatus, setSaveStatus] = useState<string | null>(null);
  const [importStatus, setImportStatus] = useState<string | null>(null);
  const [isSwitchAccountOpen, setIsSwitchAccountOpen] = useState(false);
  const [isLogoutConfirmOpen, setIsLogoutConfirmOpen] = useState(false);
  const [archivedCycleCount, setArchivedCycleCount] = useState<number>(() => {
    return storageService.getAllArchivedDates().length;
  });

  React.useEffect(() => {
    document.querySelector('main')?.scrollTo({ top: 0 });
  }, [subScreen]);

  React.useEffect(() => {
    whoopDb.getDailyRecordCount().then((count) => {
      setArchivedCycleCount(Math.max(count, storageService.getAllArchivedDates().length));
    }).catch(() => {});
  }, []);

  const handleTanaka = () => {
    const max = Math.round(208 - 0.7 * form.age);
    setForm((prev) => ({ ...prev, maxHr: max }));
  };

  const handleFox = () => {
    const max = Math.round(220 - form.age);
    setForm((prev) => ({ ...prev, maxHr: max }));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveSettings({ ...form, profileConfirmed: true });
    setSaveStatus(t('savedSuccessfully'));
    setTimeout(() => setSaveStatus(null), 2500);
  };

  const exportAllData = async () => {
    try {
      const dump = await whoopDb.exportDatabaseToJson();
      const blob = new Blob([dump], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `whoop-dexie-vault-${Date.now()}.json`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      const backup = {
        exportedAt: new Date().toISOString(),
        settings: form,
        sessions,
        daysHistory: storageService.getDaysHistory(),
      };
      const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `whoop-real-telemetry-backup-${Date.now()}.json`;
      a.click();
      URL.revokeObjectURL(url);
    }
  };

  const exportDaysToCSV = async () => {
    try {
      const csv = await whoopDb.exportDailyToCsv();
      const blob = new Blob([csv], { type: 'text/csv' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `whoop-history-${localDateKey()}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      const days = storageService.getDaysHistory();
      let csv = 'Date,Label,DayStrain,RecoveryScore,RecoveryCategory,RHR_BPM,HRV_RMSSD_ms,Calories,SleepHours,SleepNeededHours,DeepHours,RemHours,SleepEfficiency,Bedtime,WakeTime\n';
      days.forEach((d) => {
        csv += `${d.date},${d.label},${d.dayStrain},${d.recoveryScore ?? ''},${d.recoveryCategory},${d.rhr ?? ''},${d.hrv ?? ''},${d.activeCalories},${d.hoursAsleep ?? d.sleepHours ?? ''},${d.sleepNeedHours ?? d.sleepNeededHours ?? ''},${d.deepHours ?? ''},${d.remHours ?? ''},${d.sleepEfficiency ?? ''},${d.bedtime ?? ''},${d.wakeTime ?? ''}\n`;
      });
      const blob = new Blob([csv], { type: 'text/csv' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `whoop-history-${localDateKey()}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async (evt) => {
      try {
        const text = evt.target?.result as string;
        if (file.name.endsWith('.json')) {
          // Import into Dexie DB
          try {
            await whoopDb.importDatabaseFromJson(text);
          } catch {}

          const parsed = JSON.parse(text);
          if (parsed.daysHistory && Array.isArray(parsed.daysHistory)) {
            parsed.daysHistory.forEach((d: any) => {
              if (d.date) {
                storageService.saveRealDayState(d.date, {
                  dayStrain: d.dayStrain || 0,
                  recoveryScore: d.recoveryScore || null,
                  recoveryCategory: d.recoveryCategory || 'calibrating',
                  rhr: d.rhr || null,
                  hrv: d.hrv || null,
                  activeCalories: d.activeCalories || 0,
                  zoneSeconds: d.zoneSeconds || { 0: 0, 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 },
                  sleepHours: d.sleepHours ?? d.hoursAsleep ?? null,
                  sleepNeededHours: d.sleepNeededHours ?? d.sleepNeedHours ?? null,
                  deepHours: d.deepHours ?? null,
                  remHours: d.remHours ?? null,
                  sleepEfficiency: d.sleepEfficiency ?? null,
                  bedtime: d.bedtime ?? null,
                  wakeTime: d.wakeTime ?? null,
                });
              }
            });
          }
          if (parsed.settings) {
            onSaveSettings(parsed.settings);
            setForm(parsed.settings);
          }
          setImportStatus('JSON vault successfully imported!');
          onRefreshSessions();
        } else if (file.name.endsWith('.csv')) {
          const lines = text.split('\n');
          let importedCount = 0;
          const headers = lines[0].split(',').map((h) => h.trim().toLowerCase());
          const getColIdx = (name: string) => headers.findIndex((h) => h.includes(name));
          const dateIdx = getColIdx('date') !== -1 ? getColIdx('date') : 0;
          const strainIdx = getColIdx('strain') !== -1 ? getColIdx('strain') : 2;
          const recoveryIdx = getColIdx('recovery') !== -1 ? getColIdx('recovery') : 3;
          const rhrIdx = getColIdx('rhr') !== -1 ? getColIdx('rhr') : 5;
          const hrvIdx = getColIdx('hrv') !== -1 ? getColIdx('hrv') : 6;
          const calIdx = getColIdx('cal') !== -1 ? getColIdx('cal') : 7;
          const sleepHoursIdx = getColIdx('sleephour') !== -1 ? getColIdx('sleephour') : (getColIdx('asleep') !== -1 ? getColIdx('asleep') : 8);
          const sleepNeedIdx = getColIdx('sleepneed') !== -1 ? getColIdx('sleepneed') : 9;
          const deepIdx = getColIdx('deep') !== -1 ? getColIdx('deep') : 10;
          const remIdx = getColIdx('rem') !== -1 ? getColIdx('rem') : 11;
          const effIdx = getColIdx('efficiency') !== -1 ? getColIdx('efficiency') : 12;
          const bedIdx = getColIdx('bed') !== -1 ? getColIdx('bed') : 13;
          const wakeIdx = getColIdx('wake') !== -1 ? getColIdx('wake') : 14;

          lines.slice(1).forEach((line) => {
            const cols = line.split(',');
            if (cols.length >= 4 && cols[dateIdx]) {
              const date = cols[dateIdx].trim();
              const dayStrain = parseFloat(cols[strainIdx]) || 0;
              const recoveryScore = parseInt(cols[recoveryIdx], 10) || null;
              const rhr = parseInt(cols[rhrIdx], 10) || null;
              const hrv = parseInt(cols[hrvIdx], 10) || null;
              const cal = parseInt(cols[calIdx], 10) || 0;
              const sleepHours = cols[sleepHoursIdx] && cols[sleepHoursIdx].trim() ? parseFloat(cols[sleepHoursIdx]) : null;
              const sleepNeededHours = cols[sleepNeedIdx] && cols[sleepNeedIdx].trim() ? parseFloat(cols[sleepNeedIdx]) : null;
              const deepHours = cols[deepIdx] && cols[deepIdx].trim() ? parseFloat(cols[deepIdx]) : null;
              const remHours = cols[remIdx] && cols[remIdx].trim() ? parseFloat(cols[remIdx]) : null;
              const sleepEfficiency = cols[effIdx] && cols[effIdx].trim() ? parseInt(cols[effIdx], 10) : null;
              const bedtime = cols[bedIdx] && cols[bedIdx].trim() ? cols[bedIdx].trim() : null;
              const wakeTime = cols[wakeIdx] && cols[wakeIdx].trim() ? cols[wakeIdx].trim() : null;

              let cat: any = 'calibrating';
              if (recoveryScore !== null) {
                cat = recoveryScore >= 67 ? 'green' : recoveryScore >= 34 ? 'yellow' : 'red';
              }

              storageService.saveRealDayState(date, {
                dayStrain,
                recoveryScore,
                recoveryCategory: cat,
                rhr,
                hrv,
                activeCalories: cal,
                zoneSeconds: { 0: 0, 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 },
                sleepHours,
                sleepNeededHours,
                deepHours,
                remHours,
                sleepEfficiency,
                bedtime,
                wakeTime,
              });
              importedCount++;
            }
          });
          setImportStatus(`Successfully parsed ${importedCount} days from WHOOP CSV!`);
          onRefreshSessions();
        }
      } catch (err) {
        setImportStatus('Error parsing file: ' + String(err));
      }
      setTimeout(() => setImportStatus(null), 4000);
    };
    reader.readAsText(file);
  };

  return (
    <div className="space-y-4 pb-28 animate-in fade-in duration-300">
      {/* SubScreen Back Navigation */}
      {subScreen !== 'menu' && (
        <button
          onClick={() => setSubScreen('menu')}
          className="flex items-center gap-1.5 text-xs font-black uppercase tracking-wider font-condensed text-zinc-400 hover:text-white transition-colors pt-1"
        >
          <ChevronLeft className={`w-4 h-4 ${isRtl ? 'rotate-180' : ''}`} />
          <span>{isRtl ? 'العودة لقائمة المزيد' : 'BACK TO MORE MENU'}</span>
        </button>
      )}

      {/* 1. MAIN MENU SCREEN (02:43 in Video) */}
      {subScreen === 'menu' && (
        <div className="space-y-4">
          {/* USER PROFILE & MULTI-TENANT CARD */}
          <div className="p-4 rounded-[24px] bg-gradient-to-br from-[#161B23] via-[#12151A] to-[#0D1015] border border-white/10 shadow-xl space-y-3.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div
                  className="w-12 h-12 rounded-2xl flex items-center justify-center text-white font-extrabold text-base shadow-lg border border-white/20 select-none overflow-hidden"
                  style={{ backgroundColor: settings?.avatarColor || currentUser?.avatarColor || '#0093E9' }}
                >
                  {settings?.avatarUrl ? (<img src={settings.avatarUrl} alt={settings.name} className="w-full h-full object-cover rounded-2xl" />) : getAthleteInitials(currentUser?.fullName || settings.name)}
                </div>
                <div>
                  <div className="text-sm font-black text-white font-condensed tracking-wide flex items-center gap-2">
                    <span>{currentUser?.fullName || settings.name || 'WHOOP Athlete'}</span>
                    <span className="text-[9px] font-mono font-bold uppercase px-2 py-0.5 rounded-full bg-[#16EC06]/15 text-[#16EC06] border border-[#16EC06]/30">
                      {isRtl ? 'حساب نشط' : 'ACTIVE'}
                    </span>
                  </div>
                  <div className="text-[11px] text-zinc-400 font-mono">
                    {currentUser?.email || 'local@whoop.pulse'}
                  </div>
                </div>
              </div>

              {/* Paired Strap Badge */}
              <div className="flex flex-col items-end">
                <span className="text-[9px] font-mono text-zinc-500 uppercase tracking-wider font-bold">
                  {isRtl ? 'السوار المقترن' : 'PAIRED STRAP'}
                </span>
                <span className="text-[11px] font-mono font-bold text-[#00F0FF] flex items-center gap-1">
                  <Bluetooth className="w-3 h-3 text-[#00F0FF]" />
                  {currentUser?.pairedDeviceName || metadata.name || (isRtl ? 'غير مقترن' : 'No Strap')}
                </span>
              </div>
            </div>

            {/* Quick Actions: Switch User & Logout */}
            <div className="grid grid-cols-2 gap-2 pt-1 border-t border-white/5">
              <button
                type="button"
                onClick={() => setIsSwitchAccountOpen(true)}
                className="py-2.5 px-3 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-bold text-white uppercase font-condensed tracking-wider flex items-center justify-center gap-2 transition-all cursor-pointer"
              >
                <Users className="w-3.5 h-3.5 text-[#0093E9]" />
                <span>{isRtl ? 'تبديل الحساب' : 'Switch Account'}</span>
                <span className="text-[9px] font-mono bg-[#0093E9]/20 text-[#0093E9] px-1.5 py-0.5 rounded-full font-bold">
                  {profiles.length}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setIsLogoutConfirmOpen(true)}
                className="py-2.5 px-3 rounded-xl bg-red-500/10 hover:bg-red-500/20 border border-red-500/20 text-xs font-bold text-red-400 uppercase font-condensed tracking-wider flex items-center justify-center gap-2 transition-all cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5 text-red-400" />
                <span>{isRtl ? 'تسجيل الخروج' : 'Log Out'}</span>
              </button>
            </div>
          </div>

          <div className="p-4 rounded-[24px] bg-[#12151A] border border-white/5 space-y-1">
            <h2 className="text-xl font-bold text-white tracking-tight">{t('more')}</h2>
            <p className="text-xs text-zinc-400 font-sans">
              {isRtl
                ? 'إدارة سوار WHOOP 4.0 ومعدلاتك الحيوية وإعدادات اللغة ومستودع البيانات.'
                : 'Manage WHOOP 4.0 hardware, biometric baselines, language, and data.'}
            </p>
          </div>

          {/* 100% Offline PWA Ready Status Banner */}
          <div className="p-3.5 rounded-[20px] bg-gradient-to-r from-[#12151A] to-[#161B23] border border-[#16EC06]/30 flex items-center justify-between gap-3 shadow-lg">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-8 h-8 shrink-0 rounded-full bg-[#16EC06]/15 border border-[#16EC06]/30 flex items-center justify-center text-[#16EC06]">
                <CheckCircle2 className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-black uppercase font-condensed tracking-wider text-white flex items-center gap-1.5">
                  <span className="truncate">{isRtl ? 'جاهز للعمل دون إنترنت بالكامل' : '100% OFFLINE READY'}</span>
                  <span className="text-[10px] text-[#16EC06] font-bold shrink-0">✓</span>
                </div>
                <div className="text-[11px] text-zinc-400 font-mono leading-snug">
                  {isRtl
                    ? `${archivedCycleCount} دورة فسيولوجية محفوظة محلياً في الذاكرة`
                    : `${archivedCycleCount} physiological cycles stored on device`}
                </div>
              </div>
            </div>
            <span className="shrink-0 text-[10px] font-condensed font-black px-2 py-1 rounded-md bg-[#16EC06]/10 text-[#16EC06] border border-[#16EC06]/20">
              PWA
            </span>
          </div>

          {/* PHYSIOLOGICAL & AI TOOLS SECTION */}
          <div className="rounded-[24px] bg-[#12151A] border border-white/5 divide-y divide-white/5 overflow-hidden">
            <div className="px-4 py-2.5 bg-[#0F1216] border-b border-white/5">
              <span className="text-[10px] font-black uppercase tracking-wider text-zinc-400 font-condensed">
                {isRtl ? 'الأدوات الذكية والفسيولوجية' : 'PHYSIOLOGICAL & AI TOOLS'}
              </span>
            </div>

            {/* WHOOP COACH AI */}
            {onOpenCoachChat && (
              <button
                onClick={onOpenCoachChat}
                className="w-full p-4 flex items-center justify-between text-start hover:bg-[#161C24] transition-colors group cursor-pointer"
              >
                <div className="flex items-center gap-3.5">
                  <div className="w-10 h-10 rounded-2xl bg-[#00F0FF]/15 border border-[#00F0FF]/30 flex items-center justify-center text-[#00F0FF] group-hover:scale-105 transition-transform shadow-[0_0_10px_rgba(0,240,255,0.25)]">
                    <Sparkles className="w-5 h-5 text-[#00F0FF]" />
                  </div>
                  <div>
                    <div className="text-sm font-bold text-white font-sans flex items-center gap-1.5">
                      <span>{isRtl ? 'مدرب WHOOP الذكي (AI Coach)' : 'WHOOP Coach AI Assistant'}</span>
                      <span className="text-[9px] font-mono px-1.5 py-0.2 rounded bg-[#00F0FF]/20 text-[#00F0FF] font-bold">
                        AI
                      </span>
                    </div>
                    <div className="text-[11px] text-zinc-400 font-sans">
                      {isRtl ? 'تحليل فسيولوجي سريري وتوجيه تدريبي فوري' : 'Clinical sports physiology & instant workout guidance'}
                    </div>
                  </div>
                </div>
                <ChevronRight className={`w-4 h-4 text-zinc-500 group-hover:text-white transition-colors ${isRtl ? 'rotate-180' : ''}`} />
              </button>
            )}

            {/* HRV RESONANCE BREATHE PACER */}
            {onOpenBreathePacer && (
              <button
                onClick={onOpenBreathePacer}
                className="w-full p-4 flex items-center justify-between text-start hover:bg-[#161C24] transition-colors group cursor-pointer"
              >
                <div className="flex items-center gap-3.5">
                  <div className="w-10 h-10 rounded-2xl bg-[#00A3FF]/15 border border-[#00A3FF]/30 flex items-center justify-center text-[#00A3FF] group-hover:scale-105 transition-transform">
                    <Wind className="w-5 h-5 text-[#00A3FF]" />
                  </div>
                  <div>
                    <div className="text-sm font-bold text-white font-sans">
                      {isRtl ? 'جلسة تنفس الرنين (HRV Coherence)' : 'HRV Resonance Breathe Pacer'}
                    </div>
                    <div className="text-[11px] text-zinc-400 font-sans">
                      {isRtl ? 'تنفس مهدئ بتردد 0.1Hz لخفض التوتر وتنشيط العصب المبهم' : '0.1 Hz Guided breathing to down-regulate stress'}
                    </div>
                  </div>
                </div>
                <ChevronRight className={`w-4 h-4 text-zinc-500 group-hover:text-white transition-colors ${isRtl ? 'rotate-180' : ''}`} />
              </button>
            )}

            {/* DAILY JOURNAL */}
            {onOpenDailyJournal && (
              <button
                onClick={onOpenDailyJournal}
                className="w-full p-4 flex items-center justify-between text-start hover:bg-[#161C24] transition-colors group cursor-pointer"
              >
                <div className="flex items-center gap-3.5">
                  <div className="w-10 h-10 rounded-2xl bg-[#16EC06]/15 border border-[#16EC06]/30 flex items-center justify-center text-[#16EC06] group-hover:scale-105 transition-transform">
                    <BookOpen className="w-5 h-5 text-[#16EC06]" />
                  </div>
                  <div>
                    <div className="text-sm font-bold text-white font-sans">
                      {isRtl ? 'سجل WHOOP اليومي' : 'WHOOP Daily Journal'}
                    </div>
                    <div className="text-[11px] text-zinc-400 font-sans">
                      {isRtl ? 'تسجيل 15+ سلوك واحتساب أثرها على الاستشفاء' : 'Log 15+ daily behaviors & calculate recovery correlations'}
                    </div>
                  </div>
                </div>
                <ChevronRight className={`w-4 h-4 text-zinc-500 group-hover:text-white transition-colors ${isRtl ? 'rotate-180' : ''}`} />
              </button>
            )}

            {/* SLEEP PLANNER */}
            {onOpenSleepPlanner && (
              <button
                onClick={onOpenSleepPlanner}
                className="w-full p-4 flex items-center justify-between text-start hover:bg-[#161C24] transition-colors group cursor-pointer"
              >
                <div className="flex items-center gap-3.5">
                  <div className="w-10 h-10 rounded-2xl bg-[#7B61FF]/15 border border-[#7B61FF]/30 flex items-center justify-center text-[#00F0FF] group-hover:scale-105 transition-transform">
                    <Moon className="w-5 h-5 text-[#00F0FF]" />
                  </div>
                  <div>
                    <div className="text-sm font-bold text-white font-sans">
                      {isRtl ? 'مخطط النوم والمنبه الذكي' : 'Sleep Planner & Smart Alarm'}
                    </div>
                    <div className="text-[11px] text-zinc-400 font-sans">
                      {isRtl ? 'حاسبة وقت النوم وسد فجوة الإجهاد التراكمي' : 'Target bedtime calculator & strain debt compensation'}
                    </div>
                  </div>
                </div>
                <ChevronRight className={`w-4 h-4 text-zinc-500 group-hover:text-white transition-colors ${isRtl ? 'rotate-180' : ''}`} />
              </button>
            )}

            {/* SILENT HAPTIC ALARM */}
            {onOpenHapticAlarm && (
              <button
                onClick={onOpenHapticAlarm}
                className="w-full p-4 flex items-center justify-between text-start hover:bg-[#161C24] transition-colors group cursor-pointer"
              >
                <div className="flex items-center gap-3.5">
                  <div className="w-10 h-10 rounded-2xl bg-[#FFDE00]/15 border border-[#FFDE00]/30 flex items-center justify-center text-[#FFDE00] group-hover:scale-105 transition-transform">
                    <Vibrate className="w-5 h-5 text-[#FFDE00]" />
                  </div>
                  <div>
                    <div className="text-sm font-bold text-white font-sans">
                      {isRtl ? 'منبه اهتزاز السوار الصامت' : 'Silent Strap Haptic Alarm'}
                    </div>
                    <div className="text-[11px] text-zinc-400 font-sans">
                      {isRtl ? 'وقت محدد، هدف النوم، أو التعافي الأخضر' : 'Exact time, sleep need % or In-The-Green haptic wake'}
                    </div>
                  </div>
                </div>
                <ChevronRight className={`w-4 h-4 text-zinc-500 group-hover:text-white transition-colors ${isRtl ? 'rotate-180' : ''}`} />
              </button>
            )}

            {/* WHOOP CLOUD API SYNC */}
            {onOpenCloudSync && (
              <button
                onClick={onOpenCloudSync}
                className="w-full p-4 flex items-center justify-between text-start hover:bg-[#161C24] transition-colors group cursor-pointer"
              >
                <div className="flex items-center gap-3.5">
                  <div className="w-10 h-10 rounded-2xl bg-[#0093E9]/15 border border-[#0093E9]/30 flex items-center justify-center text-[#0093E9] group-hover:scale-105 transition-transform">
                    <Cloud className="w-5 h-5 text-[#0093E9]" />
                  </div>
                  <div>
                    <div className="text-sm font-bold text-white font-sans flex items-center gap-1.5">
                      <span>{isRtl ? 'مزامنة سحابة WHOOP الرسمية' : 'WHOOP Cloud API Sync'}</span>
                      <span className="text-[9px] font-mono px-1.5 py-0.2 rounded bg-[#0093E9]/20 text-[#0093E9] font-bold">
                        API v1
                      </span>
                    </div>
                    <div className="text-[11px] text-zinc-400 font-sans">
                      {isRtl ? 'ربط الحساب الرسمي عبر OAuth واستيراد جلسات النوم والتعافي' : 'Connect official OAuth & pull certified sleep/recovery cycles'}
                    </div>
                  </div>
                </div>
                <ChevronRight className={`w-4 h-4 text-zinc-500 group-hover:text-white transition-colors ${isRtl ? 'rotate-180' : ''}`} />
              </button>
            )}
          </div>

          <div className="rounded-[24px] bg-[#12151A] border border-white/5 divide-y divide-white/5 overflow-hidden">
            <div className="px-4 py-2.5 bg-[#0F1216] border-b border-white/5">
              <span className="text-[10px] font-black uppercase tracking-wider text-zinc-400 font-condensed">
                {isRtl ? 'إعدادات النظام والسوار' : 'SYSTEM & HARDWARE'}
              </span>
            </div>

            {/* DEVICE SETTINGS */}
            <button
              onClick={() => setSubScreen('device')}
              className="w-full p-4 flex items-center justify-between text-start hover:bg-[#161C24] transition-colors group"
            >
              <div className="flex items-center gap-3.5">
                <div className="w-10 h-10 rounded-2xl bg-[#0B0D10] border border-white/5 flex items-center justify-center text-white">
                  <Smartphone className="w-5 h-5 text-zinc-400 group-hover:text-white transition-colors" />
                </div>
                <div>
                  <div className="text-sm font-bold text-white font-sans">
                    {t('deviceSettings')}
                  </div>
                  <div className="text-[11px] text-zinc-400 font-mono">
                    {metadata.connected
                      ? `${metadata.name} (${t('connected')} • ${metadata.batteryLevel ?? '--'}%)`
                      : t('disconnected')}
                  </div>
                </div>
              </div>
              <ChevronRight className={`w-4 h-4 text-zinc-500 group-hover:text-white transition-colors ${isRtl ? 'rotate-180' : ''}`} />
            </button>

            {/* MY ACCOUNT */}
            <button
              onClick={() => setSubScreen('account')}
              className="w-full p-4 flex items-center justify-between text-start hover:bg-[#161C24] transition-colors group"
            >
              <div className="flex items-center gap-3.5">
                <div className="w-10 h-10 rounded-2xl bg-[#0B0D10] border border-white/5 flex items-center justify-center text-white">
                  <User className="w-5 h-5 text-zinc-400 group-hover:text-white transition-colors" />
                </div>
                <div>
                  <div className="text-sm font-bold text-white font-sans">
                    {t('myAccount')}
                  </div>
                  <div className="text-[11px] text-zinc-400 font-mono">
                    {settings.name || 'Athlete'} • {isRtl ? 'خط الأساس الفسيولوجي' : 'Baselines & Physiology'}
                  </div>
                </div>
              </div>
              <ChevronRight className={`w-4 h-4 text-zinc-500 group-hover:text-white transition-colors ${isRtl ? 'rotate-180' : ''}`} />
            </button>

            {/* APP SETTINGS & LANGUAGE */}
            <button
              onClick={() => setSubScreen('app_settings')}
              className="w-full p-4 flex items-center justify-between text-start hover:bg-[#161C24] transition-colors group"
            >
              <div className="flex items-center gap-3.5">
                <div className="w-10 h-10 rounded-2xl bg-[#0B0D10] border border-white/5 flex items-center justify-center text-white">
                  <Sliders className="w-5 h-5 text-zinc-400 group-hover:text-white transition-colors" />
                </div>
                <div>
                  <div className="text-sm font-bold text-white font-sans">
                    {t('appSettings')}
                  </div>
                  <div className="text-[11px] text-zinc-400 font-mono">
                    <span className="text-[#16EC06] font-bold">{language === 'ar' ? 'العربية' : 'English'}</span> • {isRtl ? 'تغيير اللغة، الإشعارات ومستودع البيانات' : 'Language, Notifications & Data'}
                  </div>
                </div>
              </div>
              <ChevronRight className={`w-4 h-4 text-zinc-500 group-hover:text-white transition-colors ${isRtl ? 'rotate-180' : ''}`} />
            </button>

            {/* PRIVACY SETTINGS */}
            <button
              onClick={() => setSubScreen('privacy')}
              className="w-full p-4 flex items-center justify-between text-start hover:bg-[#161C24] transition-colors group"
            >
              <div className="flex items-center gap-3.5">
                <div className="w-10 h-10 rounded-2xl bg-[#0B0D10] border border-white/5 flex items-center justify-center text-white">
                  <ShieldCheck className="w-5 h-5 text-zinc-400 group-hover:text-white transition-colors" />
                </div>
                <div>
                  <div className="text-sm font-bold text-white font-sans">
                    {t('privacy')}
                  </div>
                  <div className="text-[11px] text-zinc-400 font-mono">
                    {isRtl ? 'تخزين محلي آمن 100% بدون سحابة' : '100% Offline Local BLE Storage'}
                  </div>
                </div>
              </div>
              <ChevronRight className={`w-4 h-4 text-zinc-500 group-hover:text-white transition-colors ${isRtl ? 'rotate-180' : ''}`} />
            </button>

            {/* TUTORIALS */}
            <button
              onClick={() => setSubScreen('tutorials')}
              className="w-full p-4 flex items-center justify-between text-start hover:bg-[#161C24] transition-colors group"
            >
              <div className="flex items-center gap-3.5">
                <div className="w-10 h-10 rounded-2xl bg-[#0B0D10] border border-white/5 flex items-center justify-center text-white">
                  <HelpCircle className="w-5 h-5 text-zinc-400 group-hover:text-white transition-colors" />
                </div>
                <div>
                  <div className="text-sm font-bold text-white font-sans">
                    {t('tutorials')}
                  </div>
                  <div className="text-[11px] text-zinc-400 font-mono">
                    {isRtl ? 'ارتداء الحساس، تقلب النبض والشحن' : 'Sensor Placement, HRV & Charging'}
                  </div>
                </div>
              </div>
              <ChevronRight className={`w-4 h-4 text-zinc-500 group-hover:text-white transition-colors ${isRtl ? 'rotate-180' : ''}`} />
            </button>

            {/* ABOUT */}
            <button
              onClick={() => setSubScreen('about')}
              className="w-full p-4 flex items-center justify-between text-start hover:bg-[#161C24] transition-colors group"
            >
              <div className="flex items-center gap-3.5">
                <div className="w-10 h-10 rounded-2xl bg-[#0B0D10] border border-white/5 flex items-center justify-center text-white">
                  <Info className="w-5 h-5 text-zinc-400 group-hover:text-white transition-colors" />
                </div>
                <div>
                  <div className="text-sm font-bold text-white font-sans">
                    {t('about')}
                  </div>
                  <div className="text-[11px] text-zinc-400 font-mono">
                    WHOOP 4.0 Local Web Bluetooth
                  </div>
                </div>
              </div>
              <ChevronRight className={`w-4 h-4 text-zinc-500 group-hover:text-white transition-colors ${isRtl ? 'rotate-180' : ''}`} />
            </button>
          </div>

          {/* Official App Version Footer */}
          <div className="text-center py-4 space-y-1">
            <div className="text-xs font-mono font-bold text-zinc-500">
              LOCAL WEB BUILD · UNOFFICIAL
            </div>
            <div className="text-[10px] text-zinc-600 font-mono">
              Independent project · not affiliated with WHOOP
            </div>
          </div>
        </div>
      )}

      {/* 2. DEVICE SETTINGS SUB-SCREEN */}
      {subScreen === 'device' && (
        <StrapLabView
          metadata={metadata}
          services={services}
          packets={packets}
          onConnectBle={onConnectBle}
          onDisconnectBle={onDisconnectBle}
          onClearPackets={onClearPackets}
          onRefreshGattTree={() => whoopBleEngine.scanFullGattTree()}
        />
      )}

      {/* 3. MY ACCOUNT SUB-SCREEN (Biometrics Form) */}
      {subScreen === 'account' && (
        <div className="p-5 rounded-[24px] bg-[#12151A] border border-white/5 space-y-4">
          <div className="border-b border-white/5 pb-2">
            <h3 className="text-sm font-black uppercase tracking-wider text-white font-condensed">
              {t('biometricProfile')}
            </h3>
            <p className="text-xs text-zinc-400 font-sans mt-0.5">
              {t('biometricProfileDesc')}
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="text-[11px] font-black uppercase text-zinc-400 font-condensed block mb-1">
                  {t('athleteName')}
                </label>
                <input
                  type="text"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className="w-full bg-[#0B0D10] border border-white/10 rounded-xl px-3 py-2 text-xs font-mono text-white focus:outline-none focus:border-[#0093E9]"
                />
              </div>

              <div>
                <label className="text-[11px] font-black uppercase text-zinc-400 font-condensed block mb-1">
                  {t('genderLabel')}
                </label>
                <select
                  value={form.gender}
                  onChange={(e) => setForm({ ...form, gender: e.target.value as 'male' | 'female' })}
                  className="w-full bg-[#0B0D10] border border-white/10 rounded-xl px-3 py-2 text-xs font-mono text-white focus:outline-none focus:border-[#0093E9]"
                >
                  <option value="male">{t('male')}</option>
                  <option value="female">{t('female')}</option>
                </select>
              </div>

              <div>
                <label className="text-[11px] font-black uppercase text-zinc-400 font-condensed block mb-1">
                  {t('language')}
                </label>
                <select
                  value={language}
                  onChange={(e) => {
                    const l = e.target.value as 'ar' | 'en';
                    setLanguage(l);
                    setForm({ ...form, language: l });
                  }}
                  className="w-full bg-[#0B0D10] border border-white/10 rounded-xl px-3 py-2 text-xs font-mono text-white focus:outline-none focus:border-[#16EC06]"
                >
                  <option value="ar">العربية (Arabic)</option>
                  <option value="en">English (الإنجليزية)</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="text-[11px] font-black uppercase text-zinc-400 font-condensed block mb-1">
                  {t('ageYears')}
                </label>
                <input
                  type="number"
                  value={form.age}
                  onChange={(e) => setForm({ ...form, age: parseInt(e.target.value) || 25 })}
                  className="w-full bg-[#0B0D10] border border-white/10 rounded-xl px-2.5 py-2 text-xs font-mono text-white focus:outline-none focus:border-[#0093E9]"
                />
              </div>

              <div>
                <label className="text-[11px] font-black uppercase text-zinc-400 font-condensed block mb-1">
                  {t('weightKg')}
                </label>
                <input
                  type="number"
                  value={form.weightKg}
                  onChange={(e) => setForm({ ...form, weightKg: parseFloat(e.target.value) || 75 })}
                  className="w-full bg-[#0B0D10] border border-white/10 rounded-xl px-2.5 py-2 text-xs font-mono text-white focus:outline-none focus:border-[#0093E9]"
                />
              </div>

              <div>
                <label className="text-[11px] font-black uppercase text-zinc-400 font-condensed block mb-1">
                  {t('heightCm')}
                </label>
                <input
                  type="number"
                  value={form.heightCm ?? 178}
                  onChange={(e) => setForm({ ...form, heightCm: parseInt(e.target.value) || 178 })}
                  className="w-full bg-[#0B0D10] border border-white/10 rounded-xl px-2.5 py-2 text-xs font-mono text-white focus:outline-none focus:border-[#0093E9]"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-[11px] font-black uppercase text-zinc-400 font-condensed block mb-1">
                  {t('restingHrBaseline')}
                </label>
                <input
                  type="number"
                  value={form.restingHrBaseline}
                  onChange={(e) => setForm({ ...form, restingHrBaseline: parseInt(e.target.value) || 52 })}
                  className="w-full bg-[#0B0D10] border border-white/10 rounded-xl px-3 py-2 text-xs font-mono text-white focus:outline-none focus:border-[#0093E9]"
                />
              </div>

              <div>
                <label className="text-[11px] font-black uppercase text-zinc-400 font-condensed block mb-1">
                  {t('hrvBaseline')}
                </label>
                <input
                  type="number"
                  value={form.hrvBaseline}
                  onChange={(e) => setForm({ ...form, hrvBaseline: parseInt(e.target.value) || 65 })}
                  className="w-full bg-[#0B0D10] border border-white/10 rounded-xl px-3 py-2 text-xs font-mono text-white focus:outline-none focus:border-[#0093E9]"
                />
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-[11px] font-black uppercase text-zinc-400 font-condensed">
                  {t('maxHrBpm')}: {form.maxHr}
                </label>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={handleTanaka}
                    className="text-[9px] bg-[#222730] text-zinc-300 px-2 py-0.5 rounded font-mono hover:text-white"
                  >
                    {t('tanakaFormula')}
                  </button>
                  <button
                    type="button"
                    onClick={handleFox}
                    className="text-[9px] bg-[#222730] text-zinc-300 px-2 py-0.5 rounded font-mono hover:text-white"
                  >
                    {t('foxFormula')}
                  </button>
                </div>
              </div>
              <input
                type="number"
                value={form.maxHr}
                onChange={(e) => setForm({ ...form, maxHr: parseInt(e.target.value) || 190 })}
                className="w-full bg-[#0B0D10] border border-white/10 rounded-xl px-3 py-2 text-xs font-mono text-white focus:outline-none focus:border-[#0093E9]"
              />
            </div>

            <button
              type="submit"
              className="w-full py-3 rounded-xl bg-white hover:bg-zinc-200 text-black font-condensed font-black uppercase tracking-wider text-xs flex items-center justify-center gap-2 shadow-lg transition-colors"
            >
              <Save className="w-4 h-4" />
              <span>{t('saveBiometrics')}</span>
            </button>

            {saveStatus && (
              <div className="p-2.5 rounded-xl bg-[#0D2E1C] border border-[#16EC06]/30 text-xs text-[#16EC06] text-center font-mono font-bold">
                {saveStatus}
              </div>
            )}
          </form>
        </div>
      )}

      {/* 4. APP SETTINGS & DATA VAULT SUB-SCREEN */}
      {subScreen === 'app_settings' && (
        <div className="space-y-4">
          {/* Language Preference Card (خيار اللغة) */}
          <div className="p-4 rounded-[24px] bg-[#12151A] border border-white/5 space-y-3">
            <div className="flex items-center justify-between border-b border-white/5 pb-2.5">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-[#222730] flex items-center justify-center text-[#16EC06]">
                  <Globe className="w-5 h-5" />
                </div>
                <div>
                  <div className="text-xs font-bold text-white uppercase font-sans">
                    {isRtl ? 'اللغة' : 'Language'}
                  </div>
                  <div className="text-[10px] text-zinc-400 font-sans">
                    {isRtl ? 'اختر لغة واجهة التطبيق' : 'Choose app display language'}
                  </div>
                </div>
              </div>
              <span className="text-xs font-bold font-condensed px-2.5 py-0.5 rounded-full bg-[#16EC06]/15 text-[#16EC06] border border-[#16EC06]/30">
                {language === 'ar' ? 'العربية' : 'English'}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2 pt-1">
              {/* Arabic Option */}
              <button
                type="button"
                onClick={() => setLanguage('ar')}
                className={`p-3.5 rounded-xl border text-start transition-all flex items-center justify-between ${
                  language === 'ar'
                    ? 'bg-[#16EC06]/10 border-[#16EC06]/40 text-white shadow-lg shadow-emerald-500/10 ring-1 ring-[#16EC06]/40'
                    : 'bg-[#1A1F26] border-white/5 text-zinc-400 hover:text-white hover:bg-[#222832]'
                }`}
              >
                <div>
                  <div className="text-sm font-black font-condensed">العربية</div>
                  <div className="text-[10px] font-mono text-zinc-400" dir="ltr">RTL</div>
                </div>
                {language === 'ar' && <CheckCircle2 className="w-4 h-4 text-[#16EC06]" />}
              </button>

              {/* English Option */}
              <button
                type="button"
                onClick={() => setLanguage('en')}
                className={`p-3.5 rounded-xl border text-start transition-all flex items-center justify-between ${
                  language === 'en'
                    ? 'bg-[#0093E9]/10 border-[#0093E9]/40 text-white shadow-lg shadow-cyan-500/10 ring-1 ring-[#0093E9]/40'
                    : 'bg-[#1A1F26] border-white/5 text-zinc-400 hover:text-white hover:bg-[#222832]'
                }`}
              >
                <div>
                  <div className="text-sm font-black font-condensed">English</div>
                  <div className="text-[10px] font-mono text-zinc-400" dir="ltr">LTR</div>
                </div>
                {language === 'en' && <CheckCircle2 className="w-4 h-4 text-[#0093E9]" />}
              </button>
            </div>
          </div>

          {/* Notifications Quick Link */}
          <div className="p-4 rounded-[24px] bg-[#12151A] border border-white/5 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-[#222730] flex items-center justify-center text-[#0093E9]">
                <Bell className="w-4 h-4" />
              </div>
              <div>
                <div className="text-xs font-bold text-white uppercase font-sans">{t('notificationCenter')}</div>
                <div className="text-[10px] text-zinc-400 font-sans">
                  {isRtl ? 'اختبار الأصوات والاهتزازات والتنبيهات الذكية' : 'Test chimes, haptics and push alerts'}
                </div>
              </div>
            </div>
            <button
              onClick={onOpenNotifications}
              className="px-3 py-1.5 rounded-full bg-white text-black font-condensed font-black text-xs uppercase"
            >
              {isRtl ? 'فتح' : 'Open'}
            </button>
          </div>

          {/* Official WHOOP CSV & JSON Vault */}
          <div className="p-4 rounded-[24px] bg-[#12151A] border border-white/5 space-y-3">
            <div className="border-b border-white/5 pb-2">
              <h3 className="text-xs font-black uppercase tracking-wider text-white font-condensed">
                {t('dataVault')}
              </h3>
              <p className="text-[11px] text-zinc-400 font-sans mt-0.5">
                {isRtl
                  ? 'استيراد سجلات WHOOP الرسمية أو تصدير بياناتك الحيوية المحلية.'
                  : 'Ingest historical official WHOOP export archives or export local telemetry.'}
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={exportDaysToCSV}
                className="p-3 rounded-xl bg-[#1A1F26] hover:bg-[#222832] border border-white/5 text-start text-xs font-condensed font-black uppercase text-white flex items-center gap-2"
              >
                <Download className="w-3.5 h-3.5 text-[#0093E9]" />
                <span>{t('exportCsv')}</span>
              </button>

              <button
                onClick={exportAllData}
                className="p-3 rounded-xl bg-[#1A1F26] hover:bg-[#222832] border border-white/5 text-start text-xs font-condensed font-black uppercase text-white flex items-center gap-2"
              >
                <Download className="w-3.5 h-3.5 text-[#16EC06]" />
                <span>{t('backupJson')}</span>
              </button>
            </div>

            <div className="pt-2">
              <label className="w-full p-3 rounded-xl bg-[#0B0D10] border border-dashed border-white/20 hover:border-[#0093E9] text-center cursor-pointer block transition-colors">
                <Upload className="w-4 h-4 text-zinc-400 mx-auto mb-1" />
                <span className="text-xs font-black uppercase tracking-wider text-zinc-300 font-condensed block">
                  {t('importWhoop')}
                </span>
                <span className="text-[10px] text-zinc-500 font-mono block mt-0.5">
                  {isRtl ? 'انقر أو اسحب ملف التصدير الرسمي' : 'Click or drag official export file'}
                </span>
                <input
                  type="file"
                  accept=".csv,.json"
                  onChange={handleFileUpload}
                  className="hidden"
                />
              </label>
            </div>

            {importStatus && (
              <div className="p-2.5 rounded-xl bg-[#0D2E1C] border border-[#16EC06]/30 text-xs text-[#16EC06] text-center font-mono font-bold">
                {importStatus}
              </div>
            )}
          </div>

          {/* Reset Day Counters */}
          <div className="p-4 rounded-[24px] bg-[#12151A] border border-white/5 flex items-center justify-between">
            <div>
              <div className="text-xs font-bold text-white font-sans uppercase">{t('resetTodayStrain')}</div>
              <div className="text-[10px] text-zinc-500 font-sans">
                {isRtl ? 'تصفير تراكم إجهاد اليوم TRIMP' : 'Clear daily TRIMP accumulator'}
              </div>
            </div>
            <button
              onClick={onResetDayCounters}
              className="px-3 py-1.5 rounded-full bg-[#FF3344]/20 border border-[#FF3344]/40 text-[#FF3344] text-xs font-condensed font-black uppercase hover:bg-[#FF3344]/30"
            >
              {t('reset')}
            </button>
          </div>
        </div>
      )}

      {/* 5. PRIVACY SUB-SCREEN */}
      {subScreen === 'privacy' && (
        <div className="p-5 rounded-[24px] bg-[#12151A] border border-white/5 space-y-3">
          <div className="flex items-center gap-2 text-sm font-black uppercase tracking-wider text-white font-condensed">
            <ShieldCheck className="w-5 h-5 text-[#16EC06]" />
            <span>{t('privacyTitle')}</span>
          </div>
          <p className="text-xs text-zinc-300 font-sans leading-relaxed">
            {t('privacySubtitle')}
          </p>
        </div>
      )}

      {/* 6. TUTORIALS SUB-SCREEN */}
      {subScreen === 'tutorials' && (
        <div className="space-y-3">
          <div className="p-4 rounded-2xl bg-[#12151A] border border-white/5 space-y-1.5">
            <h4 className="text-xs font-bold text-white font-sans uppercase">
              {isRtl ? '1. طريقة الارتداء الصحيحة للسوار' : '1. Proper Strap Placement'}
            </h4>
            <p className="text-xs text-zinc-400 font-sans leading-relaxed">
              {isRtl
                ? 'ارتدِ سوار WHOOP 4.0 على مسافة بوصة واحدة فوق عظمة المعصم. اجعل الحزام محكماً حتى تظل أضواء الحساسات الخضراء وتحت الحمراء ملامسة للجلد بثبات أثناء الحركة.'
                : 'Wear the WHOOP 4.0 one inch above your wrist bone. Keep the band snug so green/infrared optical LEDs remain firmly against skin during heavy movement.'}
            </p>
          </div>
          <div className="p-4 rounded-2xl bg-[#12151A] border border-white/5 space-y-1.5">
            <h4 className="text-xs font-bold text-white font-sans uppercase">
              {isRtl ? '2. فهم العلاقة بين HRV ونبض الراحة RHR' : '2. Understanding HRV vs. RHR'}
            </h4>
            <p className="text-xs text-zinc-400 font-sans leading-relaxed">
              {isRtl
                ? 'يعكس تباين معدل ضربات القلب (HRV) مرونة جهازك العصبي الذاتي. عندما ينخفض نبض الراحة ويرتفع HRV، يكون جسمك في أوج الاستعداد للجهد والتدريب المكثف.'
                : 'HRV reflects autonomic resilience. When resting heart rate drops and HRV rises, your body is ready for peak training exertion.'}
            </p>
          </div>
        </div>
      )}

      {/* 7. ABOUT SUB-SCREEN */}
      {subScreen === 'about' && (
        <div className="p-5 rounded-[24px] bg-[#12151A] border border-white/5 space-y-3 text-center">
          <div className="w-12 h-12 rounded-full bg-[#161C24] mx-auto flex items-center justify-center text-white font-black font-condensed text-xl">
            W
          </div>
          <h3 className="text-sm font-bold text-white font-sans uppercase">
            {t('aboutTitle')}
          </h3>
          <p className="text-xs text-zinc-400 font-sans leading-relaxed">
            {t('aboutDesc')}
          </p>
          <div className="pt-2 text-[10px] text-zinc-500 font-mono">
            LOCAL WEB BUILD · UNOFFICIAL
          </div>
        </div>
      )}

      {/* SWITCH ACCOUNT MODAL */}
      <AnimatePresence>
        {isSwitchAccountOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-6"
          >
            <motion.div
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              className="w-full max-w-sm bg-[#161A22] border border-white/10 rounded-3xl p-6 shadow-2xl relative"
            >
              <button
                type="button"
                onClick={() => setIsSwitchAccountOpen(false)}
                className="absolute top-4 end-4 w-8 h-8 rounded-full bg-white/5 flex items-center justify-center text-zinc-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>

              <div className="w-10 h-10 rounded-2xl bg-[#0093E9]/20 border border-[#0093E9]/40 flex items-center justify-center mb-3 text-[#00F0FF]">
                <Users className="w-5 h-5" />
              </div>

              <h3 className="text-lg font-bold text-white font-sans">
                {isRtl ? 'تبديل الحساب' : 'Switch Account'}
              </h3>
              <p className="mt-1 text-xs text-zinc-400 leading-relaxed font-sans">
                {isRtl
                  ? 'اختر أحد الملفات الشخصية المسجلة على هذا الجهاز أو أضف حساباً لصديق.'
                  : 'Select a profile registered on this device or add an account for a friend.'}
              </p>

              {/* Profiles List */}
              <div className="mt-4 space-y-2 max-h-60 overflow-y-auto no-scrollbar">
                {profiles.map((p) => {
                  const isActive = p.id === currentUser?.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={async () => {
                        if (!isActive) {
                          await switchUser(p.id);
                          setForm(storageService.getUserSettings());
                          onRefreshSessions();
                        }
                        setIsSwitchAccountOpen(false);
                      }}
                      className={`w-full p-3 rounded-2xl border text-start flex items-center justify-between transition-all cursor-pointer ${
                        isActive
                          ? 'bg-[#0093E9]/15 border-[#0093E9]/50 shadow-md ring-1 ring-[#0093E9]/40'
                          : 'bg-[#12151B] border-white/5 hover:bg-[#1A202A] hover:border-white/10'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className="w-10 h-10 rounded-xl flex items-center justify-center text-white font-extrabold text-sm flex-shrink-0"
                          style={{ backgroundColor: p.avatarColor || '#0093E9' }}
                        >
                          {(p.fullName || 'W').charAt(0).toUpperCase()}
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-white font-sans truncate">
                            {p.fullName || 'Athlete'}
                          </div>
                          <div className="text-[10px] text-zinc-400 font-mono truncate">
                            {p.email}
                          </div>
                        </div>
                      </div>

                      {isActive ? (
                        <span className="text-[10px] font-mono font-bold text-[#16EC06] bg-[#16EC06]/15 border border-[#16EC06]/30 px-2 py-0.5 rounded-full flex-shrink-0">
                          {isRtl ? 'الحالي' : 'ACTIVE'}
                        </span>
                      ) : (
                        <span className="text-[10px] font-mono text-zinc-500 flex-shrink-0">
                          {p.pairedDeviceName || (isRtl ? 'سوار آخر' : 'Other Strap')}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Add New User / Friend Button */}
              <button
                type="button"
                onClick={() => {
                  setIsSwitchAccountOpen(false);
                  if (onAddAccount) onAddAccount();
                }}
                className="mt-4 w-full py-3 rounded-2xl bg-white/5 hover:bg-white/10 border border-dashed border-white/20 text-xs font-bold text-white uppercase tracking-wider flex items-center justify-center gap-2 transition-all cursor-pointer"
              >
                <Plus className="w-4 h-4 text-[#00F0FF]" />
                <span>{isRtl ? '+ إضافة حساب جديد / صديق' : '+ Add New Profile / Friend'}</span>
              </button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* LOGOUT CONFIRMATION MODAL */}
      <AnimatePresence>
        {isLogoutConfirmOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-6"
          >
            <motion.div
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              className="w-full max-w-sm bg-[#161A22] border border-white/10 rounded-3xl p-6 shadow-2xl relative"
            >
              <div className="w-10 h-10 rounded-2xl bg-red-500/20 border border-red-500/40 flex items-center justify-center mb-3 text-red-400">
                <LogOut className="w-5 h-5" />
              </div>

              <h3 className="text-lg font-bold text-white font-sans">
                {isRtl ? 'تسجيل الخروج من الحساب؟' : 'Log Out of Profile?'}
              </h3>
              <p className="mt-1.5 text-xs text-zinc-300 leading-relaxed font-sans">
                {isRtl
                  ? 'بياناتك الحيوية وأرشيفك الفسيولوجي سيبقيان محفوظين بأمان في ذاكرة جهازك. يمكنك تسجيل الدخول مجدداً ببريدك وكلمة السر.'
                  : 'Your physiological archives remain securely saved in your local device vault. You can log back in at any time with your credentials.'}
              </p>

              <div className="grid grid-cols-2 gap-2 mt-5">
                <button
                  type="button"
                  onClick={() => setIsLogoutConfirmOpen(false)}
                  className="py-3 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-bold text-white uppercase tracking-wider font-sans cursor-pointer"
                >
                  {isRtl ? 'إلغاء' : 'Cancel'}
                </button>

                <button
                  type="button"
                  onClick={async () => {
                    setIsLogoutConfirmOpen(false);
                    await logout();
                  }}
                  className="py-3 rounded-xl bg-red-600 hover:bg-red-500 text-xs font-bold text-white uppercase tracking-wider font-sans cursor-pointer"
                >
                  {isRtl ? 'تأكيد الخروج' : 'Log Out'}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

export const MoreView = React.memo(MoreViewComponent);
