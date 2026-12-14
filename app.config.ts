import { ExpoConfig, ConfigContext } from 'expo/config';

/**
 * Dynamic Expo config matching focus_app_plan.md Section 7:
 * Strips android.permission.INTERNET only in strict offline release builds
 * so development / Expo Go live reload continues to work normally.
 */
export default ({ config }: ConfigContext): ExpoConfig => {
  const isStrictOfflineRelease =
    process.env.EAS_BUILD_PROFILE === 'production' ||
    process.env.FOCUSLOCK_OFFLINE_RELEASE === '1';

  const existingBlocked = config.android?.blockedPermissions ?? [];
  const blockedPermissions = isStrictOfflineRelease
    ? Array.from(new Set([...existingBlocked, 'android.permission.INTERNET']))
    : existingBlocked;

  return {
    ...config,
    name: config.name ?? 'Peak',
    slug: config.slug ?? 'focuslock',
    android: {
      ...config.android,
      blockedPermissions,
    },
  };
};
