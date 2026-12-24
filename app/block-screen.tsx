import React, { useEffect, useState } from 'react';
import { Alert, Image, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { CameraView, useCameraPermissions } from 'expo-camera';
import Svg, { Path } from 'react-native-svg';
import { PeakNative } from '@/modules/peak-blocker/src';
import {
  ArrowLeft,
  BookOpen,
  Camera,
  Fingerprint,
  Keyboard,
  KeyRound,
  Lock,
  QrCode,
  Wallet,
} from 'lucide-react-native';
import { useNowMs, usePeak } from '@/context/PeakContext';
import { BentoCell, BentoHousing, Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { DotGridBackdrop, IndexLabel, SegmentedMeter } from '@/components/ui/HudPrimitives';
import { INTENT_REASONS, TYPING_CHALLENGE_PARAGRAPHS } from '@/constants/catalog';
import { verifyPin } from '@/utils/crypto';
import { formatClock, formatRemainingMs, getRisingFrictionSeconds, hasMorningGateCleared, isTimeWithinWindow, todayKey } from '@/utils/time';
import { Radius, Spacing } from '@/constants/theme';

let persistedPinFailures = 0;
let persistedPinLockUntil = 0;

const BurnScrollCard = React.memo(function BurnScrollCard({
  hourlyRate,
  currency,
  todayBurnCost,
  yearlyDaysLost,
  launchesToday,
  primaryText,
}: {
  hourlyRate: number;
  currency: string;
  todayBurnCost: string;
  yearlyDaysLost: string;
  launchesToday: number | null;
  primaryText: string;
}) {
  const [stareSec, setStareSec] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setStareSec((s) => s + 1), 1000);
    return () => clearInterval(id);
  }, []);
  const liveBurnCost = ((stareSec / 3600) * hourlyRate).toFixed(3);

  return (
    <Card inverted style={{ marginTop: 14, gap: 10 }}>
      <DotGridBackdrop inverted spacing={14} opacity={0.45} />
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <IndexLabel index="BURN" label="COST RIGHT NOW" inverted />
        <Text style={{ fontSize: 10, fontWeight: '900', color: primaryText, opacity: 0.72, fontVariant: ['tabular-nums'] }}>
          {stareSec}s STARING
        </Text>
      </View>
      <Text style={{ color: primaryText, fontSize: 32, fontWeight: '900', letterSpacing: -0.9, fontVariant: ['tabular-nums'] }}>
        {currency}{liveBurnCost}
      </Text>
      <View style={{ flexDirection: 'row', borderTopWidth: 1, borderTopColor: 'rgba(0,0,0,0.14)', paddingTop: 10 }}>
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 8, fontWeight: '800', letterSpacing: 1.0, color: primaryText, opacity: 0.6 }}>TODAY COST</Text>
          <Text style={{ fontSize: 15, fontWeight: '900', color: primaryText, fontVariant: ['tabular-nums'], marginTop: 2 }}>
            {currency}{todayBurnCost}
          </Text>
        </View>
        <View style={{ width: 1, backgroundColor: 'rgba(0,0,0,0.14)', marginHorizontal: 10 }} />
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 8, fontWeight: '800', letterSpacing: 1.0, color: primaryText, opacity: 0.6 }}>YEARLY PACE</Text>
          <Text style={{ fontSize: 15, fontWeight: '900', color: primaryText, fontVariant: ['tabular-nums'], marginTop: 2 }}>
            {yearlyDaysLost} days/yr
          </Text>
        </View>
        <View style={{ width: 1, backgroundColor: 'rgba(0,0,0,0.14)', marginHorizontal: 10 }} />
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 8, fontWeight: '800', letterSpacing: 1.0, color: primaryText, opacity: 0.6 }}>OPENS</Text>
          <Text style={{ fontSize: 15, fontWeight: '900', color: primaryText, fontVariant: ['tabular-nums'], marginTop: 2 }}>
            {launchesToday !== null ? `${launchesToday}×` : '—'}
          </Text>
        </View>
      </View>
    </Card>
  );
});

