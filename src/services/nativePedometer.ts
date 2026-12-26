import { Capacitor, registerPlugin } from '@capacitor/core';

export interface NativePedometerStatus {
  isHardwareAvailable: boolean;
  isListening: boolean;
  currentSessionSteps: number;
  hasStepCounter: boolean;
  hasStepDetector: boolean;
  hasPermission: boolean;
}

export interface NativeStepEvent {
  delta: number;
  steps: number;
  sessionSteps: number;
  timestamp: number;
  source: string;
}

export interface NativePedometerPluginInterface {
  getStepStatus(): Promise<NativePedometerStatus>;
  startTracking(): Promise<{ success: boolean; currentSessionSteps: number }>;
  stopTracking(): Promise<{ success: boolean }>;
  resetSession(): Promise<{ success: boolean }>;
  addListener(
    eventName: 'stepEvent',
    listenerFunc: (event: NativeStepEvent) => void
  ): Promise<{ remove: () => Promise<void> }>;
}

export const NativePedometer = registerPlugin<NativePedometerPluginInterface>('NativePedometer');

export class NativePedometerService {
  private isAvailable = false;
  private isStarted = false;
  private listeners: Set<(event: NativeStepEvent) => void> = new Set();
  private pluginListenerHandle: { remove: () => Promise<void> } | null = null;

  constructor() {
    this.checkAvailability();
  }

  public async checkAvailability(): Promise<boolean> {
    if (!Capacitor.isNativePlatform()) {
      this.isAvailable = false;
      return false;
    }

    try {
      const status = await NativePedometer.getStepStatus();
      this.isAvailable = status.isHardwareAvailable;
      return this.isAvailable;
    } catch (e) {
      this.isAvailable = false;
      return false;
    }
  }

  public async start(onStep: (event: NativeStepEvent) => void): Promise<boolean> {
    this.listeners.add(onStep);

    if (this.isStarted) return true;

    if (!Capacitor.isNativePlatform()) {
      return false;
    }

    try {
      if (!this.pluginListenerHandle) {
        this.pluginListenerHandle = await NativePedometer.addListener('stepEvent', (event: NativeStepEvent) => {
          this.listeners.forEach((listener) => {
            try {
              listener(event);
            } catch (err) {
              console.error('[NativePedometerService] Listener callback error:', err);
            }
          });
        });
      }

      const res = await NativePedometer.startTracking();
      this.isStarted = res.success;
      return this.isStarted;
    } catch (err) {
      console.warn('[NativePedometerService] Native pedometer start notice:', err);
      return false;
    }
  }

  public async stop(): Promise<void> {
    if (!this.isStarted || !Capacitor.isNativePlatform()) return;
    try {
      await NativePedometer.stopTracking();
      this.isStarted = false;
      if (this.pluginListenerHandle) {
        await this.pluginListenerHandle.remove();
        this.pluginListenerHandle = null;
      }
    } catch (err) {
      console.warn('[NativePedometerService] Stop error:', err);
    }
  }
}

export const nativePedometerService = new NativePedometerService();
