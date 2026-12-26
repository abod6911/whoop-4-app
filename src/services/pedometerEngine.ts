import { localDateKey } from '../utils/dateKey';
import { storageService } from './StorageService';
import { whoopDb } from './whoopDatabase';
import { stepDetector } from './StepDetector';
import { nativePedometerService, type NativeStepEvent } from './nativePedometer';

export type StepTrackingSource = 'native_pedometer' | 'imu_hardware' | 'phone_motion' | 'activity_inference';
export type StrapImuStatus = 'disconnected' | 'awaiting_imu' | 'streaming';

export interface PedometerState {
  steps: number;
  cadence: number; // steps per minute (SPM)
  distanceKm: number;
  calories: number;
  source: StepTrackingSource;
  strapImuStatus: StrapImuStatus;
  lastStepTimestamp: number;
  activeMovementMinutes: number;
}

export class PedometerEngine {
  private steps = 0;
  private cadence = 0;
  private source: StepTrackingSource = 'imu_hardware';
  private strapImuStatus: StrapImuStatus = 'disconnected';
  private lastStepTimestamp = 0;
  private recentStepTimestamps: number[] = [];
  private processedEpochs = new Set<string>();

  // Active tracking date key for midnight auto-rollover
  private activeDateKey: string = localDateKey();

  // IMU DSP Filtering & Dynamic Thresholding
  private lastStrapBleTimestamp = 0;

  // HR & Motion State
  private lastHrTickTime = Date.now();
  private activeSeconds = 0;
  private subscribers = new Set<(state: PedometerState) => void>();
  private isMotionListenerActive = false;
  private isNativeListenerActive = false;
  private dayRolloverInterval: ReturnType<typeof setInterval> | null = null;

  constructor() {
    this.activeDateKey = this.getTodayKey();
    this.loadPersistedSteps();
    this.initDayRolloverWatcher();
    // Strict WHOOP strap-only mode: do NOT auto-start phone DeviceMotion or native phone pedometer.
    // Steps are accepted strictly from validated WHOOP strap BLE IMU/RSC hardware frames.
  }

  public setStrapConnectionState(connected: boolean): void {
    const next: StrapImuStatus = connected
      ? (Date.now() - this.lastStrapBleTimestamp < 10000 && this.lastStrapBleTimestamp > 0 ? 'streaming' : 'awaiting_imu')
      : 'disconnected';
    if (!connected) {
      this.cadence = 0;
    }
    if (this.strapImuStatus !== next) {
      this.strapImuStatus = next;
      this.notifySubscribers(this.steps);
    }
  }

  public markStrapImuActive(): void {
    this.lastStrapBleTimestamp = Date.now();
    if (this.strapImuStatus !== 'streaming') {
      this.strapImuStatus = 'streaming';
      this.notifySubscribers(this.steps);
    }
  }

  // --- 1. Primary Source: Native Android Hardware Pedometer ---
  public async initNativePedometer(): Promise<void> {
    if (this.isNativeListenerActive) return;

    try {
      const available = await nativePedometerService.checkAvailability();
      if (available) {
        const started = await nativePedometerService.start((event: NativeStepEvent) => {
          this.handleNativeStepEvent(event);
        });
        if (started) {
          this.isNativeListenerActive = true;
          this.source = 'native_pedometer';
        }
      }
    } catch (e) {
      console.warn('[PedometerEngine] Native pedometer init notice:', e);
    }
  }

  private handleNativeStepEvent(event: NativeStepEvent): void {
    this.checkDayRollover();
    const now = event.timestamp || Date.now();
    const delta = Math.max(1, event.delta || 1);

    this.steps += delta;
    this.source = 'native_pedometer';
    this.lastStepTimestamp = now;

    // Estimate live walking cadence from native events
    for (let i = 0; i < delta; i++) {
      this.recentStepTimestamps.push(now);
    }
    this.pruneCadenceWindow(now);

    stepDetector.setSteps(this.steps);
    this.persistSteps();
    this.notifySubscribers(this.steps);
  }

