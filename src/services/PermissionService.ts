import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import { BleClient } from '@capacitor-community/bluetooth-le';
import { NativePedometer } from './nativePedometer';

export interface AppPermissionsStatus {
  bluetooth: boolean;
  activityRecognition: boolean;
  notifications: boolean;
}

export class PermissionService {
  private hasRequestedInitial = false;

  public async requestAllCorePermissions(): Promise<AppPermissionsStatus> {
    const result: AppPermissionsStatus = {
      bluetooth: true,
      activityRecognition: true,
      notifications: true,
    };

    if (!Capacitor.isNativePlatform()) {
      return result;
    }

    // 1. Bluetooth BLE Initialization & Request
    try {
      await BleClient.initialize();
      result.bluetooth = true;
    } catch (e) {
      console.warn('[PermissionService] Bluetooth init notice:', e);
      result.bluetooth = false;
    }

    // 2. Physical Activity / Step Counter Permission
    try {
      const res = await NativePedometer.startTracking();
      result.activityRecognition = res.success;
    } catch (e) {
      console.warn('[PermissionService] Activity recognition permission notice:', e);
      result.activityRecognition = false;
    }

    // 3. Local Notifications Permission
    try {
      const notifStatus = await LocalNotifications.requestPermissions();
      result.notifications = notifStatus.display === 'granted';
    } catch (e) {
      console.warn('[PermissionService] Notification permission notice:', e);
      result.notifications = false;
    }

    this.hasRequestedInitial = true;
    return result;
  }

  public hasPrompted(): boolean {
    return this.hasRequestedInitial;
  }
}

export const permissionService = new PermissionService();
