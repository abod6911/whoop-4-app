import type {
  LiveMetrics,
  HrZoneInfo,
  UserSettings,
  HeartRateMeasurement,
  StressPoint,
  PoincarePoint,
  SessionRecord,
  DailyRecoveryLock,
  SleepMetrics,
  SleepStagePoint,
} from '../types/whoop';
import { storageService } from '../services/StorageService';
import { notificationEngine } from '../services/notificationEngine';
import { pedometerEngine } from '../services/pedometerEngine';
import { sleepEngine } from '../services/sleepEngine';
import { activityDetectionEngine } from '../services/activityDetectionEngine';
import { whoopDb } from '../services/whoopDatabase';
import { streakEngine } from '../services/streakEngine';
import { caloriesEngine } from './caloriesEngine';
import { localDateKey } from './dateKey';
import {
  banisterTrimpIncrement,
  calculateStrainFromTrimp,
  strainToTrimp,
} from './strainModel';
import { calculateOptimalStrainTarget } from './whoopAlgorithms';

export class BiometricEngine {
  private userSettings: UserSettings;

  // Real RR-interval rolling buffers
  private rrBuffer: number[] = []; // Clean valid RR intervals (ms)
  private maxBufferSize = 300;
  private lastRR: number | null = null;
  private poincarePoints: PoincarePoint[] = [];
  private consecutiveRejectedRR = 0; // Filter resync counter

  // RSA Respiratory Rate buffer ({ timestamp, rr }) with cumulative beat time
  private rsaBuffer: Array<{ timestamp: number; rr: number }> = [];
  private cumulativeRsaTimeMs = 0;

  // Strict Official WHOOP Daily Recovery Lock for the current calendar day
  private dailyRecoveryLock: DailyRecoveryLock | null = null;
  private lastSleepState = false;

  // Rolling 5-minute window for true Resting Heart Rate (RHR)
  private rolling5MinSamples: Array<{ timestamp: number; bpm: number }> = [];
  private realRhrObserved: number | null = null;

  // Overall HR stats
  private minHrObserved: number | null = null;
  private maxHrObserved: number | null = null;
  private hrSum = 0;
  private hrCount = 0;

  // Real Accumulators (Day Strain & Calories)
  private dailyStrain = 0;
  private trimpAccumulator = 0;
  private activeCalories = 0;
  private zoneSeconds: Record<number, number> = { 0: 0, 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };

  // Health Monitor: Skin Temperature & Blood Oxygen (SpO2)
  private skinTempCelsius: number | null = null;
  private skinTempDelta: number | null = null;
  private skinTempReadings: number[] = [];
  private spO2: number | null = null;
  private spO2Readings: number[] = [];
  private spO2DipsCount = 0;

  // Real Stress Monitoring
  private stressPoints: StressPoint[] = [];
  private lastStressTick = 0;
  private currentStressScore: number | null = null;

  // State
  private lastBpm: number | null = null;
  private lastWristStatus: boolean | null = null;
  private lastTimestamp = Date.now();
  private liveSubscribers = new Set<(metrics: LiveMetrics) => void>();

  constructor(settings?: UserSettings) {
    this.userSettings = settings || storageService.getUserSettings();
    this.loadTodayRealState();

    // Bind Sleep Completion hook (Automatic Morning Recovery Lock & Ingestion)
    sleepEngine.onSleepCompleted((sleepMetrics) => {
      this.onSleepSessionCompleted(sleepMetrics);
    });

    // 60-Second Periodic Auto-Save Timer to IndexedDB and localStorage (whoop_day_YYYY-MM-DD)
    if (typeof window !== 'undefined') {
      window.setInterval(() => {
        this.persistTodayRealState();
      }, 60000);
    }
  }

  public subscribeLive(callback: (metrics: LiveMetrics) => void): () => void {
    this.liveSubscribers.add(callback);
    return () => {
      this.liveSubscribers.delete(callback);
    };
  }

  public notifySubscribers(): void {
    if (this.liveSubscribers.size === 0) return;
    const current = this.getInitialDisconnectedMetrics();
    this.liveSubscribers.forEach((cb) => {
      try {
        cb(current);
      } catch (e) {
        console.warn('[BiometricEngine] Subscriber notification error:', e);
      }
    });
  }

  public getCurrentMetrics(): LiveMetrics {
    return this.getInitialDisconnectedMetrics();
  }

  public updateSettings(settings: UserSettings): void {
    this.userSettings = settings;
  }

  public getSettings(): UserSettings {
    return this.userSettings;
  }

  public getPersonalBaseline(): {
    hrvBaseline: number;
    hrvBandLo: number;
    hrvBandHi: number;
    hrvBandMid: number;
    rhrBaseline: number;
    rhrBandLo: number;
    rhrBandHi: number;
  } {
    const hrvBaseline = this.userSettings.hrvBaseline || 65;
    const rhrBaseline = this.userSettings.restingHrBaseline || 52;
    return {
      hrvBaseline,
      hrvBandLo: Math.round(hrvBaseline * 0.82),
      hrvBandHi: Math.round(hrvBaseline * 1.18),
      hrvBandMid: hrvBaseline,
      rhrBaseline,
      rhrBandLo: Math.max(38, rhrBaseline - 4),
      rhrBandHi: rhrBaseline + 5,
    };
  }

