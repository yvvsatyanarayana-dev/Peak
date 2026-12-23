import React, { useEffect, useState } from 'react';
import { AppState, Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing as ReanimatedEasing,
  FadeInLeft,
  FadeInRight,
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
  WifiOff,
} from 'lucide-react-native';
import { usePeak } from '@/context/PeakContext';
import { BentoCell, BentoHousing, Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { DotGridBackdrop, IndexLabel } from '@/components/ui/HudPrimitives';
import { AccentSwatchBar } from '@/components/ui/AccentSwatchBar';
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

  const goToStep = (next: number) => {
    setStepDir(next >= step ? 1 : -1);
    setStep(next);
  };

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
    settingsType: 'accessibility' | 'usageStats' | 'overlay' | 'notificationListener' | 'deviceAdmin';
  }[] = [
    { key: 'accessibility', title: 'Accessibility Service', desc: 'Blocks apps, Reels/Shorts & browser links offline', settingsType: 'accessibility' },
    { key: 'usageStats', title: 'Usage Access', desc: 'Reads real screen time for daily limits & stats', settingsType: 'usageStats' },
    { key: 'overlay', title: 'Display Over Apps', desc: 'Shows the shield screen over blocked apps', settingsType: 'overlay' },
    { key: 'notificationListener', title: 'Notification Access', desc: 'Holds distracting alerts while you focus', settingsType: 'notificationListener' },
    { key: 'deviceAdmin', title: 'Uninstall Protection', desc: 'Optional lock during strict focus sessions', settingsType: 'deviceAdmin' },
  ];

  const grantedCount = Object.values(perms).filter(Boolean).length;

  // Crisp, understated directional fade-slide (no spring overshoot or bounce)
  const stepEntering = (stepDir >= 0 ? FadeInRight : FadeInLeft)
    .duration(200)
    .easing(ReanimatedEasing.out(ReanimatedEasing.cubic));

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.bg }]}>
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        {/* Minimal Step Progress Header */}
        <View style={styles.topHeader}>
          <View style={styles.topRow}>
            <IndexLabel index={`0${step + 1}`} label={`OF 0${TOTAL_STEPS} · SETUP`} />
            {step < TOTAL_STEPS - 1 && (
              <Pressable onPress={() => goToStep(TOTAL_STEPS - 1)} hitSlop={8}>
                <Text style={[styles.skipTxt, { color: theme.textMuted }]}>SKIP</Text>
              </Pressable>
            )}
          </View>
          <View style={styles.stepBarsRow}>
            {Array.from({ length: TOTAL_STEPS }).map((_, idx) => {
              const filled = idx <= step;
              return (
                <View
                  key={idx}
                  style={[
                    styles.stepBarSeg,
                    { backgroundColor: filled ? theme.primary : theme.surfaceAlt },
                  ]}
                />
              );
            })}
          </View>
        </View>

        {/* STEP 1 — Welcome & Appearance */}
        {step === 0 && (
          <Animated.View key="step-0" entering={stepEntering} style={styles.stepWrap}>
            <Card style={{ width: '100%', alignItems: 'center', paddingVertical: 26, marginBottom: 10 }}>
              <DotGridBackdrop spacing={14} opacity={0.55} />
              <View
                style={{
                  width: 72,
                  height: 72,
                  borderRadius: 18,
                  borderWidth: 1,
                  borderColor: theme.borderStrong,
                  overflow: 'hidden',
                  backgroundColor: '#000000',
                  marginBottom: 14,
                }}
              >
                <Image
                  source={require('../assets/images/icon.png')}
                  style={{ width: '100%', height: '100%' }}
                  resizeMode="cover"
                />
              </View>
              <Text style={[styles.wordmark, { color: theme.accent }]}>PEAK</Text>
              <Text style={[styles.h1, { color: theme.text }]}>
                Deep focus. Zero cloud.
              </Text>
              <Text style={[styles.p, { color: theme.textSecondary, paddingHorizontal: 8 }]}>
                Every rule, timer, and stat stays strictly on your phone.
              </Text>
            </Card>

            {/* 2×2 Ruled Bento Feature Grid */}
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

            {/* Theme & Accent Selector */}
            <Card style={{ width: '100%', marginTop: 10 }}>
              <View style={[styles.rowBetween, { marginBottom: 10 }]}>
                <IndexLabel index="UI" label="THEME & ACCENT" />
                <Text style={{ fontSize: 10, fontWeight: '800', color: theme.textMuted, letterSpacing: 0.5 }}>
                  {(db.settings.theme ?? 'system').toUpperCase()}
                </Text>
              </View>
              <View style={{ flexDirection: 'row', gap: 6, marginBottom: 10 }}>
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
              <AccentSwatchBar
                value={db.settings.accentPreset ?? 'white'}
                onChange={(id) => updateSettings({ accentPreset: id })}
              />
            </Card>
          </Animated.View>
        )}

        {/* STEP 2 — Daily Focus Target */}
        {step === 1 && (
          <Animated.View key="step-1" entering={stepEntering} style={styles.stepLeftWrap}>
            <Text style={[styles.h1, { color: theme.text, textAlign: 'left', marginTop: 0 }]}>
              Set your daily target
            </Text>
            <Text style={[styles.p, { color: theme.textSecondary, textAlign: 'left', marginBottom: 16 }]}>
              Hitting your target keeps your streak alive and earns free screen time ({db.settings.earnRatioFocusMin}m focus → +{db.settings.earnRatioRewardMin}m).
            </Text>

            <BentoHousing style={{ width: '100%' }}>
              {[
                [60, 90, 120],
                [180, 240, 300],
              ].map((row, rIdx) => (
                <View key={rIdx} style={styles.ruledRow}>
                  {row.map((m) => {
                    const active = goalMin === m;
                    return (
                      <BentoCell
                        key={m}
                        inverted={active}
                        onPress={() => {
                          hapticTap('light');
                          setGoalMin(m);
                        }}
                        style={{ alignItems: 'center', paddingVertical: 16 }}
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
                      </BentoCell>
                    );
                  })}
                </View>
              ))}
            </BentoHousing>

            <Card style={{ width: '100%', marginTop: 10, gap: 10 }}>
              <View style={styles.rowBetween}>
                <IndexLabel index="LIMIT" label="DAILY APP BUDGET" />
                <Text style={{ color: theme.text, fontSize: 11.5, fontWeight: '800', fontVariant: ['tabular-nums'] }}>
                  {sharedBudgetMin > 0 ? `${sharedBudgetMin}M TOTAL` : 'OFF'}
                </Text>
              </View>
              <Text style={{ color: theme.textMuted, fontSize: 11.5, lineHeight: 16 }}>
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
                        height: 36,
                        borderRadius: 10,
                        borderWidth: 1,
                        borderColor: active ? theme.primary : theme.border,
                        backgroundColor: active ? theme.primary : theme.surfaceAlt,
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      <Text style={{ fontSize: 11, fontWeight: '800', color: active ? theme.primaryText : theme.textSecondary }}>
                        {m === 0 ? 'OFF' : `${m}m`}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </Card>

            <Card style={{ width: '100%', marginTop: 10, gap: 8 }}>
              <IndexLabel index="GUARDS" label="OPTIONAL PROTECTIONS" />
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
                      borderRadius: 10,
                      borderWidth: 1,
                      borderColor: g.on ? theme.primary : theme.border,
                      backgroundColor: g.on ? theme.primary : theme.surfaceAlt,
                    }}
                  >
                    <Text style={{ fontSize: 11, fontWeight: '700', color: g.on ? theme.primaryText : theme.textSecondary }}>
                      {g.on ? `✓ ${g.label}` : g.label}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </Card>
          </Animated.View>
        )}

        {/* STEP 3 — Starting Focus Mode */}
        {step === 2 && (
          <Animated.View key="step-2" entering={stepEntering} style={styles.stepLeftWrap}>
            <Text style={[styles.h1, { color: theme.text, textAlign: 'left', marginTop: 0 }]}>
              Choose your focus mode
            </Text>
            <Text style={[styles.p, { color: theme.textSecondary, textAlign: 'left', marginBottom: 16 }]}>
              Pick a starting mode for your day. You can switch or customize modes anytime in Rules.
            </Text>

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
                            opacity: active ? 0.78 : 1,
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
                          opacity: active ? 0.84 : 1,
                        }}
                      >
                        {prof.desc}
                      </Text>
                    </View>
                  </Card>
                );
              })}
            </View>
          </Animated.View>
        )}

        {/* STEP 4 — Optional First Block List Selection */}
        {step === 3 && (
          <Animated.View key="step-3" entering={stepEntering} style={styles.stepLeftWrap}>
            <Text style={[styles.h1, { color: theme.text, textAlign: 'left', marginTop: 0 }]}>
              Pick apps to guard
            </Text>
            <Text style={[styles.p, { color: theme.textSecondary, textAlign: 'left', marginBottom: 16 }]}>
              Optional — select distracting apps to block or limit right away.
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
                        opacity: selected ? 0.72 : 1,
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
          <Animated.View key="step-4" entering={stepEntering} style={styles.stepLeftWrap}>
            <View style={[styles.rowBetween, { marginBottom: 4 }]}>
              <Text style={[styles.h1, { color: theme.text, textAlign: 'left', marginTop: 0 }]}>
                System permissions
              </Text>
              <Text style={{ color: theme.accent, fontSize: 11, fontWeight: '800', fontVariant: ['tabular-nums'] }}>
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
                  style={{ marginBottom: 8 }}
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
                      <IndexLabel index={`0${idx + 1}`} label={granted ? 'GRANTED' : 'PENDING'} />
                      <Text style={{ color: theme.text, fontWeight: '700', fontSize: 14, marginTop: 2 }}>
                        {row.title}
                      </Text>
                      <Text style={{ color: theme.textMuted, fontSize: 11.5, marginTop: 2 }}>{row.desc}</Text>
                    </View>
                    <ChevronRight size={16} color={theme.textMuted} />
                  </View>
                </Card>
              );
            })}

            <Card style={{ marginTop: 4 }}>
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

            <Text style={{ color: theme.textMuted, fontSize: 11, lineHeight: 16, textAlign: 'center', marginTop: 10 }}>
              Calls, SMS, and emergency apps are always allowed.
            </Text>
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
  topHeader: { gap: 10, marginBottom: 18 },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  skipTxt: { fontSize: 10, fontWeight: '800', letterSpacing: 1.2 },
  stepBarsRow: { flexDirection: 'row', gap: 6 },
  stepBarSeg: { flex: 1, height: 4, borderRadius: 2 },
  stepWrap: { alignItems: 'center', flex: 1, paddingTop: 4 },
  stepLeftWrap: { flex: 1, paddingTop: 4 },
  wordmark: { fontSize: 13, fontWeight: '900', letterSpacing: 3.2, marginBottom: 4 },
  h1: { fontSize: 24, fontWeight: '800', textAlign: 'center', letterSpacing: -0.6, marginTop: 4 },
  p: { fontSize: 13, textAlign: 'center', lineHeight: 19, marginTop: 6 },
  ruledRow: { flexDirection: 'row', gap: 1 },
  bentoTitle: { fontSize: 11, fontWeight: '900', letterSpacing: 0.8, marginTop: 8 },
  bentoSub: { fontSize: 11, lineHeight: 15, marginTop: 2 },
  appsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  appTile: {
    width: '48.7%',
    padding: 13,
    borderRadius: Radius.md,
    borderWidth: 1,
  },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  profIconBox: {
    width: 38,
    height: 38,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  permRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  footer: { marginTop: 20, gap: 6 },
});
