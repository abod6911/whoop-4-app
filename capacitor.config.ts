import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.whoop.community',
  appName: 'WHOOP',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
  },
  plugins: {
    BluetoothLe: {
      displayStrings: {
        scanning: 'Scanning for WHOOP strap...',
        cancel: 'Cancel',
        availableDevices: 'Available Devices',
        noDeviceFound: 'No WHOOP strap found',
      },
    },
    StatusBar: {
      backgroundColor: '#0A0C0F',
      style: 'DARK',
      overlaysWebView: false,
    },
    SplashScreen: {
      launchShowDuration: 1200,
      launchAutoHide: true,
      backgroundColor: '#000000',
      showSpinner: false,
      androidScaleType: 'CENTER_CROP',
      splashFullScreen: true,
      splashImmersive: true,
      androidFadeDuration: 300,
      androidFadeOutDuration: 300,
    },
    LocalNotifications: {
      smallIcon: 'ic_stat_icon_config_sample',
      iconColor: '#16EC06',
    },
  },
};

export default config;
