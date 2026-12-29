import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import {
  BellOff,
  CheckCircle2,
  Film,
  Globe,
  Lock,
  Plus,
  Search,
  Shield,
  ShieldCheck,
  SlidersHorizontal,
  Smartphone,
  Trash2,
  X,
} from 'lucide-react-native';
import { useFocusStats, useNowMinBucket, useNowMs, usePeak } from '@/context/PeakContext';
import type { FocusDatabaseSnapshot } from '@/services/database';
import { BentoCell, BentoHousing, Card } from '@/components/ui/Card';
import { BentoStepperCell } from '@/components/ui/BentoStepper';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { CollapsibleSection } from '@/components/ui/ToggleRow';
import { BentoPageHero } from '@/components/ui/BentoPageHero';
import { BentoSegmentedTabs } from '@/components/ui/BentoSegmentedTabs';
import { SwipeSheet } from '@/components/ui/SwipeSheet';
import { MotionView } from '@/components/ui/MotionView';
import { GlassAmbientBackdrop, IndexLabel, SegmentedMeter } from '@/components/ui/HudPrimitives';
import { NightCurfewCard } from '@/components/ui/NightCurfewCard';
import { ProgressRing } from '@/components/ui/ProgressRing';
import { ANDROID_APP_CATALOG } from '@/constants/catalog';
import { PeakNative, InstalledAppInfo } from '@/modules/peak-blocker/src';
import { promptBiometricAuth, verifyPinWithGuard } from '@/services/authGuard';
import { APP_CATEGORIES, AppCategoryId, detectAppCategory } from '@/constants/appCategories';
import { getDensityTokens, Radius, Spacing } from '@/constants/theme';
import { format12h, formatClockTime, formatRemainingMs, hasMorningGateCleared, isTimeWithinWindow, isValidDomainOrKeyword, todayKey } from '@/utils/time';
import { evaluateUrlAgainstRules, isValidRegexPattern } from '@/utils/urlMatcher';

type BlockTab = 'apps' | 'web' | 'vault';

type AppKind = 'browser' | 'youtube' | 'social' | 'standard';

function getAppCapabilities(identifier: string): {
  kind: AppKind;
  hasReels: boolean;
  reelsLabel: string;
  hasExplore: boolean;
  hasSwipeCap: boolean;
  isBrowser: boolean;
} {
  const pkg = identifier.toLowerCase();
  if (
    pkg.includes('chrome') ||
    pkg.includes('firefox') ||
    pkg.includes('brave') ||
    pkg.includes('emmx') ||
    pkg.includes('opera') ||
    pkg.includes('sbrowser') ||
    pkg.includes('duckduckgo')
  ) {
    return {
      kind: 'browser',
      hasReels: false,
      reelsLabel: '',
      hasExplore: false,
      hasSwipeCap: false,
      isBrowser: true,
    };
  }
  if (pkg.includes('youtube')) {
    return {
      kind: 'youtube',
      hasReels: true,
      reelsLabel: 'SHORTS',
      hasExplore: false,
      hasSwipeCap: true,
      isBrowser: false,
    };
  }
  if (
    pkg.includes('instagram') ||
    pkg.includes('musically') ||
    pkg.includes('tiktok') ||
    pkg.includes('facebook') ||
    pkg.includes('snapchat') ||
    pkg.includes('threads') ||
    pkg.includes('twitter') ||
    pkg.includes('reddit') ||
    pkg.includes('pinterest')
  ) {
    return {
      kind: 'social',
      hasReels: true,
      reelsLabel: 'REELS / SHORTS',
      hasExplore: true,
      hasSwipeCap: true,
      isBrowser: false,
    };
  }
  return {
    kind: 'standard',
    hasReels: false,
    reelsLabel: '',
    hasExplore: false,
    hasSwipeCap: false,
    isBrowser: false,
  };
}

function getActiveBlockReason(params: {
  isLocked: boolean;
  settings: FocusDatabaseSnapshot['settings'];
  nowMs: number;
  nowMinBucket: number;
  isFocusPhaseRunning: boolean;
  activeTtTitle: string | null;
  activeScheduleId: string | null;
  sessions: FocusDatabaseSnapshot['sessions'];
  timetableBlocks: FocusDatabaseSnapshot['timetableBlocks'];
}): string | null {
  const {
    isLocked,
    settings,
    nowMs,
    nowMinBucket,
    isFocusPhaseRunning,
    activeTtTitle,
    activeScheduleId,
    sessions,
    timetableBlocks,
  } = params;
  if (isLocked) return 'Lockdown is active';
  if (settings.quickBlockActive && !!settings.quickBlockUntil && settings.quickBlockUntil > nowMs) {
    return 'Quick Block is active';
  }
  if (isFocusPhaseRunning) return 'Focus session is running';
  if (activeTtTitle) return `Timetable block "${activeTtTitle}" is active`;
  if (activeScheduleId) return 'A scheduled block is active';
  const minuteDt = new Date(nowMinBucket * 60_000);
  if (
    settings.nightCurfewEnabled &&
    isTimeWithinWindow(settings.nightCurfewStart ?? '23:00', settings.nightCurfewEnd ?? '07:00', minuteDt)
  ) {
    return 'Strict Bedtime Lock is active';
  }
  const clearedToday = hasMorningGateCleared(sessions, timetableBlocks, minuteDt);
  if (settings.morningDopamineGateEnabled && !clearedToday) {
    return 'Morning Focus Gate is active';
  }
  if (settings.earnedOnlyAccessEnabled) {
    return 'Earned-Only Mode is active';
  }
  if (
    settings.windDownEnabled &&
    isTimeWithinWindow(settings.windDownStart ?? '22:00', '06:00', minuteDt)
  ) {
    return 'Bedtime Wind-Down is active';
  }
  return null;
}

const TempUnlockBadge = React.memo(function TempUnlockBadge({
  untilMs,
}: {
  untilMs: number | null | undefined;
}) {
  const nowMs = useNowMs();
  if (!untilMs || untilMs <= nowMs) return null;
  return <Badge label={formatRemainingMs(untilMs, nowMs)} tone="amber" />;
});

