import React, { useEffect, useMemo, useRef, useState } from 'react';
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
import {
  ArrowUpRight,
  BarChart3,
  CalendarClock,
  Headphones,
  Lock,
  Play,
  Search,
  Settings,
  ShieldBan,
  Sparkles,
  Timer,
  X,
  Zap,
} from 'lucide-react-native';
import { useRouter } from 'expo-router';
import { useNowMinBucket, usePeak, usePeakTimerStatus } from '@/context/PeakContext';
import { hasMorningGateCleared, isTimeWithinWindow } from '@/utils/time';
import { Radius } from '@/constants/theme';

type SearchCategory = 'all' | 'action' | 'focus' | 'block' | 'stats' | 'pro';

interface SearchEntry {
  id: string;
  title: string;
  subtitle: string;
  category: Exclude<SearchCategory, 'all'>;
  keywords: string;
  Icon: typeof Play;
  route?: string;
  action?: () => void;
}

interface QuickSearchModalProps {
  visible: boolean;
  onClose: () => void;
}

const CATEGORIES: { id: SearchCategory; label: string }[] = [
  { id: 'all', label: 'ALL' },
  { id: 'action', label: 'ACTIONS' },
  { id: 'focus', label: 'FOCUS' },
  { id: 'block', label: 'BLOCK' },
  { id: 'stats', label: 'STATS' },
  { id: 'pro', label: 'PRO' },
];

export const QuickSearchModal: React.FC<QuickSearchModalProps> = React.memo(
  function QuickSearchModal({ visible, onClose }) {
    if (!visible) return null;
    return <QuickSearchModalContent visible={visible} onClose={onClose} />;
  }
);

