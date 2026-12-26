/**
 * StepDetector.ts
 * 
 * Embedded Health-Tech DSP Step Detection Engine for 3-axis Accelerometer Telemetry.
 * Features:
 *  - Signal Vector Magnitude: SVM = sqrt(x^2 + y^2 + z^2)
 *  - Adaptive Exponential Moving Average (EMA) baseline tracking (supports both with-gravity and linear acceleration)
 *  - Crest Slope transition peak detection (previousSlope > 0 && currentSlope <= 0)
 *  - Biomechanical thresholding (>= 1.12 G with gravity or >= 0.14 G dynamic motion energy)
 *  - Physiological refractory window gating & debouncing (220 ms to 1400 ms: 43 - 272 SPM)
 * 
 * Operates on physical telemetry with zero synthetic tickers or timer intervals.
 */

export interface AccelSample {
  x: number; // in G units (1.0 = ~9.80665 m/s^2)
  y: number; // in G units
  z: number; // in G units
  timestamp?: number; // millisecond Unix timestamp
}

export class StepDetector {
  private steps: number = 0;
  private cadence: number = 0; // Steps per minute (SPM)

  // Filter & Detection Constants
  public readonly ALPHA: number = 0.35; // Responsive smoothing factor
  public readonly MIN_THRESHOLD: number = 1.12; // Acceleration threshold (with gravity)
  public readonly MIN_THRESHOLD_G: number = 1.12; // Backwards-compatibility alias
  public readonly MIN_DYNAMIC_THRESHOLD: number = 0.14; // Threshold for linear acceleration
  public readonly MIN_STEP_INTERVAL_MS: number = 220; // 220 ms refractory window (~272 SPM sprint ceiling)
  public readonly MIN_REFRACTORY_MS: number = 220; // Backwards-compatibility alias
  public readonly MAX_STEP_INTERVAL_MS: number = 1400; // 1400 ms (~43 SPM slow stroll window)
  public readonly MAX_REFRACTORY_MS: number = 1400; // Backwards-compatibility alias

  // DSP Internal State
  private smoothedSVM: number = 0;
  private baselineSVM: number = 1.0;
  private previousSmoothedSVM: number = 0;
  private previousSlope: number = 0;
  private isInitialized: boolean = false;
  private lastStepTimestamp: number = 0;
  private recentStepTimestamps: number[] = [];
  private subscribers: Set<(steps: number, cadence: number) => void> = new Set();

  constructor(initialSteps = 0) {
    this.steps = Math.max(0, Math.round(initialSteps));
  }

  /**
   * Process a single 3-axis accelerometer sample.
   * Returns true if a genuine physical step was detected on this sample.
   */
  public processSample(sample: AccelSample): boolean {
    const { x, y, z } = sample;
    const timestamp = sample.timestamp ?? Date.now();

    // 1. Signal Vector Magnitude: SVM = sqrt(x^2 + y^2 + z^2)
    const rawSVM = Math.sqrt(x * x + y * y + z * z);

    // Initial sample bootstrap
    if (!this.isInitialized) {
      this.smoothedSVM = rawSVM;
      this.baselineSVM = rawSVM > 0.5 ? 1.0 : 0.0;
      this.previousSmoothedSVM = rawSVM;
      this.previousSlope = 0;
      this.isInitialized = true;
      return false;
    }

    // Slowly track baseline (gravity DC component or 0 baseline)
    this.baselineSVM = 0.03 * rawSVM + 0.97 * this.baselineSVM;

    // 2. Exponential Moving Average (EMA) smoothing
    const currentSmoothed = this.ALPHA * rawSVM + (1 - this.ALPHA) * this.smoothedSVM;

    // 3. Slope Transition Peak Detection
    const currentSlope = currentSmoothed - this.smoothedSVM;
    let stepDetected = false;

    // Peak condition: slope transitions from positive (rising) to non-positive (falling/crest)
    if (this.previousSlope > 0 && currentSlope <= 0) {
      const peakMagnitude = this.smoothedSVM;
      const dynamicMagnitude = Math.abs(peakMagnitude - this.baselineSVM);

      // 4. Biomechanical Acceleration Thresholding:
      // Accepts peak if magnitude >= 1.12 G (for gravity-referenced sensors like WHOOP strap)
      // OR dynamic energy >= 0.14 G (for linear accelerometer sensors)
      const isAboveThreshold = (this.baselineSVM > 0.5 && peakMagnitude >= this.MIN_THRESHOLD_G) ||
                                (dynamicMagnitude >= this.MIN_DYNAMIC_THRESHOLD && peakMagnitude >= this.MIN_THRESHOLD_G) ||
                                (this.baselineSVM <= 0.5 && peakMagnitude >= this.MIN_DYNAMIC_THRESHOLD);

      if (isAboveThreshold) {
        // 5. Physiological Refractory Window Gating & Debouncing (220 ms to 1400 ms)
        const interval = timestamp - this.lastStepTimestamp;
        const isFirstStep = this.lastStepTimestamp === 0;
        const isRhythmicGait = interval >= this.MIN_REFRACTORY_MS && interval <= this.MAX_REFRACTORY_MS;
        const isNewStreak = interval > this.MAX_REFRACTORY_MS;

        if (isFirstStep || isRhythmicGait || isNewStreak) {
          this.steps++;
          this.lastStepTimestamp = timestamp;
          this.recentStepTimestamps.push(timestamp);
          this.pruneCadenceWindow(timestamp);
          stepDetected = true;
          this.notifySubscribers();
        }
      }
    }

    // Update state for next sample
    this.previousSlope = currentSlope;
    this.previousSmoothedSVM = this.smoothedSVM;
    this.smoothedSVM = currentSmoothed;

    // Inactivity timeout: if no step for > 3.0 seconds, cadence decays to 0
    if (timestamp - this.lastStepTimestamp > 3000 && this.cadence > 0) {
      this.cadence = 0;
      this.notifySubscribers();
    }

    return stepDetected;
  }

