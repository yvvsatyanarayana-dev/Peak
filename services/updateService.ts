import { Platform } from 'react-native';
import Constants from 'expo-constants';
import * as Application from 'expo-application';

export interface OtaCheckResult {
  status: 'ready' | 'up_to_date' | 'unavailable' | 'error';
  message: string;
}

export interface GithubReleaseCheckResult {
  status: 'update_available' | 'up_to_date' | 'error';
  currentVersion: string;
  latestVersion?: string;
  releaseUrl?: string;
  apkUrl?: string | null;
  message: string;
}

const GITHUB_REPO = 'yvvsatyanarayana-dev/Peak';

function parseSemver(v: string): number[] {
  return v
    .replace(/^v/i, '')
    .split(/[^0-9]+/)
    .filter(Boolean)
    .map((n) => parseInt(n, 10) || 0);
}

function isNewerVersion(latest: string, current: string): boolean {
  const a = parseSemver(latest);
  const b = parseSemver(current);
  const len = Math.max(a.length, b.length);
  for (let i = 0; i < len; i++) {
    const x = a[i] ?? 0;
    const y = b[i] ?? 0;
    if (x > y) return true;
    if (x < y) return false;
  }
  return false;
}

export function getAppVersionLabel(): string {
  if (Platform.OS !== 'web' && Application.nativeApplicationVersion) {
    return Application.nativeApplicationVersion;
  }
  return Constants.expoConfig?.version ?? '1.0.0';
}

/**
 * Checks and downloads a JS/UI/asset Over-The-Air update via expo-updates
 * WITHOUT downloading a new APK. Safe no-op in Web and dev/Expo Go.
 */
export async function checkAndFetchOtaUpdate(): Promise<OtaCheckResult> {
  if (Platform.OS === 'web' || __DEV__) {
    return {
      status: 'unavailable',
      message: 'Live OTA updates run automatically inside the installed Android release APK.',
    };
  }
  try {
    const Updates = await import('expo-updates');
    if (!Updates.isEnabled) {
      return {
        status: 'unavailable',
        message: 'OTA updates are disabled in this build.',
      };
    }
    const check = await Updates.checkForUpdateAsync();
    if (!check.isAvailable) {
      return {
        status: 'up_to_date',
        message: `You are on the latest update (v${getAppVersionLabel()}).`,
      };
    }
    const fetched = await Updates.fetchUpdateAsync();
    if (fetched.isNew) {
      return {
        status: 'ready',
        message: 'New update downloaded! Restart Peak now to apply — no new APK needed.',
      };
    }
    return {
      status: 'up_to_date',
      message: 'No new update package available.',
    };
  } catch (err) {
    const raw = err instanceof Error ? err.message : String(err ?? '');
    const lower = raw.toLowerCase();
    // Expo returns 404 / "no update available" when no EAS Update has been published for this channel/runtimeVersion yet
    if (
      lower.includes('404') ||
      lower.includes('no update') ||
      lower.includes('not found') ||
      lower.includes('failed to download manifest')
    ) {
      return {
        status: 'up_to_date',
        message: `You are up to date (v${getAppVersionLabel()}). No live update published on the production channel yet.`,
      };
    }
    return {
      status: 'error',
      message: raw
        ? `Update check failed: ${raw.slice(0, 120)}`
        : 'Could not reach the update server. Check your internet connection.',
    };
  }
}

export async function applyDownloadedOtaUpdate(): Promise<boolean> {
  if (Platform.OS === 'web' || __DEV__) return false;
  try {
    const Updates = await import('expo-updates');
    await Updates.reloadAsync();
    return true;
  } catch {
    return false;
  }
}

/**
 * Checks GitHub Releases ONLY when the user manually taps "Check for APK Release"
 * (keeps Peak 100% offline/private by default).
 */
export async function checkLatestGithubRelease(): Promise<GithubReleaseCheckResult> {
  const currentVersion = getAppVersionLabel();
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(`https://api.github.com/repos/${GITHUB_REPO}/releases/latest`, {
      headers: { Accept: 'application/vnd.github+json' },
      signal: controller.signal,
    });
    if (!res.ok) {
      if (res.status === 404) {
        return {
          status: 'up_to_date',
          currentVersion,
          message: `No published GitHub APK releases yet (running v${currentVersion}).`,
        };
      }
      if (res.status === 403) {
        return {
          status: 'error',
          currentVersion,
          message: 'GitHub rate limit reached. Please try again in a few minutes.',
        };
      }
      throw new Error(`HTTP ${res.status}`);
    }
    const data = (await res.json()) as {
      tag_name?: string;
      html_url?: string;
      assets?: { name?: string; browser_download_url?: string }[];
    };
    const latestVersion = data.tag_name ?? currentVersion;
    const apkAsset = data.assets?.find((a) => a.name?.toLowerCase().endsWith('.apk'));
    if (isNewerVersion(latestVersion, currentVersion)) {
      return {
        status: 'update_available',
        currentVersion,
        latestVersion,
        releaseUrl: data.html_url ?? `https://github.com/${GITHUB_REPO}/releases/latest`,
        apkUrl: apkAsset?.browser_download_url ?? null,
        message: `New native APK ${latestVersion} available (you have v${currentVersion}).`,
      };
    }
    return {
      status: 'up_to_date',
      currentVersion,
      latestVersion,
      releaseUrl: data.html_url,
      apkUrl: apkAsset?.browser_download_url ?? null,
      message: `Up to date (v${currentVersion}).`,
    };
  } catch (err) {
    const timedOut = err instanceof Error && err.name === 'AbortError';
    return {
      status: 'error',
      currentVersion,
      message: timedOut
        ? 'Update check timed out. Check your internet connection and try again.'
        : 'Could not check GitHub Releases. Connect to the internet and try again.',
    };
  } finally {
    clearTimeout(timeoutId);
  }
}