export default function BlockInterventionScreen() {
  const router = useRouter();
  const { itemId } = useLocalSearchParams<{ itemId?: string }>();
  const nowMs = useNowMs();
  const {
    theme,
    db,
    grantTempUnlock,
    logBlockEvent,
    spendWalletSeconds,
    addWalletSeconds,
    reviewFlashcard,
    updateSettings,
    hapticTap,
  } = usePeak();

  const item = db.blockedItems.find((b) => b.id === itemId) ?? db.blockedItems[0] ?? null;

  const [unlockMode, setUnlockMode] = useState<'none' | 'friction' | 'typing' | 'pin' | 'hold' | 'flashcard'>('none');
  const [selectedReason, setSelectedReason] = useState<string>(INTENT_REASONS[0]);
  const [unlockMinutes, setUnlockMinutes] = useState(5);

  const hourlyRate = db.settings.hourlyValue ?? 100;
  const currency = db.settings.currencySymbol ?? '₹';
  const todayUsedMin = item ? Math.round(item.usedTodaySec / 60) : 0;
  const todayBurnCost = ((todayUsedMin / 60) * hourlyRate).toFixed(0);
  const yearlyDaysLost = ((todayUsedMin * 365) / 1440).toFixed(1);

  // #4 Mirror-Mode Accountability Lock (100% offline front camera — zero photos saved)
  const [mirrorOpen, setMirrorOpen] = useState(false);
  const [camPerm, requestCamPerm] = useCameraPermissions();
  const handleToggleMirror = async () => {
    if (Platform.OS === 'web') {
      Alert.alert('Mirror Mode', 'Front-camera Mirror Mode works on the installed Android/iOS Peak app.');
      return;
    }
    if (mirrorOpen) {
      setMirrorOpen(false);
      return;
    }
    if (!camPerm?.granted) {
      const res = await requestCamPerm();
      if (!res.granted) {
        Alert.alert('Camera Permission Needed', 'Allow camera access to use offline Mirror Mode. Zero photos are saved.');
        return;
      }
    }
    hapticTap('medium');
    setMirrorOpen(true);
  };

  // Inline Hold-to-Unlock state
  const holdTargetSec = db.settings.holdToUnlockSec || 60;
  const [holding, setHolding] = useState(false);
  const [holdElapsed, setHoldElapsed] = useState(0);

  // Inline 3-Flashcard Unlock state
  const [fcIdx, setFcIdx] = useState(0);
  const [fcFlipped, setFcFlipped] = useState(false);
  const unlockCards = React.useMemo(() => {
    const today = todayKey();
    const cards = db.flashcards;
    const due: typeof cards = [];
    const rest: typeof cards = [];
    for (const card of cards) {
      if (card.nextReviewDate <= today) {
        due.push(card);
        if (due.length === 3) return due;
      } else if (rest.length < 3) {
        rest.push(card);
      }
    }
    return [...due, ...rest].slice(0, 3);
  }, [db.flashcards]);

  const frictionTotal = db.settings.risingFrictionEnabled
    ? getRisingFrictionSeconds(db.settings.risingFrictionCountToday)
    : 10;
  const [frictionLeft, setFrictionLeft] = useState(frictionTotal);

  const [challengeIdx] = useState(() => Math.floor(Math.random() * TYPING_CHALLENGE_PARAGRAPHS.length));
  const targetParagraph = TYPING_CHALLENGE_PARAGRAPHS[challengeIdx];
  const [typedText, setTypedText] = useState('');
  const [pinInput, setPinInput] = useState('');
  const [intentionNote, setIntentionNote] = useState('');
  const [pinFailures, setPinFailures] = useState(persistedPinFailures);
  const [pinLockUntil, setPinLockUntil] = useState(persistedPinLockUntil);

  useEffect(() => {
    if (unlockMode !== 'friction') return;
    const id = setInterval(() => {
      setFrictionLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(id);
  }, [unlockMode, frictionTotal]);

  const regretEnabled = db.settings.regretReplayEnabled !== false;
  const [regretLeft, setRegretLeft] = useState(regretEnabled ? 5 : 0);
  useEffect(() => {
    if (!regretEnabled) return;
    const id = setInterval(() => {
      setRegretLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(id);
  }, [regretEnabled]);
  const effectiveRegretLeft = regretEnabled ? regretLeft : 0;

  const boredomEnabled = db.settings.boredomDeckEnabled !== false;
  const [microDone, setMicroDone] = useState(false);
  const [microLeft, setMicroLeft] = useState<number | null>(null);
  const microPrompt = React.useMemo(() => {
    const dueCard = unlockCards[0];
    if (dueCard) return `Review flashcard: "${dueCard.front}"`;
    const openTask = db.tasks.find((t) => !t.done);
    if (openTask) return `Complete 30s micro-step on: "${openTask.title}"`;
    return 'Take 5 slow deep breaths (4s in · 6s out) instead of scrolling.';
  }, [unlockCards, db.tasks]);

  const recentRegrets = React.useMemo(
    () =>
      db.blockEvents
        .filter((ev) => (item ? ev.itemId === item.id : true) && ev.unlocked)
        .slice(0, 3),
    [db.blockEvents, item]
  );

  const isLockdownActive =
    db.settings.lockdownActive && !!db.settings.lockdownUntil && db.settings.lockdownUntil > nowMs;
  const isNightCurfewActive =
    !!db.settings.nightCurfewEnabled &&
    isTimeWithinWindow(db.settings.nightCurfewStart ?? '23:00', db.settings.nightCurfewEnd ?? '07:00', new Date(nowMs));
  const nowDt = new Date(nowMs);
  const isMorningGateActive =
    !!db.settings.morningDopamineGateEnabled &&
    !hasMorningGateCleared(db.sessions, db.timetableBlocks, nowDt);

  const finishUnlock = React.useCallback(
    (method: 'timer' | 'typing' | 'pin' | 'wallet' | 'hold' | 'flashcard') => {
      if (effectiveRegretLeft > 0) {
        Alert.alert('Reflect First', `Review your recent history for ${effectiveRegretLeft}s before unlocking.`);
        return;
      }
      if (isNightCurfewActive) {
        Alert.alert('Bedtime Lock Active', 'Bedtime Lock is active — unlocks are disabled until morning.');
        return;
      }
      if (isMorningGateActive && method !== 'pin') {
        Alert.alert('Morning Focus Gate', 'Complete a focus session first to unlock blocked apps today.');
        return;
      }
      if (isLockdownActive && method !== 'pin') {
        Alert.alert('Lockdown Active', 'Strict Lockdown is active until its timer ends.');
        return;
      }
      if (db.settings.earnedOnlyAccessEnabled && method !== 'wallet' && method !== 'pin') {
        Alert.alert('Earned-Only Mode', 'Only Focus Wallet time or Partner PIN can unlock apps while Earned-Only Mode is active.');
        return;
      }
      const finalReason = intentionNote.trim()
        ? `${selectedReason}: "${intentionNote.trim()}"`
        : selectedReason;
      if (item) {
        grantTempUnlock(item.id, unlockMinutes, method, finalReason);
      } else {
        logBlockEvent({
          itemId: null,
          itemName: 'Shield Intervention',
          itemType: 'app',
          unlocked: true,
          unlockMethod: method,
          reason: finalReason,
          durationSec: unlockMinutes * 60,
        });
      }
      Alert.alert('Temporary Unlock Granted', `Unlocked for ${unlockMinutes} minutes.`);
      if (router.canGoBack()) router.back();
      else router.replace('/(tabs)');
    },
    [item, grantTempUnlock, unlockMinutes, selectedReason, intentionNote, logBlockEvent, router, isNightCurfewActive, isMorningGateActive, isLockdownActive, effectiveRegretLeft, db.settings.earnedOnlyAccessEnabled]
  );

  // Real 30s Boredom Micro-Task countdown
  useEffect(() => {
    if (microLeft === null || microLeft <= 0) return;
    const id = setTimeout(() => {
      if (microLeft <= 1) {
        setMicroLeft(null);
        setMicroDone(true);
        const lastMicroTx = db.walletTransactions.find(
          (tx) => tx.reason === '30s Boredom Micro-Task reset'
        );
        const onCooldown = !!lastMicroTx && Date.now() - lastMicroTx.timestamp < 5 * 60 * 1000;
        if (!onCooldown) {
          addWalletSeconds(60, '30s Boredom Micro-Task reset');
        }
        hapticTap('success');
      } else {
        setMicroLeft(microLeft - 1);
      }
    }, 1000);
    return () => clearTimeout(id);
  }, [microLeft, db.walletTransactions, addWalletSeconds, hapticTap]);

  // Live Hold-to-Unlock ticker (side-effect-free timer)
  useEffect(() => {
    if (unlockMode !== 'hold' || !holding) {
      return;
    }
    const id = setTimeout(() => {
      const next = Number((holdElapsed + 0.1).toFixed(1));
      if (next >= holdTargetSec) {
        setHolding(false);
        setHoldElapsed(0);
        hapticTap('success');
        finishUnlock('hold');
      } else {
        setHoldElapsed(next);
      }
    }, 100);
    return () => clearTimeout(id);
  }, [unlockMode, holding, holdElapsed, holdTargetSec, hapticTap, finishUnlock]);

  const handleGoBackSafe = () => {
    logBlockEvent({
      itemId: item?.id ?? null,
      itemName: item?.name ?? 'Blocked App',
      itemType: item?.type ?? 'app',
      unlocked: false,
      unlockMethod: null,
      reason: 'Stepped back safely',
      durationSec: 0,
    });
    hapticTap('success');
    if (router.canGoBack()) router.back();
    else router.replace('/(tabs)');
  };

  const handleSpendWallet = () => {
    if (isNightCurfewActive) {
      Alert.alert('Bedtime Lock Active', 'Bedtime Lock is active — Focus Wallet unlocks are disabled until morning.');
      return;
    }
    if (isMorningGateActive) {
      Alert.alert('Morning Focus Gate', 'Complete a focus session first before spending Focus Wallet minutes.');
      return;
    }
    if (isLockdownActive) {
      Alert.alert('Lockdown Active', 'Focus Wallet unlocks are paused while Lockdown is active.');
      return;
    }
    const needed = unlockMinutes * 60;
    const ok = spendWalletSeconds(needed, `Unlocked ${item?.name ?? 'app'} for ${unlockMinutes}m`);
    if (!ok) {
      Alert.alert('Insufficient Wallet Time', `Focus more to earn ${unlockMinutes}m of screen time.`);
      return;
    }
    finishUnlock('wallet');
  };

  const handleVerifyPin = async () => {
    const now = Date.now();
    if (pinLockUntil > now) {
      const waitSec = Math.ceil((pinLockUntil - now) / 1000);
      Alert.alert('PIN Locked', `Too many wrong attempts. Try again in ${waitSec}s.`);
      return;
    }
    const ok = await verifyPin(pinInput, db.settings.pinHash);
    if (!ok) {
      const nextFails = pinFailures + 1;
      persistedPinFailures = nextFails;
      setPinFailures(nextFails);
      setPinInput('');
      hapticTap('error');
      if (nextFails >= 5) {
        const lockUntil = Date.now() + 60_000;
        persistedPinLockUntil = lockUntil;
        persistedPinFailures = 0;
        setPinLockUntil(lockUntil);
        setPinFailures(0);
        Alert.alert('PIN Locked (60s)', '5 wrong attempts detected. Please wait 60 seconds.');
      } else {
        Alert.alert('Wrong Partner PIN', `${5 - nextFails} attempts left before temporary lockout.`);
      }
      return;
    }
    persistedPinFailures = 0;
    persistedPinLockUntil = 0;
    setPinFailures(0);
    setPinLockUntil(0);
    finishUnlock('pin');
  };

  const typingMatches = typedText.trim() === targetParagraph;

  return (
    <View style={[styles.container, { backgroundColor: theme.bg }]}>
      <SafeAreaView style={{ flex: 1 }}>
        <ScrollView
          contentContainerStyle={styles.scroll}
          showsVerticalScrollIndicator={false}
          removeClippedSubviews={Platform.OS === 'android'}
        >
          <Card style={styles.centerHero}>
            <DotGridBackdrop spacing={14} opacity={0.85} />
            <Image
              source={require('../assets/images/icon.png')}
              style={{ width: 74, height: 74, borderRadius: 20, marginBottom: 14 }}
            />
            <IndexLabel index="SHIELD" label="PAUSE & REFLECT" />
            <Text style={[styles.title, { color: theme.text }]}>
              {item ? `${item.name} is Blocked` : 'Stay Focused'}
            </Text>
            <Text style={[styles.subtitle, { color: theme.textSecondary }]}>
              {db.settings.lockdownActive && db.settings.lockdownUntil && db.settings.lockdownUntil > nowMs
                ? `Lockdown active · ${formatRemainingMs(db.settings.lockdownUntil, nowMs)} left`
                : 'Pause before opening this distraction. Returning keeps your streak safe.'}
            </Text>
          </Card>

          {regretEnabled && (recentRegrets.length > 0 || (item && (item.launchesToday > 0 || todayUsedMin > 0))) && (
            <Card style={{ marginTop: 14 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <IndexLabel index="REPLAY" label="RECENT OPENS" />
                <Text style={{ fontSize: 10.5, fontWeight: '900', color: effectiveRegretLeft > 0 ? theme.amber : theme.emerald }}>
                  {effectiveRegretLeft > 0 ? `WAIT ${effectiveRegretLeft}S` : 'READY'}
                </Text>
              </View>
              {item && (
                <Text style={{ fontSize: 12, fontWeight: '700', color: theme.text, marginTop: 8 }}>
                  Today: {item.launchesToday}× opened · {todayUsedMin}m spent
                </Text>
              )}
              {recentRegrets.map((ev) => {
                const durM = Math.max(1, Math.round((ev.durationSec || 300) / 60));
                return (
                  <Text key={ev.id} style={{ fontSize: 11.5, color: theme.textSecondary, marginTop: 4 }}>
                    • {new Date(ev.timestamp).toLocaleTimeString([], { hour12: true, hour: 'numeric', minute: '2-digit' })} · {durM}m · {ev.reason}
                  </Text>
                );
              })}
            </Card>
          )}

          <Button
            title="Go Back (Keep Streak Safe)"
            variant="emerald"
            fullWidth
            style={{ marginTop: 14 }}
            icon={<ArrowLeft size={17} color={theme.primaryText} />}
            onPress={handleGoBackSafe}
          />

          {!isLockdownActive && (
            <Card style={{ marginTop: 12, gap: 10 }} borderColor={theme.borderStrong}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <IndexLabel index="GUARD" label="SPIRAL LOCKOUT" />
                {item && item.launchesToday > 0 && (
                  <Text style={{ fontSize: 10, fontWeight: '800', color: theme.danger, fontVariant: ['tabular-nums'] }}>
                    {item.launchesToday}× TODAY
                  </Text>
                )}
              </View>
              <Text style={{ fontSize: 12, color: theme.textSecondary, lineHeight: 17 }}>
                Caught in a loop? Lock all rules immediately so this app cannot be unlocked until the timer expires.
              </Text>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                {[
                  { label: 'Lock 1h', mins: 60 },
                  { label: 'Lock 3h', mins: 180 },
                ].map((opt) => (
                  <Button
                    key={opt.mins}
                    title={opt.label}
                    variant="danger"
                    compact
                    style={{ flex: 1 }}
                    icon={<Lock size={13} color="#FFFFFF" />}
                    onPress={() => {
                      hapticTap('success');
                      updateSettings({
                        lockdownActive: true,
                        lockdownUntil: Date.now() + opt.mins * 60_000,
                      });
                      Alert.alert(
                        'Spiral Lockout Active',
                        `Rules are locked for ${opt.mins === 60 ? '1 hour' : '3 hours'}. Close this app and get back to focus.`
                      );
                    }}
                  />
                ))}
              </View>
            </Card>
          )}

          {boredomEnabled && (
            <Card style={{ marginTop: 14 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <IndexLabel index="RESET" label="30S BREATHING RESET" />
                <Text style={{ fontSize: 10.5, fontWeight: '800', color: microDone ? theme.emerald : theme.textMuted }}>
                  {microDone ? 'DONE (+1M)' : 'QUICK RESET'}
                </Text>
              </View>
              <Text style={{ fontSize: 12.5, fontWeight: '700', color: theme.text, marginTop: 8 }}>
                {microPrompt}
              </Text>
              <Button
                title={
                  microDone
                    ? 'Reset Completed (+1m Earned)'
                    : microLeft !== null
                      ? `Breathe & Reset... ${microLeft}s`
                      : 'Start 30s Reset (+1m Free Time)'
                }
                variant="secondary"
                compact
                disabled={microDone || microLeft !== null}
                style={{ marginTop: 14 }}
                onPress={() => {
                  if (microDone || microLeft !== null) return;
                  hapticTap('light');
                  setMicroLeft(30);
                }}
              />
            </Card>
          )}

          {/* #6 Distraction Substitution Redirect ("Open This Instead") */}
          {item?.redirectPackage && (
            <Button
              title={`Open ${item.redirectName || 'Productive App'} Instead →`}
              variant="secondary"
              fullWidth
              style={{ marginTop: 14 }}
              onPress={() => {
                hapticTap('medium');
                const ok = PeakNative.launchApp(item.redirectPackage!);
                if (!ok) {
                  Alert.alert('App Not Found', `${item.redirectName || 'Selected app'} is not installed on this device.`);
                }
              }}
            />
          )}

          {/* #5 Signed Digital Commitment Contract */}
          {db.settings.contractSignaturePath && (
            <Card style={{ marginTop: 14, gap: 8 }}>
              <IndexLabel index="SIGNED" label="YOUR COMMITMENT CONTRACT" />
              <View
                style={{
                  height: 76,
                  borderRadius: 12,
                  borderWidth: 1,
                  borderColor: theme.border,
                  backgroundColor: theme.isDark ? '#050506' : '#FAFAFA',
                  overflow: 'hidden',
                }}
              >
                <Svg width="100%" height="100%" viewBox="0 0 320 170" preserveAspectRatio="xMidYMid meet">
                  <Path
                    d={db.settings.contractSignaturePath}
                    fill="none"
                    stroke={theme.text}
                    strokeWidth={3.2}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </Svg>
              </View>
              <Text style={{ fontSize: 10, color: theme.textMuted }}>
                You signed this promise before trying to unlock.
              </Text>
            </Card>
          )}

          {/* #3 "Burn Your Scroll" Live Money Counter */}
          <BurnScrollCard
            hourlyRate={hourlyRate}
            currency={currency}
            todayBurnCost={todayBurnCost}
            yearlyDaysLost={yearlyDaysLost}
            launchesToday={item ? item.launchesToday : null}
            primaryText={theme.primaryText}
          />

          {/* #4 Mirror-Mode Accountability Lock (offline front camera, zero photos saved) */}
          <Card style={{ marginTop: 14, gap: 10 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Camera size={14} color={theme.text} />
                <IndexLabel index="MIRROR" label="SELF-ACCOUNTABILITY" />
              </View>
              <Pressable
                onPress={handleToggleMirror}
                style={{
                  paddingHorizontal: 10,
                  paddingVertical: 5,
                  borderRadius: 999,
                  backgroundColor: mirrorOpen ? theme.primary : theme.surfaceAlt,
                  borderWidth: 1,
                  borderColor: mirrorOpen ? theme.primary : theme.borderStrong,
                }}
              >
                <Text style={{ fontSize: 9, fontWeight: '900', letterSpacing: 0.7, color: mirrorOpen ? theme.primaryText : theme.text }}>
                  {mirrorOpen ? 'HIDE' : 'OPEN MIRROR'}
                </Text>
              </Pressable>
            </View>
            {mirrorOpen && camPerm?.granted && Platform.OS !== 'web' ? (
              <View style={{ alignItems: 'center', gap: 10 }}>
                <View style={{ width: 180, height: 180, borderRadius: 90, overflow: 'hidden', borderWidth: 2, borderColor: theme.borderStrong }}>
                  <CameraView style={{ flex: 1 }} facing="front" />
                </View>
                <Text style={{ color: theme.text, fontSize: 14, fontWeight: '800', textAlign: 'center' }}>
                  Is this worth breaking your {db.streak.current}-day streak?
                </Text>
                <Text style={{ color: theme.textMuted, fontSize: 10, textAlign: 'center' }}>
                  100% offline live reflection · zero photos recorded
                </Text>
              </View>
            ) : (
              <Text style={{ color: theme.textMuted, fontSize: 11.5 }}>
                Look yourself in the eye before unlocking. Runs 100% offline — zero photos saved.
              </Text>
            )}
          </Card>

          {/* Message From Yourself */}
          {db.settings.personalMessage ? (
            <Card style={{ marginTop: 14, borderColor: theme.borderStrong }}>
              <IndexLabel index="NOTE" label="MESSAGE FROM YOURSELF" />
              <Text style={{ color: theme.text, fontSize: 15, fontWeight: '700', lineHeight: 22, marginTop: 6 }}>
                “{db.settings.personalMessage}”
              </Text>
            </Card>
          ) : null}

          {/* Intent Prompt */}
          {db.settings.intentPromptEnabled && (
            <Card style={{ marginTop: 18 }}>
              <Text style={[styles.sectionLabel, { color: theme.textMuted }]}>INTENT PROMPT · WHY OPEN?</Text>
              <View style={styles.reasonWrap}>
                {INTENT_REASONS.map((r) => {
                  const active = selectedReason === r;
                  return (
                    <Pressable
                      key={r}
                      onPress={() => setSelectedReason(r)}
                      style={[
                        styles.chip,
                        {
                          backgroundColor: active ? theme.primary : theme.surfaceAlt,
                          borderColor: active ? theme.primary : theme.border,
                        },
                      ]}
                    >
                      <Text style={{ fontSize: 11, fontWeight: '800', color: active ? theme.primaryText : theme.textSecondary }}>
                        {r}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
              <View style={[styles.reasonWrap, { marginTop: 10 }]}>
                {[2, 5, 10, 15].map((m) => (
                  <Pressable
                    key={m}
                    onPress={() => setUnlockMinutes(m)}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: unlockMinutes === m ? theme.primary : theme.surfaceAlt,
                        borderColor: unlockMinutes === m ? theme.primary : theme.border,
                      },
                    ]}
                  >
                    <Text style={{ fontSize: 11, fontWeight: '800', color: unlockMinutes === m ? theme.primaryText : theme.textSecondary }}>
                      {m} min
                    </Text>
                  </Pressable>
                ))}
              </View>
              <TextInput
                value={intentionNote}
                onChangeText={setIntentionNote}
                placeholder='One sentence: why are you opening this? (e.g. "reply to mom")'
                placeholderTextColor={theme.textMuted}
                style={[
                  styles.input,
                  {
                    marginTop: 10,
                    backgroundColor: theme.surfaceAlt,
                    color: theme.text,
                    borderColor: theme.border,
                    fontSize: 12,
                  },
                ]}
              />
            </Card>
          )}

          {/* Indexed 2×2 Ruled Bento Unlock Options */}
          <BentoHousing style={{ marginTop: 14 }}>
            <View style={{ flexDirection: 'row', gap: 1 }}>
              <BentoCell onPress={handleSpendWallet}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <IndexLabel index="01" label="WALLET" />
                  <Wallet size={15} color={theme.text} />
                </View>
                <Text style={[styles.optTitle, { color: theme.text }]}>Spend Wallet</Text>
                <Text style={[styles.optSub, { color: theme.textMuted }]}>
                  Bal: {formatClock(db.settings.walletBalanceSec)}
                </Text>
              </BentoCell>

              <BentoCell
                onPress={() => {
                  if (unlockMode !== 'friction') setFrictionLeft(frictionTotal);
                  setUnlockMode('friction');
                }}
              >
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <IndexLabel index="02" label="WAIT" />
                  <Lock size={15} color={theme.text} />
                </View>
                <Text style={[styles.optTitle, { color: theme.text }]}>Wait & Unlock</Text>
                <Text style={[styles.optSub, { color: theme.textMuted }]}>
                  {frictionTotal}s wait
                </Text>
              </BentoCell>
            </View>

            <View style={{ flexDirection: 'row', gap: 1 }}>
              <BentoCell onPress={() => setUnlockMode('typing')}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <IndexLabel index="03" label="TYPE" />
                  <Keyboard size={15} color={theme.text} />
                </View>
                <Text style={[styles.optTitle, { color: theme.text }]}>Typing Test</Text>
                <Text style={[styles.optSub, { color: theme.textMuted }]}>Exact paragraph</Text>
              </BentoCell>

              <BentoCell onPress={() => router.push('/unlock-challenge')}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <IndexLabel index="04" label="KEY" />
                  <QrCode size={15} color={theme.text} />
                </View>
                <Text style={[styles.optTitle, { color: theme.text }]}>QR / Steps / NFC</Text>
                <Text style={[styles.optSub, { color: theme.textMuted }]}>Real-world key</Text>
              </BentoCell>
            </View>
          </BentoHousing>

          {db.settings.pinHash && (
            <Button
              title="Unlock with Partner PIN"
              variant="secondary"
              fullWidth
              icon={<KeyRound size={15} color={theme.text} />}
              onPress={() => setUnlockMode('pin')}
              style={{ marginTop: 14 }}
            />
          )}

          {/* Inline Futuristic Unlocks: Hold 60s & 3-Flashcard Unlock */}
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
            <Button
              title={`Hold ${holdTargetSec}s Unlock`}
              variant={unlockMode === 'hold' ? 'primary' : 'secondary'}
              compact
              icon={<Fingerprint size={14} color={unlockMode === 'hold' ? theme.primaryText : theme.text} />}
              style={{ flex: 1 }}
              onPress={() => {
                setHolding(false);
                setHoldElapsed(0);
                setUnlockMode(unlockMode === 'hold' ? 'none' : 'hold');
              }}
            />
            <Button
              title={`Flashcards (${unlockCards.length})`}
              variant={unlockMode === 'flashcard' ? 'primary' : 'secondary'}
              compact
              icon={<BookOpen size={14} color={unlockMode === 'flashcard' ? theme.primaryText : theme.text} />}
              style={{ flex: 1 }}
              onPress={() => {
                setFcIdx(0);
                setFcFlipped(false);
                setUnlockMode(unlockMode === 'flashcard' ? 'none' : 'flashcard');
              }}
            />
          </View>

          {unlockMode === 'hold' && (
            <Card style={{ marginTop: 14, alignItems: 'center', paddingVertical: 18 }}>
              <IndexLabel index="HOLD" label={`KEEP PRESSED ${holdTargetSec}S`} />
              <Pressable
                onPressIn={() => setHolding(true)}
                onPressOut={() => setHolding(false)}
                style={{
                  width: 120,
                  height: 120,
                  borderRadius: 60,
                  borderWidth: 2,
                  alignItems: 'center',
                  justifyContent: 'center',
                  marginTop: 14,
                  backgroundColor: holding ? theme.primary : theme.surfaceAlt,
                  borderColor: holding ? theme.primary : theme.borderStrong,
                }}
              >
                <Fingerprint size={32} color={holding ? theme.primaryText : theme.text} />
                <Text
                  style={{
                    fontSize: 11,
                    fontWeight: '900',
                    marginTop: 6,
                    color: holding ? theme.primaryText : theme.text,
                  }}
                >
                  {holding ? `${(holdTargetSec - holdElapsed).toFixed(1)}S` : 'HOLD'}
                </Text>
              </Pressable>
              <SegmentedMeter value={holdElapsed / holdTargetSec} segments={20} height={5} style={{ marginTop: 14 }} />
            </Card>
          )}

          {unlockMode === 'flashcard' && (
            <Card style={{ marginTop: 14 }}>
              <IndexLabel
                index={unlockCards.length > 0 ? `${fcIdx + 1}/${unlockCards.length}` : '0/0'}
                label="FLASHCARD UNLOCK"
              />
              {unlockCards.length === 0 ? (
                <View style={{ marginTop: 10, gap: 8 }}>
                  <Text style={{ color: theme.textSecondary, fontSize: 12 }}>
                    No flashcards added yet. Create cards in Peak Labs → Mind to use Flashcard Unlock.
                  </Text>
                  <Button title="Open Peak Labs" compact onPress={() => router.push('/futuristic')} />
                </View>
              ) : (
                <View style={{ marginTop: 10, gap: 10 }}>
                  <Pressable
                    onPress={() => setFcFlipped(!fcFlipped)}
                    style={{
                      padding: 14,
                      borderRadius: Radius.md,
                      borderWidth: 1,
                      borderColor: theme.borderStrong,
                      backgroundColor: theme.surfaceAlt,
                    }}
                  >
                    <Text style={{ fontSize: 10, fontWeight: '800', color: theme.textMuted, letterSpacing: 1 }}>
                      {fcFlipped ? 'ANSWER' : 'TAP TO REVEAL ANSWER'}
                    </Text>
                    <Text style={{ color: theme.text, fontSize: 15, fontWeight: '700', marginTop: 6 }}>
                      {fcFlipped ? unlockCards[fcIdx].back : unlockCards[fcIdx].front}
                    </Text>
                  </Pressable>
                  <Button
                    title={
                      !fcFlipped
                        ? 'Tap Card Above to Reveal'
                        : fcIdx + 1 >= unlockCards.length
                          ? 'Got It & Unlock App'
                          : 'Got It → Next Card'
                    }
                    fullWidth
                    compact
                    disabled={!fcFlipped}
                    onPress={() => {
                      if (!fcFlipped) return;
                      reviewFlashcard(unlockCards[fcIdx].id, true);
                      if (fcIdx + 1 >= unlockCards.length) {
                        finishUnlock('flashcard');
                      } else {
                        setFcIdx(fcIdx + 1);
                        setFcFlipped(false);
                      }
                    }}
                  />
                </View>
              )}
            </Card>
          )}

          {unlockMode === 'friction' && (
            <Card style={{ marginTop: 14, alignItems: 'center' }} borderColor={theme.amber}>
              <Text style={{ color: theme.amber, fontSize: 12, fontWeight: '700' }}>
                WAIT TIMER
              </Text>
              <Text style={{ color: theme.text, fontSize: 36, fontWeight: '800', marginVertical: 10, fontVariant: ['tabular-nums'] }}>
                {formatClock(frictionLeft)}
              </Text>
              <Button
                title={frictionLeft > 0 ? 'Waiting...' : `Unlock for ${unlockMinutes}m`}
                disabled={frictionLeft > 0}
                fullWidth
                onPress={() => finishUnlock('timer')}
              />
            </Card>
          )}

          {unlockMode === 'typing' && (
            <Card style={{ marginTop: 14 }} borderColor={theme.primary}>
              <Text style={[styles.sectionLabel, { color: theme.textMuted }]}>TYPE THIS EXACTLY</Text>
              <Text style={{ color: theme.textSecondary, fontSize: 13, lineHeight: 19, marginBottom: 10 }}>
                {targetParagraph}
              </Text>
              <TextInput
                value={typedText}
                onChangeText={(next) => {
                  if (next.length - typedText.length > 4) {
                    Alert.alert('Typing Required', 'Please type the paragraph manually — pasting is disabled.');
                    return;
                  }
                  setTypedText(next);
                }}
                contextMenuHidden
                autoCorrect={false}
                autoComplete="off"
                multiline
                placeholder="Start typing here..."
                placeholderTextColor={theme.textMuted}
                style={[styles.textArea, { backgroundColor: theme.surfaceAlt, color: theme.text, borderColor: typingMatches ? theme.emerald : theme.border }]}
              />
              <Button
                title={typingMatches ? `Unlock for ${unlockMinutes}m` : 'Match paragraph to unlock'}
                disabled={!typingMatches}
                fullWidth
                onPress={() => finishUnlock('typing')}
                style={{ marginTop: 14 }}
              />
            </Card>
          )}

          {unlockMode === 'pin' && (
            <Card style={{ marginTop: 14 }} borderColor={theme.danger}>
              <Text style={[styles.sectionLabel, { color: theme.textMuted }]}>ENTER PARTNER PIN</Text>
              <TextInput
                value={pinInput}
                onChangeText={setPinInput}
                secureTextEntry
                keyboardType="number-pad"
                placeholder="Enter PIN"
                placeholderTextColor={theme.textMuted}
                style={[styles.input, { backgroundColor: theme.surfaceAlt, color: theme.text, borderColor: theme.border }]}
              />
              <Button title="Verify & Unlock" fullWidth onPress={handleVerifyPin} style={{ marginTop: 10 }} />
            </Card>
          )}

          <Text style={[styles.safetyNote, { color: theme.textMuted }]}>
            Safety guarantee: Calls, SMS, and emergency apps are never blocked.
          </Text>
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  scroll: { paddingHorizontal: Spacing.xl, paddingVertical: Spacing.xl, paddingBottom: 40 },
  centerHero: { alignItems: 'center', marginBottom: 14, marginTop: 4, paddingVertical: 22 },
  shieldCircle: {
    width: 78,
    height: 78,
    borderRadius: 24,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  title: { fontSize: 30, fontWeight: '800', letterSpacing: -1, marginTop: 14, textAlign: 'center' },
  subtitle: { fontSize: 13, textAlign: 'center', marginTop: 6, lineHeight: 19 },
  sectionLabel: { fontSize: 10, fontWeight: '700', letterSpacing: 1.4, marginBottom: 8 },
  reasonWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: Radius.pill, borderWidth: 1 },
  optionsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 14 },
  optCard: { width: '48.3%', padding: 14, gap: 4 },
  optTitle: { fontSize: 14, fontWeight: '700', marginTop: 4 },
  optSub: { fontSize: 11 },
  textArea: {
    minHeight: 88,
    borderRadius: Radius.md,
    borderWidth: 1,
    padding: 12,
    fontSize: 13,
    textAlignVertical: 'top',
  },
  input: {
    height: 44,
    borderRadius: Radius.md,
    borderWidth: 1,
    paddingHorizontal: 12,
    fontSize: 16,
  },
  safetyNote: {
    fontSize: 11,
    textAlign: 'center',
    marginTop: 22,
  },
});