  // --- 2. Fallback: Phone Accelerometer (DeviceMotion) ---
  public async requestMotionPermission(): Promise<boolean> {
    if (typeof (DeviceMotionEvent as any)?.requestPermission === 'function') {
      try {
        const state = await (DeviceMotionEvent as any).requestPermission();
        if (state === 'granted') {
          this.initDeviceMotionListener();
          return true;
        }
      } catch {
        return false;
      }
    }
    return true;
  }

  public initDeviceMotionListener(): void {
    if (typeof window === 'undefined' || !window.DeviceMotionEvent) return;
    if (this.isMotionListenerActive) return;

    const onMotion = (event: DeviceMotionEvent) => {
      // Prioritize strap BLE if strap received packets within last 3 seconds
      if (Date.now() - this.lastStrapBleTimestamp < 3000) {
        return;
      }
      // If native Android hardware pedometer is actively delivering events, defer to it
      if (this.isNativeListenerActive && this.source === 'native_pedometer' && Date.now() - this.lastStepTimestamp < 2500) {
        return;
      }

      const acc = event.accelerationIncludingGravity || event.acceleration;
      if (!acc || acc.x === null || acc.y === null || acc.z === null) return;

      // Convert m/s^2 to G-force (1 G = 9.80665 m/s^2)
      const gX = acc.x / 9.80665;
      const gY = acc.y / 9.80665;
      const gZ = acc.z / 9.80665;

      this.ingestPhoneAccel(gX, gY, gZ, Date.now());
    };

    try {
      window.addEventListener('devicemotion', onMotion, { passive: true });
      this.isMotionListenerActive = true;
    } catch {}
  }

  // --- Automatic Midnight / Day Rollover Watcher ---
  private initDayRolloverWatcher(): void {
    if (typeof window === 'undefined') return;
    if (this.dayRolloverInterval) clearInterval(this.dayRolloverInterval);

    this.dayRolloverInterval = setInterval(() => {
      this.checkDayRollover();
    }, 30000); // Check every 30 seconds
  }

  public checkDayRollover(): boolean {
    const today = this.getTodayKey();
    if (today !== this.activeDateKey) {
      // Midnight has crossed into a new calendar day
      console.log(`[PedometerEngine] Midnight rollover: ${this.activeDateKey} -> ${today}. Zeroing live steps.`);
      
      // Flush previous day's recorded steps
      this.persistSteps();

      // Reset live counter for new day
      this.activeDateKey = today;
      this.steps = 0;
      this.cadence = 0;
      this.activeSeconds = 0;
      this.recentStepTimestamps = [];
      stepDetector.reset();

      // Check if any steps were already saved for today
      this.loadPersistedSteps();
      this.notifySubscribers(this.steps);
      return true;
    }
    return false;
  }

  public subscribe(callback: (state: PedometerState) => void): () => void {
    this.subscribers.add(callback);
    callback(this.getState());
    return () => {
      this.subscribers.delete(callback);
    };
  }

  public get dailySteps(): number {
    return this.steps;
  }

  public set dailySteps(targetSteps: number) {
    this.setDailySteps(targetSteps);
  }

  public setDailySteps(targetSteps: number, source: StepTrackingSource = 'imu_hardware'): void {
    this.checkDayRollover();
    const sanitized = Math.max(0, Math.round(targetSteps));
    this.steps = sanitized;
    this.lastStepTimestamp = Date.now();
    this.source = source;
    stepDetector.setSteps(sanitized);
    this.persistSteps();
    this.notifySubscribers(this.steps);
  }

  public notifySubscribers(_stepsCount?: number): void {
    const state = this.getState();
    this.subscribers.forEach((cb) => {
      try {
        cb(state);
      } catch (err) {
        console.error('[PedometerEngine] Subscriber notification error:', err);
      }
    });
  }

  public reloadForUser(): void {
    this.cadence = 0;
    this.activeSeconds = 0;
    this.recentStepTimestamps = [];
    this.activeDateKey = this.getTodayKey();
    this.loadPersistedSteps();
    this.notifySubscribers(this.steps);
  }

