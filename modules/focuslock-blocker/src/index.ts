import { requireOptionalNativeModule } from 'expo-modules-core';

export interface NativePermissionStatus {
  accessibility: boolean;
  usageStats: boolean;
  overlay: boolean;
  notificationListener: boolean;
  deviceAdmin: boolean;
  batteryUnrestricted?: boolean;
  dndAccess?: boolean;
}

export interface InstalledAppInfo {
  packageName: string;
  name: string;
}

export interface UsageStatEntry {
  packageName: string;
  totalTimeMs: number;
}

export interface NativeBlockEvent {
  itemId: string | null;
  itemName: string;
  itemType: 'app' | 'website' | 'keyword';
  reason: string;
  timestamp: number;
}

export interface NativeVaultNotification {
  packageName: string;
  appName: string;
  title: string;
  body: string;
  timestamp: number;
}

interface FocusLockBlockerNative {
  syncRules(rulesJson: string): boolean;
  setQuickBlock(untilMs: number): boolean;
  setDndEnabled(enabled: boolean): boolean;
  isDndActive(): boolean;
  getForegroundPackage(): string;
  launchApp?(packageName: string): boolean;
  isBluetoothAudioConnected(targetName: string): boolean;
  getPermissionStatus(): NativePermissionStatus;
  openPermissionSettings(type: string): boolean;
  getInstalledApps(): string;
  getUsageStatsToday(): string;
  drainPendingBlockEvents(): string;
  drainPendingVaultNotifications(): string;
  showBlockOverlay(title: string, reason: string, remainingSec: number): boolean;
  hideBlockOverlay(): boolean;
  getCurrentWifiSsid(): string | null;
  getNfcStatus(): { supported: boolean; enabled: boolean };
  playFocusSound(preset: string): boolean;
  playAudioFile(uri: string, loop: boolean): boolean;
  stopFocusSound(): boolean;
  setFocusSoundVolume(volume: number): boolean;
  drainPendingScrollEvents(): number;
  syncMountainProgress(progress: number): boolean;
  openLiveWallpaperPicker(): boolean;
  readLastNfcTag(): string | null;
  startBleFocusRoom(roomCode: string): boolean;
  stopBleFocusRoom(): boolean;
  getNearbyFocusPeers(): string;
}

const nativeModule = requireOptionalNativeModule<FocusLockBlockerNative>('FocusLockBlocker');

export const isNativeBlockerAvailable = nativeModule !== null;