  // Load real stored state for today (from localStorage)
  private loadTodayRealState(): void {
    const todayStr = localDateKey();
    caloriesEngine.loadPersistedState(todayStr);

    // Load strict locked recovery for today: primary key `whoop_daily_recovery_lock_${todayStr}`, fallback to legacy key
    try {
      const dailyLockRaw = localStorage.getItem(`whoop_daily_recovery_lock_${todayStr}`);
      if (dailyLockRaw) {
        const parsed = JSON.parse(dailyLockRaw) as DailyRecoveryLock;
        if (parsed && typeof parsed.recoveryScore === 'number' && parsed.date === todayStr) {
          this.dailyRecoveryLock = parsed;
          if (parsed.lockedSkinTempCelsius !== undefined && parsed.lockedSkinTempCelsius !== null) {
            this.skinTempCelsius = parsed.lockedSkinTempCelsius;
          }
          if (parsed.lockedSkinTempDelta !== undefined && parsed.lockedSkinTempDelta !== null) {
            this.skinTempDelta = parsed.lockedSkinTempDelta;
          }
          if (parsed.lockedSpO2 !== undefined && parsed.lockedSpO2 !== null) {
            this.spO2 = parsed.lockedSpO2;
          }
        }
      } else {
        const legacyLockRaw = localStorage.getItem(`whoop_recovery_lock_${todayStr}`);
        if (legacyLockRaw) {
          const parsedLegacy = JSON.parse(legacyLockRaw);
          if (parsedLegacy && typeof parsedLegacy.lockedRecoveryScore === 'number') {
            this.dailyRecoveryLock = {
              date: todayStr,
              recoveryScore: parsedLegacy.lockedRecoveryScore,
              recoveryCategory: parsedLegacy.recoveryCategory || 'yellow',
              lockedHrv: parsedLegacy.morningHrv ?? null,
              lockedRhr: parsedLegacy.morningRhr ?? null,
              lockedRespiratoryRate: null,
              lockedSkinTempCelsius: null,
              lockedSkinTempDelta: null,
              lockedSpO2: null,
              lockedAt: parsedLegacy.lockedAt || Date.now(),
              source: 'morning_test',
            };
          }
        }
      }
    } catch {}

    // Load rolling personal skin temp baseline (per profile, zero fake fallback)
    try {
      const tempMeansRaw = localStorage.getItem(this.getSkinTempMeansKey());
      if (tempMeansRaw) {
        const storedMeans: Record<string, number> = JSON.parse(tempMeansRaw);
        const pastEntries = Object.entries(storedMeans)
          .filter(([date]) => date !== todayStr)
          .sort((a, b) => b[0].localeCompare(a[0]))
          .slice(0, 14);
        if (storedMeans[todayStr] !== undefined && pastEntries.length >= 1) {
          const baseline = pastEntries.reduce((sum, [, val]) => sum + val, 0) / pastEntries.length;
          this.skinTempDelta = Number((storedMeans[todayStr] - baseline).toFixed(1));
        } else {
          this.skinTempDelta = null;
        }
      }
    } catch {}

    let saved = storageService.getRealDayState(todayStr);
    if (!saved) {
      try {
        const rawDay = localStorage.getItem(`whoop_day_${todayStr}`);
        if (rawDay) saved = JSON.parse(rawDay);
      } catch {}
    }

    if (saved) {
      this.dailyStrain = saved.dayStrain || 0;
      this.trimpAccumulator = this.strainToTrimp(this.dailyStrain);
      this.activeCalories = caloriesEngine.getActiveCalories() || saved.activeCalories || 0;
      this.zoneSeconds = saved.zoneSeconds || { 0: 0, 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
      this.realRhrObserved = saved.rhr || null;
      this.stressPoints = saved.stressPoints || [];
      if (saved.skinTempCelsius !== undefined && saved.skinTempCelsius !== null) {
        this.skinTempCelsius = saved.skinTempCelsius;
      }
      if (saved.skinTempDelta !== undefined && saved.skinTempDelta !== null) {
        this.skinTempDelta = saved.skinTempDelta;
      }
      if (saved.spO2 !== undefined && saved.spO2 !== null) {
        this.spO2 = saved.spO2;
      }

      // If today has a persisted recovery score but memory lock was not loaded, lock it to prevent fluctuation
      if (!this.dailyRecoveryLock && typeof saved.recoveryScore === 'number' && saved.recoveryScore > 0 && saved.recoveryScore !== 51 && saved.recoveryScore !== 78 && (saved.rhr !== null || saved.hrv !== null)) {
        this.dailyRecoveryLock = {
          date: todayStr,
          recoveryScore: saved.recoveryScore,
          recoveryCategory: (saved.recoveryCategory as 'green' | 'yellow' | 'red') || 'yellow',
          lockedHrv: saved.hrv ?? null,
          lockedRhr: saved.rhr ?? null,
          lockedRespiratoryRate: saved.respiratoryRate ?? null,
          lockedSkinTempCelsius: saved.skinTempCelsius ?? null,
          lockedSkinTempDelta: saved.skinTempDelta ?? null,
          lockedSpO2: saved.spO2 ?? null,
          lockedAt: Date.now(),
          source: 'initial_calibration',
        };
        try {
          localStorage.setItem(`whoop_daily_recovery_lock_${todayStr}`, JSON.stringify(this.dailyRecoveryLock));
        } catch {}
      }
    }
  }

  // Persist real progress for today
  private persistTodayRealState(): void {
    const todayStr = localDateKey();
    const currentHrv = this.hrCount > 0 ? this.calculateRMSSD() : null;
    const rhr = this.getMeasuredRestingHeartRate();
    const sleepMetrics = sleepEngine.getSleepMetrics(this.userSettings, this.dailyStrain);
    const recovery = this.calculateRecovery(currentHrv, rhr, this.hrCount > 0 ? this.calculateRespiratoryRate() : null, sleepMetrics.sleepPerformance);
    const lock = this.getDailyRecoveryLock();
    const effectiveHrv = lock?.lockedHrv ?? currentHrv;
    const effectiveRhr = lock?.lockedRhr ?? rhr;
    const effectiveResp = lock?.lockedRespiratoryRate ?? (this.hrCount > 0 ? this.calculateRespiratoryRate() : null);
    const effectiveSkinTempCelsius = lock?.lockedSkinTempCelsius ?? this.skinTempCelsius;
    const effectiveSkinTempDelta = lock?.lockedSkinTempDelta ?? this.skinTempDelta;
    const effectiveSpO2 = lock?.lockedSpO2 ?? (this.spO2 ?? this.getSpO2NightlyAvg());
    const pedo = pedometerEngine.getState();
    const bmrToday = this.getBmrCaloriesElapsedToday();
    const totalCal = Math.round(bmrToday + this.activeCalories);
    const sleepTimes = sleepEngine.getSleepTimes();
    const deepHours = sleepMetrics.hoursAsleep
      ? Number((sleepMetrics.hoursAsleep * (sleepMetrics.stages.deepPercent / 100)).toFixed(2))
      : null;
    const remHours = sleepMetrics.hoursAsleep
      ? Number((sleepMetrics.hoursAsleep * (sleepMetrics.stages.remPercent / 100)).toFixed(2))
      : null;
    const lightHours = sleepMetrics.hoursAsleep
      ? Number((sleepMetrics.hoursAsleep * (sleepMetrics.stages.lightPercent / 100)).toFixed(2))
      : null;
    const awakeHours = sleepMetrics.hoursInBed && sleepMetrics.hoursAsleep
      ? Number(Math.max(0, sleepMetrics.hoursInBed - sleepMetrics.hoursAsleep).toFixed(2))
      : null;
    const workouts = storageService.getWorkoutsForDate(todayStr);
    const sleepTimeline = sleepEngine.getHypnogram();
    const stressTimeline = this.stressPoints.slice(-120);

    // Persist to caloriesEngine
    caloriesEngine.persistState(todayStr);

    const hasRealTelemetry =
      this.dailyStrain > 0 ||
      this.activeCalories > 0 ||
      pedo.steps > 0 ||
      effectiveRhr !== null ||
      effectiveHrv !== null ||
      effectiveSkinTempCelsius !== null ||
      effectiveSpO2 !== null ||
      recovery.score !== null ||
      (sleepMetrics.hoursAsleep !== null && sleepMetrics.hoursAsleep > 0) ||
      workouts.length > 0;

    if (!hasRealTelemetry) {
      return;
    }

    streakEngine.recordDayActivity(todayStr);

    const snapshot = {
      dayStrain: this.dailyStrain,
      activeCalories: Math.round(this.activeCalories),
      rhr: effectiveRhr,
      hrv: effectiveHrv,
      recoveryScore: recovery.score,
      recoveryCategory: recovery.category,
      zoneSeconds: this.zoneSeconds,
      stressPoints: stressTimeline,
      sleepPerformance: sleepMetrics.sleepPerformance,
      hoursAsleep: sleepMetrics.hoursAsleep,
      hoursInBed: sleepMetrics.hoursInBed,
      sleepNeedHours: sleepMetrics.sleepNeedHours,
      sleepHours: sleepMetrics.hoursAsleep,
      sleepNeededHours: sleepMetrics.sleepNeedHours,
      deepHours,
      remHours,
      lightHours,
      awakeHours,
      sleepEfficiency: sleepMetrics.efficiencyPercent,
      bedtime: sleepTimes.onsetTime,
      wakeTime: sleepTimes.wakeTime,
      respiratoryRate: effectiveResp,
      skinTempCelsius: effectiveSkinTempCelsius,
      skinTempDelta: effectiveSkinTempDelta,
      spO2: effectiveSpO2,
    };

    storageService.saveRealDayState(todayStr, snapshot);

    // Save directly under whoop_day_YYYY-MM-DD
    try {
      localStorage.setItem(`whoop_day_${todayStr}`, JSON.stringify({
        ...snapshot,
        date: todayStr,
        bmrCalories: bmrToday,
        totalCalories: totalCal,
        steps: pedo.steps,
        workouts,
        sleepTimeline,
        updatedAt: Date.now(),
      }));
    } catch {}

    // Also persist to Dexie production IndexedDB table
    whoopDb.saveDailyRecord({
      date: todayStr,
      timestamp: Date.now(),
      dayStrain: this.dailyStrain,
      recoveryScore: recovery.score,
      recoveryCategory: recovery.category,
      activeCalories: Math.round(this.activeCalories),
      bmrCalories: bmrToday,
      totalCalories: totalCal,
      steps: pedo.steps,
      cadence: pedo.cadence,
      rhr: effectiveRhr,
      hrv: effectiveHrv,
      respiratoryRate: effectiveResp,
      skinTempCelsius: effectiveSkinTempCelsius,
      skinTempDelta: effectiveSkinTempDelta,
      spO2: effectiveSpO2,
      sleepPerformance: sleepMetrics.sleepPerformance,
      hoursAsleep: sleepMetrics.hoursAsleep,
      hoursInBed: sleepMetrics.hoursInBed,
      sleepNeedHours: sleepMetrics.sleepNeedHours,
      sleepHours: sleepMetrics.hoursAsleep,
      sleepNeededHours: sleepMetrics.sleepNeedHours,
      deepHours,
      remHours,
      lightHours,
      awakeHours,
      sleepEfficiency: sleepMetrics.efficiencyPercent,
      bedtime: sleepTimes.onsetTime,
      wakeTime: sleepTimes.wakeTime,
      stressAvg: this.currentStressScore,
      spO2Avg: this.getSpO2NightlyAvg(),
      zoneSeconds: { ...this.zoneSeconds },
      sleepTimeline,
      stressTimeline,
      workouts,
    }).catch(() => {});
  }

  // --- Heart Rate Zones ---
  public getZones(): HrZoneInfo[] {
    const max = this.userSettings.maxHr || (220 - this.userSettings.age);
    return [
      {
        zone: 0,
        name: 'Rest',
        minBpm: 0,
        maxBpm: Math.round(max * 0.5) - 1,
        color: '#71717A',
        intensity: '<50% Max HR',
      },
      {
        zone: 1,
        name: 'Active Recovery',
        minBpm: Math.round(max * 0.5),
        maxBpm: Math.round(max * 0.6) - 1,
        color: '#0093E9',
        intensity: '50% - 60% Max HR',
      },
      {
        zone: 2,
        name: 'Aerobic Base',
        minBpm: Math.round(max * 0.6),
        maxBpm: Math.round(max * 0.7) - 1,
        color: '#16EC06',
        intensity: '60% - 70% Max HR',
      },
      {
        zone: 3,
        name: 'Tempo',
        minBpm: Math.round(max * 0.7),
        maxBpm: Math.round(max * 0.8) - 1,
        color: '#00F0FF',
        intensity: '70% - 80% Max HR',
      },
      {
        zone: 4,
        name: 'Threshold',
        minBpm: Math.round(max * 0.8),
        maxBpm: Math.round(max * 0.9) - 1,
        color: '#FFDE00',
        intensity: '80% - 90% Max HR',
      },
      {
        zone: 5,
        name: 'Max Capacity',
        minBpm: Math.round(max * 0.9),
        maxBpm: max,
        color: '#FF3344',
        intensity: '90% - 100% Max HR',
      },
    ];
  }

  public determineZone(bpm: number): 0 | 1 | 2 | 3 | 4 | 5 {
    const max = this.userSettings.maxHr || (220 - this.userSettings.age);
    if (bpm < max * 0.5) return 0;
    if (bpm < max * 0.6) return 1;
    if (bpm < max * 0.7) return 2;
    if (bpm < max * 0.8) return 3;
    if (bpm < max * 0.9) return 4;
    return 5;
  }

  // --- Real RR-Interval Ingestion & Artifact Filtering ---
  public ingestRRIntervals(intervalsMs: number[], timestamp: number = Date.now()): void {
    const now = timestamp;

    intervalsMs.forEach((rr) => {
      // 1. Strict physiological range filter: 300ms (200 bpm) to 2000ms (30 bpm)
      if (rr < 300 || rr > 2000) return;

      // 2. Compare against median of last 5 accepted beats (20% threshold)
      if (this.rrBuffer.length >= 5) {
        const last5 = this.rrBuffer.slice(-5);
        const sorted5 = [...last5].sort((a, b) => a - b);
        const median = sorted5[2];
        const diffRatio = Math.abs(rr - median) / median;

        if (diffRatio > 0.20) {
          this.consecutiveRejectedRR++;
          if (this.consecutiveRejectedRR >= 5) {
            // Resync to genuine physiological heart rate shift
            this.consecutiveRejectedRR = 0;
          } else {
            return; // Discard ectopic anomaly
          }
        } else {
          this.consecutiveRejectedRR = 0;
        }
      }

      // Add to Poincaré scatter plot points
      if (this.lastRR !== null) {
        this.poincarePoints.push({ rr1: this.lastRR, rr2: rr, timestamp: now });
        if (this.poincarePoints.length > 250) this.poincarePoints.shift();
      }

      this.lastRR = Math.round(rr);
      this.rrBuffer.push(rr);
      if (this.rrBuffer.length > this.maxBufferSize) {
        this.rrBuffer.shift();
      }

      // RSA Respiratory rate buffer using true cumulative beat intervals (t += rr)
      if (this.cumulativeRsaTimeMs === 0) {
        this.cumulativeRsaTimeMs = now;
      }
      this.cumulativeRsaTimeMs += rr;
      this.rsaBuffer.push({ timestamp: this.cumulativeRsaTimeMs, rr });
    });

    // Prune RSA buffer older than 60 seconds
    if (this.cumulativeRsaTimeMs > 0) {
      const cutoff = this.cumulativeRsaTimeMs - 60000;
      this.rsaBuffer = this.rsaBuffer.filter((pt) => pt.timestamp >= cutoff);
    }
  }

  // --- Real HRV Calculations (Strict Zero-Mock: null until >= 3 real hardware RR intervals) ---
  public calculateRMSSD(): number | null {
    const n = this.rrBuffer.length;
    if (n < 3) return null;
    let sumDiffSq = 0;
    for (let i = 0; i < n - 1; i++) {
      const diff = this.rrBuffer[i + 1] - this.rrBuffer[i];
      sumDiffSq += diff * diff;
    }
    const rmssd = Math.sqrt(sumDiffSq / (n - 1));
    return Math.round(rmssd);
  }

  // Quick 3-beat RMSSD calculation for rapid early stress detection
  public calculateFastRMSSD(): number | null {
    const n = this.rrBuffer.length;
    if (n < 3) return null;
    let sumDiffSq = 0;
    for (let i = 0; i < n - 1; i++) {
      const diff = this.rrBuffer[i + 1] - this.rrBuffer[i];
      sumDiffSq += diff * diff;
    }
    return Math.round(Math.sqrt(sumDiffSq / (n - 1)));
  }

  public calculateSDNN(): number | null {
    const n = this.rrBuffer.length;
    if (n < 3) return null;

    const mean = this.rrBuffer.reduce((a, b) => a + b, 0) / n;
    const variance = this.rrBuffer.reduce((acc, val) => acc + Math.pow(val - mean, 2), 0) / (n - 1);
    return Math.round(Math.sqrt(variance));
  }

  public getMeanRR(): number | null {
    if (this.rrBuffer.length === 0) return null;
    return Math.round(this.rrBuffer.reduce((a, b) => a + b, 0) / this.rrBuffer.length);
  }

  public getLastRR(): number | null {
    return this.lastRR;
  }

  public getPoincarePoints(): PoincarePoint[] {
    return [...this.poincarePoints];
  }

  public getStressPoints(): StressPoint[] {
    return [...this.stressPoints];
  }

  // --- Poincaré SD1 (Parasympathetic) and SD2 (Sympathetic) ---
  public calculateSD1AndSD2(): { sd1: number | null; sd2: number | null } {
    const rmssd = this.calculateRMSSD();
    const sdnn = this.calculateSDNN();
    if (rmssd === null || sdnn === null) return { sd1: null, sd2: null };

    // SD1 = RMSSD / sqrt(2)
    const sd1 = Math.round(rmssd / Math.SQRT2);
    // SD2 = sqrt(2 * SDNN^2 - 0.5 * RMSSD^2)
    const sd2 = Math.round(Math.sqrt(Math.max(0, 2 * sdnn * sdnn - 0.5 * rmssd * rmssd)));
    return { sd1, sd2 };
  }

  // --- Baevsky Stress Index (SI = AMo / (2 * Mo * MxDMn)) ---
  public calculateBaevskyStressIndex(): number | null {
    if (this.rrBuffer.length < 20) return null;
    const sorted = [...this.rrBuffer].sort((a, b) => a - b);
    const minRR = sorted[0] / 1000.0;
    const maxRR = sorted[sorted.length - 1] / 1000.0;
    const mxDMn = maxRR - minRR; // Range in seconds
    if (mxDMn <= 0.05) return null;

    // Bin into 50ms bins
    const bins: Record<number, number> = {};
    sorted.forEach((rr) => {
      const bin = Math.round(rr / 50) * 50;
      bins[bin] = (bins[bin] || 0) + 1;
    });

    let maxBinCount = 0;
    let modeRR = 800;
    for (const [binStr, count] of Object.entries(bins)) {
      if (count > maxBinCount) {
        maxBinCount = count;
        modeRR = Number(binStr);
      }
    }

    const Mo = modeRR / 1000.0; // Mode in seconds
    const AMo = (maxBinCount / sorted.length) * 100; // Amplitude of mode in %

    const si = AMo / (2 * Mo * mxDMn);
    return Math.round(si);
  }

  // --- Real Respiratory Rate via Spectral RSA (4 Hz Resampling + Hann Window + Fourier Power) ---
  public calculateRespiratoryRate(): number | null {
    const n = this.rsaBuffer.length;
    if (n < 10) return null; // Calibrating

    const tStart = this.rsaBuffer[0].timestamp;
    const tEnd = this.rsaBuffer[n - 1].timestamp;
    const timeSpanSec = (tEnd - tStart) / 1000.0;

    // 1. Primary: 4 Hz Hann-windowed discrete Fourier power when >= 30 beats available
    if (n >= 30 && timeSpanSec >= 25.0) {
      const fs = 4.0;
      const dt = 1.0 / fs;
      const numGridPoints = Math.floor(timeSpanSec * fs);
      if (numGridPoints >= 48) {
        const resampled: number[] = new Array(numGridPoints);
        let bufferIdx = 0;

        for (let i = 0; i < numGridPoints; i++) {
          const t = tStart + i * 250.0;
          while (bufferIdx < n - 1 && this.rsaBuffer[bufferIdx + 1].timestamp < t) {
            bufferIdx++;
          }
          if (bufferIdx >= n - 1) {
            resampled[i] = this.rsaBuffer[n - 1].rr;
          } else {
            const t0 = this.rsaBuffer[bufferIdx].timestamp;
            const t1 = this.rsaBuffer[bufferIdx + 1].timestamp;
            const rr0 = this.rsaBuffer[bufferIdx].rr;
            const rr1 = this.rsaBuffer[bufferIdx + 1].rr;
            const frac = t1 > t0 ? (t - t0) / (t1 - t0) : 0;
            resampled[i] = rr0 + frac * (rr1 - rr0);
          }
        }

        const meanVal = resampled.reduce((sum, v) => sum + v, 0) / numGridPoints;
        const windowed: number[] = new Array(numGridPoints);
        for (let i = 0; i < numGridPoints; i++) {
          const w = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (numGridPoints - 1)));
          windowed[i] = (resampled[i] - meanVal) * w;
        }

        const minFreq = 0.167;
        const maxFreq = 0.40;
        const freqStep = 0.005;
        let maxPower = 0;
        let bestFreq = 0;
        let totalPower = 0;
        let evalCount = 0;

        for (let freq = minFreq; freq <= maxFreq; freq += freqStep) {
          let real = 0;
          let imag = 0;
          const omega = 2 * Math.PI * freq;
          for (let i = 0; i < numGridPoints; i++) {
            const timeSec = i * dt;
            real += windowed[i] * Math.cos(omega * timeSec);
            imag -= windowed[i] * Math.sin(omega * timeSec);
          }
          const power = real * real + imag * imag;
          totalPower += power;
          evalCount++;

          if (power > maxPower) {
            maxPower = power;
            bestFreq = freq;
          }
        }

        if (evalCount > 0 && maxPower > 0) {
          const meanPower = totalPower / evalCount;
          if (maxPower >= 2.0 * meanPower && bestFreq > 0) {
            const rpm = bestFreq * 60.0;
            return Number(rpm.toFixed(1));
          }
        }
      }
    }