  /**
   * Returns cumulative step count.
   */
  public getSteps(): number {
    return this.steps;
  }

  /**
   * Set or reconcile cumulative step count from hardware or database.
   */
  public setSteps(count: number): void {
    const sanitized = Math.max(0, Math.round(count));
    if (this.steps !== sanitized) {
      this.steps = sanitized;
      this.lastStepTimestamp = Date.now();
      this.notifySubscribers();
    }
  }

  /**
   * Diagnostic manual step trigger for hardware lab or UI testing.
   */
  public recordManualStep(timestamp = Date.now()): void {
    this.steps++;
    this.lastStepTimestamp = timestamp;
    this.recentStepTimestamps.push(timestamp);
    this.pruneCadenceWindow(timestamp);
    if (this.cadence === 0) {
      this.cadence = 108; // Natural walking cadence baseline for manual test triggers
    }
    this.notifySubscribers();
  }

  /**
   * Returns current locomotion cadence in steps per minute (SPM).
   */
  public getCadence(): number {
    return this.cadence;
  }

  /**
   * Returns the timestamp of the last detected step.
   */
  public getLastStepTimestamp(): number {
    return this.lastStepTimestamp;
  }

  /**
   * Reset detector state for calibration or user switch.
   */
  public reset(): void {
    this.steps = 0;
    this.cadence = 0;
    this.smoothedSVM = 0;
    this.baselineSVM = 1.0;
    this.previousSmoothedSVM = 0;
    this.previousSlope = 0;
    this.isInitialized = false;
    this.lastStepTimestamp = 0;
    this.recentStepTimestamps = [];
    this.notifySubscribers();
  }

  /**
   * Prune rolling 10-second window to derive instantaneous gait cadence (SPM).
   */
  private pruneCadenceWindow(now: number): void {
    const windowStart = now - 10000;
    this.recentStepTimestamps = this.recentStepTimestamps.filter((t) => t >= windowStart);

    if (this.recentStepTimestamps.length >= 2) {
      const first = this.recentStepTimestamps[0];
      const last = this.recentStepTimestamps[this.recentStepTimestamps.length - 1];
      const elapsedSec = (last - first) / 1000;
      if (elapsedSec >= 0.4) {
        const stepIntervals = this.recentStepTimestamps.length - 1;
        this.cadence = Math.round((stepIntervals / elapsedSec) * 60);
      }
    } else if (now - this.lastStepTimestamp > 3000) {
      this.cadence = 0;
    }
  }

  /**
   * Subscribe to step detection events.
   */
  public subscribe(callback: (steps: number, cadence: number) => void): () => void {
    this.subscribers.add(callback);
    callback(this.steps, this.cadence);
    return () => {
      this.subscribers.delete(callback);
    };
  }

  private notifySubscribers(): void {
    this.subscribers.forEach((cb) => {
      try {
        cb(this.steps, this.cadence);
      } catch (err) {
        console.error('[StepDetector] Subscriber error:', err);
      }
    });
  }
}

export const stepDetector = new StepDetector();