export default function BlockScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ tab?: string }>();
  const nowMinBucket = useNowMinBucket();
  const nowMs = nowMinBucket * 60_000;
  const {
    theme,
    db,
    isFocusPhaseRunning,
    env,
    updateSettings,
    addBlockedItem,
    updateBlockedItem,
    removeBlockedItem,
    queueDelayedChange,
    releaseVaultNotifications,
    clearVaultNotifications,
    hapticTap,
  } = usePeak();
  const stats = useFocusStats();

  const [tab, setTab] = useState<BlockTab>(
    params.tab === 'vault' || params.tab === 'web' ? params.tab : 'apps'
  );
  const [prevParamTab, setPrevParamTab] = useState(params.tab);
  if (params.tab !== prevParamTab) {
    setPrevParamTab(params.tab);
    if (params.tab === 'vault' || params.tab === 'web' || params.tab === 'apps') {
      setTab(params.tab);
    }
  }
  const [searchQuery, setSearchQuery] = useState('');
  const [appFilter, setAppFilter] = useState<'all' | 'active' | 'limited' | 'full'>('all');
  const [addModalOpen, setAddModalOpen] = useState(false);
  const addScrollTopRef = React.useRef(true);
  const [appName, setAppName] = useState('');
  const [appPackage, setAppPackage] = useState('');
  const [dailyLimit, setDailyLimit] = useState('30');
  const [launchLimit, setLaunchLimit] = useState('0');
  const [sessionCap, setSessionCap] = useState('0');
  const [installedApps, setInstalledApps] = useState<InstalledAppInfo[]>([]);
  const [editingItemId, setEditingItemId] = useState<string | null>(null);

  const needsLockGate =
    db.settings.biometricLockEnabled || (db.settings.parentModeEnabled && !!db.settings.pinHash);
  const [blockUnlocked, setBlockUnlocked] = useState(() => !needsLockGate);
  const [showBlockFallbackGate, setShowBlockFallbackGate] = useState(
    () => !db.settings.biometricLockEnabled
  );
  const [blockGatePin, setBlockGatePin] = useState('');
  const autoPromptedRef = useRef(false);
  const prevNeedsLockGateRef = useRef(needsLockGate);

  useFocusEffect(
    useCallback(() => {
      if (!needsLockGate) {
        setBlockUnlocked(true);
        autoPromptedRef.current = false;
      } else if (!prevNeedsLockGateRef.current && needsLockGate) {
        setBlockUnlocked(false);
        autoPromptedRef.current = false;
      }
      prevNeedsLockGateRef.current = needsLockGate;
      return () => {
        if (needsLockGate) {
          setBlockUnlocked(false);
          autoPromptedRef.current = false;
        }
      };
    }, [needsLockGate])
  );

  useEffect(() => {
    if (!needsLockGate || blockUnlocked || !db.settings.biometricLockEnabled || autoPromptedRef.current) return;
    autoPromptedRef.current = true;
    const t = setTimeout(() => {
      promptBiometricAuth('Unlock Peak Blocklist')
        .then((res) => {
          if (res.ok) {
            hapticTap('success');
            setBlockUnlocked(true);
          } else {
            setShowBlockFallbackGate(true);
          }
        })
        .catch(() => setShowBlockFallbackGate(true));
    }, 180);
    return () => clearTimeout(t);
  }, [needsLockGate, blockUnlocked, db.settings.biometricLockEnabled, hapticTap]);

  const handleUnlockBlockBiometric = useCallback(async () => {
    const res = await promptBiometricAuth('Unlock Peak Blocklist');
    if (res.ok) {
      hapticTap('success');
      setBlockUnlocked(true);
    } else if (res.reason) {
      Alert.alert('Authentication Failed', res.reason);
    }
  }, [hapticTap]);

  const handleUnlockBlockPin = useCallback(async () => {
    if (!db.settings.pinHash) return;
    const res = await verifyPinWithGuard(blockGatePin.trim(), db.settings.pinHash);
    if (res.ok) {
      hapticTap('success');
      setBlockGatePin('');
      setBlockUnlocked(true);
    } else {
      hapticTap('error');
      Alert.alert('Access Denied', res.reason ?? 'Enter the correct Partner PIN to open Blocklist.');
    }
  }, [db.settings.pinHash, blockGatePin, hapticTap]);
  const [editDailyLimit, setEditDailyLimit] = useState('0');
  const [editLaunchLimit, setEditLaunchLimit] = useState('0');
  const [editSessionCap, setEditSessionCap] = useState('0');
  const [editSwipeBudget, setEditSwipeBudget] = useState('0');
  const [editRedirectPkg, setEditRedirectPkg] = useState('');
  const [editRedirectName, setEditRedirectName] = useState('');
  const [webInput, setWebInput] = useState('');
  const [webType, setWebType] = useState<'website' | 'keyword' | 'url_path' | 'regex'>('website');
  const [liveTestUrl, setLiveTestUrl] = useState('');

  const q = searchQuery.trim().toLowerCase();
  const allAppsOnly = useMemo(
    () => db.blockedItems.filter((i) => i.type === 'app'),
    [db.blockedItems]
  );
  const appFilterCounts = useMemo(() => {
    let active = 0;
    let limited = 0;
    let full = 0;
    for (const i of allAppsOnly) {
      if (i.isEnabled && !i.isWhitelisted) active++;
      if (i.dailyLimitMin > 0) limited++;
      else full++;
    }
    return { all: allAppsOnly.length, active, limited, full };
  }, [allAppsOnly]);

  const appItems = useMemo(
    () =>
      allAppsOnly.filter((i) => {
        if (q && !i.name.toLowerCase().includes(q) && !i.identifier.toLowerCase().includes(q)) {
          return false;
        }
        if (appFilter === 'active') return i.isEnabled && !i.isWhitelisted;
        if (appFilter === 'limited') return i.dailyLimitMin > 0;
        if (appFilter === 'full') return i.dailyLimitMin === 0;
        return true;
      }),
    [allAppsOnly, q, appFilter]
  );

  const handleBulkToggleApps = (enable: boolean) => {
    if (!enable && activeBlockReason) {
      Alert.alert('Rule Protected', `${activeBlockReason}. You cannot pause app rules right now.`);
      return;
    }
    if (!enable && db.settings.delayedChangesEnabled) {
      Alert.alert('24h Delay Active', 'Bulk-pausing is disabled while 24h Rule Delay is on. Pause individual apps to queue a 24h delay.');
      return;
    }
    for (const item of allAppsOnly) {
      if (item.isWhitelisted) continue;
      if (!enable && isItemQuotaLocked(item)) continue;
      if (item.isEnabled !== enable) {
        updateBlockedItem(item.id, { isEnabled: enable });
      }
    }
    hapticTap('medium');
  };
  const webItems = useMemo(
    () =>
      db.blockedItems.filter(
        (i) =>
          (i.type === 'website' ||
            i.type === 'keyword' ||
            i.type === 'url_path' ||
            i.type === 'regex') &&
          (!q || i.name.toLowerCase().includes(q) || i.identifier.toLowerCase().includes(q))
      ),
    [db.blockedItems, q]
  );
  const liveTestResult = useMemo(
    () => evaluateUrlAgainstRules(liveTestUrl, db.blockedItems),
    [liveTestUrl, db.blockedItems]
  );
  const pendingVault = useMemo(
    () => db.vaultNotifications.filter((v) => !v.released),
    [db.vaultNotifications]
  );
  const releasedVault = useMemo(
    () => db.vaultNotifications.filter((v) => v.released),
    [db.vaultNotifications]
  );

  // Single-pass summary counts for hero (avoids 5 separate .filter() scans per render)
  const blockCounts = useMemo(() => {
    let activeGuard = 0;
    let enabledTotal = 0;
    let enabledApps = 0;
    let enabledWeb = 0;
    let whitelisted = 0;
    for (const item of db.blockedItems) {
      if (item.isWhitelisted) whitelisted += 1;
      if (item.isEnabled) {
        enabledTotal += 1;
        if (!item.isWhitelisted) activeGuard += 1;
        if (item.type === 'app') enabledApps += 1;
        else enabledWeb += 1;
      }
    }
    return { activeGuard, enabledTotal, enabledApps, enabledWeb, whitelisted };
  }, [db.blockedItems]);

  const sharedBudgetMin = db.settings.sharedDailyBudgetMin ?? 0;
  const sharedUsedSec = useMemo(
    () =>
      db.blockedItems.reduce(
        (acc, it) =>
          it.type === 'app' && it.isEnabled && !it.isWhitelisted
            ? acc + (it.usedTodaySec || 0)
            : acc,
        0
      ),
    [db.blockedItems]
  );
  const sharedUsedMin = Math.floor(sharedUsedSec / 60);

  const isLocked =
    db.settings.lockdownActive && !!db.settings.lockdownUntil && db.settings.lockdownUntil > nowMs;

  const activeTtTitle = useMemo(() => {
    const dt = new Date(nowMinBucket * 60_000);
    const curDay = dt.getDay();
    const activeTt = db.timetableBlocks.find(
      (b) => b.autoBlock && b.day === curDay && isTimeWithinWindow(b.startTime, b.endTime, dt)
    );
    return activeTt?.title ?? null;
  }, [db.timetableBlocks, nowMinBucket]);

  const webIdentifierSet = useMemo(
    () => new Set(webItems.map((w) => w.identifier.toLowerCase())),
    [webItems]
  );

  const activeBlockReason = getActiveBlockReason({
    isLocked,
    settings: db.settings,
    nowMs,
    nowMinBucket,
    isFocusPhaseRunning,
    activeTtTitle,
    activeScheduleId: env.activeScheduleId,
    sessions: db.sessions,
    timetableBlocks: db.timetableBlocks,
  });

  const isItemQuotaLocked = (item: (typeof db.blockedItems)[number]) => {
    if (!item.isEnabled || item.isWhitelisted) return false;
    if (item.dailyLimitMin > 0 && item.usedTodaySec >= item.dailyLimitMin * 60) return true;
    if (item.launchLimit > 0 && item.launchesToday >= item.launchLimit) return true;
    if (sharedBudgetMin > 0 && sharedUsedSec >= sharedBudgetMin * 60) return true;
    if (
      db.settings.newAppAutoBlock &&
      !!item.installedAt &&
      nowMs - item.installedAt < 24 * 60 * 60 * 1000
    ) {
      return true;
    }
    return false;
  };

  const handleDeleteItem = (id: string, name: string) => {
    const target = db.blockedItems.find((it) => it.id === id);
    if (activeBlockReason && (!target || target.isEnabled)) {
      Alert.alert(
        'Rule Protected',
        `${activeBlockReason}. "${name}" cannot be deleted until the block ends.`
      );
      return;
    }
    if (target && isItemQuotaLocked(target)) {
      Alert.alert(
        'Limit Reached',
        `"${name}" has already hit its daily limit or cooldown today and cannot be deleted until reset.`
      );
      return;
    }
    if (db.settings.delayedChangesEnabled) {
      queueDelayedChange({
        description: `Remove "${name}" from block list`,
        actionType: 'delete_item',
        payloadJson: JSON.stringify({ itemId: id }),
        delayHours: 24,
      });
      Alert.alert('24h Delay Queued', `Removing "${name}" will take effect after 24 hours.`);
      return;
    }
    Alert.alert('Remove Rule?', `Remove "${name}" from your block list?`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: () => removeBlockedItem(id) },
    ]);
  };

  const handleToggleItem = (id: string, name: string, currentlyEnabled: boolean) => {
    const target = db.blockedItems.find((it) => it.id === id);
    if (currentlyEnabled && activeBlockReason) {
      Alert.alert(
        'Rule Protected',
        `${activeBlockReason}. You cannot disable "${name}" until it ends.`
      );
      return;
    }
    if (currentlyEnabled && target && isItemQuotaLocked(target)) {
      Alert.alert(
        'Limit Reached',
        `"${name}" has already hit its daily limit or cooldown today and stays locked until reset.`
      );
      return;
    }
    if (db.settings.delayedChangesEnabled && currentlyEnabled) {
      queueDelayedChange({
        description: `Disable block rule for "${name}"`,
        actionType: 'disable_item',
        payloadJson: JSON.stringify({ itemId: id }),
        delayHours: 24,
      });
      Alert.alert('24h Delay Queued', `Disabling "${name}" will apply in 24 hours.`);
      return;
    }
    updateBlockedItem(id, { isEnabled: !currentlyEnabled });
  };

  const handleScanDeviceApps = () => {
    const list = PeakNative.getInstalledApps();
    if (list.length === 0) {
      Alert.alert(
        'Native Android Required',
        'App scanning requires Android app access permissions on a physical device.'
      );
      return;
    }
    setInstalledApps(list);
  };

  const handleSaveNewApp = () => {
    if (!appName.trim() || !appPackage.trim()) return;
    addBlockedItem({
      type: 'app',
      name: appName.trim(),
      identifier: appPackage.trim(),
      dailyLimitMin: parseInt(dailyLimit, 10) || 0,
      launchLimit: parseInt(launchLimit, 10) || 0,
      sessionCapMin: parseInt(sessionCap, 10) || 0,
      blockReels: false,
      blockExplore: false,
    });
    setAppName('');
    setAppPackage('');
    setAddModalOpen(false);
  };

  const openEditLimits = (item: (typeof db.blockedItems)[number]) => {
    setEditingItemId(item.id);
    setEditDailyLimit(String(item.dailyLimitMin));
    setEditLaunchLimit(String(item.launchLimit));
    setEditSessionCap(String(item.sessionCapMin));
    setEditSwipeBudget(String(item.swipeBudget || 0));
    setEditRedirectPkg(item.redirectPackage ?? '');
    setEditRedirectName(item.redirectName ?? '');
  };

  const autoCategorySet = useMemo(
    () => new Set(db.settings.autoBlockCategories ?? []),
    [db.settings.autoBlockCategories]
  );
  const hasAnyApp = useMemo(
    () => db.blockedItems.some((i) => i.type === 'app'),
    [db.blockedItems]
  );

  const handleToggleAutoCategory = (cat: AppCategoryId) => {
    const cur = db.settings.autoBlockCategories ?? [];
    const exists = cur.includes(cat);
    const next = exists ? cur.filter((c) => c !== cat) : [...cur, cat];
    if (activeBlockReason && exists) {
      Alert.alert('Rule Protected', `${activeBlockReason}. You cannot disable ${cat} category blocking until it ends.`);
      return;
    }
    if (exists && db.settings.delayedChangesEnabled) {
      Alert.alert('24h Delay Active', `Disable 24h Rule Delay before turning off ${cat} category auto-blocking.`);
      return;
    }
    updateSettings({ autoBlockCategories: next });
    if (!exists) {
      // Immediately enable blocking on existing matching apps
      let matched = 0;
      for (const item of db.blockedItems) {
        if (item.type !== 'app' || item.isWhitelisted) continue;
        const detected = detectAppCategory(item.identifier, item.name);
        if (detected === cat && !item.isEnabled) {
          updateBlockedItem(item.id, { isEnabled: true, category: cat });
          matched++;
        }
      }
      if (matched > 0) {
        Alert.alert(`${cat} Auto-Block ON`, `Enabled blocking on ${matched} matching app${matched === 1 ? '' : 's'}. New ${cat.toLowerCase()} installs will auto-block.`);
      }
    }
    hapticTap('medium');
  };

  const handleSaveEditedLimits = () => {
    if (!editingItemId) return;
    const current = db.blockedItems.find((i) => i.id === editingItemId);
    const nextDaily = Math.max(0, parseInt(editDailyLimit, 10) || 0);
    const nextLaunch = Math.max(0, parseInt(editLaunchLimit, 10) || 0);
    const nextCap = Math.max(0, parseInt(editSessionCap, 10) || 0);
    const nextSwipe = Math.max(0, parseInt(editSwipeBudget, 10) || 0);
    const launchLoosened =
      !!current &&
      ((current.launchLimit > 0 && nextLaunch === 0) || nextLaunch > current.launchLimit);
    const capLoosened =
      !!current &&
      ((current.sessionCapMin > 0 && nextCap === 0) || nextCap > current.sessionCapMin);
    const swipeLoosened =
      !!current &&
      (nextSwipe > (current.swipeBudget || 0) || ((current.swipeBudget || 0) > 0 && nextSwipe === 0));
    if (
      current &&
      current.isEnabled &&
      (activeBlockReason || isItemQuotaLocked(current)) &&
      ((nextDaily > current.dailyLimitMin && (current.dailyLimitMin === 0 || nextDaily > 0)) ||
        launchLoosened ||
        capLoosened ||
        swipeLoosened)
    ) {
      Alert.alert(
        'Rule Protected',
        activeBlockReason
          ? `${activeBlockReason}. Limits cannot be loosened right now.`
          : 'This app already hit its daily limit today. Limits cannot be raised until reset.'
      );
      return;
    }
    if (
      current &&
      current.isEnabled &&
      db.settings.delayedChangesEnabled &&
      ((nextDaily > current.dailyLimitMin && (current.dailyLimitMin === 0 || nextDaily > 0)) ||
        launchLoosened ||
        capLoosened ||
        swipeLoosened)
    ) {
      queueDelayedChange({
        description: `Raise daily limit for "${current.name}" to ${nextDaily === 0 ? 'Full Block' : `${nextDaily}m`}`,
        actionType: 'update_limit',
        payloadJson: JSON.stringify({ itemId: editingItemId, dailyLimitMin: nextDaily }),
        delayHours: 24,
      });
      Alert.alert('24h Delay Queued', `Loosening limits for "${current.name}" will take effect after 24 hours.`);
      setEditingItemId(null);
      return;
    }
    updateBlockedItem(editingItemId, {
      dailyLimitMin: nextDaily,
      launchLimit: nextLaunch,
      sessionCapMin: nextCap,
      swipeBudget: nextSwipe,
      redirectPackage: editRedirectPkg || undefined,
      redirectName: editRedirectName || undefined,
    });
    hapticTap('success');
    setEditingItemId(null);
  };

  const handleAddWebOrKeyword = () => {
    const clean = webInput.trim();
    if (!clean) return;
    if (webType === 'regex') {
      const check = isValidRegexPattern(clean);
      if (!check.ok) {
        Alert.alert('Invalid Regex', check.error || 'Enter a valid regular expression.');
        return;
      }
    } else if (webType === 'url_path') {
      if (!clean.includes('/')) {
        Alert.alert('Add a Path', 'Include a slash for URL path rules (e.g. youtube.com/shorts).');
        return;
      }
    } else if (!isValidDomainOrKeyword(clean)) {
      Alert.alert('Invalid Entry', 'Enter a valid domain (e.g. youtube.com) or keyword (min 2 chars).');
      return;
    }
    if (webItems.some((w) => w.type === webType && w.identifier.toLowerCase() === clean.toLowerCase())) {
      Alert.alert('Already Added', `"${clean}" is already in your block list.`);
      return;
    }
    const categoryLabel =
      webType === 'url_path'
        ? 'URL Path'
        : webType === 'regex'
          ? 'Regex'
          : webType === 'keyword'
            ? 'Keyword'
            : 'Website';
    addBlockedItem({
      type: webType,
      name: clean,
      identifier: clean,
      category: categoryLabel,
    });
    setWebInput('');
    hapticTap('success');
  };

  if (needsLockGate && !blockUnlocked) {
    if (!showBlockFallbackGate) {
      return <SafeAreaView style={[styles.safe, { backgroundColor: theme.bg }]} />;
    }
    return (
      <SafeAreaView style={[styles.safe, { backgroundColor: theme.bg, justifyContent: 'center', padding: 20 }]}>
        <Card style={{ gap: 12, padding: 20 }}>
          <IndexLabel index="LOCK" label="BLOCKLIST PROTECTED" />
          <Text style={{ color: theme.text, fontSize: 22, fontWeight: '900' }}>
            Verify to Continue
          </Text>
          <Text style={{ color: theme.textSecondary, fontSize: 13 }}>
            {db.settings.biometricLockEnabled
              ? 'Biometric lock is enabled for Blocklist.'
              : 'Parent Mode requires your Partner PIN.'}
          </Text>
          {db.settings.biometricLockEnabled && (
            <Button
              title="Unlock with Fingerprint"
              fullWidth
              onPress={handleUnlockBlockBiometric}
            />
          )}
          {db.settings.pinHash && (
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 4 }}>
              <TextInput
                value={blockGatePin}
                onChangeText={setBlockGatePin}
                placeholder="Enter Partner PIN"
                placeholderTextColor={theme.textMuted}
                secureTextEntry
                keyboardType="number-pad"
                style={{
                  flex: 1,
                  height: 44,
                  borderRadius: 12,
                  borderWidth: 1,
                  paddingHorizontal: 12,
                  backgroundColor: theme.surfaceAlt,
                  color: theme.text,
                  borderColor: theme.border,
                }}
              />
              <Button title="Unlock" compact onPress={handleUnlockBlockPin} />
            </View>
          )}
        </Card>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.bg }]} edges={['top']}>
      <GlassAmbientBackdrop />
      <ScrollView
        contentContainerStyle={[styles.scroll, { gap: getDensityTokens(db.settings.cardDensity).listGap }]}
        showsVerticalScrollIndicator={false}
        removeClippedSubviews={Platform.OS === 'android'}
      >
        <View style={styles.header}>
          <View>
            <Text style={[styles.title, { color: theme.text }]}>BLOCKLIST</Text>
            <Text style={[styles.subtitle, { color: theme.textMuted }]}>
              {appItems.length} APPS · {webItems.length} WEB · {stats.pendingVaultCount} HELD
            </Text>
          </View>
          {tab === 'apps' && (
            <Pressable
              onPress={() => {
                hapticTap('light');
                setAddModalOpen(true);
              }}
              style={[styles.addBtn, { backgroundColor: theme.primary }]}
            >
              <Plus size={18} color={theme.primaryText} />
            </Pressable>
          )}
        </View>

        {/* Spring-Animated Bento Segmented Tabs */}
        <BentoSegmentedTabs
          items={[
            { id: 'apps', label: `APPS · ${appItems.length}` },
            { id: 'web', label: `WEB · ${webItems.length}` },
            { id: 'vault', label: `VAULT · ${stats.pendingVaultCount}` },
          ]}
          value={tab}
          onChange={setTab}
        />

        <BentoPageHero
          index="SHIELD"
          eyebrow="ACTIVE RULES"
          pillText={db.settings.allowOnlyMode ? 'ALLOW-ONLY' : 'BLOCK MODE'}
          headline={String(blockCounts.activeGuard)}
          subtitle="Rules guarding your focus right now"
          progress={
            db.blockedItems.length > 0
              ? blockCounts.enabledTotal / db.blockedItems.length
              : 0
          }
          stats={[
            { label: 'APPS', value: String(blockCounts.enabledApps) },
            { label: 'WEB', value: String(blockCounts.enabledWeb) },
            { label: 'VAULT', value: String(stats.pendingVaultCount) },
            { label: 'ALLOWED', value: String(blockCounts.whitelisted) },
          ]}
        />

        {tab === 'apps' && (
          <MotionView delay={40} distance={8}>
            {/* Seamless Ruled 1×2 Bento Global Shield Strip */}
            <BentoHousing style={{ marginTop: 8 }}>
              <View style={styles.ruledRow}>
                <BentoCell
                  inverted={!!db.settings.allowOnlyMode}
                  onPress={() => {
                    if (activeBlockReason && db.settings.allowOnlyMode) {
                      Alert.alert('Rule Protected', `${activeBlockReason}. Allow-Only mode cannot be turned off until it ends.`);
                      return;
                    }
                    if (db.settings.delayedChangesEnabled && db.settings.allowOnlyMode) {
                      queueDelayedChange({
                        description: 'Turn off Allow-Only mode',
                        actionType: 'update_settings',
                        payloadJson: JSON.stringify({ patch: { allowOnlyMode: false } }),
                        delayHours: 24,
                      });
                      Alert.alert('24h Delay Queued', 'Turning off Allow-Only mode will take effect after 24 hours.');
                      return;
                    }
                    hapticTap('light');
                    updateSettings({ allowOnlyMode: !db.settings.allowOnlyMode });
                  }}
                >
                  <View style={styles.rowBetween}>
                    <IndexLabel index="01" label={db.settings.allowOnlyMode ? 'ON' : 'OFF'} inverted={db.settings.allowOnlyMode} />
                    <ShieldCheck size={14} color={db.settings.allowOnlyMode ? theme.primaryText : theme.textMuted} />
                  </View>
                  <Text style={[styles.bentoTileTitle, { color: db.settings.allowOnlyMode ? theme.primaryText : theme.text }]}>
                    Allow-Only
                  </Text>
                  <Text style={[styles.bentoTileSub, { color: db.settings.allowOnlyMode ? theme.primaryText : theme.textMuted, opacity: db.settings.allowOnlyMode ? 0.68 : 1 }]}>
                    Allowed apps only
                  </Text>
                </BentoCell>

                <BentoCell
                  inverted={!!db.settings.newAppAutoBlock}
                  onPress={() => {
                    if (activeBlockReason && db.settings.newAppAutoBlock) {
                      Alert.alert('Rule Protected', `${activeBlockReason}. 24h Auto-Block cannot be turned off until it ends.`);
                      return;
                    }
                    if (db.settings.delayedChangesEnabled && db.settings.newAppAutoBlock) {
                      queueDelayedChange({
                        description: 'Turn off 24h Auto-Block for new apps',
                        actionType: 'update_settings',
                        payloadJson: JSON.stringify({ patch: { newAppAutoBlock: false } }),
                        delayHours: 24,
                      });
                      Alert.alert('24h Delay Queued', 'Turning off 24h Auto-Block will take effect after 24 hours.');
                      return;
                    }
                    hapticTap('light');
                    updateSettings({ newAppAutoBlock: !db.settings.newAppAutoBlock });
                  }}
                >
                  <View style={styles.rowBetween}>
                    <IndexLabel index="02" label={db.settings.newAppAutoBlock ? 'ON' : 'OFF'} inverted={db.settings.newAppAutoBlock} />
                    <Shield size={14} color={db.settings.newAppAutoBlock ? theme.primaryText : theme.textMuted} />
                  </View>
                  <Text style={[styles.bentoTileTitle, { color: db.settings.newAppAutoBlock ? theme.primaryText : theme.text }]}>
                    24h Auto-Block
                  </Text>
                  <Text style={[styles.bentoTileSub, { color: db.settings.newAppAutoBlock ? theme.primaryText : theme.textMuted, opacity: db.settings.newAppAutoBlock ? 0.68 : 1 }]}>
                    Lock newly installed apps
                  </Text>
                </BentoCell>
              </View>
            </BentoHousing>

            {/* Auto-Block by App Category */}
            <View style={{ marginTop: 10, gap: 6 }}>
              <Text style={{ fontSize: 9.5, fontWeight: '800', letterSpacing: 1, color: theme.textMuted }}>
                AUTO-BLOCK CATEGORIES
              </Text>
              <View style={{ flexDirection: 'row', gap: 5 }}>
                {APP_CATEGORIES.map((cat) => {
                  const on = autoCategorySet.has(cat.id);
                  return (
                    <Pressable
                      key={cat.id}
                      onPress={() => handleToggleAutoCategory(cat.id)}
                      style={{
                        flex: 1,
                        paddingVertical: 8,
                        borderRadius: 8,
                        borderWidth: 1,
                        borderColor: on ? theme.primary : theme.border,
                        backgroundColor: on ? theme.primary : theme.surface,
                        alignItems: 'center',
                      }}
                    >
                      <Text style={{ fontSize: 9.5, fontWeight: '900', letterSpacing: 0.4, color: on ? theme.primaryText : theme.textSecondary }}>
                        {cat.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            {/* Shared Daily App Pool (Combined Limit Across All Blocked Apps) */}
            <Card style={{ marginTop: 10, gap: 10 }}>
              <View style={styles.rowBetween}>
                <IndexLabel index="LIMIT" label="DAILY APP BUDGET" />
                <Text
                  style={{
                    fontSize: 11,
                    fontWeight: '900',
                    fontVariant: ['tabular-nums'],
                    color:
                      sharedBudgetMin > 0 && sharedUsedMin >= sharedBudgetMin
                        ? theme.danger
                        : theme.text,
                  }}
                >
                  {sharedBudgetMin > 0
                    ? `${sharedUsedMin}m / ${sharedBudgetMin}m USED`
                    : 'OFF'}
                </Text>
              </View>
              {sharedBudgetMin > 0 && (
                <SegmentedMeter
                  value={Math.min(1, sharedUsedSec / (sharedBudgetMin * 60))}
                  segments={20}
                  height={5}
                />
              )}
              <View style={{ flexDirection: 'row', gap: 6 }}>
                {[0, 30, 60, 90, 120].map((m) => {
                  const active = sharedBudgetMin === m;
                  return (
                    <Pressable
                      key={m}
                      onPress={() => {
                        const loosening = m === 0 || (sharedBudgetMin > 0 && m > sharedBudgetMin);
                        if (loosening && activeBlockReason) {
                          Alert.alert('Rule Protected', `${activeBlockReason}. Shared budget cannot be raised or disabled right now.`);
                          return;
                        }
                        if (loosening && sharedBudgetMin > 0 && sharedUsedSec >= sharedBudgetMin * 60) {
                          Alert.alert('Budget Exhausted', 'Today’s shared daily budget is already used up and stays locked until tomorrow.');
                          return;
                        }
                        if (loosening && db.settings.delayedChangesEnabled) {
                          queueDelayedChange({
                            description: `Change Shared Daily Budget to ${m === 0 ? 'OFF' : `${m}m`}`,
                            actionType: 'update_settings',
                            payloadJson: JSON.stringify({ patch: { sharedDailyBudgetMin: m } }),
                            delayHours: 24,
                          });
                          Alert.alert('24h Delay Queued', 'Raising or disabling the shared daily budget will take effect after 24 hours.');
                          return;
                        }
                        hapticTap('light');
                        updateSettings({ sharedDailyBudgetMin: m });
                      }}
                      style={{
                        flex: 1,
                        height: 32,
                        borderRadius: 8,
                        borderWidth: 1,
                        borderColor: active ? theme.primary : theme.border,
                        backgroundColor: active ? theme.primary : theme.surfaceAlt,
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      <Text
                        style={{
                          fontSize: 10.5,
                          fontWeight: '900',
                          color: active ? theme.primaryText : theme.textSecondary,
                        }}
                      >
                        {m === 0 ? 'OFF' : `${m}m`}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </Card>

            {/* Strict Discipline Modes (2×2 Ruled Bento Grid) */}
            <BentoHousing style={{ marginTop: 10 }}>
              {[
                [
                  {
                    idx: '03',
                    title: 'Morning Gate',
                    sub: 'Lock until 1st focus',
                    key: 'morningDopamineGateEnabled' as const,
                    active: !!db.settings.morningDopamineGateEnabled,
                    onToggle: () => updateSettings({ morningDopamineGateEnabled: !db.settings.morningDopamineGateEnabled }),
                  },
                  {
                    idx: '04',
                    title: 'Bedtime Lock',
                    sub: `${format12h(db.settings.nightCurfewStart ?? '23:00')}–${format12h(db.settings.nightCurfewEnd ?? '07:00')} lock`,
                    key: 'nightCurfewEnabled' as const,
                    active: !!db.settings.nightCurfewEnabled,
                    onToggle: () => {
                      const today = todayKey();
                      if (db.settings.nightCurfewEnabled && db.settings.nightCurfewLastSetDate === today) {
                        hapticTap('warning');
                        Alert.alert(
                          'Locked Until Tomorrow',
                          'Bedtime Lock was already set today. You can change it again tomorrow.'
                        );
                        return;
                      }
                      const nextOn = !db.settings.nightCurfewEnabled;
                      updateSettings({
                        nightCurfewEnabled: nextOn,
                        ...(nextOn ? { nightCurfewLastSetDate: today } : {}),
                      });
                    },
                  },
                ],
                [
                  {
                    idx: '05',
                    title: 'Earned-Only',
                    sub: 'Pay with Focus Wallet',
                    key: 'earnedOnlyAccessEnabled' as const,
                    active: !!db.settings.earnedOnlyAccessEnabled,
                    onToggle: () => updateSettings({ earnedOnlyAccessEnabled: !db.settings.earnedOnlyAccessEnabled }),
                  },
                  {
                    idx: '06',
                    title: 'Relapse Lock',
                    sub: '30m lock on early exit',
                    key: 'relapseLockdownEnabled' as const,
                    active: !!db.settings.relapseLockdownEnabled,
                    onToggle: () => updateSettings({ relapseLockdownEnabled: !db.settings.relapseLockdownEnabled }),
                  },
                ],
                [
                  {
                    idx: '07',
                    title: '5s Pause Gate',
                    sub: 'Shows recent opens first',
                    key: 'regretReplayEnabled' as const,
                    active: db.settings.regretReplayEnabled !== false,
                    onToggle: () => updateSettings({ regretReplayEnabled: db.settings.regretReplayEnabled === false }),
                  },
                  {
                    idx: '08',
                    title: 'Study Redirect',
                    sub: 'Open a study app instead',
                    key: 'silentRedirectEnabled' as const,
                    active: !!db.settings.silentRedirectEnabled,
                    onToggle: () => updateSettings({ silentRedirectEnabled: !db.settings.silentRedirectEnabled }),
                  },
                ],
                [
                  {
                    idx: '09',
                    title: 'App Switch Delay',
                    sub: '90s wait between apps',
                    key: 'antiHoppingCooldownEnabled' as const,
                    active: !!db.settings.antiHoppingCooldownEnabled,
                    onToggle: () => updateSettings({ antiHoppingCooldownEnabled: !db.settings.antiHoppingCooldownEnabled }),
                  },
                  {
                    idx: '10',
                    title: 'Quick Reset',
                    sub: '30s breathing break',
                    key: 'boredomDeckEnabled' as const,
                    active: db.settings.boredomDeckEnabled !== false,
                    onToggle: () => updateSettings({ boredomDeckEnabled: db.settings.boredomDeckEnabled === false }),
                  },
                ],
              ].map((pair, rIdx) => (
                <View key={rIdx} style={styles.ruledRow}>
                  {pair.map((tile) => (
                    <BentoCell
                      key={tile.idx}
                      inverted={tile.active}
                      onPress={() => {
                        const effectiveBlockReason =
                          tile.key === 'earnedOnlyAccessEnabled' && activeBlockReason === 'Earned-Only Mode is active'
                            ? null
                            : activeBlockReason;
                        if (tile.active && effectiveBlockReason) {
                          Alert.alert('Rule Protected', `${effectiveBlockReason}. ${tile.title} cannot be turned off until it ends.`);
                          return;
                        }
                        if (tile.active && db.settings.delayedChangesEnabled) {
                          queueDelayedChange({
                            description: `Turn off ${tile.title}`,
                            actionType: 'update_settings',
                            payloadJson: JSON.stringify({ patch: { [tile.key]: false } }),
                            delayHours: 24,
                          });
                          Alert.alert('24h Delay Queued', `Turning off ${tile.title} will take effect after 24 hours.`);
                          return;
                        }
                        hapticTap('light');
                        tile.onToggle();
                      }}
                    >
                      <View style={styles.rowBetween}>
                        <IndexLabel index={tile.idx} label={tile.active ? 'ON' : 'OFF'} inverted={tile.active} />
                      </View>
                      <Text style={[styles.bentoTileTitle, { color: tile.active ? theme.primaryText : theme.text }]}>
                        {tile.title}
                      </Text>
                      <Text style={[styles.bentoTileSub, { color: tile.active ? theme.primaryText : theme.textMuted, opacity: tile.active ? 0.68 : 1 }]}>
                        {tile.sub}
                      </Text>
                    </BentoCell>
                  ))}
                </View>
              ))}
            </BentoHousing>

            {db.settings.nightCurfewEnabled && <NightCurfewCard />}

            <CollapsibleSection title="Your Apps" actionLabel="+ Add App" onAction={() => setAddModalOpen(true)}>

            {hasAnyApp && (
              <View
                style={[
                  styles.input,
                  {
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 8,
                    backgroundColor: theme.surface,
                    borderColor: theme.border,
                    marginBottom: 10,
                  },
                ]}
              >
                <Search size={14} color={theme.textMuted} />
                <TextInput
                  value={searchQuery}
                  onChangeText={setSearchQuery}
                  placeholder="Search apps or packages..."
                  placeholderTextColor={theme.textMuted}
                  style={{ flex: 1, color: theme.text, fontSize: 13, paddingVertical: 0 }}
                />
                {searchQuery.length > 0 && (
                  <Pressable onPress={() => setSearchQuery('')} hitSlop={8}>
                    <X size={15} color={theme.textMuted} />
                  </Pressable>
                )}
              </View>
            )}

            {hasAnyApp && (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginBottom: 12 }}>
                {([
                  { id: 'all', label: `ALL ${appFilterCounts.all}` },
                  { id: 'active', label: `ON ${appFilterCounts.active}` },
                  { id: 'limited', label: `LIMIT ${appFilterCounts.limited}` },
                  { id: 'full', label: `FULL ${appFilterCounts.full}` },
                ] as const).map((chip) => {
                  const selected = appFilter === chip.id;
                  return (
                    <Pressable
                      key={chip.id}
                      onPress={() => {
                        hapticTap('light');
                        setAppFilter(chip.id);
                      }}
                      style={{
                        paddingHorizontal: 10,
                        paddingVertical: 6,
                        borderRadius: 999,
                        borderWidth: 1,
                        backgroundColor: selected ? theme.primary : theme.surface,
                        borderColor: selected ? theme.primary : theme.border,
                      }}
                    >
                      <Text
                        style={{
                          fontSize: 9.5,
                          fontWeight: '900',
                          letterSpacing: 0.6,
                          color: selected ? theme.primaryText : theme.textSecondary,
                        }}
                      >
                        {chip.label}
                      </Text>
                    </Pressable>
                  );
                })}
                <View style={{ flex: 1 }} />
                <Pressable
                  onPress={() => handleBulkToggleApps(appFilterCounts.active < allAppsOnly.length)}
                  style={{
                    paddingHorizontal: 10,
                    paddingVertical: 6,
                    borderRadius: 999,
                    borderWidth: 1,
                    backgroundColor: theme.surfaceAlt,
                    borderColor: theme.borderStrong,
                  }}
                >
                  <Text style={{ fontSize: 9.5, fontWeight: '900', letterSpacing: 0.6, color: theme.text }}>
                    {appFilterCounts.active < allAppsOnly.length ? 'ENABLE ALL' : 'PAUSE ALL'}
                  </Text>
                </Pressable>
              </View>
            )}

            {appItems.length === 0 ? (
              <Card style={styles.emptyCard}>
                <Smartphone size={28} color={theme.textMuted} />
                <Text style={[styles.emptyTitle, { color: theme.text }]}>No apps added yet</Text>
                <Text style={[styles.emptySub, { color: theme.textSecondary }]}>
                  Add apps to set daily limits or block them.
                </Text>
                <Button title="Add First App" compact onPress={() => setAddModalOpen(true)} />
              </Card>
            ) : (
              appItems.map((item) => {
                const tempActive = !!item.tempUnlockUntil && item.tempUnlockUntil > nowMs;
                const caps = getAppCapabilities(item.identifier);
                const isFullBlock = !item.isWhitelisted && item.dailyLimitMin === 0;
                const subControlsDisabled = item.isWhitelisted || isFullBlock;
                const appCat = item.category || detectAppCategory(item.identifier) || 'App';
                const usedMin = Math.floor(item.usedTodaySec / 60);
                const limitRatio =
                  item.dailyLimitMin > 0
                    ? Math.min(1, item.usedTodaySec / (item.dailyLimitMin * 60))
                    : 0;
                const catTone =
                  appCat === 'Social'
                    ? 'violet'
                    : appCat === 'Video'
                    ? 'danger'
                    : appCat === 'Games'
                    ? 'amber'
                    : 'cyan';
                return (
                  <Card key={item.id} style={{ marginBottom: 10 }}>
                    <View style={styles.appTop}>
                      {!item.isWhitelisted && item.dailyLimitMin > 0 ? (
                        <ProgressRing
                          size={44}
                          strokeWidth={3.5}
                          progress={limitRatio}
                          color={
                            limitRatio >= 1
                              ? theme.danger
                              : limitRatio >= 0.75
                              ? theme.amber
                              : theme.primary
                          }
                          trackColor={theme.surfaceAlt}
                        >
                          <Text
                            style={{
                              color: limitRatio >= 1 ? theme.danger : theme.text,
                              fontWeight: '900',
                              fontSize: 10,
                              fontVariant: ['tabular-nums'],
                            }}
                          >
                            {Math.max(0, item.dailyLimitMin - usedMin)}m
                          </Text>
                        </ProgressRing>
                      ) : (
                        <View
                          style={[
                            styles.appIcon,
                            {
                              backgroundColor: item.isWhitelisted ? theme.emeraldSoft : theme.surfaceAlt,
                              borderWidth: 1,
                              borderColor: item.isWhitelisted
                                ? theme.emerald
                                : item.isEnabled
                                ? theme.danger
                                : theme.border,
                            },
                          ]}
                        >
                          {isFullBlock ? (
                            <Lock size={15} color={item.isEnabled ? theme.danger : theme.textMuted} />
                          ) : (
                            <Text
                              style={{
                                color: item.isWhitelisted ? theme.emerald : theme.text,
                                fontWeight: '900',
                                fontSize: 15,
                              }}
                            >
                              {item.name.slice(0, 2).toUpperCase()}
                            </Text>
                          )}
                        </View>
                      )}
                      <View style={{ flex: 1 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                          <Text style={[styles.appName, { color: theme.text }]}>{item.name}</Text>
                          <Badge label={appCat.toUpperCase()} tone={catTone} />
                          {item.isWhitelisted && <Badge label="ALLOWED" tone="emerald" />}
                          {tempActive && <TempUnlockBadge untilMs={item.tempUnlockUntil} />}
                        </View>
                        <Text style={[styles.appPkg, { color: theme.textMuted }]}>{item.identifier}</Text>
                        {item.launchLimit > 0 && !item.isWhitelisted && (
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3, marginTop: 4 }}>
                            {Array.from({ length: Math.min(8, item.launchLimit) }).map((_, idx) => {
                              const remainingOpens = Math.max(0, item.launchLimit - item.launchesToday);
                              const activePip = idx < remainingOpens;
                              return (
                                <View
                                  key={idx}
                                  style={{
                                    width: 6,
                                    height: 6,
                                    borderRadius: 3,
                                    backgroundColor: activePip
                                      ? remainingOpens <= 1
                                        ? theme.amber
                                        : theme.primary
                                      : theme.border,
                                  }}
                                />
                              );
                            })}
                            <Text style={{ fontSize: 9, fontWeight: '700', color: theme.textMuted, marginLeft: 3 }}>
                              {Math.max(0, item.launchLimit - item.launchesToday)} opens left
                            </Text>
                          </View>
                        )}
                      </View>
                      <Pressable
                        onPress={() => {
                          hapticTap('light');
                          openEditLimits(item);
                        }}
                        style={{ padding: 6 }}
                      >
                        <SlidersHorizontal size={16} color={theme.textSecondary} />
                      </Pressable>
                      <Pressable onPress={() => handleDeleteItem(item.id, item.name)} style={{ padding: 6 }}>
                        <Trash2 size={16} color={theme.textMuted} />
                      </Pressable>
                    </View>

                    {/* Badges row (tap to edit limits) */}
                    <Pressable onPress={() => openEditLimits(item)} style={styles.metaChips}>
                      {item.isWhitelisted ? (
                        <Badge label="Always Allowed · Blocking Off" tone="emerald" />
                      ) : (
                        <>
                          <Badge
                            label={
                              item.dailyLimitMin > 0
                                ? `Limit ${usedMin}/${item.dailyLimitMin}m today`
                                : 'Full Block'
                            }
                            tone={item.dailyLimitMin > 0 ? 'cyan' : 'primary'}
                          />
                          {item.launchLimit > 0 && (
                            <Badge label={`${item.launchesToday}/${item.launchLimit} opens`} tone="amber" />
                          )}
                          {item.sessionCapMin > 0 && (
                            <Badge label={`Cap ${item.sessionCapMin}m/open`} tone="violet" />
                          )}
                        </>
                      )}
                    </Pressable>

                    {/* Sleek Used-vs-Limit Progress Meter */}
                    {!item.isWhitelisted && item.dailyLimitMin > 0 && (
                      <View style={{ marginTop: 8 }}>
                        <SegmentedMeter value={limitRatio} segments={16} height={4} />
                      </View>
                    )}

                    {/* App-Aware Precision Switchboard */}
                    <View style={[styles.ruledHousing, { borderColor: theme.border, backgroundColor: theme.border, borderRadius: 12, marginTop: 12 }]}>
                      {(caps.hasReels || caps.hasExplore) && (
                        <View style={styles.ruledRow}>
                          {caps.hasReels && (
                            <Pressable
                              disabled={subControlsDisabled}
                              onPress={() => {
                                if (item.blockReels && item.isEnabled) {
                                  if (activeBlockReason || isItemQuotaLocked(item)) {
                                    Alert.alert('Rule Protected', activeBlockReason ? `${activeBlockReason}. Cannot disable Reels blocking.` : 'Daily limit reached.');
                                    return;
                                  }
                                  if (db.settings.delayedChangesEnabled) {
                                    Alert.alert('24h Delay Active', 'Disable 24h Rule Delay before turning off Reels blocking.');
                                    return;
                                  }
                                }
                                hapticTap('light');
                                updateBlockedItem(item.id, { blockReels: !item.blockReels });
                              }}
                              style={[
                                styles.bentoControl,
                                {
                                  backgroundColor: !subControlsDisabled && item.blockReels ? theme.primary : theme.surfaceAlt,
                                  opacity: subControlsDisabled ? 0.4 : 1,
                                },
                              ]}
                            >
                              <Film size={12} color={!subControlsDisabled && item.blockReels ? theme.primaryText : theme.textMuted} />
                              <Text style={[styles.bentoControlTxt, { color: !subControlsDisabled && item.blockReels ? theme.primaryText : theme.textSecondary }]}>
                                {caps.reelsLabel}
                              </Text>
                            </Pressable>
                          )}
                          {caps.hasExplore ? (
                            <Pressable
                              disabled={subControlsDisabled}
                              onPress={() => {
                                if (item.blockExplore && item.isEnabled) {
                                  if (activeBlockReason || isItemQuotaLocked(item)) {
                                    Alert.alert('Rule Protected', activeBlockReason ? `${activeBlockReason}. Cannot disable Explore blocking.` : 'Daily limit reached.');
                                    return;
                                  }
                                  if (db.settings.delayedChangesEnabled) {
                                    Alert.alert('24h Delay Active', 'Disable 24h Rule Delay before turning off Explore blocking.');
                                    return;
                                  }
                                }
                                hapticTap('light');
                                updateBlockedItem(item.id, { blockExplore: !item.blockExplore });
                              }}
                              style={[
                                styles.bentoControl,
                                {
                                  backgroundColor: !subControlsDisabled && item.blockExplore ? theme.primary : theme.surfaceAlt,
                                  opacity: subControlsDisabled ? 0.4 : 1,
                                },
                              ]}
                            >
                              <Search size={12} color={!subControlsDisabled && item.blockExplore ? theme.primaryText : theme.textMuted} />
                              <Text style={[styles.bentoControlTxt, { color: !subControlsDisabled && item.blockExplore ? theme.primaryText : theme.textSecondary }]}>
                                EXPLORE FEED
                              </Text>
                            </Pressable>
                          ) : (
                            <Pressable
                              disabled={subControlsDisabled}
                              onPress={() => {
                                if (item.swipeBudget > 0 && item.isEnabled) {
                                  if (activeBlockReason || isItemQuotaLocked(item)) {
                                    Alert.alert('Rule Protected', activeBlockReason ? `${activeBlockReason}. Cannot remove Swipe Cap.` : 'Daily limit reached.');
                                    return;
                                  }
                                  if (db.settings.delayedChangesEnabled) {
                                    Alert.alert('24h Delay Active', 'Disable 24h Rule Delay before removing Swipe Cap.');
                                    return;
                                  }
                                }
                                hapticTap('light');
                                updateBlockedItem(item.id, { swipeBudget: item.swipeBudget > 0 ? 0 : 60 });
                              }}
                              style={[
                                styles.bentoControl,
                                {
                                  backgroundColor: !subControlsDisabled && item.swipeBudget > 0 ? theme.primary : theme.surfaceAlt,
                                  opacity: subControlsDisabled ? 0.4 : 1,
                                },
                              ]}
                            >
                              <Text style={[styles.bentoControlTxt, { color: !subControlsDisabled && item.swipeBudget > 0 ? theme.primaryText : theme.textSecondary }]}>
                                {!subControlsDisabled && item.swipeBudget > 0 ? `${item.swipeBudget} SWIPES` : 'SWIPE CAP'}
                              </Text>
                            </Pressable>
                          )}
                        </View>
                      )}

                      <View style={styles.ruledRow}>
                        <Pressable
                          onPress={() => {
                            const nextWhitelist = !item.isWhitelisted;
                            if (nextWhitelist && item.isEnabled && activeBlockReason) {
                              Alert.alert(
                                'Rule Protected',
                                `${activeBlockReason}. "${item.name}" cannot be whitelisted until the block ends.`
                              );
                              return;
                            }
                            if (nextWhitelist && isItemQuotaLocked(item)) {
                              Alert.alert(
                                'Limit Reached',
                                `"${item.name}" has already hit its daily limit today and cannot be whitelisted until reset.`
                              );
                              return;
                            }
                            if (nextWhitelist && item.isEnabled && db.settings.delayedChangesEnabled) {
                              queueDelayedChange({
                                description: `Allow "${item.name}" (whitelist)`,
                                actionType: 'disable_item',
                                payloadJson: JSON.stringify({ itemId: item.id }),
                                delayHours: 24,
                              });
                              Alert.alert('24h Delay Queued', `Allowing "${item.name}" will take effect after 24 hours.`);
                              return;
                            }
                            hapticTap('light');
                            updateBlockedItem(
                              item.id,
                              nextWhitelist
                                ? { isWhitelisted: true, blockReels: false, blockExplore: false, swipeBudget: 0 }
                                : { isWhitelisted: false }
                            );
                          }}
                          style={[
                            styles.bentoControl,
                            { backgroundColor: item.isWhitelisted ? theme.primary : theme.surfaceAlt },
                          ]}
                        >
                          <CheckCircle2 size={12} color={item.isWhitelisted ? theme.primaryText : theme.textMuted} />
                          <Text style={[styles.bentoControlTxt, { color: item.isWhitelisted ? theme.primaryText : theme.textSecondary }]}>
                            {item.isWhitelisted ? 'ALLOWED' : 'ALLOW'}
                          </Text>
                        </Pressable>

                        {caps.isBrowser ? (
                          <Pressable
                            onPress={() => {
                              hapticTap('light');
                              setTab('web');
                            }}
                            style={[styles.bentoControl, { backgroundColor: theme.surfaceAlt }]}
                          >
                            <Globe size={12} color={theme.textSecondary} />
                            <Text style={[styles.bentoControlTxt, { color: theme.textSecondary }]}>
                              WEB FILTER
                            </Text>
                          </Pressable>
                        ) : caps.hasExplore && caps.hasSwipeCap ? (
                          <Pressable
                            disabled={subControlsDisabled}
                            onPress={() => {
                              if (item.swipeBudget > 0 && item.isEnabled) {
                                if (activeBlockReason || isItemQuotaLocked(item)) {
                                  Alert.alert('Rule Protected', activeBlockReason ? `${activeBlockReason}. Cannot remove Swipe Cap.` : 'Daily limit reached.');
                                  return;
                                }
                                if (db.settings.delayedChangesEnabled) {
                                  Alert.alert('24h Delay Active', 'Disable 24h Rule Delay before removing Swipe Cap.');
                                  return;
                                }
                              }
                              hapticTap('light');
                              updateBlockedItem(item.id, { swipeBudget: item.swipeBudget > 0 ? 0 : 60 });
                            }}
                            style={[
                              styles.bentoControl,
                              {
                                backgroundColor: !subControlsDisabled && item.swipeBudget > 0 ? theme.primary : theme.surfaceAlt,
                                opacity: subControlsDisabled ? 0.4 : 1,
                              },
                            ]}
                          >
                            <Text style={[styles.bentoControlTxt, { color: !subControlsDisabled && item.swipeBudget > 0 ? theme.primaryText : theme.textSecondary }]}>
                              {!subControlsDisabled && item.swipeBudget > 0 ? `${item.swipeBudget} SWIPES` : 'SWIPE CAP'}
                            </Text>
                          </Pressable>
                        ) : (
                          <Pressable
                            onPress={() => {
                              hapticTap('light');
                              openEditLimits(item);
                            }}
                            style={[styles.bentoControl, { backgroundColor: theme.surfaceAlt }]}
                          >
                            <SlidersHorizontal size={12} color={theme.textSecondary} />
                            <Text style={[styles.bentoControlTxt, { color: theme.textSecondary }]}>
                              EDIT LIMITS
                            </Text>
                          </Pressable>
                        )}
                      </View>
                    </View>
                    {isFullBlock && (caps.hasReels || caps.hasExplore) && (
                      <Text style={{ fontSize: 10, fontWeight: '600', color: theme.textMuted, marginTop: 6 }}>
                        Full Block is active — set a Daily Limit above 0m to block only specific feeds.
                      </Text>
                    )}

                    <View style={[styles.appFooter, { borderTopColor: theme.border }]}>
                      <Pressable
                        onPress={() => {
                          if (item.isWhitelisted) {
                            updateBlockedItem(item.id, { isWhitelisted: false, isEnabled: true });
                            return;
                          }
                          handleToggleItem(item.id, item.name, item.isEnabled);
                        }}
                        style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}
                      >
                        <View
                          style={[
                            styles.statusDot,
                            {
                              backgroundColor: item.isWhitelisted
                                ? theme.textMuted
                                : item.isEnabled
                                  ? theme.emerald
                                  : theme.textMuted,
                            },
                          ]}
                        />
                        <Text
                          style={{
                            fontSize: 12,
                            fontWeight: '700',
                            color: item.isWhitelisted
                              ? theme.textMuted
                              : item.isEnabled
                                ? theme.emerald
                                : theme.textMuted,
                          }}
                        >
                          {item.isWhitelisted
                            ? 'Allowed (Tap to Block)'
                            : item.isEnabled
                              ? 'Rule Active'
                              : 'Paused'}
                        </Text>
                      </Pressable>
                      <Pressable
                        onPress={() =>
                          router.push({ pathname: '/block-screen', params: { itemId: item.id } })
                        }
                      >
                        <Text style={{ fontSize: 12, fontWeight: '700', color: theme.accent }}>
                          Open Shield →
                        </Text>
                      </Pressable>
                    </View>
                  </Card>
                );
              })
            )}
            </CollapsibleSection>
          </MotionView>
        )}

        {tab === 'web' && (
          <MotionView delay={40} distance={8}>
            <Card style={{ marginTop: Spacing.md }}>
              <Text style={[styles.inputLabel, { color: theme.textSecondary }]}>
                Block a domain, keyword, or link pattern
              </Text>
              <View style={[styles.typeRow, { flexWrap: 'wrap' }]}>
                {(
                  [
                    { id: 'website', label: 'Domain' },
                    { id: 'keyword', label: 'Keyword' },
                    { id: 'url_path', label: 'URL Path' },
                    { id: 'regex', label: 'Regex' },
                  ] as const
                ).map((opt) => {
                  const active = webType === opt.id;
                  return (
                    <Pressable
                      key={opt.id}
                      onPress={() => setWebType(opt.id)}
                      style={[
                        styles.miniToggle,
                        {
                          backgroundColor: active ? theme.primarySoft : theme.surfaceAlt,
                          borderColor: active ? theme.primary : theme.border,
                        },
                      ]}
                    >
                      <Text
                        style={{
                          fontSize: 12,
                          fontWeight: '700',
                          color: active ? theme.accent : theme.textSecondary,
                        }}
                      >
                        {opt.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
              <View style={styles.inlineAdd}>
                <TextInput
                  value={webInput}
                  onChangeText={setWebInput}
                  placeholder={
                    webType === 'website'
                      ? 'e.g. reddit.com'
                      : webType === 'keyword'
                        ? 'e.g. shorts'
                        : webType === 'url_path'
                          ? 'e.g. youtube.com/shorts'
                          : 'e.g. ^.*(reels|shorts).*$'
                  }
                  placeholderTextColor={theme.textMuted}
                  autoCapitalize="none"
                  autoCorrect={false}
                  style={[
                    styles.input,
                    { backgroundColor: theme.surfaceAlt, color: theme.text, borderColor: theme.border, flex: 1 },
                  ]}
                />
                <Button title="Add" compact onPress={handleAddWebOrKeyword} />
              </View>
            </Card>

            {/* Live URL Tester */}
            <Card style={{ marginTop: 10 }}>
              <View style={styles.appTop}>
                <IndexLabel index="LIVE" label="LINK CHECKER" />
                {liveTestUrl.trim().length > 0 && (
                  <Badge
                    label={liveTestResult.matched ? 'BLOCKED' : 'ALLOWED'}
                    tone={liveTestResult.matched ? 'danger' : 'emerald'}
                  />
                )}
              </View>
              <TextInput
                value={liveTestUrl}
                onChangeText={setLiveTestUrl}
                placeholder="Test any URL (e.g. https://youtube.com/shorts/123)"
                placeholderTextColor={theme.textMuted}
                autoCapitalize="none"
                autoCorrect={false}
                style={[
                  styles.input,
                  { backgroundColor: theme.surfaceAlt, color: theme.text, borderColor: theme.border, marginTop: 8 },
                ]}
              />
              {liveTestUrl.trim().length > 0 && (
                <Text
                  style={{
                    fontSize: 11,
                    fontWeight: '700',
                    marginTop: 6,
                    color: liveTestResult.matched ? theme.danger : theme.emerald,
                  }}
                >
                  {liveTestResult.reason}
                </Text>
              )}
            </Card>

            {/* 1-Tap URL Shield Packs */}
            <Card style={{ marginTop: 10, gap: 10 }}>
              <IndexLabel index="PACKS" label="QUICK SITE BLOCKS" />
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                {(
                  [
                    {
                      id: 'shorts',
                      label: 'Shorts & Reels',
                      rules: [
                        { type: 'url_path' as const, identifier: 'youtube.com/shorts', name: 'youtube.com/shorts' },
                        { type: 'url_path' as const, identifier: 'instagram.com/reels', name: 'instagram.com/reels' },
                        { type: 'regex' as const, identifier: '^.*(shorts|reels).*$', name: 'Shorts/Reels Regex' },
                      ],
                    },
                    {
                      id: 'social',
                      label: 'Social Feeds',
                      rules: [
                        { type: 'website' as const, identifier: 'instagram.com', name: 'instagram.com' },
                        { type: 'website' as const, identifier: 'tiktok.com', name: 'tiktok.com' },
                        { type: 'website' as const, identifier: 'x.com', name: 'x.com' },
                      ],
                    },
                    {
                      id: 'forums',
                      label: 'Reddit & Forums',
                      rules: [
                        { type: 'website' as const, identifier: 'reddit.com', name: 'reddit.com' },
                        { type: 'website' as const, identifier: 'news.ycombinator.com', name: 'news.ycombinator.com' },
                      ],
                    },
                    {
                      id: 'streams',
                      label: 'Streams & Gaming',
                      rules: [
                        { type: 'website' as const, identifier: 'twitch.tv', name: 'twitch.tv' },
                        { type: 'website' as const, identifier: 'kick.com', name: 'kick.com' },
                      ],
                    },
                  ]
                ).map((pack) => {
                  const missing = pack.rules.filter(
                    (pr) => !webIdentifierSet.has(pr.identifier.toLowerCase())
                  );
                  const applied = missing.length === 0;
                  return (
                    <Pressable
                      key={pack.id}
                      disabled={applied}
                      onPress={() => {
                        missing.forEach((pr) =>
                          addBlockedItem({
                            type: pr.type,
                            name: pr.name,
                            identifier: pr.identifier,
                          })
                        );
                        hapticTap('success');
                      }}
                      style={[
                        styles.miniToggle,
                        {
                          backgroundColor: applied ? theme.primarySoft : theme.surfaceAlt,
                          borderColor: applied ? theme.primary : theme.border,
                        },
                      ]}
                    >
                      <Text
                        style={{
                          fontSize: 11,
                          fontWeight: '800',
                          color: applied ? theme.accent : theme.text,
                        }}
                      >
                        {applied ? `✓ ${pack.label}` : `+ ${pack.label}`}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </Card>

            <CollapsibleSection title="Blocked Websites & Keywords">
            {webItems.length === 0 ? (
              <Card style={styles.emptyCard}>
                <Globe size={28} color={theme.textMuted} />
                <Text style={[styles.emptyTitle, { color: theme.text }]}>No URL rules yet</Text>
                <Text style={[styles.emptySub, { color: theme.textSecondary }]}>
                  Block domains, keywords, exact URL paths, or regex patterns offline.
                </Text>
              </Card>
            ) : (
              webItems.map((w) => {
                const badgeLabel =
                  w.type === 'url_path' ? 'PATH' : w.type.toUpperCase();
                const badgeTone =
                  w.type === 'regex'
                    ? 'danger'
                    : w.type === 'url_path'
                      ? 'emerald'
                      : w.type === 'website'
                        ? 'cyan'
                        : 'violet';
                return (
                  <Card key={w.id} style={{ marginBottom: 8 }}>
                    <View style={styles.appTop}>
                      <Badge label={badgeLabel} tone={badgeTone} />
                      <Text
                        numberOfLines={1}
                        style={[styles.appName, { color: theme.text, flex: 1, marginLeft: 8 }]}
                      >
                        {w.identifier}
                      </Text>
                      <Pressable onPress={() => handleToggleItem(w.id, w.identifier, w.isEnabled)} style={{ paddingHorizontal: 8 }}>
                        <Text style={{ fontSize: 12, fontWeight: '700', color: w.isEnabled ? theme.emerald : theme.textMuted }}>
                          {w.isEnabled ? 'ON' : 'OFF'}
                        </Text>
                      </Pressable>
                      <Pressable onPress={() => handleDeleteItem(w.id, w.identifier)} style={{ padding: 4 }}>
                        <Trash2 size={16} color={theme.textMuted} />
                      </Pressable>
                    </View>
                  </Card>
                );
              })
            )}
            </CollapsibleSection>
          </MotionView>
        )}

        {tab === 'vault' && (
          <MotionView delay={40} distance={8}>
            <View style={styles.bentoPair}>
              <Card style={styles.bentoTile}>
                <IndexLabel index="01" label="HELD NOW" />
                <Text style={{ color: theme.text, fontSize: 28, fontWeight: '900', fontVariant: ['tabular-nums'], marginTop: 4 }}>
                  {pendingVault.length}
                </Text>
              </Card>
              <Card style={styles.bentoTile}>
                <IndexLabel index="02" label="RELEASED" />
                <Text style={{ color: theme.text, fontSize: 28, fontWeight: '900', fontVariant: ['tabular-nums'], marginTop: 4 }}>
                  {releasedVault.length}
                </Text>
              </Card>
            </View>
            <View style={[styles.vaultActions, { marginTop: 8 }]}>
              <Button
                title={`Release All (${pendingVault.length})`}
                compact
                variant="emerald"
                disabled={pendingVault.length === 0}
                onPress={releaseVaultNotifications}
                style={{ flex: 1 }}
              />
              <Button
                title="Clear Vault"
                compact
                variant="secondary"
                disabled={db.vaultNotifications.length === 0}
                onPress={clearVaultNotifications}
                style={{ flex: 1 }}
              />
            </View>

            <CollapsibleSection title="Held Notifications">
            {pendingVault.length === 0 ? (
              <Card style={styles.emptyCard}>
                <BellOff size={28} color={theme.textMuted} />
                <Text style={[styles.emptyTitle, { color: theme.text }]}>Vault is clean</Text>
                <Text style={[styles.emptySub, { color: theme.textSecondary }]}>
                  Notifications from blocked apps are held here silently and released automatically after your focus session ends.
                </Text>
              </Card>
            ) : (
              pendingVault.map((n) => (
                <Card key={n.id} style={{ marginBottom: 8 }}>
                  <View style={styles.rowBetween}>
                    <Badge label={n.appName} tone="amber" />
                    <Text style={{ fontSize: 11, color: theme.textMuted }}>
                      {formatClockTime(n.timestamp)}
                    </Text>
                  </View>
                  <Text style={[styles.appName, { color: theme.text, marginTop: 6 }]}>{n.title || 'Notification'}</Text>
                  {n.body ? <Text style={[styles.appPkg, { color: theme.textSecondary }]}>{n.body}</Text> : null}
                </Card>
              ))
            )}
            </CollapsibleSection>

            {releasedVault.length > 0 && (
              <CollapsibleSection title="Released After Session">
                {releasedVault.slice(0, 10).map((n) => (
                  <Card key={n.id} style={{ marginBottom: 8, opacity: 0.75 }}>
                    <Text style={[styles.appName, { color: theme.text }]}>{n.appName}: {n.title}</Text>
                    {n.body ? <Text style={[styles.appPkg, { color: theme.textSecondary }]}>{n.body}</Text> : null}
                  </Card>
                ))}
              </CollapsibleSection>
            )}
          </MotionView>
        )}

        <View style={{ height: 116 }} />
      </ScrollView>

      {/* Add App Modal */}
      {addModalOpen && (
      <Modal visible animationType="slide" transparent onRequestClose={() => setAddModalOpen(false)}>
        <View style={styles.modalBackdrop}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setAddModalOpen(false)} />
          <SwipeSheet onClose={() => setAddModalOpen(false)} showHandle={false} isScrolledToTopRef={addScrollTopRef}>
          <View style={[styles.modalSheet, { backgroundColor: theme.bgElevated, borderColor: theme.border, paddingTop: 10 }]}>
            <View style={{ alignItems: 'center', marginBottom: 10 }}>
              <View style={{ width: 36, height: 4, borderRadius: 2, backgroundColor: theme.borderStrong }} />
            </View>
            <Text style={[styles.modalTitle, { color: theme.text }]}>Add App to Block List</Text>

            <ScrollView
              style={{ maxHeight: 460 }}
              showsVerticalScrollIndicator={false}
              scrollEventThrottle={16}
              onScroll={(e) => {
                addScrollTopRef.current = e.nativeEvent.contentOffset.y <= 2;
              }}
            >
              <Text style={[styles.inputLabel, { color: theme.textSecondary, marginTop: 12 }]}>
                Quick-pick Android package template
              </Text>
              <View style={styles.catalogWrap}>
                {ANDROID_APP_CATALOG.map((tpl) => (
                  <Pressable
                    key={tpl.identifier}
                    onPress={() => {
                      setAppName(tpl.name);
                      setAppPackage(tpl.identifier);
                      setDailyLimit(String(tpl.suggestedLimitMin));
                    }}
                    style={[styles.catalogChip, { backgroundColor: theme.surfaceAlt, borderColor: theme.border }]}
                  >
                    <Text style={{ fontSize: 12, fontWeight: '600', color: theme.text }}>{tpl.name}</Text>
                  </Pressable>
                ))}
              </View>

              <Button
                title="Scan Installed Apps"
                variant="secondary"
                compact
                fullWidth
                onPress={handleScanDeviceApps}
                style={{ marginTop: 12 }}
              />

              {installedApps.length > 0 && (
                <View style={{ marginTop: 10 }}>
                  {installedApps.slice(0, 12).map((ia) => (
                    <Pressable
                      key={ia.packageName}
                      onPress={() => {
                        setAppName(ia.name);
                        setAppPackage(ia.packageName);
                      }}
                      style={[styles.scannedRow, { borderBottomColor: theme.border }]}
                    >
                      <Text style={{ color: theme.text, fontWeight: '600' }}>{ia.name}</Text>
                      <Text style={{ color: theme.textMuted, fontSize: 11 }}>{ia.packageName}</Text>
                    </Pressable>
                  ))}
                </View>
              )}

              <Text style={[styles.inputLabel, { color: theme.textSecondary, marginTop: 14 }]}>App Name</Text>
              <TextInput
                value={appName}
                onChangeText={setAppName}
                placeholder="e.g. Instagram"
                placeholderTextColor={theme.textMuted}
                style={[styles.input, { backgroundColor: theme.surface, color: theme.text, borderColor: theme.border }]}
              />

              <Text style={[styles.inputLabel, { color: theme.textSecondary, marginTop: 10 }]}>App ID (Android package)</Text>
              <TextInput
                value={appPackage}
                onChangeText={setAppPackage}
                placeholder="e.g. com.instagram.android"
                autoCapitalize="none"
                placeholderTextColor={theme.textMuted}
                style={[styles.input, { backgroundColor: theme.surface, color: theme.text, borderColor: theme.border }]}
              />

              <View style={styles.tripleRow}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.inputLabel, { color: theme.textSecondary }]}>Daily Min</Text>
                  <TextInput
                    value={dailyLimit}
                    onChangeText={setDailyLimit}
                    keyboardType="number-pad"
                    style={[styles.input, { backgroundColor: theme.surface, color: theme.text, borderColor: theme.border }]}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.inputLabel, { color: theme.textSecondary }]}>Opens/Day</Text>
                  <TextInput
                    value={launchLimit}
                    onChangeText={setLaunchLimit}
                    keyboardType="number-pad"
                    style={[styles.input, { backgroundColor: theme.surface, color: theme.text, borderColor: theme.border }]}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.inputLabel, { color: theme.textSecondary }]}>Cap Min</Text>
                  <TextInput
                    value={sessionCap}
                    onChangeText={setSessionCap}
                    keyboardType="number-pad"
                    style={[styles.input, { backgroundColor: theme.surface, color: theme.text, borderColor: theme.border }]}
                  />
                </View>
              </View>
            </ScrollView>

            <Button title="Save Rule" fullWidth onPress={handleSaveNewApp} style={{ marginTop: 14 }} />
          </View>
          </SwipeSheet>
        </View>
      </Modal>
      )}

      {/* Edit App Limits Modal */}
      {editingItemId !== null && (
      <Modal visible animationType="slide" transparent onRequestClose={() => setEditingItemId(null)}>
        <View style={styles.modalBackdrop}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setEditingItemId(null)} />
          <SwipeSheet onClose={() => setEditingItemId(null)} showHandle={false}>
          <View style={[styles.modalSheet, { backgroundColor: theme.bgElevated, borderColor: theme.border, paddingTop: 10 }]}>
            <View style={{ alignItems: 'center', marginBottom: 10 }}>
              <View style={{ width: 36, height: 4, borderRadius: 2, backgroundColor: theme.borderStrong }} />
            </View>
            <Text style={[styles.modalTitle, { color: theme.text }]}>
              Edit Limits · {db.blockedItems.find((i) => i.id === editingItemId)?.name ?? 'App'}
            </Text>

            <Text style={[styles.inputLabel, { color: theme.textSecondary, marginTop: 12 }]}>
              Quick preset (0 = Full Block immediately)
            </Text>
            <View style={styles.catalogWrap}>
              {[
                { label: 'Full Block', val: '0' },
                { label: '15m/day', val: '15' },
                { label: '30m/day', val: '30' },
                { label: '45m/day', val: '45' },
                { label: '60m/day', val: '60' },
              ].map((p) => {
                const active = editDailyLimit === p.val;
                return (
                  <Pressable
                    key={p.val}
                    onPress={() => {
                      hapticTap('light');
                      setEditDailyLimit(p.val);
                    }}
                    style={[
                      styles.catalogChip,
                      {
                        backgroundColor: active ? theme.primary : theme.surfaceAlt,
                        borderColor: active ? theme.primary : theme.border,
                      },
                    ]}
                  >
                    <Text
                      style={{
                        fontSize: 12,
                        fontWeight: '700',
                        color: active ? theme.primaryText : theme.text,
                      }}
                    >
                      {p.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <BentoHousing>
              <View style={{ flexDirection: 'row', gap: 1 }}>
                <BentoStepperCell
                  label="DAILY MIN"
                  value={parseInt(editDailyLimit, 10) || 0}
                  unit="m"
                  min={0}
                  max={240}
                  step={5}
                  onChange={(n) => setEditDailyLimit(String(n))}
                />
                <BentoStepperCell
                  label="OPENS/DAY"
                  value={parseInt(editLaunchLimit, 10) || 0}
                  unit="×"
                  min={0}
                  max={30}
                  step={1}
                  onChange={(n) => setEditLaunchLimit(String(n))}
                />
                <BentoStepperCell
                  label="CAP/OPEN"
                  value={parseInt(editSessionCap, 10) || 0}
                  unit="m"
                  min={0}
                  max={60}
                  step={2}
                  onChange={(n) => setEditSessionCap(String(n))}
                />
              </View>
            </BentoHousing>

            {/* Smart Scroll & Reels Budget */}
            <View style={{ marginTop: 12, gap: 6 }}>
              <Text style={[styles.inputLabel, { color: theme.textSecondary }]}>
                Daily Reels / Swipe Budget (0 = unlimited)
              </Text>
              <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
                <TextInput
                  value={editSwipeBudget}
                  onChangeText={setEditSwipeBudget}
                  keyboardType="number-pad"
                  placeholder="0"
                  placeholderTextColor={theme.textMuted}
                  style={[styles.input, { backgroundColor: theme.surface, color: theme.text, borderColor: theme.border, width: 78 }]}
                />
                {[
                  { label: 'OFF', v: '0' },
                  { label: '10', v: '10' },
                  { label: '25', v: '25' },
                  { label: '50', v: '50' },
                  { label: '100', v: '100' },
                ].map((preset) => {
                  const active = editSwipeBudget === preset.v;
                  return (
                    <Pressable
                      key={preset.label}
                      onPress={() => setEditSwipeBudget(preset.v)}
                      style={{
                        flex: 1,
                        height: 36,
                        borderRadius: 8,
                        borderWidth: 1,
                        borderColor: active ? theme.primary : theme.border,
                        backgroundColor: active ? theme.primary : theme.surface,
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      <Text style={{ fontSize: 10, fontWeight: '800', color: active ? theme.primaryText : theme.textSecondary }}>
                        {preset.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <View style={{ marginTop: 12 }}>
              <Text style={{ fontSize: 10, fontWeight: '800', letterSpacing: 1.0, marginBottom: 6, color: theme.textMuted }}>
                OPEN THIS INSTEAD (SUBSTITUTE APP)
              </Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                {[
                  { name: 'None', pkg: '' },
                  { name: 'Notes', pkg: 'com.google.android.keep' },
                  { name: 'Kindle', pkg: 'com.amazon.kindle' },
                  { name: 'Calendar', pkg: 'com.google.android.calendar' },
                  { name: 'Calc', pkg: 'com.google.android.calculator' },
                ].map((opt) => {
                  const active = editRedirectPkg === opt.pkg;
                  return (
                    <Pressable
                      key={opt.name}
                      onPress={() => {
                        setEditRedirectPkg(opt.pkg);
                        setEditRedirectName(opt.pkg ? opt.name : '');
                      }}
                      style={{
                        paddingHorizontal: 10,
                        paddingVertical: 7,
                        borderRadius: 8,
                        borderWidth: 1,
                        backgroundColor: active ? theme.primary : theme.surfaceAlt,
                        borderColor: active ? theme.primary : theme.border,
                      }}
                    >
                      <Text style={{ fontSize: 10, fontWeight: '800', color: active ? theme.primaryText : theme.textSecondary }}>
                        {opt.name}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <Button title="Save Limits" fullWidth onPress={handleSaveEditedLimits} style={{ marginTop: 16 }} />
          </View>
          </SwipeSheet>
        </View>
      </Modal>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { paddingHorizontal: Spacing.md, paddingTop: Spacing.sm },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: Spacing.md,
    paddingHorizontal: 2,
  },
  title: { fontSize: 20, fontWeight: '900', letterSpacing: 2.2 },
  subtitle: { fontSize: 10, fontWeight: '700', letterSpacing: 1.0, marginTop: 3 },
  addBtn: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segment: {
    flexDirection: 'row',
    padding: 4,
    borderRadius: 14,
    borderWidth: 1,
    gap: 4,
  },
  segItem: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 9,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  segLabel: { fontSize: 10, fontWeight: '800', letterSpacing: 0.8 },
  sep: { height: StyleSheet.hairlineWidth, marginVertical: 4 },
  emptyCard: { alignItems: 'center', paddingVertical: 28, gap: 10 },
  emptyTitle: { fontSize: 16, fontWeight: '700' },
  emptySub: { fontSize: 12, textAlign: 'center', lineHeight: 18, paddingHorizontal: 12 },
  appTop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  appIcon: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  appName: { fontSize: 15, fontWeight: '700' },
  appPkg: { fontSize: 11, marginTop: 2 },
  metaChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 10 },
  bentoPair: { flexDirection: 'row', gap: 8, marginTop: 8 },
  ruledHousing: { borderRadius: Radius.lg, borderWidth: 1, overflow: 'hidden', gap: 1 },
  ruledRow: { flexDirection: 'row', gap: 1 },
  ruledCell: { flex: 1, padding: 14 },
  bentoTile: { flex: 1, padding: 14 },
  bentoTileTitle: { fontSize: 14, fontWeight: '800', marginTop: 10, letterSpacing: -0.2 },
  bentoTileSub: { fontSize: 10, fontWeight: '600', marginTop: 2 },
  controlsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 12 },
  bentoControl: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 10,
    paddingHorizontal: 8,
  },
  bentoControlTxt: { fontSize: 9, fontWeight: '800', letterSpacing: 0.7 },
  controlsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 },
  miniToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: Radius.pill,
    borderWidth: 1,
  },
  appFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  statusDot: { width: 7, height: 7, borderRadius: 4 },
  inputLabel: { fontSize: 12, fontWeight: '600', marginBottom: 6 },
  typeRow: { flexDirection: 'row', gap: 8, marginBottom: 10 },
  inlineAdd: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  input: {
    height: 42,
    borderRadius: Radius.md,
    borderWidth: 1,
    paddingHorizontal: 12,
    fontSize: 14,
  },
  vaultActions: { flexDirection: 'row', gap: 10 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.68)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    borderTopWidth: 1,
    padding: Spacing.xl,
    paddingBottom: 34,
  },
  modalTitle: { fontSize: 18, fontWeight: '800' },
  catalogWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  catalogChip: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: Radius.pill, borderWidth: 1 },
  scannedRow: { paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth },
  tripleRow: { flexDirection: 'row', gap: 8, marginTop: 10 },
});