const QuickSearchModalContent: React.FC<QuickSearchModalProps> = React.memo(
  function QuickSearchModalContent({ visible, onClose }) {
    const router = useRouter();
    const nowMinBucket = useNowMinBucket();
    const nowMs = nowMinBucket * 60_000;
    const timer = usePeakTimerStatus();
    const {
      db,
      theme,
      startFocusSession,
      startQuickBlock,
      updateSettings,
      updateBlockedItem,
      updateAutomationRule,
      hapticTap,
    } = usePeak();
    const isLocked =
      db.settings.lockdownActive && !!db.settings.lockdownUntil && db.settings.lockdownUntil > nowMs;
    const isQuickActive =
      db.settings.quickBlockActive && !!db.settings.quickBlockUntil && db.settings.quickBlockUntil > nowMs;
    const isNightCurfew =
      !!db.settings.nightCurfewEnabled &&
      isTimeWithinWindow(db.settings.nightCurfewStart ?? '23:00', db.settings.nightCurfewEnd ?? '07:00', new Date(nowMs));
    const isMorningGate =
      !!db.settings.morningDopamineGateEnabled &&
      !hasMorningGateCleared(db.sessions, db.timetableBlocks, new Date(nowMs));
    const isShieldProtected =
      isLocked ||
      isQuickActive ||
      (timer.isRunning && timer.phase === 'focus') ||
      isNightCurfew ||
      isMorningGate ||
      !!db.settings.earnedOnlyAccessEnabled;
    const needsRulesGate =
      db.settings.biometricLockEnabled || (db.settings.parentModeEnabled && !!db.settings.pinHash);
    const [query, setQuery] = useState('');
    const [category, setCategory] = useState<SearchCategory>('all');
    const [listReady, setListReady] = useState(false);
    const inputRef = useRef<React.ComponentRef<typeof TextInput>>(null);

    const focusInputNow = () => {
      inputRef.current?.focus();
    };

    const navigateToRoute = React.useCallback(
      (target: string) => {
        if (target.startsWith('/(tabs)')) {
          router.navigate(target as never);
        } else {
          router.push(target as never);
        }
      },
      [router]
    );

    useEffect(() => {
      if (!visible) {
        setListReady(false);
        return;
      }
      const raf = requestAnimationFrame(() => {
        focusInputNow();
        setListReady(true);
      });
      const t = setTimeout(focusInputNow, 45);
      return () => {
        cancelAnimationFrame(raf);
        clearTimeout(t);
      };
    }, [visible]);

    const entries = useMemo<SearchEntry[]>(
      () => [
        {
          id: 'act_25m',
          title: '25m Focus',
          subtitle: 'Start Pomodoro now',
          category: 'action',
          keywords: 'timer start pomodoro 25m focus session work',
          Icon: Play,
          action: () => {
            startFocusSession({ label: '25M POMO', mode: 'pomodoro', focusMin: 25, breakMin: 5, cyclesTarget: 4 });
            navigateToRoute('/(tabs)/focus');
          },
        },
        {
          id: 'act_qb30',
          title: 'Lock 30m',
          subtitle: 'Block distractions now',
          category: 'action',
          keywords: 'quick block lock 30m instant shield apps',
          Icon: Zap,
          action: () => startQuickBlock(30),
        },
        {
          id: 'act_45m',
          title: '45m Deep',
          subtitle: 'Uninterrupted study block',
          category: 'action',
          keywords: 'timer start 45m deep study work session',
          Icon: Timer,
          action: () => {
            startFocusSession({ label: '45M DEEP', mode: 'custom', focusMin: 45, breakMin: 5, cyclesTarget: 1 });
            navigateToRoute('/(tabs)/focus');
          },
        },
        {
          id: 'act_lofi',
          title: 'Lo-Fi Studio',
          subtitle: '5 loops + your songs',
          category: 'action',
          keywords: 'music lofi piano pad guitar sunset upload mp3 song audio sound',
          Icon: Headphones,
          route: '/sounds',
        },
        {
          id: 'blk_apps',
          title: 'App Blocker',
          subtitle: 'Limits, Reels & filters',
          category: 'block',
          keywords: 'block apps instagram youtube tiktok games social limit swipe budget',
          Icon: ShieldBan,
          route: '/(tabs)/block',
        },
        {
          id: 'blk_web',
          title: 'Websites',
          subtitle: 'URLs & keyword blocks',
          category: 'block',
          keywords: 'website url domain keyword chrome browser block',
          Icon: ShieldBan,
          route: '/(tabs)/block?tab=web',
        },
        {
          id: 'blk_notif',
          title: 'Notification Vault',
          subtitle: 'Held alerts & digest',
          category: 'block',
          keywords: 'notifications held vault silent alerts',
          Icon: ShieldBan,
          route: '/(tabs)/block?tab=vault',
        },
        {
          id: 'pro_encrypted_vault',
          title: 'Private Vault',
          subtitle: 'Zero-knowledge encrypted notes',
          category: 'pro',
          keywords: 'vault encrypted zero knowledge password secret key notes journal offline',
          Icon: Lock,
          route: '/vault',
        },
        {
          id: 'blk_screen',
          title: 'Block Screen',
          subtitle: 'Mirror mode & burn cost',
          category: 'block',
          keywords: 'mirror camera burn money counter unlock screen pin',
          Icon: ShieldBan,
          route: '/block-screen',
        },
        {
          id: 'foc_hub',
          title: 'Focus Timer',
          subtitle: 'Flip-lock, tasks & habits',
          category: 'focus',
          keywords: 'focus timer flip lock phone down sensor tasks habits planner',
          Icon: Timer,
          route: '/(tabs)/focus',
        },
        {
          id: 'foc_planner',
          title: 'Study Planner',
          subtitle: 'Timetable & deadlines',
          category: 'focus',
          keywords: 'planner timetable schedule semester exam reading list notes',
          Icon: CalendarClock,
          route: '/planner',
        },
        {
          id: 'foc_rules',
          title: 'Rules & Sleep-Lock',
          subtitle: 'Profiles & smart triggers',
          category: 'focus',
          keywords: 'rules profiles lockdown schedule automation gps wifi exam sleep lock nightstand',
          Icon: CalendarClock,
          route: '/(tabs)/rules',
        },
        {
          id: 'sts_main',
          title: 'Stats & Heat-Map',
          subtitle: 'Charts, PDF & CSV',
          category: 'stats',
          keywords: 'stats analytics heatmap chart pdf csv report export receipt',
          Icon: BarChart3,
          route: '/(tabs)/stats',
        },
        {
          id: 'sts_drains',
          title: 'Time Drains',
          subtitle: 'Top cost & danger hour',
          category: 'stats',
          keywords: 'time thief drain cost urge forecast multiplier focus debt scroll activity black box comeback',
          Icon: BarChart3,
          route: '/(tabs)/stats',
        },
        {
          id: 'pro_hub',
          title: 'Pro Suite',
          subtitle: 'Templates, QR & duels',
          category: 'pro',
          keywords: 'pro suite templates anti bypass auto dnd battery shield break glass breathing qr share duel wallpaper',
          Icon: Sparkles,
          route: '/pro-hub',
        },
        {
          id: 'pro_planner',
          title: 'Study Hub & Timetable',
          subtitle: '7D grid, MD/PDF/ICS import',
          category: 'focus',
          keywords: 'timetable schedule planner import md pdf ics routine preset 7d grid adherence shift',
          Icon: CalendarClock,
          route: '/planner',
        },
        {
          id: 'pro_labs',
          title: 'Peak Labs',
          subtitle: 'Nearby rooms & NFC',
          category: 'pro',
          keywords: 'labs nearby room bluetooth nfc flashcard time capsule mountain shutdown desk mode',
          Icon: Sparkles,
          route: '/futuristic',
        },
        {
          id: 'pro_settings',
          title: 'Settings',
          subtitle: 'Sounds, PIN & updates',
          category: 'pro',
          keywords: 'settings theme black notification sound tuturu pulse alert pin fingerprint backup update apk',
          Icon: Settings,
          route: '/settings',
        },
        {
          id: 'pro_guide',
          title: 'App Guide',
          subtitle: '3-step setup manual',
          category: 'pro',
          keywords: 'guide help tutorial manual setup permissions',
          Icon: Sparkles,
          route: '/guide',
        },
        {
          id: 'pro_onboard',
          title: 'Replay Intro',
          subtitle: 'First-launch walkthrough',
          category: 'pro',
          keywords: 'onboarding setup intro replay permissions',
          Icon: Sparkles,
          route: '/onboarding',
        },
      ],
      [navigateToRoute, startFocusSession, startQuickBlock]
    );

    const filtered = useMemo(() => {
      const q = query.trim().toLowerCase();
      const base = entries.filter((e) => {
        if (category !== 'all' && e.category !== category) return false;
        if (!q) return true;
        return (
          e.title.toLowerCase().includes(q) ||
          e.subtitle.toLowerCase().includes(q) ||
          e.keywords.includes(q)
        );
      });
      if (!q) return base;

      const live: SearchEntry[] = [];
      for (const p of db.profiles) {
        if (category !== 'all' && category !== 'focus' && category !== 'action') continue;
        if (p.name.toLowerCase().includes(q) || p.mode.toLowerCase().includes(q)) {
          const isActive = db.settings.activeProfileId === p.id;
          live.push({
            id: `live_prof_${p.id}`,
            title: p.name,
            subtitle: isActive
              ? isShieldProtected
                ? 'Active profile · Protected'
                : 'Active profile · Tap to disable'
              : 'Profile · Tap to activate',
            category: 'focus',
            keywords: p.name.toLowerCase(),
            Icon: Zap,
            action: () => {
              if (needsRulesGate) {
                Alert.alert('Rules Locked', 'Open the Rules tab and authenticate to change Focus Profiles.');
                return;
              }
              if (isShieldProtected && isActive) {
                Alert.alert('Rule Protected', 'Cannot disable an active profile while a shield or focus session is active.');
                return;
              }
              updateSettings({ activeProfileId: isActive ? null : p.id });
            },
          });
        }
      }
      const sharedCapMin = db.settings.sharedDailyBudgetMin ?? 0;
      const sharedUsedSec = db.blockedItems.reduce(
        (acc, it) => (it.type === 'app' && it.isEnabled && !it.isWhitelisted ? acc + (it.usedTodaySec || 0) : acc),
        0
      );
      const sharedExhausted = sharedCapMin > 0 && sharedUsedSec >= sharedCapMin * 60;
      for (const b of db.blockedItems) {
        if (category !== 'all' && category !== 'block') continue;
        if (b.name.toLowerCase().includes(q) || b.identifier.toLowerCase().includes(q)) {
          const quotaLocked =
            b.type === 'app' &&
            b.isEnabled &&
            !b.isWhitelisted &&
            ((b.dailyLimitMin > 0 && (b.usedTodaySec || 0) >= b.dailyLimitMin * 60) ||
              (b.launchLimit > 0 && (b.launchesToday || 0) >= b.launchLimit) ||
              sharedExhausted);
          live.push({
            id: `live_blk_${b.id}`,
            title: b.name,
            subtitle: `${b.isEnabled ? 'Blocked' : 'Paused'} · ${(isShieldProtected || quotaLocked) && b.isEnabled ? 'Protected' : `Tap to ${b.isEnabled ? 'pause' : 'enable'}`}`,
            category: 'block',
            keywords: b.identifier.toLowerCase(),
            Icon: ShieldBan,
            action: () => {
              if ((isShieldProtected || quotaLocked) && b.isEnabled) {
                Alert.alert('Rule Protected', 'Cannot pause a blocked rule while an active shield, focus session, or daily limit is active.');
                return;
              }
              if (b.isEnabled && db.settings.delayedChangesEnabled) {
                Alert.alert('24h Delay Active', 'Open the Block tab to queue a 24h delayed pause for this rule.');
                return;
              }
              updateBlockedItem(b.id, { isEnabled: !b.isEnabled });
            },
          });
        }
        if (live.length >= 8) break;
      }
      for (const t of db.tasks) {
        if (t.completedAt) continue;
        if (category !== 'all' && category !== 'focus' && category !== 'action') continue;
        if (t.title.toLowerCase().includes(q)) {
          live.push({
            id: `live_task_${t.id}`,
            title: t.title,
            subtitle: `Task · Tap to start ${t.estimatedMinutes || 25}m focus`,
            category: 'focus',
            keywords: t.title.toLowerCase(),
            Icon: Play,
            action: () => {
              startFocusSession({
                label: t.title.toUpperCase().slice(0, 18),
                mode: 'pomodoro',
                focusMin: t.estimatedMinutes || 25,
                breakMin: 5,
                cyclesTarget: 1,
                taskId: t.id,
              });
              navigateToRoute('/(tabs)/focus');
            },
          });
        }
        if (live.length >= 10) break;
      }
      for (const r of db.automationRules) {
        if (category !== 'all' && category !== 'action') continue;
        if (r.name.toLowerCase().includes(q)) {
          live.push({
            id: `live_rule_${r.id}`,
            title: r.name,
            subtitle: `${r.enabled ? 'Rule ON' : 'Rule OFF'} · ${isShieldProtected && r.enabled ? 'Protected' : 'Tap to toggle'}`,
            category: 'action',
            keywords: r.name.toLowerCase(),
            Icon: CalendarClock,
            action: () => {
              if (needsRulesGate) {
                Alert.alert('Rules Locked', 'Open the Rules tab and authenticate to modify automation rules.');
                return;
              }
              if (isShieldProtected && r.enabled) {
                Alert.alert('Rule Protected', 'Cannot disable an automation rule while a shield or focus session is active.');
                return;
              }
              updateAutomationRule(r.id, { enabled: !r.enabled });
            },
          });
        }
        if (live.length >= 12) break;
      }
      return [...live, ...base];
    }, [
      entries,
      query,
      category,
      isShieldProtected,
      needsRulesGate,
      db.profiles,
      db.settings.activeProfileId,
      db.settings.delayedChangesEnabled,
      db.settings.sharedDailyBudgetMin,
      db.blockedItems,
      db.tasks,
      db.automationRules,
      updateSettings,
      updateBlockedItem,
      updateAutomationRule,
      startFocusSession,
      navigateToRoute,
    ]);

    const handleSelect = (entry: SearchEntry) => {
      hapticTap('medium');
      inputRef.current?.blur();
      setQuery('');
      onClose();
      setTimeout(() => {
        if (entry.action) entry.action();
        else if (entry.route) navigateToRoute(entry.route);
      }, 90);
    };

    const handleClose = () => {
      setQuery('');
      onClose();
    };

    return (
      <Modal
        visible={visible}
        animationType="none"
        statusBarTranslucent
        transparent
        onShow={focusInputNow}
        onRequestClose={handleClose}
      >
        <View style={styles.backdrop}>
          <Pressable style={StyleSheet.absoluteFill} onPress={handleClose} />
          <SafeAreaView style={styles.sheetWrap} pointerEvents="box-none">
            <View
              style={[
                styles.sheet,
                {
                  backgroundColor: theme.isDark ? '#09090B' : '#FFFFFF',
                  borderColor: theme.borderStrong,
                },
              ]}
            >
              {/* Clean Borderless Command Input */}
              <View style={[styles.inputRow, { borderBottomColor: theme.border }]}>
                <Search size={17} color={theme.textMuted} />
                <TextInput
                  ref={inputRef}
                  autoFocus
                  value={query}
                  onChangeText={setQuery}
                  placeholder="Jump to any feature or action..."
                  placeholderTextColor={theme.textMuted}
                  underlineColorAndroid="transparent"
                  style={[
                    styles.input,
                    { color: theme.text },
                    Platform.OS === 'web' && ({ outlineStyle: 'none' } as never),
                  ]}
                  returnKeyType="search"
                />
                <Pressable
                  onPress={query.length > 0 ? () => setQuery('') : handleClose}
                  hitSlop={8}
                  style={[
                    styles.escBtn,
                    { backgroundColor: theme.surfaceAlt, borderColor: theme.border },
                  ]}
                >
                  <X size={13} color={theme.textSecondary} />
                </Pressable>
              </View>

              {/* Balanced Category Filter Strip */}
              <View style={styles.chipsRow}>
                {CATEGORIES.map((c) => {
                  const active = category === c.id;
                  return (
                    <Pressable
                      key={c.id}
                      onPress={() => {
                        hapticTap('light');
                        setCategory(c.id);
                      }}
                      style={[
                        styles.chip,
                        {
                          backgroundColor: active ? theme.primary : theme.surfaceAlt,
                          borderColor: active ? theme.primary : theme.border,
                        },
                      ]}
                    >
                      <Text
                        style={{
                          fontSize: 8.5,
                          fontWeight: '900',
                          letterSpacing: 0.6,
                          color: active ? theme.primaryText : theme.textMuted,
                        }}
                      >
                        {c.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              {/* 2-Column Bento Command Grid (deferred 1 frame so keyboard opens first) */}
              <ScrollView
                style={{ maxHeight: 380 }}
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator={false}
                removeClippedSubviews={Platform.OS === 'android'}
                contentContainerStyle={styles.gridContent}
              >
                {!listReady ? null : filtered.length === 0 ? (
                  <Text style={[styles.empty, { color: theme.textMuted }]}>
                    No match for “{query}”
                  </Text>
                ) : (
                  <View style={styles.bentoGrid}>
                    {filtered.map((item, idx) => {
                      const featured = !query.trim() && category === 'all' && idx === 0;
                      const Icon = item.Icon;
                      return (
                        <Pressable
                          key={item.id}
                          onPress={() => handleSelect(item)}
                          style={({ pressed }) => [
                            styles.tile,
                            {
                              backgroundColor: featured
                                ? theme.primary
                                : pressed
                                ? theme.surfacePressed
                                : theme.surface,
                              borderColor: featured ? theme.primary : theme.border,
                            },
                          ]}
                        >
                          <View style={styles.tileTop}>
                            <Icon
                              size={15}
                              color={featured ? theme.primaryText : theme.text}
                              strokeWidth={2.2}
                            />
                            <ArrowUpRight
                              size={13}
                              color={featured ? theme.primaryText : theme.textMuted}
                            />
                          </View>
                          <View style={{ marginTop: 14 }}>
                            <Text
                              style={[
                                styles.tileTitle,
                                { color: featured ? theme.primaryText : theme.text },
                              ]}
                              numberOfLines={1}
                            >
                              {item.title}
                            </Text>
                            <Text
                              style={[
                                styles.tileSub,
                                {
                                  color: featured ? theme.primaryText : theme.textMuted,
                                  opacity: featured ? 0.68 : 1,
                                },
                              ]}
                              numberOfLines={1}
                            >
                              {item.subtitle}
                            </Text>
                          </View>
                        </Pressable>
                      );
                    })}
                  </View>
                )}
              </ScrollView>
            </View>
          </SafeAreaView>
        </View>
      </Modal>
    );
  }
);

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.82)',
    justifyContent: 'flex-start',
  },
  sheetWrap: {
    paddingHorizontal: 14,
    paddingTop: 26,
  },
  sheet: {
    borderRadius: 26,
    borderWidth: 1,
    overflow: 'hidden',
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    height: 54,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  input: {
    flex: 1,
    fontSize: 14,
    fontWeight: '600',
    paddingVertical: 0,
    borderWidth: 0,
  },
  escBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipsRow: {
    flexDirection: 'row',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  chip: {
    flex: 1,
    paddingVertical: 6,
    borderRadius: Radius.pill,
    borderWidth: 1,
    alignItems: 'center',
  },
  gridContent: {
    paddingHorizontal: 12,
    paddingBottom: 14,
  },
  bentoGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  tile: {
    width: '48.6%',
    borderRadius: 18,
    borderWidth: 1,
    padding: 13,
    justifyContent: 'space-between',
  },
  tileTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  tileTitle: {
    fontSize: 13.5,
    fontWeight: '800',
    letterSpacing: -0.2,
  },
  tileSub: {
    fontSize: 10.5,
    marginTop: 2,
  },
  empty: {
    fontSize: 13,
    textAlign: 'center',
    paddingVertical: 30,
  },
});
