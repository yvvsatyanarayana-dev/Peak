import React, { useEffect, useState } from 'react';
import { AppState, Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing as ReanimatedEasing,
  FadeInDown,
  FadeInLeft,
  FadeInRight,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import {
  ArrowRight,
  BookOpen,
  Briefcase,
  Check,
  CheckCircle2,
  ChevronRight,
  Circle,
  Lock,
  Moon,
  Shield,
  ShieldCheck,
  Smartphone,
  Sun,
  Target,
  WifiOff,
} from 'lucide-react-native';
import { usePeak } from '@/context/PeakContext';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { SpecularSweep } from '@/components/ui/MotionView';
import { DotGridBackdrop, GlassAmbientBackdrop, IndexLabel, PulseDot, RegistrationCorners, SegmentedMeter } from '@/components/ui/HudPrimitives';
import { ANDROID_APP_CATALOG } from '@/constants/catalog';
import { PeakNative, NativePermissionStatus } from '@/modules/peak-blocker/src';
import { Radius, Spacing } from '@/constants/theme';

const TOTAL_STEPS = 5;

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
  { id: null, name: 'Decide later', tag: 'STANDBY', desc: 'Pick or customize profiles anytime in Rules.', Icon: Circle },
];

export default function OnboardingScreen() {
  const router = useRouter();
  const { theme, db, updateSettings, addBlockedItem, hapticTap } = usePeak();
  const [step, setStep] = useState(0);
  const [stepDir, setStepDir] = useState<1 | -1>(1);
  const progressAnim = useSharedValue(1 / TOTAL_STEPS);
  const emblemFloat = useSharedValue(0);
  const haloScale = useSharedValue(1);
  const haloOpacity = useSharedValue(0.42);

  const goToStep = (next: number) => {
    setStepDir(next >= step ? 1 : -1);
    setStep(next);
  };

  useEffect(() => {
    progressAnim.value = withSpring((step + 1) / TOTAL_STEPS, {
      damping: 20,
      stiffness: 190,
      mass: 0.7,
    });
  }, [step, progressAnim]);

  useEffect(() => {
    emblemFloat.value = withRepeat(
      withSequence(
        withTiming(-4, { duration: 1900, easing: ReanimatedEasing.inOut(ReanimatedEasing.sin) }),
        withTiming(0, { duration: 1900, easing: ReanimatedEasing.inOut(ReanimatedEasing.sin) })
      ),
      -1,
      false
    );
    haloScale.value = withRepeat(
      withSequence(
        withTiming(1.22, { duration: 2200, easing: ReanimatedEasing.out(ReanimatedEasing.cubic) }),
        withTiming(1, { duration: 0 })
      ),
      -1,
      false
    );
    haloOpacity.value = withRepeat(
      withSequence(
        withTiming(0, { duration: 2200, easing: ReanimatedEasing.out(ReanimatedEasing.cubic) }),
        withTiming(0.42, { duration: 0 })
      ),
      -1,
      false
    );
  }, [emblemFloat, haloScale, haloOpacity]);

  const progressBarStyle = useAnimatedStyle(() => ({
    width: `${Math.round(progressAnim.value * 100)}%`,
  }));

  const emblemStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: emblemFloat.value }],
  }));

  const haloStyle = useAnimatedStyle(() => ({
    transform: [{ scale: haloScale.value }],
    opacity: haloOpacity.value,
  }));

  const stepEntering = (stepDir >= 0 ? FadeInRight : FadeInLeft)
    .springify()
    .damping(22)
    .stiffness(240);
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
  const [perms, setPerms] = useState<NativePermissionStatus>(() => PeakNative.getPermissionStatus());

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
    // Persist only the apps explicitly selected by the user during setup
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
    settingsType: 'accessibility' | 'usageStats' | 'overlay' | 'notificationListener' | 'deviceAdmin';
  }[] = [
    { key: 'accessibility', title: 'Accessibility Service', desc: 'Blocks apps, Reels/Shorts & browser URLs offline', settingsType: 'accessibility' },
    { key: 'usageStats', title: 'Usage Access', desc: 'Reads real foreground screen time for limits & stats', settingsType: 'usageStats' },
    { key: 'overlay', title: 'Display Over Apps', desc: 'Shows the monochrome shield screen over blocked apps', settingsType: 'overlay' },
    { key: 'notificationListener', title: 'Notification Access', desc: 'Holds distracting alerts inside the Notification Vault', settingsType: 'notificationListener' },
    { key: 'deviceAdmin', title: 'Uninstall Protection', desc: 'Optional Device Admin lock during strict sessions', settingsType: 'deviceAdmin' },
  ];

  const grantedCount = Object.values(perms).filter(Boolean).length;

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.bg }]}>
      <GlassAmbientBackdrop />
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        {/* Hardware Progress Header */}
        <View style={styles.topHeader}>
          <View style={styles.topRow}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <PulseDot size={5} color={theme.text} />
              <IndexLabel index={`0${step + 1}`} label={`OF 0${TOTAL_STEPS} · SETUP`} />
            </View>
            {step < TOTAL_STEPS - 1 && (
              <Pressable onPress={() => goToStep(TOTAL_STEPS - 1)}>
                <Text style={[styles.skipTxt, { color: theme.textMuted }]}>SKIP</Text>
              </Pressable>
            )}
          </View>
          <SegmentedMeter value={(step + 1) / TOTAL_STEPS} segments={TOTAL_STEPS} height={4} style={{ gap: 6 }} />
          <View style={[styles.progTrack, { backgroundColor: theme.surfaceAlt }]}>
            <Animated.View style={[styles.progFill, { backgroundColor: theme.primary }, progressBarStyle]} />
          </View>
        </View>

        {/* STEP 1 — Protocol Introduction */}
        {step === 0 && (
          <Animated.View key="step-0" entering={stepEntering} style={styles.stepWrap}>
            <Card style={{ width: '100%', alignItems: 'center', paddingVertical: 28, marginBottom: 14 }}>
              <DotGridBackdrop spacing={14} opacity={0.85} />
              <SpecularSweep />
              <View style={{ alignItems: 'center', justifyContent: 'center', marginBottom: 16 }}>
                <Animated.View
                  pointerEvents="none"
                  style={[
                    {
                      position: 'absolute',
                      width: 88,
                      height: 88,
                      borderRadius: 22,
                      borderWidth: 1.5,
                      borderColor: theme.primary,
                    },
                    haloStyle,
                  ]}
                />
                <Animated.View
                  style={[
                    {
                      width: 88,
                      height: 88,
                      borderRadius: 22,
                      borderWidth: 1,
                      borderColor: theme.isDark ? 'rgba(255,255,255,0.18)' : 'rgba(9,9,11,0.12)',
                      overflow: 'hidden',
                      backgroundColor: '#000000',
                    },
                    emblemStyle,
                  ]}
                >
                  <Image
                    source={require('../assets/images/icon.png')}
                    style={{ width: '100%', height: '100%' }}
                    resizeMode="cover"
                  />
                </Animated.View>
              </View>
              <Text style={[styles.wordmark, { color: theme.text }]}>PEAK</Text>
              <Text style={[styles.h1, { color: theme.text }]}>
                Reclaim deep attention. Zero cloud.
              </Text>
              <Text style={[styles.p, { color: theme.textSecondary, paddingHorizontal: 8 }]}>
                No AI. No account. No servers. Every rule, timer, unlock key, and statistic lives strictly on your phone.
              </Text>
            </Card>

            {/* 2×2 Ruled Feature Housing */}
            <Animated.View
              entering={FadeInDown.delay(90).springify().damping(22)}
              style={[styles.ruledHousing, { borderColor: theme.border, backgroundColor: theme.border }]}
            >
              <View style={styles.ruledRow}>
                <View style={[styles.ruledTile, { backgroundColor: theme.surface }]}>
                  <WifiOff size={16} color={theme.text} />
                  <Text style={[styles.bentoTitle, { color: theme.text }]}>100% OFFLINE</Text>
                  <Text style={[styles.bentoSub, { color: theme.textMuted }]}>On-device storage</Text>
                </View>
                <View style={[styles.ruledTile, { backgroundColor: theme.surface }]}>
                  <Smartphone size={16} color={theme.text} />
                  <Text style={[styles.bentoTitle, { color: theme.text }]}>PRECISION</Text>
                  <Text style={[styles.bentoSub, { color: theme.textMuted }]}>Block Reels & Shorts</Text>
                </View>
              </View>
              <View style={styles.ruledRow}>
                <View style={[styles.ruledTile, { backgroundColor: theme.surface }]}>
                  <Lock size={16} color={theme.text} />
                  <Text style={[styles.bentoTitle, { color: theme.text }]}>REAL KEYS</Text>
                  <Text style={[styles.bentoSub, { color: theme.textMuted }]}>QR, Steps, NFC & PIN</Text>
                </View>
                <View style={[styles.ruledTile, { backgroundColor: theme.surface }]}>
                  <ShieldCheck size={16} color={theme.text} />
                  <Text style={[styles.bentoTitle, { color: theme.text }]}>SAFETY FIRST</Text>
                  <Text style={[styles.bentoSub, { color: theme.textMuted }]}>Calls & SMS exempt</Text>
                </View>
              </View>
            </Animated.View>

            {/* Theme & Accent Tint Selector */}
            <Card style={{ width: '100%', marginTop: 14 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                <IndexLabel index="UI" label="THEME & ACCENT" />
                <Text style={{ fontSize: 10, fontWeight: '800', color: theme.textMuted, letterSpacing: 0.5 }}>
                  {(db.settings.theme ?? 'system').toUpperCase()}
                </Text>
              </View>
              <View style={{ flexDirection: 'row', gap: 6, marginBottom: 12 }}>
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
                      style={{
                        flex: 1,
                        flexDirection: 'row',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: 6,
                        paddingVertical: 9,
                        borderRadius: 12,
                        borderWidth: 1,
                        backgroundColor: active ? theme.primary : theme.surfaceAlt,
                        borderColor: active ? theme.primary : theme.border,
                      }}
                    >
                      <Icon size={13} color={active ? theme.primaryText : theme.textMuted} />
                      <Text style={{ fontSize: 11.5, fontWeight: '800', color: active ? theme.primaryText : theme.textSecondary }}>
                        {label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
              <View style={{ flexDirection: 'row', gap: 6 }}>
                {(
                  [
                    { id: 'white', label: 'Pure', swatch: theme.isDark ? '#FAFAFA' : '#09090B' },
                    { id: 'emerald', label: 'Emerald', swatch: '#10B981' },
                    { id: 'cyan', label: 'Ice', swatch: '#38BDF8' },
                    { id: 'amber', label: 'Amber', swatch: '#F59E0B' },
                    { id: 'crimson', label: 'Crimson', swatch: '#EF4444' },
                  ] as const
                ).map((acc) => {
                  const active = (db.settings.accentPreset ?? 'white') === acc.id;
                  return (
                    <Pressable
                      key={acc.id}
                      onPress={() => {
                        hapticTap('light');
                        updateSettings({ accentPreset: acc.id });
                      }}
                      style={{
                        flex: 1,
                        alignItems: 'center',
                        justifyContent: 'center',
                        paddingVertical: 9,
                        paddingHorizontal: 2,
                        borderRadius: 12,
                        borderWidth: active ? 1.5 : 1,
                        backgroundColor: active ? theme.surface : theme.surfaceAlt,
                        borderColor: active ? acc.swatch : theme.border,
                      }}
                    >
                      <View
                        style={{
                          width: 16,
                          height: 16,
                          borderRadius: 8,
                          alignItems: 'center',
                          justifyContent: 'center',
                          borderWidth: active ? 1.5 : 0,
                          borderColor: acc.swatch,
                          marginBottom: 5,
                        }}
                      >
                        <View
                          style={{
                            width: active ? 8 : 10,
                            height: active ? 8 : 10,
                            borderRadius: 5,
                            backgroundColor: acc.swatch,
                            borderWidth: acc.id === 'white' ? 1 : 0,
                            borderColor: 'rgba(128,128,128,0.35)',
                          }}
                        />
                      </View>
                      <Text
                        numberOfLines={1}
                        style={{
                          fontSize: 9,
                          fontWeight: active ? '900' : '700',
                          letterSpacing: 0.3,
                          color: active ? theme.text : theme.textMuted,
                        }}
                      >
                        {acc.label.toUpperCase()}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </Card>
          </Animated.View>
        )}

        {/* STEP 2 — Daily Focus Goal */}
        {step === 1 && (
          <Animated.View key="step-1" entering={stepEntering} style={styles.stepWrap}>
            <View style={[styles.heroEmblem, { backgroundColor: theme.surface, borderColor: theme.borderStrong }]}>
              <RegistrationCorners size={10} inset={8} />
              <Target size={42} color={theme.text} strokeWidth={1.8} />
            </View>
            <Text style={[styles.h1, { color: theme.text }]}>Set your daily target</Text>
            <Text style={[styles.p, { color: theme.textSecondary }]}>
              Hitting your daily focus target keeps your streak alive and fills your Earned Time Wallet.
            </Text>

            <View style={styles.goalGrid}>
              {[60, 90, 120, 180, 240, 300].map((m) => {
                const active = goalMin === m;
                return (
                  <Pressable
                    key={m}
                    onPress={() => {
                      hapticTap('light');
                      setGoalMin(m);
                    }}
                    style={[
                      styles.goalTile,
                      {
                        backgroundColor: active ? theme.primary : theme.surface,
                        borderColor: active ? theme.primary : theme.border,
                      },
                    ]}
                  >
                    <Text
                      style={{
                        color: active ? theme.primaryText : theme.text,
                        fontSize: 22,
                        fontWeight: '800',
                        fontVariant: ['tabular-nums'],
                      }}
                    >
                      {m >= 60 ? `${m / 60}H` : `${m}M`}
                    </Text>
                    <Text
                      style={{
                        color: active ? theme.primaryText : theme.textMuted,
                        fontSize: 10,
                        fontWeight: '700',
                        letterSpacing: 0.6,
                        opacity: active ? 0.72 : 1,
                        marginTop: 2,
                      }}
                    >
                      {m} MIN / DAY
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <Card style={{ width: '100%', marginTop: 14 }}>
              <View style={styles.rowBetween}>
                <IndexLabel index="RATIO" label="EARN TIME" />
                <Text style={{ color: theme.text, fontSize: 12, fontWeight: '800', fontVariant: ['tabular-nums'] }}>
                  {db.settings.earnRatioFocusMin}M → +{db.settings.earnRatioRewardMin}M
                </Text>
              </View>
            </Card>

            <Card style={{ width: '100%', marginTop: 10, gap: 10 }}>
              <View style={styles.rowBetween}>
                <IndexLabel index="POOL" label="SHARED APP BUDGET / DAY" />
                <Text style={{ color: theme.text, fontSize: 11.5, fontWeight: '800', fontVariant: ['tabular-nums'] }}>
                  {sharedBudgetMin > 0 ? `${sharedBudgetMin}M TOTAL` : 'OFF'}
                </Text>
              </View>
              <Text style={{ color: theme.textMuted, fontSize: 11, lineHeight: 15 }}>
                Once all blocked apps combined reach this daily limit, they stay locked until tomorrow.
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
                      style={{
                        flex: 1,
                        height: 34,
                        borderRadius: 9,
                        borderWidth: 1,
                        borderColor: active ? theme.primary : theme.border,
                        backgroundColor: active ? theme.primary : theme.surfaceAlt,
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      <Text style={{ fontSize: 11, fontWeight: '900', color: active ? theme.primaryText : theme.textSecondary }}>
                        {m === 0 ? 'OFF' : `${m}m`}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </Card>

            <Card style={{ width: '100%', marginTop: 10, gap: 8 }}>
              <IndexLabel index="STRICT" label="DISCIPLINE GUARDS (OPTIONAL)" />
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                {[
                  { label: 'Morning Gate', on: morningGateOn, toggle: () => setMorningGateOn((v) => !v) },
                  { label: 'Night Curfew (23–07)', on: nightCurfewOn, toggle: () => setNightCurfewOn((v) => !v) },
                  { label: 'Earned-Only', on: earnedOnlyOn, toggle: () => setEarnedOnlyOn((v) => !v) },
                  { label: 'Relapse 30m Lock', on: relapseLockOn, toggle: () => setRelapseLockOn((v) => !v) },
                ].map((g) => (
                  <Pressable
                    key={g.label}
                    onPress={() => {
                      hapticTap('light');
                      g.toggle();
                    }}
                    style={{
                      paddingHorizontal: 10,
                      paddingVertical: 7,
                      borderRadius: 9,
                      borderWidth: 1,
                      borderColor: g.on ? theme.primary : theme.border,
                      backgroundColor: g.on ? theme.primary : theme.surfaceAlt,
                    }}
                  >
                    <Text style={{ fontSize: 10.5, fontWeight: '800', color: g.on ? theme.primaryText : theme.textSecondary }}>
                      {g.on ? `✓ ${g.label}` : g.label}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </Card>
          </Animated.View>
        )}

        {/* STEP 3 — Starting Focus Profile */}
        {step === 2 && (
          <Animated.View key="step-2" entering={stepEntering} style={styles.stepWrap}>
            <View style={[styles.heroEmblem, { backgroundColor: theme.surface, borderColor: theme.borderStrong }]}>
              <RegistrationCorners size={10} inset={8} />
              <Shield size={40} color={theme.text} strokeWidth={1.8} />
            </View>
            <Text style={[styles.h1, { color: theme.text }]}>Choose your focus mode</Text>
            <Text style={[styles.p, { color: theme.textSecondary }]}>
              Pick a starting profile for your day. Sleep (Allow-Only) stays off until you whitelist essential apps.
            </Text>

            <View style={{ width: '100%', gap: 8, marginTop: 20 }}>
              {ONBOARDING_PROFILES.map((prof) => {
                const active = selectedProfileId === prof.id;
                const Icon = prof.Icon;
                return (
                  <Pressable
                    key={prof.name}
                    onPress={() => {
                      hapticTap('light');
                      setSelectedProfileId(prof.id);
                    }}
                    style={[
                      styles.profTile,
                      {
                        backgroundColor: active ? theme.primary : theme.surface,
                        borderColor: active ? theme.primary : theme.border,
                      },
                    ]}
                  >
                    <View
                      style={[
                        styles.profIconBox,
                        {
                          backgroundColor: active ? 'rgba(0,0,0,0.12)' : theme.surfaceAlt,
                        },
                      ]}
                    >
                      <Icon size={18} color={active ? theme.primaryText : theme.text} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <View style={styles.rowBetween}>
                        <Text style={{ fontSize: 15, fontWeight: '800', color: active ? theme.primaryText : theme.text }}>
                          {prof.name}
                        </Text>
                        <Text
                          style={{
                            fontSize: 9,
                            fontWeight: '800',
                            letterSpacing: 0.8,
                            color: active ? theme.primaryText : theme.textMuted,
                            opacity: active ? 0.75 : 1,
                          }}
                        >
                          {prof.tag}
                        </Text>
                      </View>
                      <Text
                        style={{
                          fontSize: 11.5,
                          marginTop: 3,
                          color: active ? theme.primaryText : theme.textMuted,
                          opacity: active ? 0.82 : 1,
                        }}
                      >
                        {prof.desc}
                      </Text>
                    </View>
                  </Pressable>
                );
              })}
            </View>
          </Animated.View>
        )}

        {/* STEP 4 — Optional First Block List Selection */}
        {step === 3 && (
          <Animated.View key="step-3" entering={stepEntering} style={{ flex: 1, paddingTop: 6 }}>
            <Text style={[styles.h1, { color: theme.text, textAlign: 'left' }]}>
              Pick apps to guard
            </Text>
            <Text style={[styles.p, { color: theme.textSecondary, textAlign: 'left', marginBottom: 16 }]}>
              Optional — select distractions you want configured immediately. You can edit limits, Reels/Shorts blocking, or add custom packages anytime.
            </Text>

            <View style={styles.appsGrid}>
              {ANDROID_APP_CATALOG.map((app) => {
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
                    <Text
                      style={{
                        fontSize: 9,
                        fontWeight: '700',
                        letterSpacing: 0.7,
                        marginTop: 4,
                        color: selected ? theme.primaryText : theme.textMuted,
                        opacity: selected ? 0.7 : 1,
                      }}
                    >
                      {app.supportsReels ? 'REELS / LIMIT' : app.category.toUpperCase()}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </Animated.View>
        )}

        {/* STEP 5 — Live Android Permissions Setup */}
        {step === 4 && (
          <Animated.View key="step-4" entering={stepEntering} style={{ flex: 1, paddingTop: 6 }}>
            <View style={[styles.rowBetween, { marginBottom: 4 }]}>
              <Text style={[styles.h1, { color: theme.text, textAlign: 'left', marginTop: 0 }]}>
                System permissions
              </Text>
              <Text style={{ color: theme.textMuted, fontSize: 11, fontWeight: '800', fontVariant: ['tabular-nums'] }}>
                {grantedCount}/5 READY
              </Text>
            </View>
            <Text style={[styles.p, { color: theme.textSecondary, textAlign: 'left', marginBottom: 14 }]}>
              {PeakNative.isAvailable()
                ? 'Tap each item to grant access in Android Settings. On Android 13+, allow restricted settings in App Info first.'
                : 'Tap each row to review the permissions Peak uses to keep distracting apps blocked offline.'}
            </Text>

            {permRows.map((row, idx) => {
              const granted = perms[row.key];
              return (
                <Card
                  key={row.key}
                  style={{ marginBottom: 8, paddingVertical: 14 }}
                  borderColor={granted ? theme.borderStrong : theme.border}
                  onPress={() => PeakNative.openPermissionSettings(row.settingsType)}
                >
                  <View style={styles.permRow}>
                    {granted ? (
                      <CheckCircle2 size={20} color={theme.text} />
                    ) : (
                      <Circle size={20} color={theme.textMuted} />
                    )}
                    <View style={{ flex: 1 }}>
                      <IndexLabel index={`0${idx + 1}`} label={granted ? 'GRANTED' : 'PENDING'} />
                      <Text style={{ color: theme.text, fontWeight: '700', fontSize: 14, marginTop: 2 }}>
                        {row.title}
                      </Text>
                      <Text style={{ color: theme.textMuted, fontSize: 11, marginTop: 2 }}>{row.desc}</Text>
                    </View>
                    <ChevronRight size={16} color={theme.textMuted} />
                  </View>
                </Card>
              );
            })}

            <Card style={{ marginTop: 6 }} borderColor={theme.borderStrong}>
              <Text style={{ color: theme.textSecondary, fontSize: 11, lineHeight: 16, fontWeight: '600' }}>
                RESTRICTED SETTINGS: If Accessibility says &quot;Controlled by restricted setting&quot;, open App Info below → tap ⋮ (top right) → Allow restricted settings, then toggle Peak Blocking Engine ON.
              </Text>
              <Button
                title="Open App Info (Allow Restricted Settings)"
                variant="secondary"
                compact
                fullWidth
                style={{ marginTop: 10 }}
                onPress={() => PeakNative.openPermissionSettings('appInfo')}
              />
            </Card>

            <Card style={{ marginTop: 8 }} borderColor={theme.border}>
              <Text style={{ color: theme.textMuted, fontSize: 11, lineHeight: 16, fontWeight: '600' }}>
                SAFETY PROTOCOL: Phone calls, SMS, and emergency apps are permanently exempt. You can revoke any permission in Android Settings at any time.
              </Text>
            </Card>
          </Animated.View>
        )}

        {/* Footer Controls */}
        <View style={styles.footer}>
          {step < TOTAL_STEPS - 1 ? (
            <Button
              title={step === 3 && selectedPkgs.length > 0 ? `Continue (${selectedPkgs.length} Selected)` : 'Continue'}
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
          {step > 0 && (
            <Button title="Back" variant="ghost" fullWidth compact onPress={() => goToStep(step - 1)} />
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { flexGrow: 1, paddingHorizontal: Spacing.lg, paddingVertical: Spacing.lg },
  topHeader: { gap: 10, marginBottom: 20 },
  progTrack: { height: 3, width: '100%', borderRadius: 2, overflow: 'hidden' },
  progFill: { height: '100%', borderRadius: 2 },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  skipTxt: { fontSize: 10, fontWeight: '800', letterSpacing: 1.2 },
  stepWrap: { alignItems: 'center', flex: 1, paddingTop: 14 },
  heroEmblem: {
    width: 88,
    height: 88,
    borderRadius: 24,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 18,
  },
  wordmark: { fontSize: 14, fontWeight: '900', letterSpacing: 3.4, marginBottom: 6 },
  h1: { fontSize: 26, fontWeight: '800', textAlign: 'center', letterSpacing: -0.8, marginTop: 6 },
  p: { fontSize: 13, textAlign: 'center', lineHeight: 20, marginTop: 8 },
  ruledHousing: {
    width: '100%',
    borderRadius: Radius.lg,
    borderWidth: 1,
    overflow: 'hidden',
    gap: 1,
  },
  ruledRow: { flexDirection: 'row', gap: 1 },
  ruledTile: { flex: 1, padding: 16, gap: 5 },
  bentoGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    width: '100%',
    marginTop: 22,
  },
  bentoTile: { width: '48.7%', padding: 14, gap: 6 },
  bentoTitle: { fontSize: 11, fontWeight: '900', letterSpacing: 0.9, marginTop: 4 },
  bentoSub: { fontSize: 11, lineHeight: 15 },
  goalGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    width: '100%',
    marginTop: 22,
  },
  goalTile: {
    width: '31.5%',
    paddingVertical: 16,
    borderRadius: Radius.md,
    borderWidth: 1,
    alignItems: 'center',
  },
  appsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  appTile: {
    width: '48.7%',
    padding: 13,
    borderRadius: Radius.md,
    borderWidth: 1,
  },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  profTile: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: Radius.lg,
    borderWidth: 1,
  },
  profIconBox: {
    width: 38,
    height: 38,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  permRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  footer: { marginTop: 24, gap: 6 },
});