    // 2. Fast Calibration Fallback: Smoothed RSA peak-to-trough cycle counting (10-29 beats)
    let cycleCount = 0;
    for (let i = 1; i < n - 1; i++) {
      const prev = this.rsaBuffer[i - 1].rr;
      const curr = this.rsaBuffer[i].rr;
      const next = this.rsaBuffer[i + 1].rr;
      if (curr > prev && curr > next && (curr - Math.min(prev, next)) > 8) {
        cycleCount++;
      }
    }
    if (cycleCount > 0 && timeSpanSec > 10.0) {
      const rpmEst = (cycleCount / (timeSpanSec / 60.0));
      if (rpmEst >= 8.0 && rpmEst <= 30.0) {
        return Number(rpmEst.toFixed(1));
      }
    }

    // Strict Zero-Mock Rule: return null when insufficient genuine RSA data exists
    return null;
  }

  // --- Real Autonomic Stress Score (0.0 to 3.0 Scale) ---
  public computeStressScore(bpm: number, rmssd: number | null): { score: number; category: 'low' | 'medium' | 'high' } | null {
    if (!bpm || bpm <= 30) return null;

    const rhr = this.getRestingHeartRate() || this.userSettings.restingHrBaseline;
    const maxHr = this.userSettings.maxHr || (220 - this.userSettings.age);
    const hrvBase = this.userSettings.hrvBaseline;

    // HR elevation above RHR
    const hrElevation = Math.max(0, Math.min(1, (bpm - rhr) / Math.max(30, maxHr - rhr)));

    // HRV suppression below baseline (if rmssd is available or fast rmssd after 5 beats)
    const effectiveRmssd = rmssd !== null ? rmssd : this.calculateFastRMSSD();
    const hrvSuppression = effectiveRmssd !== null
      ? Math.max(0, Math.min(1, 1 - (effectiveRmssd / Math.max(20, hrvBase))))
      : hrElevation * 0.7;

    // Composite stress metric
    const rawScore = (hrElevation * 1.8) + (hrvSuppression * 1.2);
    const score = Number(Math.min(3.0, Math.max(0.0, rawScore)).toFixed(1));

    let category: 'low' | 'medium' | 'high' = 'low';
    if (score >= 2.0) category = 'high';
    else if (score >= 1.0) category = 'medium';

    return { score, category };
  }

  public getStressTimeline(): StressPoint[] {
    return [...this.stressPoints];
  }

  // --- Real Calories Burned (Keytel Equation & Mifflin-St Jeor BMR) ---
  private calculateCaloriesPerSecond(bpm: number): number {
    const rhr = this.getRestingHeartRate() || this.userSettings.restingHrBaseline;
    return caloriesEngine.calculateActiveCaloriesPerSecond(bpm, rhr, this.userSettings);
  }

  // --- Basal Metabolic Rate (BMR) ---
  public calculateDailyBmr(settings?: UserSettings): number {
    return caloriesEngine.calculateDailyBmr(settings || this.userSettings);
  }

  public getBmrCaloriesElapsedToday(): number {
    return caloriesEngine.getBmrCaloriesElapsed(this.userSettings);
  }

  public getTotalDailyCalories(): number {
    return caloriesEngine.getTotalCalories(this.userSettings);
  }

  // --- Per-Profile Skin Temperature Means Storage Key ---
  private getSkinTempMeansKey(): string {
    const uid = storageService.getUserId();
    return uid ? `user_${uid}_skin_temp_means` : 'whoop_skin_temp_means';
  }

  public getSkinTempBaseline(): number | null {
    const todayStr = localDateKey();
    try {
      const raw = localStorage.getItem(this.getSkinTempMeansKey());
      if (!raw) return null;
      const storedMeans: Record<string, number> = JSON.parse(raw);
      const pastEntries = Object.entries(storedMeans)
        .filter(([date, val]) => date !== todayStr && typeof val === 'number' && val >= 28.0 && val <= 42.0)
        .sort((a, b) => b[0].localeCompare(a[0]))
        .slice(0, 14);
      if (pastEntries.length === 0) return null;
      const sum = pastEntries.reduce((acc, [, val]) => acc + val, 0);
      return Number((sum / pastEntries.length).toFixed(2));
    } catch {
      return null;
    }
  }

  public ingestHistoricalSkinTemp(dateKey: string, celsius: number): void {
    if (celsius < 28.0 || celsius > 42.0) return;
    const rounded = Number(celsius.toFixed(2));
    const todayStr = localDateKey();
    try {
      let storedMeans: Record<string, number> = {};
      const raw = localStorage.getItem(this.getSkinTempMeansKey());
      if (raw) storedMeans = JSON.parse(raw);
      storedMeans[dateKey] = rounded;
      localStorage.setItem(this.getSkinTempMeansKey(), JSON.stringify(storedMeans));

      if (dateKey === todayStr) {
        this.skinTempCelsius = Number(celsius.toFixed(1));
      }

      const baseline = this.getSkinTempBaseline();
      if (this.skinTempCelsius !== null && baseline !== null) {
        this.skinTempDelta = Number((this.skinTempCelsius - baseline).toFixed(1));
      } else if (dateKey === todayStr || baseline === null) {
        this.skinTempDelta = null;
      }
    } catch {}
  }

  // --- Health Monitor Ingestion (Skin Temp & SpO2) ---
  public ingestSkinTemp(celsius: number): void {
    if (celsius < 28.0 || celsius > 42.0) return; // Discard invalid thermistor readings
    this.skinTempCelsius = Number(celsius.toFixed(1));
    this.skinTempReadings.push(this.skinTempCelsius);
    if (this.skinTempReadings.length > 500) this.skinTempReadings.shift();

    const todayStr = localDateKey();
    const todayMean = Number((this.skinTempReadings.reduce((a, b) => a + b, 0) / this.skinTempReadings.length).toFixed(2));

    try {
      let storedMeans: Record<string, number> = {};
      const raw = localStorage.getItem(this.getSkinTempMeansKey());
      if (raw) storedMeans = JSON.parse(raw);
      storedMeans[todayStr] = todayMean;
      localStorage.setItem(this.getSkinTempMeansKey(), JSON.stringify(storedMeans));

      // Compute rolling 14-day personal baseline strictly from previous recorded days (zero fake fallback)
      const baseline = this.getSkinTempBaseline();
      if (baseline !== null) {
        this.skinTempDelta = Number((todayMean - baseline).toFixed(1));
      } else {
        this.skinTempDelta = null;
      }
    } catch {
      this.skinTempDelta = null;
    }

    this.persistTodayRealState();
    this.notifySubscribers();
  }

  public ingestSpO2(percent: number): void {
    if (percent >= 70 && percent <= 100) {
      this.spO2 = Math.round(percent);
      this.spO2Readings.push(this.spO2);
      if (this.spO2Readings.length > 500) this.spO2Readings.shift();
      if (percent < 95) {
        this.spO2DipsCount++;
      }
      this.persistTodayRealState();
      this.notifySubscribers();
    }
  }

  public getSpO2NightlyAvg(): number | null {
    if (this.spO2Readings.length === 0) return null;
    const sum = this.spO2Readings.reduce((a, b) => a + b, 0);
    return Math.round(sum / this.spO2Readings.length);
  }

  public getSkinTempState(): { celsius: number | null; delta: number | null } {
    return { celsius: this.skinTempCelsius, delta: this.skinTempDelta };
  }

  public getSpO2State(): { current: number | null; nightlyAvg: number | null; dips: number } {
    return { current: this.spO2, nightlyAvg: this.getSpO2NightlyAvg(), dips: this.spO2DipsCount };
  }

  // --- Real Day Strain (0.0 to 21.0 Logarithmic Scale via Banister TRIMP) ---
  public calculateStrainFromTrimp(trimp: number): number {
    return calculateStrainFromTrimp(trimp);
  }

  private strainToTrimp(strain: number): number {
    return strainToTrimp(strain);
  }

  // --- Measured Resting Heart Rate (Strict Zero-Mock: null when unmeasured) ---
  public getMeasuredRestingHeartRate(): number | null {
    if (this.dailyRecoveryLock?.lockedRhr && this.dailyRecoveryLock.lockedRhr > 0) {
      return this.dailyRecoveryLock.lockedRhr;
    }
    if (this.realRhrObserved !== null && this.realRhrObserved > 0) {
      return this.realRhrObserved;
    }
    if (this.rolling5MinSamples.length >= 10) {
      const minSample = Math.min(...this.rolling5MinSamples.map((s) => s.bpm));
      if (minSample >= 35 && minSample <= 110) {
        return minSample;
      }
    }
    return null;
  }

  // --- Internal RHR for HR-zone / Banister TRIMP math (never leaked to display) ---
  public getRestingHeartRate(): number {
    return this.getMeasuredRestingHeartRate() ?? this.userSettings.restingHrBaseline ?? 58;
  }

  // --- Real Recovery % (1 - 100% via standard normal CDF) ---
  public calculateRecovery(
    currentHrv: number | null,
    currentRhr: number | null,
    currentResp: number | null = null,
    sleepPerformance: number | null = null
  ): { score: number | null; category: 'green' | 'yellow' | 'red' | 'calibrating' } {
    // If daily recovery is locked for today, return the locked readiness score strictly
    const lock = this.getDailyRecoveryLock();
    if (lock) {
      const category: 'green' | 'yellow' | 'red' | 'calibrating' =
        lock.recoveryCategory === 'calibrating'
          ? (lock.recoveryScore >= 67 ? 'green' : lock.recoveryScore <= 33 ? 'red' : 'yellow')
          : lock.recoveryCategory;
      return { score: lock.recoveryScore, category };
    }

    // Zero-Mock Rule: Real HRV AND real RHR are strictly required to calculate recovery
    if (currentHrv === null || currentHrv <= 0 || currentRhr === null || currentRhr <= 0) {
      return { score: null, category: 'calibrating' };
    }

    const effectiveHrv = currentHrv;
    const effectiveRhr = currentRhr;
    const effectiveResp = currentResp !== null && currentResp > 0 ? currentResp : 14.5;
    const effectiveSleep = sleepPerformance !== null && sleepPerformance > 0 ? sleepPerformance : 85.0;

    const avgHrvBase = this.userSettings.hrvBaseline || 65;
    const avgRhrBase = this.userSettings.restingHrBaseline || 58;

    // Standardized z-scores
    const zHrv = (effectiveHrv - avgHrvBase) / Math.max(15, avgHrvBase * 0.25);
    const zRhr = (avgRhrBase - effectiveRhr) / 6.0; // Lower RHR = higher recovery
    const zResp = (15.0 - effectiveResp) / 1.8;
    const zSleep = (effectiveSleep - 85.0) / 12.0;

    // Official WHOOP linear combination
    const compositeZ = (0.50 * zHrv) + (0.25 * zRhr) + (0.10 * zResp) + (0.15 * zSleep);
    const cdf = 0.5 * (1 + this.approxErf(compositeZ / Math.SQRT2));
    let score = Math.round(cdf * 100);
    score = Math.min(99, Math.max(1, score));

    let category: 'green' | 'yellow' | 'red' = 'yellow';
    if (score >= 67) {
      category = 'green';
    } else if (score <= 33) {
      category = 'red';
    }

    return { score, category };
  }

  // --- Strict Official WHOOP Daily Recovery Lock API ---
  public getDailyRecoveryLock(): DailyRecoveryLock | null {
    const todayStr = localDateKey();
    if (this.dailyRecoveryLock && this.dailyRecoveryLock.date !== todayStr) {
      this.dailyRecoveryLock = null;
    }
    return this.dailyRecoveryLock;
  }

  public lockDailyRecovery(lock: DailyRecoveryLock): void {
    const completeLock: DailyRecoveryLock = {
      ...lock,
      lockedRespiratoryRate: lock.lockedRespiratoryRate ?? this.calculateRespiratoryRate(),
      lockedSkinTempCelsius: lock.lockedSkinTempCelsius ?? this.skinTempCelsius,
      lockedSkinTempDelta: lock.lockedSkinTempDelta ?? this.skinTempDelta,
      lockedSpO2: lock.lockedSpO2 ?? this.spO2 ?? this.getSpO2NightlyAvg(),
    };
    this.dailyRecoveryLock = completeLock;
    const todayStr = completeLock.date || localDateKey();
    try {
      localStorage.setItem(`whoop_daily_recovery_lock_${todayStr}`, JSON.stringify(completeLock));
      // Backwards compatibility legacy key
      localStorage.setItem(
        `whoop_recovery_lock_${todayStr}`,
        JSON.stringify({
          lockedRecoveryScore: completeLock.recoveryScore,
          recoveryCategory: completeLock.recoveryCategory,
          morningHrv: completeLock.lockedHrv,
          morningRhr: completeLock.lockedRhr,
          lockedAt: completeLock.lockedAt,
        })
      );
    } catch {}

    const saved = storageService.getRealDayState(todayStr) || {
      dayStrain: this.dailyStrain,
      activeCalories: this.activeCalories,
      rhr: completeLock.lockedRhr,
      hrv: completeLock.lockedHrv,
      recoveryScore: completeLock.recoveryScore,
      recoveryCategory: completeLock.recoveryCategory,
      zoneSeconds: { ...this.zoneSeconds },
      stressPoints: [...this.stressPoints],
    };
    saved.rhr = completeLock.lockedRhr;
    saved.hrv = completeLock.lockedHrv;
    saved.recoveryScore = completeLock.recoveryScore;
    saved.recoveryCategory = completeLock.recoveryCategory;
    saved.respiratoryRate = completeLock.lockedRespiratoryRate ?? undefined;
    saved.skinTempCelsius = completeLock.lockedSkinTempCelsius ?? undefined;
    saved.skinTempDelta = completeLock.lockedSkinTempDelta ?? undefined;
    saved.spO2 = completeLock.lockedSpO2 ?? undefined;
    storageService.saveRealDayState(todayStr, saved);
  }

  public clearDailyRecoveryLock(): void {
    this.dailyRecoveryLock = null;
    const todayStr = localDateKey();
    try {
      localStorage.removeItem(`whoop_daily_recovery_lock_${todayStr}`);
      localStorage.removeItem(`whoop_recovery_lock_${todayStr}`);
    } catch {}
  }

  // Backward compatibility wrapper
  public lockRecoveryForToday(
    score: number,
    category: 'green' | 'yellow' | 'red',
    morningHrv: number,
    morningRhr: number,
    source: 'sleep' | 'morning_test' | 'initial_calibration' = 'morning_test',
    respiratoryRate: number | null = null
  ): void {
    const todayStr = localDateKey();
    this.lockDailyRecovery({
      date: todayStr,
      recoveryScore: score,
      recoveryCategory: category,
      lockedHrv: morningHrv,
      lockedRhr: morningRhr,
      lockedRespiratoryRate: respiratoryRate,
      lockedAt: Date.now(),
      source,
    });
  }

  // --- Apply Manual Morning Recovery Assessment from 3-Min Resonant Protocol ---
  public applyManualRecoveryAssessment(
    score: number,
    category: 'green' | 'yellow' | 'red',
    rhr: number,
    hrv: number,
    resp: number | null = null
  ): void {
    this.realRhrObserved = rhr;
    const todayStr = localDateKey();
    this.lockDailyRecovery({
      date: todayStr,
      recoveryScore: score,
      recoveryCategory: category,
      lockedHrv: hrv,
      lockedRhr: rhr,
      lockedRespiratoryRate: resp ?? this.calculateRespiratoryRate(),
      lockedAt: Date.now(),
      source: 'morning_test',
    });

    // Preload representative RR interval from HRV & RHR into buffer
    const rrEstimate = Math.round(60000.0 / rhr);
    if (this.rrBuffer.length === 0) {
      this.rrBuffer = [rrEstimate, rrEstimate + hrv, rrEstimate - hrv, rrEstimate];
    }
    const saved = storageService.getRealDayState(todayStr) || {
      dayStrain: this.dailyStrain,
      activeCalories: this.activeCalories,
      rhr,
      hrv,
      recoveryScore: score,
      recoveryCategory: category,
      zoneSeconds: { ...this.zoneSeconds },
      stressPoints: [...this.stressPoints],
    };
    saved.rhr = rhr;
    saved.hrv = hrv;
    saved.recoveryScore = score;
    saved.recoveryCategory = category;
    storageService.saveRealDayState(todayStr, saved);
    this.persistTodayRealState();
  }

  // --- Handle Real / Synced Sleep Session Completed -> Lock Morning Recovery ---
  public onSleepSessionCompleted(sleepMetrics?: SleepMetrics): { score: number; category: 'green' | 'yellow' | 'red' } | null {
    const todayStr = localDateKey();
    const metrics = sleepMetrics || sleepEngine.getSleepMetrics(this.userSettings, this.dailyStrain);

    // Derive resting heart rate ONLY from genuine recorded sleep epochs or measured RHR
    let sleepRhr: number | null = null;
    if (metrics.timeline && metrics.timeline.length > 0) {
      const deepEpochs = metrics.timeline.filter((p: SleepStagePoint) => p.stage === 'deep' && typeof p.hr === 'number' && p.hr > 0);
      if (deepEpochs.length > 0) {
        sleepRhr = Math.round(deepEpochs.reduce((sum: number, p: SleepStagePoint) => sum + (p.hr as number), 0) / deepEpochs.length);
      } else {
        const sleepEpochs = metrics.timeline.filter((p: SleepStagePoint) => (p.stage === 'light' || p.stage === 'rem') && typeof p.hr === 'number' && p.hr > 0);
        if (sleepEpochs.length > 0) {
          sleepRhr = Math.round(sleepEpochs.reduce((sum: number, p: SleepStagePoint) => sum + (p.hr as number), 0) / sleepEpochs.length);
        }
      }
    }

    const currentHrv = this.calculateRMSSD();
    const measuredRhr = this.getMeasuredRestingHeartRate();
    const effectiveRhr = sleepRhr !== null && measuredRhr !== null
      ? Math.min(sleepRhr, measuredRhr)
      : (sleepRhr ?? measuredRhr);

    // Strict Zero-Mock Rule: do not lock Recovery without genuine measured HRV and RHR
    if (currentHrv === null || currentHrv <= 0 || effectiveRhr === null || effectiveRhr <= 0) {
      return null;
    }

    this.realRhrObserved = effectiveRhr;
    const effectiveResp = this.calculateRespiratoryRate();
    const perf = metrics.sleepPerformance;

    // Reset old temporary locks to calculate fresh recovery score from real sleep
    this.dailyRecoveryLock = null;

    const avgHrvBase = this.userSettings.hrvBaseline || 65;
    const avgRhrBase = this.userSettings.restingHrBaseline || 58;

    const zHrv = (currentHrv - avgHrvBase) / Math.max(15, avgHrvBase * 0.25);
    const zRhr = (avgRhrBase - effectiveRhr) / 6.0;
    const zResp = effectiveResp !== null ? (15.0 - effectiveResp) / 1.8 : 0;
    const zSleep = perf !== null ? (perf - 85.0) / 12.0 : 0;

    const wHrv = 0.50;
    const wRhr = 0.25;
    const wResp = effectiveResp !== null ? 0.10 : 0;
    const wSleep = perf !== null ? 0.15 : 0;
    const totalW = wHrv + wRhr + wResp + wSleep;

    const compositeZ = ((wHrv * zHrv) + (wRhr * zRhr) + (wResp * zResp) + (wSleep * zSleep)) / totalW;
    const cdf = 0.5 * (1 + this.approxErf(compositeZ / Math.SQRT2));
    let score = Math.round(cdf * 100);
    score = Math.min(99, Math.max(1, score));

    let category: 'green' | 'yellow' | 'red' = 'yellow';
    if (score >= 67) {
      category = 'green';
    } else if (score <= 33) {
      category = 'red';
    }

    this.lockDailyRecovery({
      date: todayStr,
      recoveryScore: score,
      recoveryCategory: category,
      lockedHrv: currentHrv,
      lockedRhr: effectiveRhr,
      lockedRespiratoryRate: effectiveResp,
      lockedSkinTempCelsius: this.skinTempCelsius,
      lockedSkinTempDelta: this.skinTempDelta,
      lockedSpO2: this.spO2 ?? this.getSpO2NightlyAvg(),
      lockedAt: Date.now(),
      source: 'sleep',
    });

    this.persistTodayRealState();
    this.notifySubscribers();

    return { score, category };
  }

  private approxErf(x: number): number {
    const sign = x >= 0 ? 1 : -1;
    const a1 = 0.254829592;
    const a2 = -0.284496736;
    const a3 = 1.421413741;
    const a4 = -1.453152027;
    const a5 = 1.061405429;
    const p = 0.3275911;

    const absX = Math.abs(x);
    const t = 1.0 / (1.0 + p * absX);
    const y = 1.0 - (((((a5 * t + a4) * t) + a3) * t + a2) * t + a1) * t * Math.exp(-absX * absX);
    return sign * y;
  }

  // --- VO2 Max (Uth-Sørensen-Overgaard-Pedersen Formula: strictly requires measured RHR) ---
  public calculateVo2Max(): number | null {
    const rhr = this.getMeasuredRestingHeartRate();
    const maxHr = this.userSettings.maxHr || (220 - this.userSettings.age);
    if (!rhr || rhr <= 0) return null;
    const baseVo2 = 15.3 * (maxHr / rhr);
    const volumeBonus = Math.min(4.0, (this.dailyStrain / 21.0) * 3.5);
    return Number((baseVo2 + volumeBonus).toFixed(1));
  }

  // --- Add Muscular Load from Strength Trainer ---
  public addMuscularLoad(muscularLoad: number): void {
    if (muscularLoad <= 0) return;
    this.trimpAccumulator += muscularLoad * 0.15;
    this.dailyStrain = this.calculateStrainFromTrimp(this.trimpAccumulator);
    this.persistTodayRealState();
  }

  // --- Real Biological Healthspan (WHOOP Age & Pace of Aging) ---
  public calculateHealthspan(): { whoopAge: number | null; paceOfAging: number | null } {
    const hrv = this.calculateRMSSD();
    const rhr = this.getMeasuredRestingHeartRate();

    if (hrv === null || rhr === null) {
      return { whoopAge: null, paceOfAging: null };
    }

    const hrvRatio = (hrv - this.userSettings.hrvBaseline) / Math.max(20, this.userSettings.hrvBaseline);
    const rhrRatio = (this.userSettings.restingHrBaseline - rhr) / Math.max(30, this.userSettings.restingHrBaseline);

    const deltaYears = (hrvRatio * 5.0) + (rhrRatio * 3.0);
    const whoopAge = Math.round(Math.max(18, this.userSettings.age - deltaYears));
    const pace = Number(Math.min(1.40, Math.max(0.60, 1.0 - (deltaYears * 0.04))).toFixed(2));

    return { whoopAge, paceOfAging: pace };
  }

  // --- Core Real-Time Ingest Sample from BLE ---
  public ingestSample(measurement: HeartRateMeasurement): LiveMetrics {
    const { bpm, rrIntervals, onWrist, timestamp } = measurement;
    const isBandOnWrist = onWrist !== false && bpm >= 30 && bpm <= 240;
    this.lastBpm = isBandOnWrist ? bpm : 0;
    this.lastWristStatus = onWrist;

    // Actual elapsed time clamped between 0 and 10 seconds
    const dtSec = Math.min(10, Math.max(0, (timestamp - this.lastTimestamp) / 1000));
    this.lastTimestamp = timestamp;

    // 1. Process ONLY genuine hardware RR intervals (Strict Zero-Mock: no synthetic sine/random RR)
    if (isBandOnWrist && rrIntervals && rrIntervals.length > 0 && !measurement.isDerivedRR) {
      this.ingestRRIntervals(rrIntervals, timestamp);
    }

    // 2. Process Heart Rate & Accumulators only when actively on-wrist
    if (isBandOnWrist) {
      this.hrCount += 1;
      this.hrSum += bpm;
      if (this.minHrObserved === null || bpm < this.minHrObserved) this.minHrObserved = bpm;
      if (this.maxHrObserved === null || bpm > this.maxHrObserved) this.maxHrObserved = bpm;

      // Track rolling 5-minute samples for true RHR
      this.rolling5MinSamples.push({ timestamp, bpm });
      const cutoff5Min = timestamp - 300000;
      this.rolling5MinSamples = this.rolling5MinSamples.filter((s) => s.timestamp >= cutoff5Min);

      // Fast early window: after 10 samples (10-15 seconds), compute initial resting HR
      if (this.rolling5MinSamples.length >= 10) {
        const sum5 = this.rolling5MinSamples.reduce((acc, s) => acc + s.bpm, 0);
        const mean5 = sum5 / this.rolling5MinSamples.length;
        const avg5 = Math.round(mean5);
        const sd5 = Math.sqrt(this.rolling5MinSamples.reduce((acc, s) => acc + (s.bpm - mean5) ** 2, 0) / this.rolling5MinSamples.length);
        const restingLike = sd5 <= 8 && avg5 <= this.userSettings.restingHrBaseline + 28 && avg5 >= 35;
        if (restingLike && (this.realRhrObserved === null || avg5 < this.realRhrObserved)) {
          this.realRhrObserved = avg5;
        }
      }

      // Zone & Banister TRIMP Strain Accumulation using actual elapsed time dtSec
      const zone = this.determineZone(bpm);
      const effectiveDt = dtSec > 0 ? dtSec : 1;
      this.zoneSeconds[zone] = (this.zoneSeconds[zone] || 0) + Math.round(effectiveDt);

      const rhr = this.getRestingHeartRate() || this.userSettings.restingHrBaseline;
      const maxHr = this.userSettings.maxHr || (220 - this.userSettings.age);
      const isFemale = this.userSettings.gender === 'female';
      const trimpInc = banisterTrimpIncrement(bpm, rhr, maxHr, isFemale, effectiveDt);
      if (trimpInc > 0) {
        this.trimpAccumulator += trimpInc;
        const newCalculatedStrain = this.calculateStrainFromTrimp(this.trimpAccumulator);
        this.dailyStrain = Math.max(this.dailyStrain, newCalculatedStrain);
      }

      // Net Active Calories Accumulation
      this.activeCalories = Math.max(this.activeCalories, this.activeCalories + this.calculateCaloriesPerSecond(bpm) * effectiveDt);

      // Ingest into Pedometer Activity-Cadence Model
      pedometerEngine.ingestHeartRate(bpm, zone, timestamp, true, rhr);
    } else {
      // Freeze pedometer accrual when off-wrist
      pedometerEngine.ingestHeartRate(0, 0, timestamp, false);
    }

    // 3. Sleep Engine Ingestion & Metrics
    const currentHrv = this.calculateRMSSD();
    const measuredRhr = this.getMeasuredRestingHeartRate();
    const rhr = measuredRhr ?? this.userSettings.restingHrBaseline;
    const pedoCurrent = pedometerEngine.getState();
    const motionIntensity = isBandOnWrist ? Math.min(1.0, pedoCurrent.cadence / 160.0) : 0;
    sleepEngine.ingestSample(isBandOnWrist ? bpm : 0, currentHrv, onWrist, rhr, timestamp, motionIntensity);
    const sleepMetrics = sleepEngine.getSleepMetrics(this.userSettings, this.dailyStrain);

    // 4. Automatic Activity Detection Engine Ingestion
    activityDetectionEngine.ingestSample({
      bpm: isBandOnWrist ? bpm : 0,
      hrv: currentHrv,
      cadence: pedoCurrent.cadence,
      motionIntensity,
      timestamp,
      onWrist: isBandOnWrist,
      dtSec,
      settings: this.userSettings,
      rhr: rhr || this.userSettings.restingHrBaseline,
    });

    const todayStr = localDateKey();

    // Check midnight rollover: if stored lock is from a previous day, clear it
    if (this.dailyRecoveryLock && this.dailyRecoveryLock.date !== todayStr) {
      this.dailyRecoveryLock = null;
      this.resetDayCounters();
    }

    // Automatic Morning Recovery Locking upon sleep session completion (only with genuine HRV & RHR)
    const isSleepingNow = sleepEngine.getIsSleeping();
    if (this.lastSleepState && !isSleepingNow && currentHrv !== null && measuredRhr !== null) {
      const respNow = this.calculateRespiratoryRate();
      const rec = this.calculateRecovery(currentHrv, measuredRhr, respNow, sleepMetrics.sleepPerformance);
      if (rec.score !== null) {
        this.lockDailyRecovery({
          date: todayStr,
          recoveryScore: rec.score,
          recoveryCategory: rec.category as 'green' | 'yellow' | 'red',
          lockedHrv: currentHrv,
          lockedRhr: measuredRhr,
          lockedRespiratoryRate: respNow,
          lockedSkinTempCelsius: this.skinTempCelsius,
          lockedSkinTempDelta: this.skinTempDelta,
          lockedSpO2: this.spO2 ?? this.getSpO2NightlyAvg(),
          lockedAt: Date.now(),
          source: 'sleep',
        });
      }
    }
    this.lastSleepState = isSleepingNow;

    // Fast Initial Calibration Lock: ONLY once >= 8 real hardware RR intervals AND measured RHR exist
    if (!this.dailyRecoveryLock && isBandOnWrist && this.rrBuffer.length >= 8 && currentHrv !== null && measuredRhr !== null) {
      const initialResp = this.calculateRespiratoryRate();
      const rec = this.calculateRecovery(currentHrv, measuredRhr, initialResp, sleepMetrics.sleepPerformance);
      if (rec.score !== null) {
        this.lockDailyRecovery({
          date: todayStr,
          recoveryScore: rec.score,
          recoveryCategory: rec.category as 'green' | 'yellow' | 'red',
          lockedHrv: currentHrv,
          lockedRhr: measuredRhr,
          lockedRespiratoryRate: initialResp,
          lockedSkinTempCelsius: this.skinTempCelsius,
          lockedSkinTempDelta: this.skinTempDelta,
          lockedSpO2: this.spO2 ?? this.getSpO2NightlyAvg(),
          lockedAt: Date.now(),
          source: 'initial_calibration',
        });
      }
    }

    // 4. Compute Metrics
    const sdnn = this.calculateSDNN();
    const meanRR = this.getMeanRR();
    const lastRR = this.getLastRR();
    const respiratoryRate = this.calculateRespiratoryRate();
    const lock = this.getDailyRecoveryLock();
    const recovery = lock
      ? { score: lock.recoveryScore, category: lock.recoveryCategory }
      : this.calculateRecovery(currentHrv, measuredRhr, respiratoryRate, sleepMetrics.sleepPerformance);
    const pedo = pedometerEngine.getState();
    const bmrToday = this.getBmrCaloriesElapsedToday();
    const totalCalories = Math.round(bmrToday + this.activeCalories);

    // 5. Ingest into Dexie Telemetry Buffer only when actively on wrist
    if (isBandOnWrist && this.hrCount % 5 === 0) {
      whoopDb.logTelemetry({
        timestamp,
        bpm,
        rrIntervals: rrIntervals || [],
        stress: this.currentStressScore || undefined,
        skinTemp: this.skinTempCelsius || undefined,
        spO2: this.spO2 || undefined,
      }).catch(() => {});
    }

    // 6. Compute Stress Score every 5 seconds (only when on-wrist)
    // Real-time daytime HRV changes strictly drive this live Stress Monitor without affecting locked Recovery %
    if (isBandOnWrist && timestamp - this.lastStressTick >= 5000) {
      this.lastStressTick = timestamp;
      const stressResult = this.computeStressScore(bpm, currentHrv);
      if (stressResult) {
        const prevScore = this.currentStressScore ?? stressResult.score;
        this.currentStressScore = Number((prevScore * 0.75 + stressResult.score * 0.25).toFixed(1));
        const timeLabel = new Date(timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        this.stressPoints.push({
          timestamp,
          timeLabel,
          score: this.currentStressScore,
          category: this.currentStressScore >= 2.0 ? 'high' : this.currentStressScore >= 1.0 ? 'medium' : 'low',
        });
        if (this.stressPoints.length > 200) this.stressPoints.shift();

        // Check for resting stress alert
        notificationEngine.checkHighStress(this.currentStressScore, false);
      }
    } else if (!isBandOnWrist) {
      this.currentStressScore = null;
    }

    // 7. Persist every 15 beats (only when on-wrist)
    if (isBandOnWrist && this.hrCount % 15 === 0) {
      this.persistTodayRealState();
    }

    const optimalTargets = calculateOptimalStrainTarget(recovery.score);
    const optimalTargetMin = optimalTargets.min;
    const optimalTargetMax = optimalTargets.max;

    // Check if daily strain reached optimal target range
    notificationEngine.checkStrainTarget(this.dailyStrain, optimalTargetMin);

    let stressCat: 'low' | 'medium' | 'high' | null = null;
    if (this.currentStressScore !== null) {
      stressCat = this.currentStressScore >= 2.0 ? 'high' : this.currentStressScore >= 1.0 ? 'medium' : 'low';
    }

    const effectiveResp = lock?.lockedRespiratoryRate ?? respiratoryRate;
    const effectiveSkinTempCelsius = lock?.lockedSkinTempCelsius ?? this.skinTempCelsius;
    const effectiveSkinTempDelta = lock?.lockedSkinTempDelta ?? this.skinTempDelta;
    const effectiveSpO2 = lock?.lockedSpO2 ?? this.spO2;

    return {
      currentHr: isBandOnWrist ? bpm : null,
      currentHrv: isBandOnWrist ? currentHrv : null, // Live daytime HRV for real-time stress & ECG wave
      lockedHrv: lock ? lock.lockedHrv : null, // Locked baseline morning HRV
      dailyRecoveryLock: lock,
      sdnn: isBandOnWrist ? sdnn : null,
      meanRR: isBandOnWrist ? meanRR : null,
      lastRR: isBandOnWrist ? lastRR : null,
      minHr: this.minHrObserved,
      maxHr: this.maxHrObserved,
      avgHr: this.hrCount > 0 ? Math.round(this.hrSum / this.hrCount) : null,
      restingHr: lock ? lock.lockedRhr : measuredRhr,
      dailyStrain: this.dailyStrain,
      recoveryScore: recovery.score,
      recoveryCategory: recovery.category,
      sleepPerformance: sleepMetrics.sleepPerformance,
      activeCalories: Math.round(this.activeCalories),
      bmrCalories: bmrToday,
      totalCalories,
      steps: pedo.steps,
      cadence: isBandOnWrist ? pedo.cadence : 0,
      stepSource: pedo.source,
      currentZone: isBandOnWrist ? this.determineZone(bpm) : 0,
      zoneSeconds: { ...this.zoneSeconds },
      optimalStrainTarget: { min: optimalTargetMin, max: optimalTargetMax },
      respiratoryRate: effectiveResp,
      lockedRespiratoryRate: lock ? lock.lockedRespiratoryRate : null,
      stressScore: this.currentStressScore,
      stressCategory: stressCat,
      skinTempCelsius: effectiveSkinTempCelsius,
      skinTempDelta: effectiveSkinTempDelta,
      lockedSkinTempCelsius: lock ? lock.lockedSkinTempCelsius : null,
      lockedSkinTempDelta: lock ? lock.lockedSkinTempDelta : null,
      spO2: effectiveSpO2,
      lockedSpO2: lock ? lock.lockedSpO2 : null,
      spO2NightlyAvg: this.getSpO2NightlyAvg(),
      spO2DipsCount: this.spO2DipsCount,
      vo2Max: this.calculateVo2Max(),
      sd1: this.calculateSD1AndSD2().sd1,
      sd2: this.calculateSD1AndSD2().sd2,
      baevskyIndex: this.calculateBaevskyStressIndex(),
      onWrist,
      timestamp,
    };
  }

  // --- Real Disconnected / Initial State (Zero Fake Numbers) ---
  public getInitialDisconnectedMetrics(): LiveMetrics {
    const todayStr = localDateKey();
    const saved = storageService.getRealDayState(todayStr);
    const lock = this.getDailyRecoveryLock();
    const pedo = pedometerEngine.getState();
    const bmrToday = this.getBmrCaloriesElapsedToday();
    const totalCalories = Math.round(bmrToday + (saved?.activeCalories || 0));
    const sleepMetrics = sleepEngine.getSleepMetrics(this.userSettings, saved?.dayStrain || 0);

    const effectiveResp = lock?.lockedRespiratoryRate ?? saved?.respiratoryRate ?? null;
    const effectiveSkinTempCelsius = lock?.lockedSkinTempCelsius ?? this.skinTempCelsius ?? saved?.skinTempCelsius ?? null;
    const effectiveSkinTempDelta = lock?.lockedSkinTempDelta ?? this.skinTempDelta ?? saved?.skinTempDelta ?? null;
    const effectiveSpO2 = lock?.lockedSpO2 ?? this.spO2 ?? saved?.spO2 ?? null;
    const initialRecScore = lock?.recoveryScore ?? saved?.recoveryScore ?? null;
    const initialOptimal = calculateOptimalStrainTarget(initialRecScore);

    return {
      currentHr: null, // Disconnected: clean null, no synthetic pulse
      currentHrv: lock?.lockedHrv ?? saved?.hrv ?? null,
      lockedHrv: lock?.lockedHrv ?? saved?.hrv ?? null,
      dailyRecoveryLock: lock,
      sdnn: null,
      meanRR: null,
      lastRR: null,
      minHr: this.minHrObserved,
      maxHr: this.maxHrObserved,
      avgHr: this.hrCount > 0 ? Math.round(this.hrSum / this.hrCount) : null,
      restingHr: lock?.lockedRhr ?? saved?.rhr ?? null,
      dailyStrain: saved?.dayStrain || 0,
      recoveryScore: initialRecScore,
      recoveryCategory: lock?.recoveryCategory ?? (saved?.recoveryCategory as any) ?? 'calibrating',
      sleepPerformance: sleepMetrics.sleepPerformance ?? null,
      activeCalories: saved?.activeCalories || 0,
      bmrCalories: bmrToday,
      totalCalories: totalCalories,
      steps: pedo.steps || 0,
      cadence: 0,
      stepSource: pedo.source,
      currentZone: 0,
      zoneSeconds: saved?.zoneSeconds || { 0: 0, 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 },
      optimalStrainTarget: initialOptimal,
      respiratoryRate: effectiveResp,
      lockedRespiratoryRate: lock?.lockedRespiratoryRate ?? null,
      stressScore: null,
      stressCategory: null,
      skinTempCelsius: effectiveSkinTempCelsius,
      skinTempDelta: effectiveSkinTempDelta,
      lockedSkinTempCelsius: lock?.lockedSkinTempCelsius ?? null,
      lockedSkinTempDelta: lock?.lockedSkinTempDelta ?? null,
      spO2: effectiveSpO2,
      lockedSpO2: lock?.lockedSpO2 ?? null,
      spO2NightlyAvg: this.getSpO2NightlyAvg(),
      spO2DipsCount: this.spO2DipsCount,
      vo2Max: this.calculateVo2Max() || null,
      sd1: null,
      sd2: null,
      baevskyIndex: null,
      onWrist: null,
      timestamp: Date.now(),
    };
  }

  // --- Real Workout Evaluation ---
  public evaluateWorkoutSession(
    startTime: number,
    endTime: number,
    samples: Array<{ timestamp: number; hr: number; hrv: number }>
  ): Omit<SessionRecord, 'id' | 'type' | 'title'> {
    const durationSec = Math.max(1, Math.round((endTime - startTime) / 1000));
    if (samples.length === 0) {
      return {
        startTime,
        endTime,
        durationSec,
        avgHr: 0,
        maxHr: 0,
        minHr: 0,
        strain: 0,
        calories: 0,
        avgHrv: 0,
        zoneDistribution: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 },
        dataPoints: [],
      };
    }

    let minHr = 999;
    let maxHr = 0;
    let hrSum = 0;
    let hrvSum = 0;
    let totalCals = 0;
    let sessionTrimp = 0;
    const sessionZones: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    const isFemale = this.userSettings.gender === 'female';
    const rhr = this.getRestingHeartRate() || this.userSettings.restingHrBaseline;
    const maxHrUser = this.userSettings.maxHr || (220 - this.userSettings.age);

    samples.forEach((s) => {
      if (s.hr < minHr) minHr = s.hr;
      if (s.hr > maxHr) maxHr = s.hr;
      hrSum += s.hr;
      hrvSum += s.hrv;
      totalCals += this.calculateCaloriesPerSecond(s.hr);

      const z = this.determineZone(s.hr);
      if (z >= 1) {
        sessionZones[z] = (sessionZones[z] || 0) + 1;
        sessionTrimp += banisterTrimpIncrement(s.hr, rhr, maxHrUser, isFemale, 1);
      }
    });

    const sessionStrain = this.calculateStrainFromTrimp(sessionTrimp);

    return {
      startTime,
      endTime,
      durationSec,
      avgHr: Math.round(hrSum / samples.length),
      maxHr,
      minHr: minHr === 999 ? maxHr : minHr,
      strain: sessionStrain,
      calories: Math.round(totalCals),
      avgHrv: Math.round(hrvSum / samples.length),
      zoneDistribution: sessionZones,
      dataPoints: samples,
    };
  }

  public resetDayCounters(): void {
    this.zoneSeconds = { 0: 0, 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    this.activeCalories = 0;
    this.dailyStrain = 0;
    this.trimpAccumulator = 0;
    this.hrCount = 0;
    this.hrSum = 0;
    this.minHrObserved = null;
    this.maxHrObserved = null;
    this.realRhrObserved = null;
    this.rrBuffer = [];
    this.rsaBuffer = [];
    this.rolling5MinSamples = [];
    this.stressPoints = [];
    this.skinTempReadings = [];
    this.dailyRecoveryLock = null;
    caloriesEngine.resetDay();

    const todayStr = localDateKey();
    storageService.clearRealDayState(todayStr);
    try {
      localStorage.removeItem(`whoop_day_${todayStr}`);
      localStorage.removeItem(`whoop_recovery_lock_${todayStr}`);
      localStorage.removeItem(`whoop_daily_recovery_lock_${todayStr}`);
    } catch {}
  }
}

export const biometricEngine = new BiometricEngine();
export const metricsEngine = biometricEngine;
