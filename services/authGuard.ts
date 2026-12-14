import { Platform } from 'react-native';
import { verifyPin } from '@/utils/crypto';

export interface BiometricResult {
  ok: boolean;
  reason?: string;
}

const MAX_PIN_ATTEMPTS = 5;
const LOCKOUT_MS = 60_000;
let failedAttempts = 0;
let lockedUntilMs = 0;

/** Returns remaining lockout seconds (>0 means PIN entry is temporarily blocked). */
export function getPinLockoutRemainingSec(): number {
  const rem = lockedUntilMs - Date.now();
  return rem > 0 ? Math.ceil(rem / 1000) : 0;
}

/**
 * Verifies a Partner PIN using constant-time stretched SHA-256 (v3/v2/v1 compatible)
 * with brute-force lockout protection (5 failed attempts -> 60s cooldown).
 */
export async function verifyPinWithGuard(
  pin: string,
  expectedHash: string | null
): Promise<{ ok: boolean; reason?: string; remainingSec?: number }> {
  const rem = getPinLockoutRemainingSec();
  if (rem > 0) {
    return {
      ok: false,
      remainingSec: rem,
      reason: `Too many failed attempts. Try again in ${rem}s.`,
    };
  }
  const ok = await verifyPin(pin, expectedHash);
  if (ok) {
    failedAttempts = 0;
    lockedUntilMs = 0;
    return { ok: true };
  }
  failedAttempts += 1;
  if (failedAttempts >= MAX_PIN_ATTEMPTS) {
    failedAttempts = 0;
    lockedUntilMs = Date.now() + LOCKOUT_MS;
    return {
      ok: false,
      remainingSec: Math.ceil(LOCKOUT_MS / 1000),
      reason: 'Too many wrong PIN attempts. Locked for 60 seconds.',
    };
  }
  const left = MAX_PIN_ATTEMPTS - failedAttempts;
  return {
    ok: false,
    reason: `Wrong PIN. ${left} attempt${left === 1 ? '' : 's'} left before 60s lockout.`,
  };
}

/**
 * Real Android/iOS biometric authentication via expo-local-authentication.
 * Gracefully handles Web, devices without hardware, or unenrolled biometrics.
 */
export async function promptBiometricAuth(promptMessage = 'Authenticate to continue'): Promise<BiometricResult> {
  if (Platform.OS === 'web') {
    return {
      ok: false,
      reason: 'Fingerprint / biometric lock requires an installed Android/iOS device build.',
    };
  }
  try {
    const LocalAuth = await import('expo-local-authentication');
    const hasHardware = await LocalAuth.hasHardwareAsync();
    if (!hasHardware) {
      return { ok: false, reason: 'This device does not have biometric hardware.' };
    }
    const enrolled = await LocalAuth.isEnrolledAsync();
    if (!enrolled) {
      return {
        ok: false,
        reason: 'No fingerprint or face unlock is set up in Android Settings yet.',
      };
    }
    const res = await LocalAuth.authenticateAsync({
      promptMessage,
      fallbackLabel: 'Use Device PIN',
      cancelLabel: 'Cancel',
      disableDeviceFallback: false,
    });
    if (res.success) {
      failedAttempts = 0;
      lockedUntilMs = 0;
      return { ok: true };
    }
    return { ok: false, reason: 'Authentication cancelled or failed.' };
  } catch {
    return { ok: false, reason: 'Biometric prompt could not be opened on this build.' };
  }
}
