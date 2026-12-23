import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AppState,
  BackHandler,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Briefcase,
  Check,
  CheckCircle2,
  ChevronRight,
  Circle,
  Lock,
  Minus,
  Moon,
  Plus,
  Shield,
  ShieldCheck,
  Smartphone,
  Sun,
  WifiOff,
} from 'lucide-react-native';
import { usePeak } from '@/context/PeakContext';
import { BentoCell, BentoHousing, Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { IndexLabel, PulseDot, SegmentedMeter } from '@/components/ui/HudPrimitives';
import { AccentSwatchBar } from '@/components/ui/AccentSwatchBar';
import { ANDROID_APP_CATALOG } from '@/constants/catalog';
import { PeakNative, NativePermissionStatus } from '@/modules/peak-blocker/src';
import { Radius, Spacing } from '@/constants/theme';

const TOTAL_STEPS = 5;

const STEP_META = [
  { index: '01', label: 'WELCOME' },
  { index: '02', label: 'DAILY TARGET' },
  { index: '03', label: 'FOCUS MODE' },
  { index: '04', label: 'APP GUARD' },
  { index: '05', label: 'PERMISSIONS' },
] as const;

const ONBOARDING_PROFILES: {
  id: string | null;
  name: string;
  tag: string;
  desc: string;
  Icon: typeof BookOpen;
}[] = [
  { id: 'prof_study', name: 'Study', tag: 'BLOCK MODE', desc: 'Blocks social & video distractions during study.', Icon: BookOpen },
  { id: 'prof_work', name: 'Work', tag: 'BLOCK MODE', desc: 'Keeps work hours clean without interrupting tools.', Icon: Briefcase },
  { id: 'prof_exam', name: 'Exam', tag: 'STRICT', desc: 'Tighter protection for high-stakes exam prep.', Icon: Shield },
  { id: null, name: 'Decide later', tag: 'STANDBY', desc: 'Pick or customize modes anytime in Rules.', Icon: Circle },
];

const APP_FILTER_TABS = ['ALL', 'REELS', 'SOCIAL', 'VIDEO', 'STREAMING'] as const;
type AppFilterTab = (typeof APP_FILTER_TABS)[number];

export default function OnboardingScreen() {
  const router = useRouter();
  const { theme, db, updateSettings, addBlockedItem, hapticTap } = usePeak();
  const [step, setStep] = useState(0);

  const [goalMin, setGoalMin] = useState(db.settings.dailyGoalMinutes || 120);
  const [sharedBudgetMin, setSharedBudgetMin] = useState<number>(db.settings.sharedDailyBudgetMin ?? 60);
  const [morningGateOn, setMorningGateOn] = useState<boolean>(!!db.settings.morningDopamineGateEnabled);
  const [nightCurfewOn, setNightCurfewOn] = useState<boolean>(!!db.settings.nightCurfewEnabled);
  const [earnedOnlyOn, setEarnedOnlyOn] = useState<boolean>(!!db.settings.earnedOnlyAccessEnabled);
  const [relapseLockOn, setRelapseLockOn] = useState<boolean>(!!db.settings.relapseLockdownEnabled);
  const [selectedProfileId, setSelectedProfileId] = useState<string | null>(
    db.settings.activeProfileId ?? 'prof_study'
  );
  const [selectedPkgs, setSelectedPkgs] = useState<string[]>([]);
  const [appFilter, setAppFilter] = useState<AppFilterTab>('ALL');
  const [perms, setPerms] = useState<NativePermissionStatus>(() => PeakNative.getPermissionStatus());
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);

  const goToStep = useCallback(
    (next: number) => {
      const clamped = Math.max(0, Math.min(TOTAL_STEPS - 1, next));
      if (clamped === step) return;
      setStep(clamped);
      scrollRef.current?.scrollTo({ y: 0, animated: false });
    },
    [step]
  );

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (step > 0) {
        goToStep(step - 1);
        return true;
      }
      // Prevent popping back to (tabs) on initial setup
      return !db.settings.onboardingDone;
    });
    return () => sub.remove();
  }, [step, goToStep, db.settings.onboardingDone]);

  useEffect(() => {
    if (step !== 4) return;
    const refresh = () => setPerms(PeakNative.getPermissionStatus());
    refresh();
    let id: ReturnType<typeof setInterval> | null = null;
    const start = () => {
      if (id) return;
      id = setInterval(refresh, 2000);
    };
    const stop = () => {
      if (id) {
        clearInterval(id);
        id = null;
      }
    };
    if (AppState.currentState === 'active') start();
    const sub = AppState.addEventListener('change', (next) => {
      if (next === 'active') {
        refresh();
        start();
      } else {
        stop();
      }
    });
    return () => {
      stop();
      sub.remove();
    };
  }, [step]);

  const togglePkg = (pkg: string) => {
    hapticTap('light');
    setSelectedPkgs((prev) => (prev.includes(pkg) ? prev.filter((p) => p !== pkg) : [...prev, pkg]));
  };

  const finish = () => {
    for (const pkg of selectedPkgs) {
      const tpl = ANDROID_APP_CATALOG.find((a) => a.identifier === pkg);
      if (tpl) {
        addBlockedItem({
          type: 'app',
          name: tpl.name,
          identifier: tpl.identifier,
          category: tpl.category,
          dailyLimitMin: tpl.suggestedLimitMin,
          blockReels: tpl.supportsReels,
          blockExplore: tpl.supportsExplore,
        });
      }
    }
    updateSettings({
      onboardingDone: true,
      dailyGoalMinutes: goalMin,
      sharedDailyBudgetMin: sharedBudgetMin,
      morningDopamineGateEnabled: morningGateOn,
      nightCurfewEnabled: nightCurfewOn,
      earnedOnlyAccessEnabled: earnedOnlyOn,
      relapseLockdownEnabled: relapseLockOn,
      activeProfileId: selectedProfileId,
    });
    hapticTap('success');
    router.replace('/(tabs)');
  };

  const permRows: {
    key: keyof NativePermissionStatus;
    title: string;
    desc: string;
    core: boolean;
    settingsType: 'accessibility' | 'usageStats' | 'overlay' | 'notificationListener' | 'deviceAdmin';
  }[] = [
    { key: 'accessibility', title: 'Accessibility Service', desc: 'Blocks apps, Reels/Shorts & browser links offline', core: true, settingsType: 'accessibility' },
    { key: 'usageStats', title: 'Usage Access', desc: 'Reads real screen time for daily limits & stats', core: true, settingsType: 'usageStats' },
    { key: 'overlay', title: 'Display Over Apps', desc: 'Shows the shield screen over blocked apps', core: true, settingsType: 'overlay' },
    { key: 'notificationListener', title: 'Notification Access', desc: 'Holds distracting alerts while you focus', core: false, settingsType: 'notificationListener' },
    { key: 'deviceAdmin', title: 'Uninstall Protection', desc: 'Optional lock during strict focus sessions', core: false, settingsType: 'deviceAdmin' },
  ];

  const grantedCount = Object.values(perms).filter(Boolean).length;
  const coreGrantedCount = [perms.accessibility, perms.usageStats, perms.overlay].filter(Boolean).length;
  const allCoreReady = coreGrantedCount === 3;

  const filteredApps = useMemo(() => {
    if (appFilter === 'ALL') return ANDROID_APP_CATALOG;
    if (appFilter === 'REELS') return ANDROID_APP_CATALOG.filter((a) => a.supportsReels);
    if (appFilter === 'VIDEO') {
      return ANDROID_APP_CATALOG.filter((a) => a.category === 'Video' || a.category === 'Short Video');
    }
    return ANDROID_APP_CATALOG.filter((a) => a.category.toUpperCase() === appFilter);
  }, [appFilter]);

  const earnedDailyMin = useMemo(() => {
    const ratioFocus = Math.max(1, db.settings.earnRatioFocusMin || 30);
    const ratioReward = db.settings.earnRatioRewardMin || 10;
    return Math.round((goalMin / ratioFocus) * ratioReward);
  }, [goalMin, db.settings.earnRatioFocusMin, db.settings.earnRatioRewardMin]);

  const invMuted = theme.isDark ? 'rgba(0,0,0,0.62)' : 'rgba(255,255,255,0.68)';
  const invRule = theme.isDark ? 'rgba(0,0,0,0.14)' : 'rgba(255,255,255,0.20)';

  const meta = STEP_META[step];

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.bg }]} edges={['top', 'bottom']}>
      {/* Fixed Top Instrument Header */}
      <View style={[styles.topHeader, { borderBottomColor: theme.border }]}>
        <View style={styles.topRow}>
          <View style={styles.rowCenterGap}>
            <PulseDot size={5} active color={theme.accent} />
            <IndexLabel index={meta.index} label={`OF 0${TOTAL_STEPS} · ${meta.label}`} />
          </View>
          {step < TOTAL_STEPS - 1 ? (
            <Pressable
              onPress={() => {
                hapticTap('light');
                goToStep(TOTAL_STEPS - 1);
              }}
              hitSlop={10}
              style={[styles.skipPill, { borderColor: theme.border, backgroundColor: theme.surface }]}
            >
              <Text style={[styles.skipTxt, { color: theme.textSecondary }]}>SKIP TO SETUP</Text>
            </Pressable>
          ) : (
            <View style={[styles.skipPill, { borderColor: theme.border, backgroundColor: theme.surface }]}>
              <Text style={[styles.skipTxt, { color: theme.accent }]}>{grantedCount}/5 READY</Text>
            </View>
          )}
        </View>

        <View style={styles.stepBarsRow}>
          {STEP_META.map((item, idx) => {
            const filled = idx <= step;
            const isCurrent = idx === step;
            return (
              <Pressable
                key={item.index}
                onPress={() => {
                  if (idx < step) {
                    hapticTap('light');
                    goToStep(idx);
                  }
                }}
                style={[
                  styles.stepBarSeg,
                  {
                    backgroundColor: filled ? theme.primary : theme.surfaceAlt,
                    opacity: isCurrent ? 1 : filled ? 0.65 : 1,
                  },
                ]}
              />
            );
          })}
        </View>
      </View>

      {/* Scrollable Step Body */}
      <ScrollView
        ref={scrollRef}
        style={{ flex: 1 }}
        contentContainerStyle={styles.scroll}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {/* STEP 1 — Welcome & Appearance */}
        {step === 0 && (
          <View style={styles.stepCol}>
            {/* Clean Architectural Hero Card */}
            <Card style={{ width: '100%', paddingVertical: 22, alignItems: 'center' }} borderColor={theme.borderStrong}>
              <View style={[styles.iconFrame, { borderColor: theme.borderStrong }]}>
                <Image
                  source={require('../assets/images/icon.png')}
                  style={{ width: '100%', height: '100%' }}
                  resizeMode="cover"
                />
              </View>
              <Text style={[styles.wordmark, { color: theme.accent }]}>PEAK</Text>
              <Text style={[styles.heroHeadline, { color: theme.text }]}>
                Deep focus. Zero cloud.
              </Text>
              <Text style={[styles.heroSub, { color: theme.textSecondary }]}>
                Every rule, timer, and stat stays strictly on your phone.
              </Text>
            </Card>

            {/* 2×2 Ruled Bento Capability Grid */}
            <BentoHousing style={{ width: '100%' }}>
              <View style={styles.ruledRow}>
                <BentoCell>
                  <WifiOff size={15} color={theme.accent} />
                  <Text style={[styles.bentoTitle, { color: theme.text }]}>100% OFFLINE</Text>
                  <Text style={[styles.bentoSub, { color: theme.textMuted }]}>On-device storage</Text>
                </BentoCell>
                <BentoCell>
                  <Smartphone size={15} color={theme.accent} />
                  <Text style={[styles.bentoTitle, { color: theme.text }]}>PRECISION</Text>
                  <Text style={[styles.bentoSub, { color: theme.textMuted }]}>Blocks Reels & Shorts</Text>
                </BentoCell>
              </View>
              <View style={styles.ruledRow}>
                <BentoCell>
                  <Lock size={15} color={theme.accent} />
                  <Text style={[styles.bentoTitle, { color: theme.text }]}>REAL KEYS</Text>
                  <Text style={[styles.bentoSub, { color: theme.textMuted }]}>QR, Steps, NFC & PIN</Text>
                </BentoCell>
                <BentoCell>
                  <ShieldCheck size={15} color={theme.accent} />
                  <Text style={[styles.bentoTitle, { color: theme.text }]}>SAFETY FIRST</Text>
                  <Text style={[styles.bentoSub, { color: theme.textMuted }]}>Calls & SMS exempt</Text>
                </BentoCell>
              </View>
            </BentoHousing>

            {/* Live Theme & Accent Studio */}
            <Card style={{ width: '100%', gap: 10 }}>
              <View style={styles.rowBetween}>
                <IndexLabel index="UI" label="THEME & ACCENT" />
                <Text style={[styles.metaRight, { color: theme.textMuted }]}>
                  {(db.settings.theme ?? 'system').toUpperCase()}
                </Text>
              </View>
              <View style={{ flexDirection: 'row', gap: 6 }}>
                {(
                  [
                    { id: 'system', label: 'System', Icon: Smartphone },
                    { id: 'dark', label: 'Dark', Icon: Moon },
                    { id: 'light', label: 'Light', Icon: Sun },
                  ] as const
                ).map(({ id, label, Icon }) => {
                  const active = (db.settings.theme ?? 'system') === id;
                  return (
                    <Pressable
                      key={id}
                      onPress={() => {
                        hapticTap('light');
                        updateSettings({ theme: id });
                      }}
                      style={[
                        styles.segBtn,
                        {
                          backgroundColor: active ? theme.primary : theme.surfaceAlt,
                          borderColor: active ? theme.primary : theme.border,
                        },
                      ]}
                    >
                      <Icon size={13} color={active ? theme.primaryText : theme.textMuted} />
                      <Text
                        style={{
                          fontSize: 11.5,
                          fontWeight: '800',
                          color: active ? theme.primaryText : theme.textSecondary,
                        }}
                      >
                        {label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
              <AccentSwatchBar
                value={db.settings.accentPreset ?? 'white'}
                onChange={(id) => updateSettings({ accentPreset: id })}
              />
            </Card>
          </View>
        )}

        {/* STEP 2 — Daily Focus Target & Guardrails */}
        {step === 1 && (
          <View style={styles.stepCol}>
            <View style={{ width: '100%' }}>
              <Text style={[styles.h1Left, { color: theme.text }]}>Daily focus target</Text>
              <Text style={[styles.pLeft, { color: theme.textSecondary }]}>
                Earn up to +{earnedDailyMin}m of free screen time when you hit your goal.
              </Text>
            </View>

            {/* Unified Target Card (Readout + Steppers + Presets) */}
            <Card style={{ width: '100%', gap: 14 }}>
              <View style={styles.rowBetween}>
                <View>
                  <IndexLabel index="TARGET" label="DAILY FOCUS GOAL" />
                  <View style={styles.targetInlineRow}>
                    <Text style={[styles.bigNum, { color: theme.text }]}>
                      {goalMin >= 60
                        ? goalMin % 60 === 0
                          ? `${goalMin / 60}H`
                          : `${(goalMin / 60).toFixed(1)}H`
                        : `${goalMin}M`}
                    </Text>
                    <Text style={[styles.targetMinTag, { color: theme.textMuted }]}>
                      {goalMin} MIN / DAY
                    </Text>
                  </View>
                </View>
                <View style={styles.heroStepperRow}>
                  <Pressable
                    onPress={() => {
                      hapticTap('light');
                      setGoalMin((v) => Math.max(30, v - 15));
                    }}
                    hitSlop={6}
                    style={[styles.heroStepBtn, { borderColor: theme.border, backgroundColor: theme.surfaceAlt }]}
                    accessibilityLabel="Decrease target by 15 minutes"
                  >
                    <Minus size={14} color={theme.text} />
                  </Pressable>
                  <Pressable
                    onPress={() => {
                      hapticTap('light');
                      setGoalMin((v) => Math.min(480, v + 15));
                    }}
                    hitSlop={6}
                    style={[styles.heroStepBtn, { borderColor: theme.border, backgroundColor: theme.surfaceAlt }]}
                    accessibilityLabel="Increase target by 15 minutes"
                  >
                    <Plus size={14} color={theme.text} />
                  </Pressable>
                </View>
              </View>

              <View style={styles.presetGrid}>
                {[60, 90, 120, 180, 240].map((m) => {
                  const active = goalMin === m;
                  return (
                    <Pressable
                      key={m}
                      onPress={() => {
                        hapticTap('light');
                        setGoalMin(m);
                      }}
                      style={[
                        styles.presetChip,
                        {
                          backgroundColor: active ? theme.primary : theme.surfaceAlt,
                          borderColor: active ? theme.primary : theme.border,
                        },
                      ]}
                    >
                      <Text
                        style={{
                          fontSize: 12.5,
                          fontWeight: '800',
                          fontVariant: ['tabular-nums'],
                          color: active ? theme.primaryText : theme.text,
                        }}
                      >
                        {m >= 60 ? `${m / 60}H` : `${m}M`}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </Card>

            {/* Daily App Budget */}
            <Card style={{ width: '100%', gap: 10 }}>
              <View style={styles.rowBetween}>
                <IndexLabel index="LIMIT" label="DAILY APP BUDGET" />
                <Text style={[styles.metaRight, { color: theme.accent }]}>
                  {sharedBudgetMin > 0 ? `${sharedBudgetMin}M TOTAL` : 'OFF'}
                </Text>
              </View>
              <Text style={{ color: theme.textMuted, fontSize: 11.5, lineHeight: 16 }}>
                Once blocked apps combined reach this daily limit, they stay locked until tomorrow.
              </Text>
              <View style={{ flexDirection: 'row', gap: 6 }}>
                {[0, 30, 60, 90].map((m) => {
                  const active = sharedBudgetMin === m;
                  return (
                    <Pressable
                      key={m}
                      onPress={() => {
                        hapticTap('light');
                        setSharedBudgetMin(m);
                      }}
                      style={[
                        styles.budgetPill,
                        {
                          borderColor: active ? theme.primary : theme.border,
                          backgroundColor: active ? theme.primary : theme.surfaceAlt,
                        },
                      ]}
                    >
                      <Text
                        style={{
                          fontSize: 11,
                          fontWeight: '800',
                          fontVariant: ['tabular-nums'],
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

            {/* Optional Protections 2×2 Ruled Grid */}
            <View style={{ width: '100%', gap: 6 }}>
              <View style={styles.sectionHeaderRow}>
                <IndexLabel index="GUARDS" label="OPTIONAL PROTECTIONS" />
                <Text style={[styles.metaRight, { color: theme.textMuted }]}>
                  {[morningGateOn, nightCurfewOn, earnedOnlyOn, relapseLockOn].filter(Boolean).length}/4 ON
                </Text>
              </View>
              <BentoHousing style={{ width: '100%' }}>
                <View style={styles.ruledRow}>
                  <BentoCell
                    inverted={morningGateOn}
                    onPress={() => {
                      hapticTap('light');
                      setMorningGateOn((v) => !v);
                    }}
                  >
                    <View style={styles.rowBetween}>
                      <Text style={[styles.guardLabel, { color: morningGateOn ? theme.primaryText : theme.text }]}>
                        Morning Gate
                      </Text>
                      {morningGateOn ? (
                        <Check size={13} color={theme.primaryText} strokeWidth={3} />
                      ) : (
                        <Circle size={12} color={theme.textMuted} />
                      )}
                    </View>
                    <Text style={[styles.guardSub, { color: morningGateOn ? invMuted : theme.textMuted }]}>
                      Block first thing
                    </Text>
                  </BentoCell>
                  <BentoCell
                    inverted={nightCurfewOn}
                    onPress={() => {
                      hapticTap('light');
                      setNightCurfewOn((v) => !v);
                    }}
                  >
                    <View style={styles.rowBetween}>
                      <Text style={[styles.guardLabel, { color: nightCurfewOn ? theme.primaryText : theme.text }]}>
                        Bedtime Lock
                      </Text>
                      {nightCurfewOn ? (
                        <Check size={13} color={theme.primaryText} strokeWidth={3} />
                      ) : (
                        <Circle size={12} color={theme.textMuted} />
                      )}
                    </View>
                    <Text style={[styles.guardSub, { color: nightCurfewOn ? invMuted : theme.textMuted }]}>
                      11:00 PM – 7:00 AM
                    </Text>
                  </BentoCell>
                </View>
                <View style={styles.ruledRow}>
                  <BentoCell
                    inverted={earnedOnlyOn}
                    onPress={() => {
                      hapticTap('light');
                      setEarnedOnlyOn((v) => !v);
                    }}
                  >
                    <View style={styles.rowBetween}>
                      <Text style={[styles.guardLabel, { color: earnedOnlyOn ? theme.primaryText : theme.text }]}>
                        Earned-Only
                      </Text>
                      {earnedOnlyOn ? (
                        <Check size={13} color={theme.primaryText} strokeWidth={3} />
                      ) : (
                        <Circle size={12} color={theme.textMuted} />
                      )}
                    </View>
                    <Text style={[styles.guardSub, { color: earnedOnlyOn ? invMuted : theme.textMuted }]}>
                      Focus to unlock
                    </Text>
                  </BentoCell>
                  <BentoCell
                    inverted={relapseLockOn}
                    onPress={() => {
                      hapticTap('light');
                      setRelapseLockOn((v) => !v);
                    }}
                  >
                    <View style={styles.rowBetween}>
                      <Text style={[styles.guardLabel, { color: relapseLockOn ? theme.primaryText : theme.text }]}>
                        Relapse Lock
                      </Text>
                      {relapseLockOn ? (
                        <Check size={13} color={theme.primaryText} strokeWidth={3} />
                      ) : (
                        <Circle size={12} color={theme.textMuted} />
                      )}
                    </View>
                    <Text style={[styles.guardSub, { color: relapseLockOn ? invMuted : theme.textMuted }]}>
                      30m cooldown lock
                    </Text>
                  </BentoCell>
                </View>
              </BentoHousing>
            </View>
          </View>
        )}

        {/* STEP 3 — Starting Focus Mode */}
        {step === 2 && (
          <View style={styles.stepCol}>
            <View style={{ width: '100%', marginBottom: 4 }}>
              <Text style={[styles.h1Left, { color: theme.text }]}>Choose your focus mode</Text>
              <Text style={[styles.pLeft, { color: theme.textSecondary }]}>
                Pick a starting mode for your day. You can switch or customize modes anytime in Rules.
              </Text>
            </View>

            <View style={{ width: '100%', gap: 8 }}>
              {ONBOARDING_PROFILES.map((prof) => {
                const active = selectedProfileId === prof.id;
                const Icon = prof.Icon;
                return (
                  <Card
                    key={prof.name}
                    inverted={active}
                    onPress={() => {
                      hapticTap('light');
                      setSelectedProfileId(prof.id);
                    }}
                    style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}
                  >
                    <View
                      style={[
                        styles.profIconBox,
                        {
                          backgroundColor: active
                            ? theme.isDark
                              ? 'rgba(0,0,0,0.16)'
                              : 'rgba(255,255,255,0.20)'
                            : theme.surfaceAlt,
                        },
                      ]}
                    >
                      <Icon size={18} color={active ? theme.primaryText : theme.text} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <View style={styles.rowCenterGap}>
                        <Text style={{ fontSize: 15, fontWeight: '800', color: active ? theme.primaryText : theme.text }}>
                          {prof.name}
                        </Text>
                        <View
                          style={[
                            styles.modeTag,
                            {
                              borderColor: active ? invRule : theme.border,
                            },
                          ]}
                        >
                          <Text
                            style={{
                              fontSize: 8.5,
                              fontWeight: '800',
                              letterSpacing: 0.7,
                              color: active ? invMuted : theme.textMuted,
                            }}
                          >
                            {prof.tag}
                          </Text>
                        </View>
                      </View>
                      <Text
                        style={{
                          fontSize: 11.5,
                          marginTop: 3,
                          lineHeight: 16,
                          color: active ? invMuted : theme.textMuted,
                        }}
                      >
                        {prof.desc}
                      </Text>
                    </View>
                    {active ? (
                      <CheckCircle2 size={18} color={theme.primaryText} />
                    ) : (
                      <Circle size={18} color={theme.textMuted} />
                    )}
                  </Card>
                );
              })}
            </View>
          </View>
        )}

        {/* STEP 4 — App Guard Selection */}
        {step === 3 && (
          <View style={styles.stepCol}>
            <View style={{ width: '100%' }}>
              <Text style={[styles.h1Left, { color: theme.text }]}>Pick apps to guard</Text>
              <Text style={[styles.pLeft, { color: theme.textSecondary }]}>
                Optional — select distracting apps to block or limit right away.
              </Text>
            </View>

            <View style={[styles.rowBetween, { width: '100%' }]}>
              <IndexLabel index="APPS" label={`${selectedPkgs.length} SELECTED`} />
              <Pressable
                onPress={() => {
                  hapticTap('light');
                  if (selectedPkgs.length > 0) {
                    setSelectedPkgs([]);
                  } else {
                    setSelectedPkgs(
                      ANDROID_APP_CATALOG.filter((a) => a.supportsReels).map((a) => a.identifier)
                    );
                  }
                }}
                style={[styles.quickBtn, { borderColor: theme.border, backgroundColor: theme.surface }]}
              >
                <Text style={{ fontSize: 10, fontWeight: '800', letterSpacing: 0.8, color: theme.accent }}>
                  {selectedPkgs.length > 0 ? 'CLEAR ALL' : 'SELECT ALL REELS'}
                </Text>
              </Pressable>
            </View>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.filterRow}
              style={{ width: '100%' }}
            >
              {APP_FILTER_TABS.map((tab) => {
                const active = appFilter === tab;
                return (
                  <Pressable
                    key={tab}
                    onPress={() => {
                      hapticTap('light');
                      setAppFilter(tab);
                    }}
                    style={[
                      styles.filterPill,
                      {
                        backgroundColor: active ? theme.primary : theme.surface,
                        borderColor: active ? theme.primary : theme.border,
                      },
                    ]}
                  >
                    <Text
                      style={{
                        fontSize: 10,
                        fontWeight: '800',
                        letterSpacing: 0.7,
                        color: active ? theme.primaryText : theme.textSecondary,
                      }}
                    >
                      {tab}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            <View style={styles.appsGrid}>
              {filteredApps.map((app) => {
                const selected = selectedPkgs.includes(app.identifier);
                return (
                  <Pressable
                    key={app.identifier}
                    onPress={() => togglePkg(app.identifier)}
                    style={[
                      styles.appTile,
                      {
                        backgroundColor: selected ? theme.primary : theme.surface,
                        borderColor: selected ? theme.primary : theme.border,
                      },
                    ]}
                  >
                    <View style={styles.rowBetween}>
                      <Text
                        style={{
                          fontSize: 13,
                          fontWeight: '800',
                          color: selected ? theme.primaryText : theme.text,
                          flex: 1,
                          paddingRight: 6,
                        }}
                        numberOfLines={1}
                      >
                        {app.name}
                      </Text>
                      {selected ? (
                        <Check size={14} color={theme.primaryText} strokeWidth={3} />
                      ) : (
                        <Circle size={13} color={theme.textMuted} />
                      )}
                    </View>
                    <View style={[styles.rowBetween, { marginTop: 6 }]}>
                      <Text
                        style={{
                          fontSize: 9,
                          fontWeight: '700',
                          letterSpacing: 0.6,
                          color: selected ? invMuted : theme.textMuted,
                        }}
                      >
                        {app.supportsReels ? 'REELS / LIMIT' : app.category.toUpperCase()}
                      </Text>
                      <Text
                        style={{
                          fontSize: 9,
                          fontWeight: '800',
                          fontVariant: ['tabular-nums'],
                          color: selected ? invMuted : theme.textMuted,
                        }}
                      >
                        {app.suggestedLimitMin}m/d
                      </Text>
                    </View>
                  </Pressable>
                );
              })}
            </View>
          </View>
        )}

        {/* STEP 5 — System Permissions Cockpit */}
        {step === 4 && (
          <View style={styles.stepCol}>
            <Card style={{ width: '100%', gap: 10 }} borderColor={allCoreReady ? theme.primary : undefined}>
              <View style={styles.rowBetween}>
                <View style={styles.rowCenterGap}>
                  <PulseDot
                    size={5}
                    active={grantedCount > 0}
                    color={theme.accent}
                  />
                  <IndexLabel index="05" label="SYSTEM PERMISSIONS" />
                </View>
                <View style={[styles.heroPill, { borderColor: theme.border }]}>
                  <Text style={[styles.heroPillTxt, { color: theme.accent }]}>
                    {allCoreReady ? `${grantedCount}/5 READY` : `${coreGrantedCount}/3 CORE`}
                  </Text>
                </View>
              </View>

              <View>
                <Text style={[styles.h1Left, { color: theme.text }]}>
                  {allCoreReady ? 'Core shield armed' : 'Grant device permissions'}
                </Text>
                <Text style={[styles.pLeft, { color: theme.textSecondary }]}>
                  {PeakNative.isAvailable()
                    ? 'Enable the 3 core permissions for full blocking. Notification & Uninstall protection are optional.'
                    : 'Tap each row to review the permissions Peak uses to keep distracting apps blocked offline.'}
                </Text>
              </View>

              <SegmentedMeter value={grantedCount / 5} segments={15} height={6} />
            </Card>

            <View style={{ width: '100%', gap: 8 }}>
              {permRows.map((row, idx) => {
                const granted = perms[row.key];
                return (
                  <Card
                    key={row.key}
                    borderColor={granted ? theme.primary : undefined}
                    onPress={() => PeakNative.openPermissionSettings(row.settingsType)}
                  >
                    <View style={styles.permRow}>
                      {granted ? (
                        <CheckCircle2 size={20} color={theme.primary} />
                      ) : (
                        <Circle size={20} color={theme.textMuted} />
                      )}
                      <View style={{ flex: 1 }}>
                        <View style={styles.rowBetween}>
                          <IndexLabel index={`0${idx + 1}`} label={granted ? 'GRANTED' : 'TAP TO ENABLE'} />
                          <View
                            style={[
                              styles.modeTag,
                              {
                                borderColor: row.core && !granted ? theme.accent : theme.border,
                              },
                            ]}
                          >
                            <Text
                              style={{
                                fontSize: 8.5,
                                fontWeight: '800',
                                letterSpacing: 0.7,
                                color: row.core && !granted ? theme.accent : theme.textMuted,
                              }}
                            >
                              {row.core ? 'CORE' : 'OPTIONAL'}
                            </Text>
                          </View>
                        </View>
                        <Text style={{ color: theme.text, fontWeight: '800', fontSize: 13.5, marginTop: 2 }}>
                          {row.title}
                        </Text>
                        <Text style={{ color: theme.textMuted, fontSize: 11.5, marginTop: 2 }}>{row.desc}</Text>
                      </View>
                      <ChevronRight size={16} color={theme.textMuted} />
                    </View>
                  </Card>
                );
              })}
            </View>

            <Card style={{ width: '100%' }}>
              <Text style={{ color: theme.textSecondary, fontSize: 11, lineHeight: 16, fontWeight: '600' }}>
                Android 13+: If Accessibility is restricted, open App Info below → tap ⋮ (top right) → Allow restricted settings, then turn Peak ON.
              </Text>
              <Button
                title="Open App Info"
                variant="secondary"
                compact
                fullWidth
                style={{ marginTop: 10 }}
                onPress={() => PeakNative.openPermissionSettings('appInfo')}
              />
            </Card>

            <Text style={{ color: theme.textMuted, fontSize: 11, lineHeight: 16, textAlign: 'center', width: '100%' }}>
              Calls, SMS, and emergency apps are always allowed.
            </Text>
          </View>
        )}
      </ScrollView>

      {/* Fixed Bottom Command Footer */}
      <View style={[styles.footerDock, { borderTopColor: theme.border, backgroundColor: theme.bg }]}>
        <View style={styles.footerBtnRow}>
          {step > 0 && (
            <Pressable
              onPress={() => {
                hapticTap('light');
                goToStep(step - 1);
              }}
              style={[
                styles.backBtn,
                { borderColor: theme.border, backgroundColor: theme.surface },
              ]}
              accessibilityLabel="Back"
            >
              <ArrowLeft size={16} color={theme.text} />
            </Pressable>
          )}
          <View style={{ flex: 1 }}>
            {step < TOTAL_STEPS - 1 ? (
              <Button
                title={step === 3 && selectedPkgs.length > 0 ? `Continue (${selectedPkgs.length})` : 'Continue'}
                fullWidth
                icon={<ArrowRight size={16} color={theme.primaryText} />}
                onPress={() => {
                  hapticTap('light');
                  goToStep(step + 1);
                }}
              />
            ) : (
              <Button title="Launch Peak" fullWidth onPress={finish} />
            )}
          </View>
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  topHeader: {
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.sm,
    paddingBottom: Spacing.md,
    gap: 10,
    borderBottomWidth: 1,
  },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  rowCenterGap: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  skipPill: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
  },
  skipTxt: { fontSize: 9.5, fontWeight: '800', letterSpacing: 1 },
  stepBarsRow: { flexDirection: 'row', gap: 5 },
  stepBarSeg: { flex: 1, height: 4, borderRadius: 2 },
  scroll: {
    flexGrow: 1,
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.md,
    paddingBottom: Spacing.lg,
  },
  stepCol: { gap: 10, width: '100%' },
  heroInner: { paddingHorizontal: 16, paddingTop: 14, paddingBottom: 16 },
  heroPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: 1,
  },
  heroPillTxt: { fontSize: 9, fontWeight: '800', letterSpacing: 0.9, fontVariant: ['tabular-nums'] },
  heroCenter: { alignItems: 'center', paddingTop: 14, paddingBottom: 4 },
  iconFrame: {
    width: 62,
    height: 62,
    borderRadius: 16,
    borderWidth: 1,
    overflow: 'hidden',
    backgroundColor: '#000000',
    marginBottom: 12,
  },
  wordmark: { fontSize: 12, fontWeight: '900', letterSpacing: 3.4, marginBottom: 4 },
  heroHeadline: { fontSize: 23, fontWeight: '800', textAlign: 'center', letterSpacing: -0.6 },
  heroSub: { fontSize: 12.5, textAlign: 'center', lineHeight: 18, marginTop: 5, paddingHorizontal: 10 },
  ruledRow: { flexDirection: 'row', gap: 1 },
  bentoTitle: { fontSize: 10.5, fontWeight: '900', letterSpacing: 0.8, marginTop: 7 },
  bentoSub: { fontSize: 11, lineHeight: 15, marginTop: 2 },
  metaRight: { fontSize: 10, fontWeight: '800', letterSpacing: 0.6, fontVariant: ['tabular-nums'] },
  segBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 9,
    borderRadius: 11,
    borderWidth: 1,
  },
  targetReadoutRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: 12,
  },
  heroStepperRow: { flexDirection: 'row', gap: 6 },
  heroStepBtn: {
    width: 34,
    height: 34,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  targetInlineRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 8,
    marginTop: 4,
  },
  targetMinTag: {
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 0.7,
    fontVariant: ['tabular-nums'],
  },
  presetGrid: {
    flexDirection: 'row',
    gap: 6,
  },
  presetChip: {
    flex: 1,
    height: 38,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bigNum: {
    fontSize: 32,
    fontWeight: '900',
    letterSpacing: -1.1,
    fontVariant: ['tabular-nums'],
  },
  budgetPill: {
    flex: 1,
    height: 36,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 2,
    marginTop: 2,
  },
  guardLabel: { fontSize: 12, fontWeight: '800' },
  guardSub: { fontSize: 10.5, marginTop: 3 },
  h1Left: { fontSize: 22, fontWeight: '800', letterSpacing: -0.6 },
  pLeft: { fontSize: 12.5, lineHeight: 18, marginTop: 4 },
  profIconBox: {
    width: 38,
    height: 38,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modeTag: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    borderWidth: 1,
  },
  quickBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
  },
  filterRow: { flexDirection: 'row', gap: 6, paddingVertical: 2 },
  filterPill: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
  appsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, width: '100%' },
  appTile: {
    width: '48.7%',
    padding: 12,
    borderRadius: Radius.md,
    borderWidth: 1,
  },
  permRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  footerDock: {
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.sm,
    paddingBottom: Spacing.sm,
    borderTopWidth: 1,
  },
  footerBtnRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  backBtn: {
    width: 48,
    height: 48,
    borderRadius: Radius.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
