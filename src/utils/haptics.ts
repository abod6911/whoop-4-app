/**
 * Centralized Native Mobile Haptics Utility
 * Integrates @capacitor/haptics with graceful Web Vibration API fallback.
 */

import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
import { Capacitor } from '@capacitor/core';

export const isVibrationSupported = (): boolean => {
  if (Capacitor.isNativePlatform()) return true;
  return typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';
};

/**
 * 10ms subtle tick for tab navigation, segment switches, and toggles
 */
export const hapticLight = async (): Promise<void> => {
  try {
    if (Capacitor.isNativePlatform()) {
      await Haptics.impact({ style: ImpactStyle.Light });
    } else if (typeof navigator !== 'undefined' && navigator.vibrate) {
      navigator.vibrate(10);
    }
  } catch {}
};

/**
 * 25ms tactile feedback for opening sheets, starting timers, or primary button presses
 */
export const hapticMedium = async (): Promise<void> => {
  try {
    if (Capacitor.isNativePlatform()) {
      await Haptics.impact({ style: ImpactStyle.Medium });
    } else if (typeof navigator !== 'undefined' && navigator.vibrate) {
      navigator.vibrate(25);
    }
  } catch {}
};

/**
 * Distinctive multi-pulse sequence for workout completion, streak milestone, or save success
 */
export const hapticSuccess = async (): Promise<void> => {
  try {
    if (Capacitor.isNativePlatform()) {
      await Haptics.notification({ type: NotificationType.Success });
    } else if (typeof navigator !== 'undefined' && navigator.vibrate) {
      navigator.vibrate([15, 50, 20]);
    }
  } catch {}
};

/**
 * Warning vibration for alerts, strain limits, or disconnections
 */
export const hapticWarning = async (): Promise<void> => {
  try {
    if (Capacitor.isNativePlatform()) {
      await Haptics.notification({ type: NotificationType.Warning });
    } else if (typeof navigator !== 'undefined' && navigator.vibrate) {
      navigator.vibrate([30, 60, 30]);
    }
  } catch {}
};

/**
 * High-intensity repeating pattern for wake-up haptic alarm
 */
export const hapticAlarm = async (): Promise<void> => {
  try {
    if (Capacitor.isNativePlatform()) {
      await Haptics.vibrate({ duration: 500 });
    } else if (typeof navigator !== 'undefined' && navigator.vibrate) {
      navigator.vibrate([300, 150, 300, 150, 500]);
    }
  } catch {}
};

/**
 * Micro selection tick for wheel pickers and sliders
 */
export const hapticSelection = async (): Promise<void> => {
  try {
    if (Capacitor.isNativePlatform()) {
      await Haptics.selectionStart();
    } else if (typeof navigator !== 'undefined' && navigator.vibrate) {
      navigator.vibrate(8);
    }
  } catch {}
};