export const FocusLockNative = {
  isAvailable(): boolean {
    return nativeModule !== null;
  },

  syncRules(rules: Record<string, unknown>): boolean {
    if (!nativeModule) return false;
    try {
      return nativeModule.syncRules(JSON.stringify(rules));
    } catch {
      return false;
    }
  },

  setQuickBlock(untilMs: number): boolean {
    if (!nativeModule) return false;
    try {
      return nativeModule.setQuickBlock(untilMs);
    } catch {
      return false;
    }
  },

  setDndEnabled(enabled: boolean): boolean {
    if (!nativeModule) return false;
    try {
      return nativeModule.setDndEnabled(enabled);
    } catch {
      return false;
    }
  },

  isDndActive(): boolean {
    if (!nativeModule) return false;
    try {
      return nativeModule.isDndActive();
    } catch {
      return false;
    }
  },

  getForegroundPackage(): string {
    if (!nativeModule) return '';
    try {
      return nativeModule.getForegroundPackage();
    } catch {
      return '';
    }
  },

  isBluetoothAudioConnected(targetName = ''): boolean {
    if (!nativeModule) return false;
    try {
      return nativeModule.isBluetoothAudioConnected(targetName);
    } catch {
      return false;
    }
  },

  getPermissionStatus(): NativePermissionStatus {
    if (!nativeModule) {
      return {
        accessibility: false,
        usageStats: false,
        overlay: false,
        notificationListener: false,
        deviceAdmin: false,
        batteryUnrestricted: false,
        dndAccess: false,
      };
    }
    try {
      return nativeModule.getPermissionStatus();
    } catch {
      return {
        accessibility: false,
        usageStats: false,
        overlay: false,
        notificationListener: false,
        deviceAdmin: false,
        batteryUnrestricted: false,
        dndAccess: false,
      };
    }
  },

  openPermissionSettings(
    type: 'accessibility' | 'usageStats' | 'overlay' | 'notificationListener' | 'battery' | 'dnd' | 'deviceAdmin' | 'appInfo'
  ): boolean {
    if (!nativeModule) return false;
    try {
      return nativeModule.openPermissionSettings(type);
    } catch {
      return false;
    }
  },

  getInstalledApps(): InstalledAppInfo[] {
    if (!nativeModule) return [];
    try {
      return JSON.parse(nativeModule.getInstalledApps()) as InstalledAppInfo[];
    } catch {
      return [];
    }
  },
  launchApp(packageName: string): boolean {
    if (!nativeModule || !packageName) return false;
    try {
      return (nativeModule as { launchApp?: (pkg: string) => boolean }).launchApp?.(packageName) ?? false;
    } catch {
      return false;
    }
  },

  getUsageStatsToday(): UsageStatEntry[] {
    if (!nativeModule) return [];
    try {
      return JSON.parse(nativeModule.getUsageStatsToday()) as UsageStatEntry[];
    } catch {
      return [];
    }
  },

  drainPendingBlockEvents(): NativeBlockEvent[] {
    if (!nativeModule) return [];
    try {
      return JSON.parse(nativeModule.drainPendingBlockEvents()) as NativeBlockEvent[];
    } catch {
      return [];
    }
  },

  drainPendingVaultNotifications(): NativeVaultNotification[] {
    if (!nativeModule) return [];
    try {
      return JSON.parse(nativeModule.drainPendingVaultNotifications()) as NativeVaultNotification[];
    } catch {
      return [];
    }
  },

  showBlockOverlay(title: string, reason: string, remainingSec: number): boolean {
    if (!nativeModule) return false;
    try {
      return nativeModule.showBlockOverlay(title, reason, remainingSec);
    } catch {
      return false;
    }
  },

  hideBlockOverlay(): boolean {
    if (!nativeModule) return false;
    try {
      return nativeModule.hideBlockOverlay();
    } catch {
      return false;
    }
  },

  getCurrentWifiSsid(): string | null {
    if (!nativeModule) return null;
    try {
      return nativeModule.getCurrentWifiSsid();
    } catch {
      return null;
    }
  },

  getNfcStatus(): { supported: boolean; enabled: boolean } {
    if (!nativeModule) return { supported: false, enabled: false };
    try {
      return nativeModule.getNfcStatus();
    } catch {
      return { supported: false, enabled: false };
    }
  },

  playFocusSound(preset: string): boolean {
    if (!nativeModule) return false;
    try {
      return nativeModule.playFocusSound(preset);
    } catch {
      return false;
    }
  },

  playAudioFile(uri: string, loop = true): boolean {
    if (!nativeModule) return false;
    try {
      return nativeModule.playAudioFile(uri, loop);
    } catch {
      return false;
    }
  },

  stopFocusSound(): boolean {
    if (!nativeModule) return false;
    try {
      return nativeModule.stopFocusSound();
    } catch {
      return false;
    }
  },

  setFocusSoundVolume(volume: number): boolean {
    if (!nativeModule) return false;
    try {
      return nativeModule.setFocusSoundVolume(volume);
    } catch {
      return false;
    }
  },

  drainPendingScrollEvents(): number {
    if (!nativeModule) return 0;
    try {
      return nativeModule.drainPendingScrollEvents();
    } catch {
      return 0;
    }
  },

  syncMountainProgress(progress: number): boolean {
    if (!nativeModule) return false;
    try {
      return nativeModule.syncMountainProgress(progress);
    } catch {
      return false;
    }
  },

  openLiveWallpaperPicker(): boolean {
    if (!nativeModule) return false;
    try {
      return nativeModule.openLiveWallpaperPicker();
    } catch {
      return false;
    }
  },

  readLastNfcTag(): string | null {
    if (!nativeModule) return null;
    try {
      return nativeModule.readLastNfcTag();
    } catch {
      return null;
    }
  },

  startBleFocusRoom(roomCode: string): boolean {
    if (!nativeModule) return false;
    try {
      return nativeModule.startBleFocusRoom(roomCode);
    } catch {
      return false;
    }
  },

  stopBleFocusRoom(): boolean {
    if (!nativeModule) return false;
    try {
      return nativeModule.stopBleFocusRoom();
    } catch {
      return false;
    }
  },

  getNearbyFocusPeers(): { code: string; lastSeenMs: number }[] {
    if (!nativeModule) return [];
    try {
      return JSON.parse(nativeModule.getNearbyFocusPeers()) as { code: string; lastSeenMs: number }[];
    } catch {
      return [];
    }
  },
};