  private getTodayKey(): string {
    return localDateKey();
  }

  private getStepStorageKey(): string {
    const todayKey = this.getTodayKey();
    const userId = storageService.getUserId();
    return userId ? `user_${userId}_steps_${todayKey}` : `whoop_steps_${todayKey}`;
  }

  private loadPersistedSteps(): void {
    try {
      const todayKey = this.getTodayKey();
      const raw = localStorage.getItem(this.getStepStorageKey()) || localStorage.getItem(`whoop_steps_${todayKey}`);
      if (raw) {
        const parsed = JSON.parse(raw);
        // Strict WHOOP strap-only: clear any stale steps recorded from phone motion, native phone pedometer, or HR inference
        if (parsed && parsed.source && parsed.source !== 'imu_hardware') {
          this.steps = 0;
          this.source = 'imu_hardware';
          stepDetector.setSteps(0);
          storageService.saveRecordedSteps(todayKey, 0, 'imu_hardware');
          return;
        }
        this.steps = typeof parsed?.steps === 'number' && parsed.steps >= 0 ? parsed.steps : 0;
        this.source = 'imu_hardware';
        stepDetector.setSteps(this.steps);
        return;
      }

      const recorded = storageService.getRecordedSteps(todayKey);
      if (recorded > 0) {
        this.steps = recorded;
        this.source = 'imu_hardware';
        stepDetector.setSteps(recorded);
        return;
      }

      // Check IndexedDB whoopDb.daily_records for persistence across reloads
      whoopDb.getDailyRecord(todayKey).then((rec) => {
        if (rec && typeof rec.steps === 'number' && rec.steps > this.steps) {
          this.steps = rec.steps;
          stepDetector.setSteps(rec.steps);
          this.notifySubscribers(this.steps);
        }
      }).catch(() => {});
    } catch {
      this.steps = 0;
    }
  }

  public persistSteps(): void {
    try {
      const todayKey = this.activeDateKey || this.getTodayKey();
      storageService.saveRecordedSteps(todayKey, this.steps, this.source);
      whoopDb.updateTodaySteps(this.steps, this.cadence).catch(() => {});
    } catch {}
  }

  // --- Disabled in strict strap-only mode: do not fabricate steps from HR or phone shakes ---
  public ingestPhoneAccel(_x: number, _y: number, _z: number, _timestamp = Date.now()): void {
    // Intentionally ignored to enforce strict WHOOP strap-only authentic step tracking
  }

  // --- Real WHOOP Strap Hardware IMU Stream Ingestion ---
  public ingestRawAccel(x: number, y: number, z: number, timestamp = Date.now(), onWrist = true): void {
    this.checkDayRollover();
    this.markStrapImuActive();

    if (!onWrist) {
      this.cadence = 0;
      return;
    }

    this.source = 'imu_hardware';

    const isStep = stepDetector.processSample({ x, y, z, timestamp });
    if (isStep) {
      this.steps = stepDetector.getSteps();
      this.cadence = stepDetector.getCadence();
      this.lastStepTimestamp = timestamp;
      this.persistSteps();
      this.notifySubscribers(this.steps);
    } else {
      const currentCadence = stepDetector.getCadence();
      if (currentCadence !== this.cadence) {
        this.cadence = currentCadence;
        this.notifySubscribers(this.steps);
      }
    }
  }

  // --- Heart Rate & Activity Tracker ---
  public ingestHeartRate(bpm: number, zone: number, timestamp = Date.now(), onWrist = true, _rhrBase = 60): void {
    if (!onWrist || !bpm || bpm <= 0) {
      if (!onWrist && this.cadence > 0) {
        this.cadence = 0;
        this.notifySubscribers();
      }
      return;
    }

    const elapsedSec = Math.min(3, Math.max(0.1, (timestamp - this.lastHrTickTime) / 1000));
    this.lastHrTickTime = timestamp;

    if (zone >= 1 || bpm >= 88) {
      this.activeSeconds += elapsedSec;
    }

    if (timestamp - this.lastStepTimestamp > 3000 && this.cadence > 0) {
      this.cadence = 0;
      this.notifySubscribers();
    }
  }

