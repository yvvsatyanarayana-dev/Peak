import { Platform } from 'react-native';
import { verifyPin } from '@/utils/crypto';
import { getNativeSqliteDb } from '@/services/sqliteClient';
import { enqueueDbWrite } from '@/services/database';

export interface BiometricResult {
  ok: boolean;
  reason?: string;
}

const MAX_PIN_ATTEMPTS = 5;
const LOCKOUT_TIERS_MS = [60_000, 120_000, 300_000];
export type AuthGuardScope = 'pin' | 'vault';

interface GuardState {
  failedAttempts: number;
  lockedUntilMs: number;
  lockoutTier: number;
}

const guardStates: Record<AuthGuardScope, GuardState> = {
  pin: { failedAttempts: 0, lockedUntilMs: 0, lockoutTier: 0 },
  vault: { failedAttempts: 0, lockedUntilMs: 0, lockoutTier: 0 },
};
const guardLoaded: Record<AuthGuardScope, boolean> = { pin: false, vault: false };

const guardLoadPromises: Partial<Record<AuthGuardScope, Promise<void>>> = {};

function storageKeyFor(scope: AuthGuardScope): string {
  return scope === 'vault' ? 'peak_vault_guard_v1' : 'peak_pin_guard_v1';
}

async function loadGuardState(scope: AuthGuardScope): Promise<void> {
  if (guardLoaded[scope]) return;
  if (guardLoadPromises[scope]) return guardLoadPromises[scope];
  guardLoadPromises[scope] = (async () => {
    try {
      const key = storageKeyFor(scope);
      let raw: string | null = null;
      if (Platform.OS === 'web') {
        if (typeof localStorage !== 'undefined') raw = localStorage.getItem(key);
      } else {
        const db = await getNativeSqliteDb();
        if (db) {
          const rows = await db.getAllAsync<{ value: string }>(
            'SELECT value FROM kv_store WHERE key = ? LIMIT 1',
            [key]
          );
          raw = rows[0]?.value ?? null;
        }
      }
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<GuardState>;
        guardStates[scope] = {
          failedAttempts: typeof parsed.failedAttempts === 'number' ? parsed.failedAttempts : 0,
          lockedUntilMs: typeof parsed.lockedUntilMs === 'number' ? parsed.lockedUntilMs : 0,
          lockoutTier: typeof parsed.lockoutTier === 'number' ? parsed.lockoutTier : 0,
        };
      }
    } catch {
      // Fallback to in-memory guard state
    } finally {
      guardLoaded[scope] = true;
      delete guardLoadPromises[scope];
    }
  })();
  return guardLoadPromises[scope];
}

void loadGuardState('pin');
void loadGuardState('vault');

async function saveGuardState(scope: AuthGuardScope): Promise<void> {
  try {
    const key = storageKeyFor(scope);
    const raw = JSON.stringify(guardStates[scope]);
    if (Platform.OS === 'web') {
      if (typeof localStorage !== 'undefined') localStorage.setItem(key, raw);
    } else {
      await enqueueDbWrite(async () => {
        const db = await getNativeSqliteDb();
        if (db) {
          await db.runAsync(
            'INSERT OR REPLACE INTO kv_store (key, value, updated_at) VALUES (?, ?, ?)',
            [key, raw, Date.now()]
          );
        }
      });
    }
  } catch {
    // Ignore storage write errors
  }
}

/** Returns remaining lockout seconds (>0 means PIN/Vault entry is temporarily blocked). */
export function getPinLockoutRemainingSec(scope: AuthGuardScope = 'pin'): number {
  const rem = guardStates[scope].lockedUntilMs - Date.now();
  return rem > 0 ? Math.ceil(rem / 1000) : 0;
}

/**
 * Verifies a PIN or Vault passphrase using constant-time stretched SHA-256 (v3/v2/v1 compatible)
 * with persistent brute-force lockout protection (5 failed attempts -> escalating 60s/120s/300s cooldown).
 */
export async function verifyPinWithGuard(
  pin: string,
  expectedHash: string | null,
  scope: AuthGuardScope = 'pin'
): Promise<{ ok: boolean; reason?: string; remainingSec?: number }> {
  await loadGuardState(scope);
  const rem = getPinLockoutRemainingSec(scope);
  if (rem > 0) {
    return {
      ok: false,
      remainingSec: rem,
      reason: `Too many failed attempts. Try again in ${rem}s.`,
    };
  }
  const ok = await verifyPin(pin, expectedHash);
  if (ok) {
    guardStates[scope] = { failedAttempts: 0, lockedUntilMs: 0, lockoutTier: 0 };
    await saveGuardState(scope);
    return { ok: true };
  }
  guardStates[scope].failedAttempts += 1;
  if (guardStates[scope].failedAttempts >= MAX_PIN_ATTEMPTS) {
    const tierIdx = Math.min(guardStates[scope].lockoutTier, LOCKOUT_TIERS_MS.length - 1);
    const cooldownMs = LOCKOUT_TIERS_MS[tierIdx];
    guardStates[scope] = {
      failedAttempts: 0,
      lockedUntilMs: Date.now() + cooldownMs,
      lockoutTier: Math.min(guardStates[scope].lockoutTier + 1, LOCKOUT_TIERS_MS.length - 1),
    };
    await saveGuardState(scope);
    const sec = Math.ceil(cooldownMs / 1000);
    return {
      ok: false,
      remainingSec: sec,
      reason: `Too many wrong attempts. Locked for ${sec} seconds.`,
    };
  }
  await saveGuardState(scope);
  const left = MAX_PIN_ATTEMPTS - guardStates[scope].failedAttempts;
  return {
    ok: false,
    reason: `Wrong passphrase/PIN. ${left} attempt${left === 1 ? '' : 's'} left before lockout.`,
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
      guardStates.pin = { failedAttempts: 0, lockedUntilMs: 0, lockoutTier: 0 };
      await saveGuardState('pin');
      return { ok: true };
    }
    return { ok: false, reason: 'Authentication cancelled or failed.' };
  } catch {
    return { ok: false, reason: 'Biometric prompt could not be opened on this build.' };
  }
}
