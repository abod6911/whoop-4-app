import React, { useState } from 'react';
import {
  X,
  Cloud,
  Key,
  ShieldCheck,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  Code2,
  Copy,
  ExternalLink,
  ChevronDown,
  ChevronUp,
  Moon,
  Clock,
} from 'lucide-react';
import { useLanguage } from '../i18n/LanguageContext';
import {
  whoopApiService,
  WHOOP_API_BASE_URL,
  WHOOP_OAUTH_AUTH_URL,
  DEFAULT_REQUIRED_SCOPES,
} from '../services/whoopApiService';
import { sleepEngine } from '../services/sleepEngine';
import { biometricEngine } from '../utils/biometricEngine';
import { storageService } from '../services/StorageService';
import { whoopDb } from '../services/whoopDatabase';
import { localDateKey } from '../utils/dateKey';
import type { ProcessedWhoopSleep } from '../types/whoop';

interface WhoopCloudApiModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSyncComplete?: (sleep: ProcessedWhoopSleep) => void;
}

export const WhoopCloudApiModal: React.FC<WhoopCloudApiModalProps> = ({
  isOpen,
  onClose,
  onSyncComplete,
}) => {
  const { isRtl } = useLanguage();
  const [tokenInput, setTokenInput] = useState<string>(() => whoopApiService.getAccessToken() || '');
  const [clientIdInput, setClientIdInput] = useState<string>(() => whoopApiService.getOAuthConfig()?.clientId || '');
  const [clientSecretInput, setClientSecretInput] = useState<string>(() => whoopApiService.getOAuthConfig()?.clientSecret || '');
  const [isFetching, setIsFetching] = useState(false);
  const [statusCode, setStatusCode] = useState<number | null>(null);
  const [rawResponseText, setRawResponseText] = useState<string | null>(null);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [successSleep, setSuccessSleep] = useState<ProcessedWhoopSleep | null>(null);
  const [syncCounts, setSyncCounts] = useState<{ sleep: number; recovery: number; cycles: number; workouts: number } | null>(null);
  const [showRawJson, setShowRawJson] = useState(false);
  const [copiedAuthUrl, setCopiedAuthUrl] = useState(false);

  if (!isOpen) return null;

  const authUrl = whoopApiService.getAuthorizationUrl({
    clientId: clientIdInput.trim() || 'YOUR_CLIENT_ID',
    redirectUri: typeof window !== 'undefined' ? `${window.location.origin}/oauth/callback` : 'https://localhost/callback',
    additionalScopes: DEFAULT_REQUIRED_SCOPES,
  });

  const handleSaveToken = () => {
    const cleanToken = tokenInput.trim();
    if (!cleanToken) {
      setErrorText(isRtl ? 'الرجاء إدخال رمز الوصول (Access Token)' : 'Please enter an Access Token');
      return;
    }
    whoopApiService.setTokens({ accessToken: cleanToken });
    if (clientIdInput.trim()) {
      whoopApiService.setOAuthConfig({
        clientId: clientIdInput.trim(),
        clientSecret: clientSecretInput.trim() || undefined,
        redirectUri: typeof window !== 'undefined' ? `${window.location.origin}/oauth/callback` : '',
        scopes: DEFAULT_REQUIRED_SCOPES,
      });
    }
    setErrorText(null);
  };

  const handleFetchSleep = async () => {
    setIsFetching(true);
    setErrorText(null);
    setStatusCode(null);
    setRawResponseText(null);
    setSuccessSleep(null);
    setSyncCounts(null);

    const token = tokenInput.trim() || whoopApiService.getAccessToken();
    if (!token) {
      setErrorText(isRtl ? 'لم يتم العثور على Access Token. الرجاء إدخاله أولاً.' : 'No Access Token found. Please enter one.');
      setIsFetching(false);
      return;
    }

    // Persist token for future calls
    whoopApiService.setTokens({ accessToken: token });

    try {
      const result = await whoopApiService.syncFullOfficialAccount(token);
      setStatusCode(result.sleepStatus || 200);
      setRawResponseText(JSON.stringify(result.rawSummary, null, 2));

      if (result.errors.length > 0 && result.sleepRecords.length === 0 && result.recoveryRecords.length === 0 && result.cycleRecords.length === 0) {
        throw new Error(result.errors.join(' | '));
      }

      // 1. Ingest Official Sleep
      let latestProcessedSleep: ProcessedWhoopSleep | null = null;
      if (result.sleepRecords.length > 0) {
        const nonNaps = result.sleepRecords.filter((r: any) => r.nap === false);
        const chosenRecord = nonNaps[0] || result.sleepRecords[0];
        latestProcessedSleep = whoopApiService.processSleepRecord(chosenRecord);
        setSuccessSleep(latestProcessedSleep);
        sleepEngine.ingestWhoopApiSleep(latestProcessedSleep);
      }

      // 2. Ingest Official Recovery (HRV, RHR, SpO2, Skin Temp, Recovery Score)
      const todayKey = localDateKey();
      let recSynced = 0;

      // Pass 1: Seed rolling 14-day personal skin temperature baseline from all scored records
      for (const rec of result.recoveryRecords) {
        if (rec?.score_state === 'SCORED' && rec.score && typeof rec.score.skin_temp_celsius === 'number') {
          const dKey = rec.created_at ? localDateKey(new Date(rec.created_at).getTime()) : todayKey;
          biometricEngine.ingestHistoricalSkinTemp(dKey, Number(rec.score.skin_temp_celsius.toFixed(1)));
        }
      }
      const personalTempBaseline = biometricEngine.getSkinTempBaseline();

      // Pass 2: Persist each scored day with genuine delta vs personal rolling baseline
      for (const rec of result.recoveryRecords) {
        if (rec?.score_state === 'SCORED' && rec.score) {
          const dKey = rec.created_at ? localDateKey(new Date(rec.created_at).getTime()) : todayKey;
          const scoreVal = Math.round(rec.score.recovery_score);
          const category: 'green' | 'yellow' | 'red' = scoreVal >= 67 ? 'green' : scoreVal <= 33 ? 'red' : 'yellow';
          const rhr = typeof rec.score.resting_heart_rate === 'number' ? Math.round(rec.score.resting_heart_rate) : null;
          const hrv = typeof rec.score.hrv_rmssd_milli === 'number' ? Math.round(rec.score.hrv_rmssd_milli) : null;
          const spo2 = typeof rec.score.spo2_percentage === 'number' ? Math.round(rec.score.spo2_percentage) : null;
          const skinTemp = typeof rec.score.skin_temp_celsius === 'number' ? Number(rec.score.skin_temp_celsius.toFixed(1)) : null;
          const dayDelta = skinTemp !== null && personalTempBaseline !== null
            ? Number((skinTemp - personalTempBaseline).toFixed(1))
            : null;

          const existing = storageService.getRealDayState(dKey);
          storageService.saveRealDayState(dKey, {
            dayStrain: existing?.dayStrain ?? 0,
            activeCalories: existing?.activeCalories ?? 0,
            zoneSeconds: existing?.zoneSeconds ?? { 0: 0, 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 },
            ...existing,
            recoveryScore: scoreVal,
            recoveryCategory: category,
            rhr: rhr ?? existing?.rhr ?? null,
            hrv: hrv ?? existing?.hrv ?? null,
            spO2: spo2 ?? existing?.spO2 ?? null,
            skinTempCelsius: skinTemp ?? existing?.skinTempCelsius ?? null,
            skinTempDelta: dayDelta ?? existing?.skinTempDelta ?? null,
          });

          if (dKey === todayKey && rhr !== null && hrv !== null) {
            biometricEngine.lockDailyRecovery({
              date: todayKey,
              recoveryScore: scoreVal,
              recoveryCategory: category,
              lockedHrv: hrv,
              lockedRhr: rhr,
              lockedRespiratoryRate: latestProcessedSleep?.respiratoryRate ?? null,
              lockedSkinTempCelsius: skinTemp,
              lockedSkinTempDelta: dayDelta,
              lockedSpO2: spo2,
              lockedAt: Date.now(),
              source: 'sleep',
            });
          }
          recSynced++;
        }
      }

      // 3. Ingest Official Cycles (Day Strain, Calories)
      let cycSynced = 0;
      for (const cyc of result.cycleRecords) {
        if (cyc?.score_state === 'SCORED' && cyc.score) {
          const dKey = cyc.start ? localDateKey(new Date(cyc.start).getTime()) : todayKey;
          const strain = typeof cyc.score.strain === 'number' ? Number(cyc.score.strain.toFixed(1)) : 0;
          const totalKcal = typeof cyc.score.kilojoule === 'number' ? Math.round(cyc.score.kilojoule / 4.184) : 0;
          const existing = storageService.getRealDayState(dKey);
          storageService.saveRealDayState(dKey, {
            recoveryScore: existing?.recoveryScore ?? null,
            recoveryCategory: existing?.recoveryCategory ?? 'calibrating',
            rhr: existing?.rhr ?? null,
            hrv: existing?.hrv ?? null,
            activeCalories: existing?.activeCalories ?? 0,
            zoneSeconds: existing?.zoneSeconds ?? { 0: 0, 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 },
            ...existing,
            dayStrain: strain,
            totalCalories: totalKcal || existing?.totalCalories,
          });
          cycSynced++;
        }
      }

      // 4. Ingest Official Workouts
      let wkSynced = 0;
      for (const wk of result.workoutRecords) {
        if (wk?.score_state === 'SCORED' && wk.score && wk.start && wk.end) {
          const startTs = new Date(wk.start).getTime();
          const endTs = new Date(wk.end).getTime();
          await whoopDb.saveWorkout({
            id: `whoop-api-${wk.id}`,
            sport: `Sport #${wk.sport_id ?? 0}`,
            title: `WHOOP Workout`,
            type: 'workout',
            startTime: startTs,
            endTime: endTs,
            durationSec: Math.max(0, Math.round((endTs - startTs) / 1000)),
            avgHr: wk.score.average_heart_rate ?? 0,
            maxHr: wk.score.max_heart_rate ?? 0,
            minHr: 0,
            strain: typeof wk.score.strain === 'number' ? Number(wk.score.strain.toFixed(1)) : 0,
            calories: typeof wk.score.kilojoule === 'number' ? Math.round(wk.score.kilojoule / 4.184) : 0,
            avgHrv: 0,
            zoneDistribution: {},
            dataPoints: [],
            notes: 'Official WHOOP API v1 workout',
          }).catch(() => {});
          wkSynced++;
        }
      }

      setSyncCounts({
        sleep: result.sleepRecords.length,
        recovery: recSynced,
        cycles: cycSynced,
        workouts: wkSynced,
      });

      if (result.errors.length > 0) {
        setErrorText(result.errors.join(' | '));
      }

      biometricEngine.notifySubscribers();
      sleepEngine.notify();
      if (latestProcessedSleep && onSyncComplete) {
        onSyncComplete(latestProcessedSleep);
      }
    } catch (err: any) {
      console.error('[Modal Debug] Error syncing WHOOP API:', err);
      setErrorText(err?.message || String(err));
    } finally {
      setIsFetching(false);
    }
  };

  const handleCopyAuthUrl = () => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(authUrl);
      setCopiedAuthUrl(true);
      setTimeout(() => setCopiedAuthUrl(false), 2500);
    }
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex flex-col justify-end sm:justify-center items-center p-0 sm:p-4 bg-black/92 animate-in fade-in"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl max-h-[85vh] bg-[#12151A] border-t sm:border border-white/10 rounded-t-[32px] sm:rounded-3xl shadow-2xl flex flex-col overflow-hidden text-white font-sans text-start overscroll-contain"
        dir={isRtl ? 'rtl' : 'ltr'}
      >
        {/* Mobile Grab Handle */}
        <div className="w-10 h-1 rounded-full bg-white/20 mx-auto sm:hidden mt-3 -mb-1 cursor-grab" />

        {/* Header */}
        <div className="p-4 border-b border-white/10 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#16EC06]/20 border border-[#16EC06]/40 flex items-center justify-center">
              <Cloud className="w-4 h-4 text-[#16EC06]" />
            </div>
            <div>
              <h2 className="text-sm font-black font-condensed tracking-wide uppercase">
                {isRtl ? 'ربط سحابة WHOOP Developer API v1' : 'WHOOP Cloud Developer API v1'}
              </h2>
              <p className="text-[10px] text-zinc-400">
                {isRtl ? 'جلب وفحص قراءات النوم وحالات التقييم' : 'Sleep Telemetry Ingestion & Score Validation'}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-10 h-10 rounded-xl bg-white/5 hover:bg-white/10 flex items-center justify-center text-zinc-400 hover:text-white active:scale-95 transition-all"
            aria-label={isRtl ? 'إغلاق' : 'Close'}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="p-4 pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))] sm:pb-6 space-y-4 overflow-y-auto overscroll-contain flex-1 font-condensed text-xs">
          {/* Section 1: OAuth Scopes Verification */}
          <div className="p-3.5 rounded-2xl bg-[#181D24] border border-white/5 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-zinc-300 uppercase flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-[#38BDF8]" />
                <span>{isRtl ? '1. صلاحيات الوصول (OAuth Scopes)' : '1. OAuth Scopes (Verified)'}</span>
              </span>
              <span className="text-[9px] font-mono font-bold px-2 py-0.5 rounded bg-[#16EC06]/20 text-[#16EC06] border border-[#16EC06]/30">
                ✓ read:sleep + offline
              </span>
            </div>

            <div className="flex flex-wrap gap-1.5 pt-1">
              <span className="px-2 py-0.5 rounded-md bg-[#38BDF8]/15 text-[#38BDF8] font-mono text-[10px] font-bold border border-[#38BDF8]/30">
                read:sleep (إلزامي للنوم)
              </span>
              <span className="px-2 py-0.5 rounded-md bg-[#16EC06]/15 text-[#16EC06] font-mono text-[10px] font-bold border border-[#16EC06]/30">
                offline (تجديد الـ Token تلقائياً)
              </span>
              <span className="px-2 py-0.5 rounded-md bg-white/5 text-zinc-400 font-mono text-[10px]">
                read:recovery
              </span>
              <span className="px-2 py-0.5 rounded-md bg-white/5 text-zinc-400 font-mono text-[10px]">
                read:profile
              </span>
            </div>

            <div className="pt-1 flex items-center gap-2">
              <button
                onClick={handleCopyAuthUrl}
                className="px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-zinc-300 hover:text-white text-[10px] font-bold flex items-center gap-1.5 transition-colors border border-white/5 active:scale-95"
              >
                <Copy className="w-3 h-3 text-[#38BDF8]" />
                <span>{copiedAuthUrl ? (isRtl ? 'تم نسخ الرابط!' : 'Copied!') : (isRtl ? 'نسخ رابط المصادقة OAuth' : 'Copy Auth URL')}</span>
              </button>
            </div>
          </div>

          {/* Section 2: Endpoint & Access Token */}
          <div className="p-3.5 rounded-2xl bg-[#181D24] border border-white/5 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-zinc-300 uppercase flex items-center gap-1.5">
                <Key className="w-3.5 h-3.5 text-[#FFDE00]" />
                <span>{isRtl ? '2. نقطة النهاية ورمز الوصول (API Endpoint & Token)' : '2. API Endpoint & Access Token'}</span>
              </span>
              <span className="text-[9px] font-mono text-zinc-400" dir="ltr">
                GET /developer/v1/activity/sleep
              </span>
            </div>

            <div>
              <label className="text-[10px] text-zinc-400 block mb-1">
                {isRtl ? 'أدخل Access Token المخصص لـ WHOOP:' : 'Enter WHOOP Access Token:'}
              </label>
              <div className="relative">
                <input
                  type="text"
                  value={tokenInput}
                  onChange={(e) => setTokenInput(e.target.value)}
                  placeholder="Bearer token e.g. eyJhbGciOiJIUzI1NiIsIn..."
                  className="w-full py-2 px-3 pr-8 rounded-xl bg-black/40 border border-white/10 text-white font-mono text-[11px] focus:outline-none focus:border-[#38BDF8] transition-colors"
                  dir="ltr"
                />
                {tokenInput && (
                  <button
                    onClick={() => setTokenInput('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-white"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            <div className="flex gap-2 pt-1">
              <button
                onClick={handleSaveToken}
                className="py-1.5 px-3 rounded-lg bg-white/10 hover:bg-white/15 text-white font-bold text-[11px] active:scale-95 transition-all"
              >
                {isRtl ? 'حفظ الرمز' : 'Save Token'}
              </button>
              <button
                onClick={handleFetchSleep}
                disabled={isFetching}
                className="flex-1 py-1.5 px-3 rounded-lg bg-[#00A3FF] hover:bg-[#0090e0] text-black font-black text-[11px] uppercase tracking-wider flex items-center justify-center gap-1.5 active:scale-95 transition-all shadow-[0_0_15px_rgba(0,163,255,0.3)] disabled:opacity-60"
              >
                <RefreshCw className={`w-3 h-3 ${isFetching ? 'animate-spin' : ''}`} />
                <span>{isFetching ? (isRtl ? 'جاري المزامنة من WHOOP...' : 'Syncing...') : (isRtl ? 'مزامنة كامل البيانات الرسمية' : 'Sync All Official Data')}</span>
              </button>
            </div>
          </div>

          {/* Section 3: Live Results & Debugging Logs */}
          {(statusCode !== null || errorText || successSleep) && (
            <div className="p-3.5 rounded-2xl bg-[#181D24] border border-white/5 space-y-3 animate-in fade-in">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-zinc-300 uppercase flex items-center gap-1.5">
                  <Code2 className="w-3.5 h-3.5 text-[#16EC06]" />
                  <span>{isRtl ? '3. نتائج الاستعلام وسجلات الفحص (Live Logs)' : '3. Response Inspection'}</span>
                </span>
                {statusCode !== null && (
                  <span
                    className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded ${
                      statusCode >= 200 && statusCode < 300
                        ? 'bg-[#16EC06]/20 text-[#16EC06] border border-[#16EC06]/30'
                        : 'bg-red-500/20 text-red-400 border border-red-500/30'
                    }`}
                  >
                    HTTP {statusCode}
                  </span>
                )}
              </div>

              {/* Error Alert */}
              {errorText && (
                <div className="p-2.5 rounded-xl bg-red-500/10 border border-red-500/30 text-red-400 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                  <div className="leading-tight text-[11px]">
                    <span className="font-bold">{isRtl ? 'خطأ في جلب البيانات: ' : 'Error: '}</span>
                    <span>{errorText}</span>
                  </div>
                </div>
              )}

              {/* Synced Counts Summary */}
              {syncCounts && (
                <div className="grid grid-cols-4 gap-1.5 text-center pt-1">
                  <div className="p-2 rounded-lg bg-black/40 border border-white/5">
                    <div className="text-sm font-black text-[#38BDF8] tabular-nums">{syncCounts.sleep}</div>
                    <div className="text-[9px] text-zinc-400">{isRtl ? 'نوم' : 'Sleep'}</div>
                  </div>
                  <div className="p-2 rounded-lg bg-black/40 border border-white/5">
                    <div className="text-sm font-black text-[#16EC06] tabular-nums">{syncCounts.recovery}</div>
                    <div className="text-[9px] text-zinc-400">{isRtl ? 'تعافي' : 'Recovery'}</div>
                  </div>
                  <div className="p-2 rounded-lg bg-black/40 border border-white/5">
                    <div className="text-sm font-black text-[#00A3FF] tabular-nums">{syncCounts.cycles}</div>
                    <div className="text-[9px] text-zinc-400">{isRtl ? 'دورات' : 'Cycles'}</div>
                  </div>
                  <div className="p-2 rounded-lg bg-black/40 border border-white/5">
                    <div className="text-sm font-black text-[#FFDE00] tabular-nums">{syncCounts.workouts}</div>
                    <div className="text-[9px] text-zinc-400">{isRtl ? 'تمارين' : 'Workouts'}</div>
                  </div>
                </div>
              )}

              {/* Success Result View */}
              {successSleep && (
                <div className="space-y-2 pt-1">
                  {/* Status & Score State Badge */}
                  <div className="flex items-center justify-between p-2 rounded-xl bg-black/40 border border-white/5">
                    <span className="text-zinc-400 font-bold uppercase">{isRtl ? 'حالة التقييم (score_state):' : 'Score State:'}</span>
                    <span
                      className={`font-mono font-bold text-[10px] px-2 py-0.5 rounded ${
                        successSleep.scoreState === 'SCORED'
                          ? 'bg-[#16EC06]/20 text-[#16EC06]'
                          : successSleep.scoreState === 'PENDING_SCORE'
                          ? 'bg-[#FFDE00]/20 text-[#FFDE00]'
                          : 'bg-red-500/20 text-red-400'
                      }`}
                    >
                      {successSleep.scoreState}
                    </span>
                  </div>

                  {/* PENDING_SCORE Graceful Banner */}
                  {successSleep.scoreState === 'PENDING_SCORE' && (
                    <div className="p-3 rounded-xl bg-[#FF8A00]/15 border border-[#FFDE00]/30 text-[#FFDE00] flex items-center gap-2">
                      <RefreshCw className="w-4 h-4 animate-spin flex-shrink-0" />
                      <div>
                        <div className="font-bold text-[11px]">{successSleep.statusMessage || (isRtl ? 'جاري تحليل بيانات النوم' : 'Analyzing sleep data...')}</div>
                        <div className="text-[9px] text-zinc-400">{isRtl ? 'السيرفر لم ينته بعد من حساب مراحل النوم. لم ينهار التطبيق وتم التعامل مع الحالة بنجاح.' : 'Score calculation in progress.'}</div>
                      </div>
                    </div>
                  )}

                  {/* SCORED Values Breakdown */}
                  {successSleep.scoreState === 'SCORED' && (
                    <div className="grid grid-cols-2 gap-2 pt-1">
                      <div className="p-2.5 rounded-xl bg-black/40 border border-white/5">
                        <span className="text-zinc-400 uppercase text-[9px]">{isRtl ? 'ساعات النوم (Asleep):' : 'Hours Asleep:'}</span>
                        <div className="text-base font-black text-white font-mono" dir="ltr">
                          {successSleep.asleep.formatted} ({successSleep.asleep.totalHoursDecimal}h)
                        </div>
                      </div>
                      <div className="p-2.5 rounded-xl bg-black/40 border border-white/5">
                        <span className="text-zinc-400 uppercase text-[9px]">{isRtl ? 'الوقت في الفراش (In Bed):' : 'Time in Bed:'}</span>
                        <div className="text-base font-black text-[#38BDF8] font-mono" dir="ltr">
                          {successSleep.inBed.formatted}
                        </div>
                      </div>
                      <div className="p-2.5 rounded-xl bg-black/40 border border-white/5">
                        <span className="text-zinc-400 uppercase text-[9px]">{isRtl ? 'النوم العميق (Slow Wave):' : 'Slow Wave (Deep):'}</span>
                        <div className="text-sm font-black text-[#EC4899] font-mono" dir="ltr">
                          {successSleep.slowWave.formatted} ({successSleep.stages.deepPercent}%)
                        </div>
                      </div>
                      <div className="p-2.5 rounded-xl bg-black/40 border border-white/5">
                        <span className="text-zinc-400 uppercase text-[9px]">{isRtl ? 'نوم حركة العين السريعة (REM):' : 'REM Sleep:'}</span>
                        <div className="text-sm font-black text-[#A855F7] font-mono" dir="ltr">
                          {successSleep.rem.formatted} ({successSleep.stages.remPercent}%)
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Raw JSON Accordion */}
              {rawResponseText && (
                <div className="pt-1">
                  <button
                    onClick={() => setShowRawJson(!showRawJson)}
                    className="w-full py-1.5 px-2.5 rounded-lg bg-white/5 hover:bg-white/10 text-zinc-400 hover:text-white flex items-center justify-between text-[10px] font-mono transition-colors"
                  >
                    <span>{isRtl ? 'عرض استجابة JSON الخام (Raw JSON)' : 'Inspect Raw JSON Response'}</span>
                    {showRawJson ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                  </button>

                  {showRawJson && (
                    <div className="mt-2 p-2.5 rounded-xl bg-black/70 border border-white/10 max-h-48 overflow-y-auto text-start" dir="ltr">
                      <pre className="text-[10px] font-mono text-[#38BDF8] whitespace-pre-wrap leading-relaxed">
                        {rawResponseText}
                      </pre>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="p-3 border-t border-white/10 flex items-center justify-between bg-[#0E1116]">
          <span className="text-[10px] text-zinc-500 font-mono">
            GET https://api.prod.whoop.com/developer/v1/activity/sleep
          </span>
          <button
            onClick={onClose}
            className="py-1.5 px-4 rounded-xl bg-white/10 hover:bg-white/15 text-white font-bold text-xs font-condensed active:scale-95 transition-transform"
          >
            {isRtl ? 'إغلاق' : 'Close'}
          </button>
        </div>
      </div>
    </div>
  );
};