  public setLiveCadence(cadence: number): void {
    this.cadence = Math.max(0, Math.round(cadence));
    this.notifySubscribers();
  }

  public recordSteps(
    count = 1,
    timestamp = Date.now(),
    source: StepTrackingSource = 'imu_hardware'
  ): void {
    this.checkDayRollover();
    if (count <= 0) return;
    this.steps += count;
    this.source = source;
    this.lastStepTimestamp = timestamp;
    for (let i = 0; i < Math.min(count, 5); i++) {
      this.recentStepTimestamps.push(timestamp);
    }
    this.pruneCadenceWindow(timestamp);
    stepDetector.setSteps(this.steps);
    this.notifySubscribers();
    this.persistSteps();
  }

  private pruneCadenceWindow(timestamp: number): void {
    const windowStart = timestamp - 10000;
    this.recentStepTimestamps = this.recentStepTimestamps.filter((t) => t >= windowStart);

    if (this.recentStepTimestamps.length >= 2) {
      const stepsInWindow = this.recentStepTimestamps.length;
      this.cadence = Math.round((stepsInWindow / 10) * 60);
    } else if (timestamp - this.lastStepTimestamp > 3000) {
      this.cadence = 0;
    }
  }

  // Test Live Step Trigger (+1 Step)
  public testLiveStepPacket(): void {
    this.checkDayRollover();
    stepDetector.recordManualStep();
    this.steps = stepDetector.getSteps();
    this.cadence = stepDetector.getCadence();
    this.lastStepTimestamp = Date.now();
    this.source = 'imu_hardware';
    this.persistSteps();
    this.notifySubscribers(this.steps);
  }

  /**
   * Biomechanical distance and step caloric estimation
   */
  public calculateDistanceKm(steps: number, heightCm = 178): number {
    const strideMeters = (heightCm * 0.415) / 100; // Average human bipedal stride length
    const meters = steps * strideMeters;
    return Number((meters / 1000).toFixed(2));
  }

  public calculateCalories(steps: number, weightKg = 75): number {
    // Standard metabolic formula: ~0.043 kcal per step for 75kg athlete
    const kcalPerStep = (weightKg * 0.57) / 1000;
    return Math.round(steps * kcalPerStep);
  }

  public getState(): PedometerState {
    const user = storageService.getUserSettings();
    const distanceKm = this.calculateDistanceKm(this.steps, user.heightCm || 178);
    const calories = this.calculateCalories(this.steps, user.weightKg || 75);

    return {
      steps: this.steps,
      cadence: this.cadence,
      distanceKm,
      calories,
      source: this.source,
      strapImuStatus: this.strapImuStatus,
      lastStepTimestamp: this.lastStepTimestamp,
      activeMovementMinutes: Math.round(this.activeSeconds / 60),
    };
  }

  // --- Offline Steps Reconciliation & Historical Catch-up ---
  public reconcileCumulativeHardwareSteps(hardwareDailyTotal: number): number {
    this.checkDayRollover();
    const target = Math.max(0, Math.round(hardwareDailyTotal));
    if (target > 0 && target !== this.steps) {
      const delta = target - this.steps;
      this.steps = target;
      this.lastStepTimestamp = Date.now();
      this.source = 'imu_hardware';
      stepDetector.setSteps(target);
      this.persistSteps();
      this.notifySubscribers(this.steps);
      return Math.max(0, delta);
    }
    return 0;
  }

  public resetTodaySteps(): void {
    this.steps = 0;
    this.cadence = 0;
    this.activeSeconds = 0;
    this.recentStepTimestamps = [];
    stepDetector.reset();
    this.persistSteps();
    this.notifySubscribers(this.steps);
  }
}

export const pedometerEngine = new PedometerEngine();
