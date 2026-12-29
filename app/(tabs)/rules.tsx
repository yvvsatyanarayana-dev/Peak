import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  AppState,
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
import { useFocusEffect } from 'expo-router';
import {
  BatteryCharging,
  CalendarClock,
  ChevronDown,
  ChevronUp,
  Clock,
  Lock,
  MapPin,
  Plus,
  Shield,
  ShieldAlert,
  SlidersHorizontal,
  Trash2,
  Wifi,
  X,
} from 'lucide-react-native';
import { useFocusStats, useNowMinBucket, useNowMs, usePeak } from '@/context/PeakContext';
import { BentoCell, BentoHousing, Card } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { CollapsibleSection, SectionHeader, ToggleRow } from '@/components/ui/ToggleRow';
import { SleepLockModal } from '@/components/ui/SleepLockModal';
import { SignaturePadModal } from '@/components/ui/SignaturePadModal';
import { BentoPageHero } from '@/components/ui/BentoPageHero';
import { SwipeSheet } from '@/components/ui/SwipeSheet';
import { CognitiveTwinCard } from '@/components/ui/CognitiveTwinCard';
import { QuantumSuperpositionCard } from '@/components/ui/QuantumSuperpositionCard';
import { FocusCompilerCard } from '@/components/ui/FocusCompilerCard';
import { LockdownClockPicker } from '@/components/ui/LockdownClockPicker';
import { BentoStepperCell, BentoTimeRangePicker } from '@/components/ui/BentoStepper';
import { MotionView } from '@/components/ui/MotionView';
import { GlassAmbientBackdrop, IndexLabel, RegistrationCorners } from '@/components/ui/HudPrimitives';
import { promptBiometricAuth, verifyPinWithGuard } from '@/services/authGuard';
import {
  AutomationCondition,
  AutomationRulePriority,
  AutomationSoundPreset,
  AutomationTriggerType,
} from '@/types/models';
import { PeakNative } from '@/modules/peak-blocker/src';
import {
  evaluateRuleConditions,
  formatConditionShort,
  formatRuleSummary,
  formatSoundPresetShort,
  ruleRequiresLocation,
  sortRulesByPriority,
} from '@/utils/automationEngine';
import { getDensityTokens, Radius, Spacing } from '@/constants/theme';
import { format12h, formatRemainingMs } from '@/utils/time';

const DAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

const LiveRemainingText = React.memo(function LiveRemainingText({
  untilMs,
  prefix = '',
}: {
  untilMs: number | null | undefined;
  prefix?: string;
}) {
  const nowMs = useNowMs();
  return <>{prefix}{formatRemainingMs(untilMs ?? null, nowMs)}</>;
});

export default function RulesScreen() {
  const nowMinBucket = useNowMinBucket();
  const nowMs = nowMinBucket * 60_000;
  const {
    theme,
    db,
    isFocusPhaseRunning,
    env,
    updateSettings,
    startLockdown,
    addProfile,
    deleteProfile,
    addSchedule,
    updateSchedule,
    deleteSchedule,
    addAutomationRule,
    updateAutomationRule,
    deleteAutomationRule,
    cancelDelayedChange,
    queueDelayedChange,
    hapticTap,
  } = usePeak();
  const stats = useFocusStats();

  // Schedule form
  const [schName, setSchName] = useState('');
  const [showAdvancedCards, setShowAdvancedCards] = useState(false);

  React.useEffect(() => {
    const raf = requestAnimationFrame(() => setShowAdvancedCards(true));
    return () => cancelAnimationFrame(raf);
  }, []);
  const [schStart, setSchStart] = useState('09:00');
  const [schEnd, setSchEnd] = useState('12:00');
  const [schDays, setSchDays] = useState<number[]>([1, 2, 3, 4, 5]);
  const [schStrict, setSchStrict] = useState(false);
  const [editingSchId, setEditingSchId] = useState<string | null>(null);
  const [editSchName, setEditSchName] = useState('');
  const [editSchStart, setEditSchStart] = useState('09:00');
  const [editSchEnd, setEditSchEnd] = useState('12:00');
  const [editSchDays, setEditSchDays] = useState<number[]>([1, 2, 3, 4, 5]);
  const [editSchStrict, setEditSchStrict] = useState(false);
  const [newProfileName, setNewProfileName] = useState('');

  // Automation rule form (IF -> AND -> THEN multi-condition builder)
  const [ruleName, setRuleName] = useState('');
  const [triggerType, setTriggerType] = useState<AutomationTriggerType>('time');
  const [triggerValue, setTriggerValue] = useState('22:00-07:00');
  const [draftConditions, setDraftConditions] = useState<AutomationCondition[]>([]);
  const [rulePriority, setRulePriority] = useState<AutomationRulePriority>('normal');
  const [ruleLockMin, setRuleLockMin] = useState<number | null>(null);
  const [ruleEnableDnd, setRuleEnableDnd] = useState(false);
  const [ruleSoundPreset, setRuleSoundPreset] = useState<AutomationSoundPreset | null>(null);
  const [ruleTargetProfileId, setRuleTargetProfileId] = useState<string | null>(null);
  const [locStatus, setLocStatus] = useState<string | null>(null);

  // Exam countdown
  const [examTitle, setExamTitle] = useState(db.settings.examTitle ?? '');
  const [examDate, setExamDate] = useState(db.settings.examDate ?? '');

  // Biometric / Parent Mode Lock Gate (protects Rules just like Settings)
  const needsLockGate =
    db.settings.biometricLockEnabled || (db.settings.parentModeEnabled && !!db.settings.pinHash);
  const [rulesUnlocked, setRulesUnlocked] = useState(() => !needsLockGate);
  const [showRulesFallbackGate, setShowRulesFallbackGate] = useState(
    () => !db.settings.biometricLockEnabled
  );
  const [rulesGatePin, setRulesGatePin] = useState('');
  const [sleepLockOpen, setSleepLockOpen] = useState(false);
  const [signatureOpen, setSignatureOpen] = useState(false);
  const [customLockMin, setCustomLockMin] = useState(45);
  const [lockdownOpen, setLockdownOpen] = useState(false);
  const autoPromptedRef = useRef(false);
  const prevNeedsLockGateRef = useRef(needsLockGate);

  useFocusEffect(
    useCallback(() => {
      if (!needsLockGate) {
        setRulesUnlocked(true);
        autoPromptedRef.current = false;
      } else if (!prevNeedsLockGateRef.current && needsLockGate) {
        setRulesUnlocked(false);
        autoPromptedRef.current = false;
      }
      prevNeedsLockGateRef.current = needsLockGate;
      return () => {
        if (needsLockGate) {
          setRulesUnlocked(false);
          autoPromptedRef.current = false;
        }
      };
    }, [needsLockGate])
  );

  const handleUnlockRulesBiometric = useCallback(async () => {
    const res = await promptBiometricAuth('Unlock Peak Rules');
    if (res.ok) {
      hapticTap('success');
      setRulesUnlocked(true);
    } else if (res.reason) {
      Alert.alert('Authentication Failed', res.reason);
    }
  }, [hapticTap]);

  const handleUnlockRulesPin = useCallback(async () => {
    if (!db.settings.pinHash) return;
    const res = await verifyPinWithGuard(rulesGatePin.trim(), db.settings.pinHash);
    if (res.ok) {
      hapticTap('success');
      setRulesGatePin('');
      setRulesUnlocked(true);
    } else {
      hapticTap('error');
      Alert.alert('Access Denied', res.reason ?? 'Enter the correct Partner PIN to open Rules.');
    }
  }, [db.settings.pinHash, rulesGatePin, hapticTap]);

  useEffect(() => {
    if (!needsLockGate || rulesUnlocked || !db.settings.biometricLockEnabled || autoPromptedRef.current) return;
    autoPromptedRef.current = true;
    const t = setTimeout(() => {
      promptBiometricAuth('Unlock Peak Rules')
        .then((res) => {
          if (res.ok) {
            hapticTap('success');
            setRulesUnlocked(true);
          } else {
            setShowRulesFallbackGate(true);
          }
        })
        .catch(() => setShowRulesFallbackGate(true));
    }, 60);
    return () => clearTimeout(t);
  }, [needsLockGate, rulesUnlocked, db.settings.biometricLockEnabled, hapticTap]);

  const isLockdown =
    db.settings.lockdownActive && !!db.settings.lockdownUntil && db.settings.lockdownUntil > nowMs;
  const isQuickActive =
    db.settings.quickBlockActive && !!db.settings.quickBlockUntil && db.settings.quickBlockUntil > nowMs;
  const isShieldProtected = isLockdown || isQuickActive || isFocusPhaseRunning;

  const toggleDay = (d: number) => {
    setSchDays((prev) => (prev.includes(d) ? prev.filter((x) => x !== d) : [...prev, d]));
  };

  const openEditSchedule = (sch: (typeof db.schedules)[number]) => {
    setEditingSchId(sch.id);
    setEditSchName(sch.name);
    setEditSchStart(sch.startTime);
    setEditSchEnd(sch.endTime);
    setEditSchDays(sch.days);
    setEditSchStrict(sch.strict);
  };

  const toggleEditDay = (d: number) => {
    setEditSchDays((prev) => (prev.includes(d) ? prev.filter((x) => x !== d) : [...prev, d]));
  };

  const normalizeHHMM = (raw: string): string | null => {
    const m = /^(\d{1,2}):(\d{2})$/.exec(raw.trim());
    if (!m) return null;
    const h = Number(m[1]);
    const min = Number(m[2]);
    if (h < 0 || h > 23 || min < 0 || min > 59) return null;
    return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
  };

  const handleSaveEditedSchedule = () => {
    if (!editingSchId) return;
    if (!editSchName.trim()) {
      Alert.alert('Missing Name', 'Enter a schedule name.');
      return;
    }
    if (isLockdown) {
      Alert.alert('Lockdown Active', 'Schedules cannot be changed until lockdown ends.');
      return;
    }
    const start = normalizeHHMM(editSchStart);
    const end = normalizeHHMM(editSchEnd);
    if (!start || !end) {
      Alert.alert('Invalid Time', 'Use 24-hour HH:MM format (e.g. 09:00 and 17:30).');
      return;
    }
    updateSchedule(editingSchId, {
      name: editSchName.trim(),
      startTime: start,
      endTime: end,
      days: editSchDays.length > 0 ? editSchDays : [1, 2, 3, 4, 5],
      strict: editSchStrict,
    });
    hapticTap('success');
    setEditingSchId(null);
  };

  const [selectedProfileId, setSelectedProfileId] = useState<string>(
    db.settings.activeProfileId ?? db.profiles[0]?.id ?? 'prof_study'
  );
  const resolvedProfileId = db.profiles.some((p) => p.id === selectedProfileId)
    ? selectedProfileId
    : db.profiles[0]?.id ?? 'prof_study';

  const profileNameById = useMemo(
    () => new Map(db.profiles.map((p) => [p.id, p.name])),
    [db.profiles]
  );
  const getProfileName = (pid: string) => profileNameById.get(pid) ?? 'Profile';

  const triggerPlaceholder: Record<AutomationTriggerType, string> = {
    charging: 'No value needed (triggers while charging)',
    battery: 'Battery % level (e.g. 20)',
    wifi: 'Exact Wi-Fi name (e.g. Home-WiFi)',
    time: 'Time window (e.g. 22:00-07:00)',
    location: 'Tap "Use Current GPS" below',
  };

  const handleSelectTriggerType = (next: AutomationTriggerType) => {
    setTriggerType(next);
    if (next === 'charging') setTriggerValue('true');
    else if (next === 'battery') setTriggerValue('20');
    else if (next === 'time') setTriggerValue('22:00-07:00');
    else if (next === 'wifi') setTriggerValue('');
    else setTriggerValue('');
  };

  const handleAddDraftCondition = () => {
    if (triggerType === 'location') {
      handleCaptureLocation();
      return;
    }
    const cleanVal = triggerType === 'charging' ? 'true' : triggerValue.trim();
    if (!cleanVal) {
      Alert.alert('Missing Value', 'Enter a condition value before adding.');
      return;
    }
    setDraftConditions((prev) => [
      ...prev.filter((c) => c.type !== triggerType),
      { type: triggerType, value: cleanVal },
    ]);
    hapticTap('light');
  };

  const handleCaptureLocation = async () => {
    try {
      const Location = await import('expo-location');
      const perm = await Location.requestForegroundPermissionsAsync();
      if (perm.status !== 'granted') {
        Alert.alert('Location Denied', 'Grant location permission to create GPS geofence rules.');
        return;
      }
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      const coordLabel = `${pos.coords.latitude.toFixed(4)}, ${pos.coords.longitude.toFixed(4)}`;
      setTriggerType('location');
      setTriggerValue(coordLabel);
      setDraftConditions((prev) => [
        ...prev.filter((c) => c.type !== 'location'),
        {
          type: 'location',
          value: coordLabel,
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          radiusMeters: 200,
        },
      ]);
      setLocStatus(`GPS added: ${coordLabel} (200m)`);
      hapticTap('success');
    } catch {
      Alert.alert('GPS Unavailable', 'Unable to read location on this device right now.');
    }
  };

  const handleAddRule = () => {
    const cleanName = ruleName.trim();
    if (!cleanName) {
      Alert.alert('Rule Name Required', 'Give your automation rule a short name.');
      return;
    }
    const finalConditions: AutomationCondition[] =
      draftConditions.length > 0
        ? draftConditions
        : triggerType === 'location'
          ? []
          : [
              {
                type: triggerType,
                value: triggerType === 'charging' ? 'true' : triggerValue.trim() || triggerType,
              },
            ];
    if (finalConditions.length === 0) {
      Alert.alert('Add Condition', 'Add at least one condition (or tap Use Current GPS).');
      return;
    }
    const primary = finalConditions[0];
    const targetPid = ruleTargetProfileId || resolvedProfileId;
    addAutomationRule({
      name: cleanName,
      triggerType: primary.type,
      triggerValue: primary.value,
      latitude: primary.latitude ?? null,
      longitude: primary.longitude ?? null,
      radiusMeters: primary.radiusMeters ?? 200,
      profileId: targetPid,
      conditions: finalConditions,
      actions: {
        profileId: targetPid,
        startLockdownMinutes: ruleLockMin,
        enableDnd: ruleEnableDnd,
        soundPreset: ruleSoundPreset,
      },
      priority: rulePriority,
      enabled: true,
    });
    setRuleName('');
    setDraftConditions([]);
    setRuleLockMin(null);
    setRuleEnableDnd(false);
    setRuleSoundPreset(null);
    setRulePriority('normal');
    setLocStatus(null);
    hapticTap('success');
  };

  const cycleRulePriority = (id: string, current?: AutomationRulePriority) => {
    if (isLockdown) {
      Alert.alert('Lockdown Active', 'Cannot change rule priority during lockdown.');
      return;
    }
    const next: AutomationRulePriority =
      current === 'high' ? 'low' : current === 'low' ? 'normal' : 'high';
    updateAutomationRule(id, { priority: next });
    hapticTap('light');
  };

  const sortedAutomationRules = useMemo(
    () => sortRulesByPriority(db.automationRules),
    [db.automationRules]
  );

  const [liveWifiSsid, setLiveWifiSsid] = useState<string | null>(() =>
    env.nativeBridgeAvailable ? PeakNative.getCurrentWifiSsid() : null
  );

  useEffect(() => {
    if (!env.nativeBridgeAvailable) return;
    const refreshWifi = () => {
      setLiveWifiSsid(PeakNative.getCurrentWifiSsid());
    };
    refreshWifi();
    const sub = AppState.addEventListener('change', (next) => {
      if (next === 'active') refreshWifi();
    });
    const id = setInterval(refreshWifi, 10_000);
    return () => {
      sub.remove();
      clearInterval(id);
    };
  }, [env.nativeBridgeAvailable]);

  // Uses nowMinBucket + liveWifiSsid for real-time rule evaluation
  const liveEvalCtx = useMemo(() => {
    return {
      nowDate: new Date(nowMinBucket * 60_000),
      isCharging: env.isCharging,
      batteryLevel: env.batteryLevel,
      wifiSsid: liveWifiSsid || null,
    };
  }, [nowMinBucket, env.isCharging, env.batteryLevel, liveWifiSsid]);

  const handleAddSchedule = () => {
    if (!schName.trim()) {
      Alert.alert('Missing Name', 'Enter a schedule name first.');
      return;
    }
    if (schDays.length === 0) {
      Alert.alert('Select Days', 'Choose at least one day of the week.');
      return;
    }
    const start = normalizeHHMM(schStart);
    const end = normalizeHHMM(schEnd);
    if (!start || !end) {
      Alert.alert('Invalid Time', 'Use 24-hour HH:MM format (e.g. 09:00 and 12:00).');
      return;
    }
    addSchedule({
      name: schName.trim(),
      profileId: resolvedProfileId,
      days: schDays,
      startTime: start,
      endTime: end,
      strict: schStrict,
      reminderMinutesBefore: 10,
      enabled: true,
    });
    setSchName('');
    hapticTap('success');
  };

  const pendingChanges = useMemo(
    () => db.delayedChanges.filter((c) => !c.applied && !c.cancelled),
    [db.delayedChanges]
  );

  if (needsLockGate && !rulesUnlocked) {
    if (!showRulesFallbackGate) {
      return <SafeAreaView style={[styles.safe, { backgroundColor: theme.bg }]} />;
    }
    return (
      <SafeAreaView style={[styles.safe, { backgroundColor: theme.bg, justifyContent: 'center', padding: 20 }]}>
        <Card style={{ gap: 12, padding: 20 }}>
          <IndexLabel index="LOCK" label="RULES PROTECTED" />
          <Text style={{ color: theme.text, fontSize: 22, fontWeight: '900' }}>
            Verify to Continue
          </Text>
          <Text style={{ color: theme.textSecondary, fontSize: 13 }}>
            {db.settings.biometricLockEnabled
              ? 'Biometric lock is enabled for Rules.'
              : 'Parent Mode requires your Partner PIN.'}
          </Text>
          {db.settings.biometricLockEnabled && (
            <Button
              title="Unlock with Fingerprint"
              fullWidth
              onPress={handleUnlockRulesBiometric}
            />
          )}
          {db.settings.pinHash && (
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 4 }}>
              <TextInput
                value={rulesGatePin}
                onChangeText={setRulesGatePin}
                placeholder="Enter Partner PIN"
                placeholderTextColor={theme.textMuted}
                secureTextEntry
                keyboardType="number-pad"
                style={[styles.input, { flex: 1, backgroundColor: theme.surfaceAlt, color: theme.text, borderColor: theme.border }]}
              />
              <Button title="Unlock" compact onPress={handleUnlockRulesPin} />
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
        <View style={{ marginBottom: 4, paddingHorizontal: 2 }}>
          <Text style={[styles.title, { color: theme.text }]}>RULES</Text>
          <Text style={[styles.subtitle, { color: theme.textMuted }]}>
            {db.schedules.length} SCHEDULES · {db.automationRules.length} AUTOMATIONS · {isLockdown ? 'LOCKDOWN ON' : 'UNLOCKED'}
          </Text>
        </View>

        <BentoPageHero
          index="ENGINE"
          eyebrow={isLockdown ? 'LOCKDOWN' : 'AUTOMATION'}
          pillText={isLockdown ? 'LOCKED' : db.schedules.length + db.automationRules.length > 0 ? 'ARMED' : 'IDLE'}
          headline={
            isLockdown
              ? formatRemainingMs(db.settings.lockdownUntil, nowMs)
              : db.schedules.length + db.automationRules.length === 0
              ? 'STANDBY'
              : `${db.schedules.length + db.automationRules.length} ACTIVE`
          }
          subtitle={
            isLockdown
              ? 'Rules locked until timer ends'
              : db.schedules.length + db.automationRules.length === 0
              ? 'No schedules or smart rules enabled yet'
              : 'Schedules and smart rules running offline'
          }
          inverted={!isLockdown}
          danger={isLockdown}
          stats={[
            { label: 'PROFILES', value: String(db.profiles.length) },
            { label: 'SCHEDULES', value: String(db.schedules.length) },
            { label: 'RULES', value: String(db.automationRules.length) },
            { label: 'DELAY', value: db.settings.delayedChangesEnabled ? '24H' : 'OFF' },
          ]}
        />

        {/* Profiles Row + Quick Custom Profile Creator */}
        <CollapsibleSection title="Focus Profiles">
        <Card style={{ marginBottom: 8, paddingVertical: 10 }}>
          <View style={styles.inlineRow}>
            <TextInput
              value={newProfileName}
              onChangeText={setNewProfileName}
              placeholder="New custom profile (e.g. Coding, Reading)..."
              placeholderTextColor={theme.textMuted}
              style={[styles.input, { backgroundColor: theme.surfaceAlt, color: theme.text, borderColor: theme.border, flex: 1, height: 38 }]}
            />
            <Button
              title="Create"
              compact
              onPress={() => {
                if (!newProfileName.trim()) return;
                addProfile({
                  name: newProfileName.trim(),
                  mode: 'block',
                  icon: 'shield',
                  color: theme.text,
                  strict: false,
                  itemIds: [],
                });
                setNewProfileName('');
                hapticTap('success');
              }}
            />
          </View>
        </Card>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {db.profiles.map((p) => {
            const active = db.settings.activeProfileId === p.id;
            return (
              <Card
                key={p.id}
                inverted={active}
                onPress={() => {
                  if (db.settings.activeProfileId && isShieldProtected) {
                    Alert.alert('Rule Protected', 'Cannot switch or disable an active profile while a block or focus session is running.');
                    return;
                  }
                  setSelectedProfileId(p.id);
                  updateSettings({ activeProfileId: active ? null : p.id });
                }}
                borderColor={active ? theme.primary : theme.border}
                style={{ width: active ? 152 : 132, padding: 14 }}
              >
                {active && <RegistrationCorners color={theme.primaryText} size={7} inset={7} />}
                <View style={styles.rowBetween}>
                  <IndexLabel
                    index={p.strict ? 'STRICT' : 'MODE'}
                    label={p.mode === 'allow_only' ? 'ALLOW' : 'BLOCK'}
                    inverted={active}
                  />
                  {!p.isSystem && (
                    <Pressable
                      hitSlop={8}
                      onPress={() => {
                        if (isShieldProtected) {
                          Alert.alert('Rule Protected', 'Cannot delete profiles while a block or focus session is running.');
                          return;
                        }
                        deleteProfile(p.id);
                      }}
                    >
                      <Trash2 size={13} color={active ? theme.primaryText : theme.textMuted} />
                    </Pressable>
                  )}
                </View>
                <Text style={[styles.profName, { color: active ? theme.primaryText : theme.text }]}>{p.name}</Text>
                <Text style={{ fontSize: 10, color: active ? theme.primaryText : theme.textMuted, fontWeight: '700', marginTop: 4, opacity: active ? 0.7 : 1 }}>
                  {active ? 'ACTIVE' : 'TAP TO USE'}
                </Text>
              </Card>
            );
          })}
        </ScrollView>
        </CollapsibleSection>

        {/* Commitment & Lockdown */}
        <CollapsibleSection title="Lock & Protection">
        <Card borderColor={isLockdown ? theme.danger : theme.border}>
          <RegistrationCorners color={isLockdown ? theme.danger : theme.borderStrong} size={8} inset={9} />
          <Pressable
            disabled={isLockdown}
            onPress={() => {
              hapticTap('light');
              setLockdownOpen((v) => !v);
            }}
            style={styles.rowBetween}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}>
              <View style={[styles.iconBox, { backgroundColor: theme.dangerSoft }]}>
                <Lock size={18} color={theme.danger} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.cardTitle, { color: theme.text }]}>
                  {isLockdown ? (
                    <LiveRemainingText untilMs={db.settings.lockdownUntil} prefix="Lockdown: " />
                  ) : (
                    'Lockdown Mode'
                  )}
                </Text>
                <Text style={[styles.cardSub, { color: theme.textSecondary }]}>
                  Locks all rules until timer ends
                </Text>
              </View>
            </View>
            {!isLockdown && (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginLeft: 8 }}>
                <View
                  style={{
                    paddingHorizontal: 8,
                    paddingVertical: 4,
                    borderRadius: 8,
                    backgroundColor: theme.surfaceAlt,
                    borderWidth: 1,
                    borderColor: theme.border,
                  }}
                >
                  <Text style={{ fontSize: 11, fontWeight: '800', color: theme.text, fontVariant: ['tabular-nums'] }}>
                    {customLockMin >= 60
                      ? `${Math.floor(customLockMin / 60)}h${customLockMin % 60 ? ` ${customLockMin % 60}m` : ''}`
                      : `${customLockMin}m`}
                  </Text>
                </View>
                {lockdownOpen ? (
                  <ChevronUp size={18} color={theme.textMuted} />
                ) : (
                  <ChevronDown size={18} color={theme.textMuted} />
                )}
              </View>
            )}
          </Pressable>
          {!isLockdown && lockdownOpen && (
            <LockdownClockPicker
              minutes={customLockMin}
              onChangeMinutes={setCustomLockMin}
              onConfirmLock={(mins) => {
                Alert.alert(
                  'Start Lockdown?',
                  `You won't be able to disable blocking rules for ${mins >= 60 ? `${(mins / 60).toFixed(1).replace(/\.0$/, '')} hour(s) (${mins}m)` : `${mins} minutes`}.`,
                  [
                    { text: 'Cancel', style: 'cancel' },
                    {
                      text: 'Lock Rules',
                      style: 'destructive',
                      onPress: () => {
                        setLockdownOpen(false);
                        startLockdown(mins);
                      },
                    },
                  ]
                );
              }}
            />
          )}
        </Card>

        {/* Seamless 2×2 Ruled Bento Commitment Matrix */}
        <MotionView delay={60} distance={8}>
        <BentoHousing style={{ marginTop: 8 }}>
          {[
            [
              {
                idx: '01',
                title: 'Growing Wait Time',
                sub: '30s → 1m → 5m → 10m',
                active: db.settings.risingFrictionEnabled,
                toggle: () => {
                  if (db.settings.risingFrictionEnabled && db.settings.delayedChangesEnabled) {
                    queueDelayedChange({
                      description: 'Disable Growing Wait Time',
                      actionType: 'update_settings',
                      payloadJson: JSON.stringify({ patch: { risingFrictionEnabled: false } }),
                      delayHours: 24,
                    });
                    Alert.alert('24h Delay Queued', 'Disabling Growing Wait Time will take effect after 24 hours.');
                    return;
                  }
                  updateSettings({ risingFrictionEnabled: !db.settings.risingFrictionEnabled });
                },
              },
              {
                idx: '02',
                title: '24h Rule Delay',
                sub: 'Cool-down on removals',
                active: db.settings.delayedChangesEnabled,
                toggle: () => {
                  if (db.settings.delayedChangesEnabled) {
                    queueDelayedChange({
                      description: 'Disable 24h Rule Delay',
                      actionType: 'update_settings',
                      payloadJson: JSON.stringify({ patch: { delayedChangesEnabled: false } }),
                      delayHours: 24,
                    });
                    Alert.alert('24h Delay Queued', 'Disabling 24h Rule Delay will take effect after 24 hours.');
                    return;
                  }
                  updateSettings({ delayedChangesEnabled: true });
                },
              },
            ],
            [
              {
                idx: '03',
                title: 'Charger Lock',
                sub: 'Auto-block night charge',
                active: db.settings.chargerLockEnabled,
                toggle: () => {
                  if (db.settings.chargerLockEnabled && db.settings.delayedChangesEnabled) {
                    queueDelayedChange({
                      description: 'Disable Charger Lock',
                      actionType: 'update_settings',
                      payloadJson: JSON.stringify({ patch: { chargerLockEnabled: false } }),
                      delayHours: 24,
                    });
                    Alert.alert('24h Delay Queued', 'Disabling Charger Lock will take effect after 24 hours.');
                    return;
                  }
                  updateSettings({ chargerLockEnabled: !db.settings.chargerLockEnabled });
                },
              },
              {
                idx: '04',
                title: 'Exam Strict',
                sub: stats.examDaysLeft !== null ? `${stats.examDaysLeft}d remaining` : 'Tighten near exam',
                active: db.settings.examStrictnessAuto,
                toggle: () => {
                  if (db.settings.examStrictnessAuto && db.settings.delayedChangesEnabled) {
                    queueDelayedChange({
                      description: 'Disable Exam Strict',
                      actionType: 'update_settings',
                      payloadJson: JSON.stringify({ patch: { examStrictnessAuto: false } }),
                      delayHours: 24,
                    });
                    Alert.alert('24h Delay Queued', 'Disabling Exam Strict will take effect after 24 hours.');
                    return;
                  }
                  updateSettings({ examStrictnessAuto: !db.settings.examStrictnessAuto });
                },
              },
            ],
          ].map((pair, rIdx) => (
            <View key={rIdx} style={styles.ruledRow}>
              {pair.map((tile) => (
                <BentoCell
                  key={tile.idx}
                  inverted={tile.active}
                  onPress={() => {
                    if (tile.active && isShieldProtected) {
                      Alert.alert(
                        'Protection Locked',
                        `${tile.title} cannot be turned off while Lockdown, Quick Block, or a focus session is active.`
                      );
                      return;
                    }
                    hapticTap('light');
                    tile.toggle();
                  }}
                >
                  <View style={styles.rowBetween}>
                    <IndexLabel index={tile.idx} label={tile.active ? 'ON' : 'OFF'} inverted={tile.active} />
                    <View
                      style={{
                        width: 6,
                        height: 6,
                        borderRadius: 3,
                        backgroundColor: tile.active ? theme.primaryText : theme.borderStrong,
                      }}
                    />
                  </View>
                  <Text style={[styles.bentoTitle, { color: tile.active ? theme.primaryText : theme.text }]}>
                    {tile.title}
                  </Text>
                  <Text
                    style={[
                      styles.bentoSub,
                      { color: tile.active ? theme.primaryText : theme.textMuted, opacity: tile.active ? 0.68 : 1 },
                    ]}
                  >
                    {tile.sub}
                  </Text>
                </BentoCell>
              ))}
            </View>
          ))}
        </BentoHousing>
        </MotionView>
        </CollapsibleSection>

        <Button
          title="Open Sleep-Lock Nightstand Clock"
          variant="secondary"
          fullWidth
          style={{ marginTop: 10 }}
          onPress={() => {
            hapticTap('medium');
            setSleepLockOpen(true);
          }}
        />

        <Button
          title={
            db.settings.contractSignaturePath
              ? 'Update Signed Commitment Contract'
              : 'Sign Commitment Contract'
          }
          variant="secondary"
          fullWidth
          style={{ marginTop: 8 }}
          onPress={() => {
            hapticTap('medium');
            setSignatureOpen(true);
          }}
        />

        {pendingChanges.length > 0 && (
          <>
            <SectionHeader title="Scheduled Changes (24h)" />
            {pendingChanges.map((c) => (
              <Card key={c.id} style={{ marginBottom: 8 }}>
                <View style={styles.rowBetween}>
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: theme.text, fontWeight: '700', fontSize: 13 }}>{c.description}</Text>
                    <Text style={{ color: theme.amber, fontSize: 11, marginTop: 2 }}>
                      <LiveRemainingText untilMs={c.executeAfter} prefix="Applies in " />
                    </Text>
                  </View>
                  <Button title="Cancel" variant="secondary" compact onPress={() => cancelDelayedChange(c.id)} />
                </View>
              </Card>
            ))}
          </>
        )}

        {/* Schedules */}
        <CollapsibleSection title="Schedules">
        <Card>
          <TextInput
            value={schName}
            onChangeText={setSchName}
            placeholder="Schedule name (e.g. Morning Study)"
            placeholderTextColor={theme.textMuted}
            style={[styles.input, { backgroundColor: theme.surfaceAlt, color: theme.text, borderColor: theme.border, marginBottom: 8 }]}
          />
          <View style={styles.daysRow}>
            {DAYS.map((label, idx) => {
              const active = schDays.includes(idx);
              return (
                <Pressable
                  key={idx}
                  onPress={() => toggleDay(idx)}
                  style={[
                    styles.dayChip,
                    {
                      backgroundColor: active ? theme.primary : theme.surfaceAlt,
                      borderColor: active ? theme.primary : theme.border,
                    },
                  ]}
                >
                  <Text style={{ fontSize: 12, fontWeight: '700', color: active ? theme.primaryText : theme.textSecondary }}>
                    {label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          <View style={styles.inlineRow}>
            <TextInput
              value={schStart}
              onChangeText={setSchStart}
              placeholder="09:00"
              placeholderTextColor={theme.textMuted}
              style={[styles.input, { backgroundColor: theme.surfaceAlt, color: theme.text, borderColor: theme.border, flex: 1 }]}
            />
            <Text style={{ color: theme.textMuted }}>–</Text>
            <TextInput
              value={schEnd}
              onChangeText={setSchEnd}
              placeholder="12:00"
              placeholderTextColor={theme.textMuted}
              style={[styles.input, { backgroundColor: theme.surfaceAlt, color: theme.text, borderColor: theme.border, flex: 1 }]}
            />
            <Pressable
              onPress={() => setSchStrict(!schStrict)}
              style={[
                styles.strictChip,
                {
                  backgroundColor: schStrict ? theme.dangerSoft : theme.surfaceAlt,
                  borderColor: schStrict ? theme.danger : theme.border,
                },
              ]}
            >
              <Text style={{ fontSize: 11, fontWeight: '700', color: schStrict ? theme.danger : theme.textSecondary }}>
                Strict
              </Text>
            </Pressable>
          </View>
          <Button title="Add Schedule" compact fullWidth icon={<Plus size={14} color={theme.primaryText} />} onPress={handleAddSchedule} style={{ marginTop: 10 }} />
        </Card>

        {db.schedules.map((sch) => (
          <Card key={sch.id} style={{ marginTop: 8 }}>
            <View style={styles.rowBetween}>
              <View style={{ flex: 1 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <CalendarClock size={15} color={theme.accent} />
                  <Text style={{ color: theme.text, fontWeight: '700', fontSize: 14 }}>{sch.name}</Text>
                  {sch.strict && <Badge label="STRICT" tone="danger" />}
                </View>
                <Text style={{ color: theme.textMuted, fontSize: 11, marginTop: 3 }}>
                  {format12h(sch.startTime)} – {format12h(sch.endTime)} · {getProfileName(sch.profileId)} · {sch.days.map((d) => DAYS[d]).join(' ')}
                </Text>
              </View>
              <Pressable
                onPress={() => {
                  hapticTap('light');
                  openEditSchedule(sch);
                }}
                style={{ padding: 4 }}
              >
                <SlidersHorizontal size={15} color={theme.textSecondary} />
              </Pressable>
              <Pressable
                onPress={() => {
                  if (isShieldProtected && sch.enabled) {
                    Alert.alert('Rule Protected', 'Cannot pause schedules while a block or focus session is running.');
                    return;
                  }
                  updateSchedule(sch.id, { enabled: !sch.enabled });
                }}
                style={{ paddingHorizontal: 8 }}
              >
                <Text style={{ color: sch.enabled ? theme.emerald : theme.textMuted, fontWeight: '700', fontSize: 12 }}>
                  {sch.enabled ? 'ON' : 'OFF'}
                </Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  if (isShieldProtected && sch.enabled) {
                    Alert.alert('Rule Protected', 'Cannot delete active schedules while a block or focus session is running.');
                    return;
                  }
                  deleteSchedule(sch.id);
                }}
                style={{ padding: 4 }}
              >
                <Trash2 size={15} color={theme.textMuted} />
              </Pressable>
            </View>
          </Card>
        ))}
        </CollapsibleSection>

        {/* Smart Rule Builder (Multi-Condition IF -> AND -> THEN) */}
        <CollapsibleSection title="Smart Automation">
        <Card>
          <Text style={[styles.microLabel, { color: theme.textMuted }]}>1-TAP TEMPLATES</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 10 }}>
            {(
              [
                {
                  id: 'night',
                  label: 'Night Wind-Down',
                  name: 'Night Wind-Down',
                  priority: 'high' as const,
                  lockMin: 60,
                  conditions: [
                    { type: 'time' as const, value: '22:30-07:00' },
                    { type: 'charging' as const, value: 'true' },
                  ],
                },
                {
                  id: 'morning',
                  label: 'Morning Deep Work',
                  name: 'Morning Deep Work',
                  priority: 'high' as const,
                  lockMin: 45,
                  conditions: [{ type: 'time' as const, value: '08:00-11:30' }],
                },
                {
                  id: 'battery',
                  label: 'Low-Battery Shield',
                  name: 'Low-Battery Shield',
                  priority: 'normal' as const,
                  lockMin: null,
                  conditions: [{ type: 'battery' as const, value: '20' }],
                },
                {
                  id: 'desk',
                  label: 'Charging = Focus',
                  name: 'Desk Charging Lock',
                  priority: 'normal' as const,
                  lockMin: 25,
                  conditions: [{ type: 'charging' as const, value: 'true' }],
                },
              ]
            ).map((tpl) => (
              <Pressable
                key={tpl.id}
                onPress={() => {
                  setRuleName(tpl.name);
                  setDraftConditions(tpl.conditions);
                  setRulePriority(tpl.priority);
                  setRuleLockMin(tpl.lockMin);
                  hapticTap('light');
                }}
                style={[
                  styles.trigChip,
                  {
                    backgroundColor: ruleName === tpl.name ? theme.primarySoft : theme.surfaceAlt,
                    borderColor: ruleName === tpl.name ? theme.primary : theme.border,
                  },
                ]}
              >
                <Shield size={11} color={ruleName === tpl.name ? theme.accent : theme.textMuted} />
                <Text style={{ fontSize: 11, fontWeight: '700', color: ruleName === tpl.name ? theme.accent : theme.textSecondary }}>
                  {tpl.label}
                </Text>
              </Pressable>
            ))}
          </View>

          <TextInput
            value={ruleName}
            onChangeText={setRuleName}
            placeholder="Rule name (e.g. Night Study Lock)"
            placeholderTextColor={theme.textMuted}
            style={[styles.input, { backgroundColor: theme.surfaceAlt, color: theme.text, borderColor: theme.border, marginBottom: 10 }]}
          />

          <Text style={[styles.microLabel, { color: theme.textMuted }]}>WHEN</Text>
          <View style={styles.triggerGrid}>
            {[
              { id: 'time' as const, label: 'Time', icon: Clock },
              { id: 'charging' as const, label: 'Charging', icon: BatteryCharging },
              { id: 'battery' as const, label: 'Battery %', icon: Shield },
              { id: 'wifi' as const, label: 'Wi-Fi', icon: Wifi },
              { id: 'location' as const, label: 'GPS Place', icon: MapPin },
            ].map((t) => {
              const Icon = t.icon;
              const active = triggerType === t.id;
              return (
                <Pressable
                  key={t.id}
                  onPress={() => handleSelectTriggerType(t.id)}
                  style={[
                    styles.trigChip,
                    {
                      backgroundColor: active ? theme.primary : theme.surfaceAlt,
                      borderColor: active ? theme.primary : theme.border,
                    },
                  ]}
                >
                  <Icon size={12} color={active ? theme.primaryText : theme.textMuted} />
                  <Text style={{ fontSize: 11, fontWeight: '700', color: active ? theme.primaryText : theme.textSecondary }}>
                    {t.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {triggerType !== 'charging' && triggerType !== 'location' && (
            <TextInput
              value={triggerValue}
              onChangeText={setTriggerValue}
              placeholder={triggerPlaceholder[triggerType]}
              placeholderTextColor={theme.textMuted}
              style={[styles.input, { backgroundColor: theme.surfaceAlt, color: theme.text, borderColor: theme.border, marginTop: 8 }]}
            />
          )}

          <View style={styles.inlineRow}>
            <Button
              title={draftConditions.length === 0 ? 'Add Condition' : 'Add AND'}
              variant="secondary"
              compact
              icon={<Plus size={13} color={theme.text} />}
              onPress={handleAddDraftCondition}
              style={{ flex: 1, marginTop: 8 }}
            />
            <Button
              title="Use GPS"
              variant="secondary"
              compact
              icon={<MapPin size={13} color={theme.text} />}
              onPress={handleCaptureLocation}
              style={{ flex: 1, marginTop: 8 }}
            />
          </View>

          {draftConditions.length > 0 && (
            <View style={[styles.triggerGrid, { marginTop: 10 }]}>
              {draftConditions.map((c, idx) => (
                <View key={`${c.type}-${idx}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                  {idx > 0 && (
                    <Text style={{ color: theme.textMuted, fontSize: 10, fontWeight: '800' }}>AND</Text>
                  )}
                  <Pressable
                    onPress={() =>
                      setDraftConditions((prev) => prev.filter((_, i) => i !== idx))
                    }
                    style={[
                      styles.condPill,
                      { backgroundColor: theme.primarySoft, borderColor: theme.primary },
                    ]}
                  >
                    <Text style={{ fontSize: 10, fontWeight: '800', color: theme.accent }}>
                      {formatConditionShort(c)}
                    </Text>
                    <X size={11} color={theme.accent} />
                  </Pressable>
                </View>
              ))}
            </View>
          )}
          {locStatus && <Text style={{ color: theme.emerald, fontSize: 11, marginTop: 6 }}>{locStatus}</Text>}

          <View style={[styles.sep, { backgroundColor: theme.border }]} />

          <Text style={[styles.microLabel, { color: theme.textMuted }]}>THEN DO</Text>
          {db.profiles.length > 0 && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 8 }}>
              <View style={{ flexDirection: 'row', gap: 6 }}>
                {db.profiles.map((p) => {
                  const selected = (ruleTargetProfileId || resolvedProfileId) === p.id;
                  return (
                    <Pressable
                      key={p.id}
                      onPress={() => setRuleTargetProfileId(p.id)}
                      style={[
                        styles.trigChip,
                        {
                          backgroundColor: selected ? theme.primary : theme.surfaceAlt,
                          borderColor: selected ? theme.primary : theme.border,
                        },
                      ]}
                    >
                      <Text style={{ fontSize: 11, fontWeight: '700', color: selected ? theme.primaryText : theme.textSecondary }}>
                        {p.name}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </ScrollView>
          )}

          <View style={styles.triggerGrid}>
            <Pressable
              onPress={() =>
                setRuleLockMin((prev) => (prev === null ? 30 : prev === 30 ? 60 : null))
              }
              style={[
                styles.trigChip,
                {
                  backgroundColor: ruleLockMin ? theme.primarySoft : theme.surfaceAlt,
                  borderColor: ruleLockMin ? theme.primary : theme.border,
                },
              ]}
            >
              <Lock size={11} color={ruleLockMin ? theme.accent : theme.textMuted} />
              <Text style={{ fontSize: 11, fontWeight: '700', color: ruleLockMin ? theme.accent : theme.textSecondary }}>
                {ruleLockMin ? `Lock ${ruleLockMin}m` : 'Lockdown'}
              </Text>
            </Pressable>
            <Pressable
              onPress={() => setRuleEnableDnd((v) => !v)}
              style={[
                styles.trigChip,
                {
                  backgroundColor: ruleEnableDnd ? theme.primarySoft : theme.surfaceAlt,
                  borderColor: ruleEnableDnd ? theme.primary : theme.border,
                },
              ]}
            >
              <Text style={{ fontSize: 11, fontWeight: '700', color: ruleEnableDnd ? theme.accent : theme.textSecondary }}>
                {ruleEnableDnd ? 'Auto-DND ON' : 'Auto-DND'}
              </Text>
            </Pressable>
            <Pressable
              onPress={() => {
                const cycle: (AutomationSoundPreset | null)[] = [
                  null,
                  'lofi',
                  'piano',
                  'pad',
                  'acoustic',
                  'ambient',
                ];
                const idx = cycle.indexOf(ruleSoundPreset);
                setRuleSoundPreset(cycle[(idx + 1) % cycle.length]);
              }}
              style={[
                styles.trigChip,
                {
                  backgroundColor: ruleSoundPreset ? theme.primarySoft : theme.surfaceAlt,
                  borderColor: ruleSoundPreset ? theme.primary : theme.border,
                },
              ]}
            >
              <Text style={{ fontSize: 11, fontWeight: '700', color: ruleSoundPreset ? theme.accent : theme.textSecondary }}>
                {ruleSoundPreset ? formatSoundPresetShort(ruleSoundPreset) : 'Lo-Fi Music'}
              </Text>
            </Pressable>
          </View>

          <View style={[styles.rowBetween, { marginTop: 12 }]}>
            <Text style={[styles.microLabel, { color: theme.textMuted, marginBottom: 0 }]}>PRIORITY</Text>
            <View style={{ flexDirection: 'row', gap: 6 }}>
              {(['low', 'normal', 'high'] as AutomationRulePriority[]).map((p) => {
                const active = rulePriority === p;
                return (
                  <Pressable
                    key={p}
                    onPress={() => setRulePriority(p)}
                    style={[
                      styles.prioChip,
                      {
                        backgroundColor: active ? theme.primary : theme.surfaceAlt,
                        borderColor: active ? theme.primary : theme.border,
                      },
                    ]}
                  >
                    <Text style={{ fontSize: 10, fontWeight: '800', color: active ? theme.primaryText : theme.textMuted }}>
                      {p.toUpperCase()}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          <Button title="Save Automation Rule" compact onPress={handleAddRule} style={{ marginTop: 12 }} />
        </Card>

        {sortedAutomationRules.map((r) => {
          const { ifText, thenText } = formatRuleSummary(r, getProfileName);
          const prio = r.priority ?? 'normal';
          const isMatchingNow =
            r.enabled && !ruleRequiresLocation(r) && evaluateRuleConditions(r, liveEvalCtx);
          return (
            <Card key={r.id} style={{ marginTop: 8 }}>
              <View style={styles.rowBetween}>
                <View style={{ flex: 1, paddingRight: 8 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                    <Text style={{ color: theme.text, fontWeight: '700', fontSize: 14 }}>{r.name}</Text>
                    <Pressable onPress={() => cycleRulePriority(r.id, prio)}>
                      <Badge
                        label={prio.toUpperCase()}
                        tone={prio === 'high' ? 'danger' : prio === 'low' ? 'muted' : 'emerald'}
                      />
                    </Pressable>
                    {isMatchingNow && <Badge label="MATCHING" tone="primary" dot />}
                  </View>
                  <Text style={{ color: theme.textMuted, fontSize: 11, marginTop: 4 }}>
                    IF {ifText}
                  </Text>
                  <Text style={{ color: theme.textSecondary, fontSize: 11, fontWeight: '600', marginTop: 2 }}>
                    THEN {thenText}
                  </Text>
                </View>
                <Pressable
                  onPress={() => {
                    if (isShieldProtected && r.enabled) {
                      Alert.alert('Rule Protected', 'Cannot pause automation rules while a block or focus session is running.');
                      return;
                    }
                    updateAutomationRule(r.id, { enabled: !r.enabled });
                  }}
                  style={{ paddingHorizontal: 8 }}
                >
                  <Text style={{ color: r.enabled ? theme.emerald : theme.textMuted, fontWeight: '700', fontSize: 12 }}>
                    {r.enabled ? 'ON' : 'OFF'}
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => {
                    if (isShieldProtected && r.enabled) {
                      Alert.alert('Rule Protected', 'Cannot delete active automation rules while a block or focus session is running.');
                      return;
                    }
                    deleteAutomationRule(r.id);
                  }}
                >
                  <Trash2 size={15} color={theme.textMuted} />
                </Pressable>
              </View>
            </Card>
          );
        })}
        </CollapsibleSection>

        {/* Exam Countdown */}
        <CollapsibleSection title="Exam Countdown Lock">
        <Card>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 }}>
            <ShieldAlert size={16} color={theme.danger} />
            <Text style={{ color: theme.text, fontWeight: '700', fontSize: 14 }}>
              {stats.examDaysLeft !== null ? `${stats.examDaysLeft} days left` : 'Set your target exam date'}
            </Text>
          </View>
          <TextInput
            value={examTitle}
            onChangeText={setExamTitle}
            placeholder="Exam name (e.g. Finals / JEE / Boards)"
            placeholderTextColor={theme.textMuted}
            style={[styles.input, { backgroundColor: theme.surfaceAlt, color: theme.text, borderColor: theme.border, marginBottom: 8 }]}
          />
          <View style={{ gap: 8, marginBottom: 6 }}>
            <BentoHousing>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 1 }}>
                <BentoCell style={{ flex: 2.2, paddingVertical: 10, paddingHorizontal: 12 }}>
                  <Text style={{ fontSize: 9, fontWeight: '800', letterSpacing: 1, color: theme.textMuted }}>
                    TARGET DATE
                  </Text>
                  <Text style={{ fontSize: 15, fontWeight: '900', color: theme.text, marginTop: 2, fontVariant: ['tabular-nums'] }}>
                    {(() => {
                      const d = examDate ? new Date(`${examDate}T00:00:00`) : null;
                      if (!d || Number.isNaN(d.getTime())) return 'Not set';
                      return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
                    })()}
                  </Text>
                </BentoCell>
                <BentoStepperCell
                  label="DAYS FROM NOW"
                  value={(() => {
                    const d = examDate ? new Date(`${examDate}T00:00:00`) : null;
                    if (!d || Number.isNaN(d.getTime())) return 30;
                    const todayMid = new Date();
                    todayMid.setHours(0, 0, 0, 0);
                    return Math.max(1, Math.round((d.getTime() - todayMid.getTime()) / 86_400_000));
                  })()}
                  unit="d"
                  min={1}
                  max={730}
                  step={1}
                  onChange={(days) => {
                    const target = new Date();
                    target.setHours(0, 0, 0, 0);
                    target.setDate(target.getDate() + days);
                    const y = target.getFullYear();
                    const m = String(target.getMonth() + 1).padStart(2, '0');
                    const day = String(target.getDate()).padStart(2, '0');
                    setExamDate(`${y}-${m}-${day}`);
                  }}
                />
              </View>
            </BentoHousing>

            <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
              {[7, 14, 30, 90].map((dOffset) => {
                const target = new Date();
                target.setHours(0, 0, 0, 0);
                target.setDate(target.getDate() + dOffset);
                const iso = `${target.getFullYear()}-${String(target.getMonth() + 1).padStart(2, '0')}-${String(target.getDate()).padStart(2, '0')}`;
                const active = examDate === iso;
                return (
                  <Pressable
                    key={dOffset}
                    onPress={() => {
                      hapticTap('light');
                      setExamDate(iso);
                    }}
                    style={[
                      styles.prioChip,
                      {
                        flex: 1,
                        alignItems: 'center',
                        backgroundColor: active ? theme.primary : theme.surfaceAlt,
                        borderColor: active ? theme.primary : theme.border,
                      },
                    ]}
                  >
                    <Text style={{ fontSize: 10.5, fontWeight: '800', color: active ? theme.primaryText : theme.textSecondary }}>
                      +{dOffset}d
                    </Text>
                  </Pressable>
                );
              })}
              <Button
                title="Save"
                compact
                onPress={() => {
                  updateSettings({
                    examTitle: examTitle.trim() || null,
                    examDate: examDate.trim() || null,
                  });
                  hapticTap('success');
                }}
              />
            </View>
          </View>
          <ToggleRow
            title="Auto-tighten rules near exam"
            subtitle="Make unlock waits longer as exam day gets closer"
            value={db.settings.examStrictnessAuto}
            onToggle={(v) => {
              if (!v && isShieldProtected) {
                Alert.alert('Rule Protected', 'Exam auto-tighten cannot be disabled while a shield or focus session is active.');
                return;
              }
              updateSettings({ examStrictnessAuto: v });
            }}
          />
          <ToggleRow
            title="App-Switch Loop Breaker"
            subtitle="30s pattern-interrupt if you bounce across 4+ apps in 60s"
            value={!!db.settings.appSwitchLoopBreakerEnabled}
            onToggle={(v) => updateSettings({ appSwitchLoopBreakerEnabled: v })}
          />
          <ToggleRow
            title="Semantic Content Firewall"
            subtitle="Allow study-matching YouTube & web content; block off-topic Shorts/memes"
            value={!!db.settings.semanticFirewallEnabled}
            onToggle={(v) => updateSettings({ semanticFirewallEnabled: v })}
          />
          <ToggleRow
            title="Relapse Predictor Auto-Shield"
            subtitle="Auto-arm 25m Shield 5m before your predicted high-risk hour"
            value={!!db.settings.relapseAutoShieldEnabled}
            onToggle={(v) => updateSettings({ relapseAutoShieldEnabled: v })}
          />
        </Card>
        </CollapsibleSection>

        {showAdvancedCards && (
          <>
            <CollapsibleSection title="Smart Focus Insights">
              <CognitiveTwinCard />
            </CollapsibleSection>

            <CollapsibleSection title="Quick Mode Switcher">
              <QuantumSuperpositionCard />
            </CollapsibleSection>

            <CollapsibleSection title="Smart Rule Builder">
              <FocusCompilerCard />
            </CollapsibleSection>
          </>
        )}

        <View style={{ height: 116 }} />
      </ScrollView>

      {/* Edit Schedule Modal */}
      {editingSchId !== null && (
      <Modal visible animationType="slide" transparent onRequestClose={() => setEditingSchId(null)}>
        <View
          style={{
            flex: 1,
            backgroundColor: 'rgba(0,0,0,0.65)',
            justifyContent: 'flex-end',
          }}
        >
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setEditingSchId(null)} />
          <SwipeSheet onClose={() => setEditingSchId(null)} showHandle={false}>
          <View
            style={{
              backgroundColor: theme.bgElevated,
              borderTopLeftRadius: 24,
              borderTopRightRadius: 24,
              borderWidth: 1,
              borderColor: theme.border,
              padding: 18,
              paddingTop: 10,
              paddingBottom: 28,
            }}
          >
            <View style={{ alignItems: 'center', marginBottom: 10 }}>
              <View style={{ width: 36, height: 4, borderRadius: 2, backgroundColor: theme.borderStrong }} />
            </View>
            <Text style={{ color: theme.text, fontSize: 17, fontWeight: '800' }}>
              Edit Schedule
            </Text>

            <TextInput
              value={editSchName}
              onChangeText={setEditSchName}
              placeholder="Schedule name"
              placeholderTextColor={theme.textMuted}
              style={[
                styles.input,
                { backgroundColor: theme.surface, color: theme.text, borderColor: theme.border, marginTop: 14, marginBottom: 10 },
              ]}
            />

            <View style={styles.daysRow}>
              {DAYS.map((d, idx) => {
                const active = editSchDays.includes(idx);
                return (
                  <Pressable
                    key={idx}
                    onPress={() => toggleEditDay(idx)}
                    style={[
                      styles.dayChip,
                      {
                        backgroundColor: active ? theme.primary : theme.surfaceAlt,
                        borderColor: active ? theme.primary : theme.border,
                      },
                    ]}
                  >
                    <Text style={{ fontSize: 11, fontWeight: '800', color: active ? theme.primaryText : theme.textSecondary }}>
                      {d}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <BentoTimeRangePicker
              startTime={editSchStart}
              endTime={editSchEnd}
              onChangeStart={setEditSchStart}
              onChangeEnd={setEditSchEnd}
            />
            <Pressable
              onPress={() => setEditSchStrict(!editSchStrict)}
              style={[
                styles.strictChip,
                {
                  marginTop: 8,
                  alignItems: 'center',
                  backgroundColor: editSchStrict ? theme.dangerSoft : theme.surfaceAlt,
                  borderColor: editSchStrict ? theme.danger : theme.border,
                },
              ]}
            >
              <Text style={{ fontSize: 11.5, fontWeight: '800', color: editSchStrict ? theme.danger : theme.textSecondary }}>
                {editSchStrict ? 'Strict Mode ON — Cannot pause during window' : 'Strict Mode OFF — Tap to lock'}
              </Text>
            </Pressable>

            <Button title="Save Schedule" fullWidth onPress={handleSaveEditedSchedule} style={{ marginTop: 14 }} />
          </View>
          </SwipeSheet>
        </View>
      </Modal>
      )}
      {sleepLockOpen && (
        <SleepLockModal
          visible={sleepLockOpen}
          streakDays={db.streak.current}
          onClose={() => setSleepLockOpen(false)}
        />
      )}
      {signatureOpen && (
        <SignaturePadModal
          visible={signatureOpen}
          onClose={() => setSignatureOpen(false)}
          onSave={(svgPath) =>
            updateSettings({
              contractSignaturePath: svgPath,
              contractSignedAt: Date.now(),
            })
          }
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { paddingHorizontal: Spacing.md, paddingTop: Spacing.sm },
  title: { fontSize: 20, fontWeight: '900', letterSpacing: 2.2 },
  subtitle: { fontSize: 10, fontWeight: '700', letterSpacing: 1.0, marginTop: 3 },
  profName: { fontSize: 16, fontWeight: '800', marginTop: 10 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  iconBox: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  cardTitle: { fontSize: 15, fontWeight: '700' },
  cardSub: { fontSize: 12, marginTop: 2 },
  lockRow: { flexDirection: 'row', gap: 8, marginTop: 12 },
  ruledHousing: { borderRadius: Radius.lg, borderWidth: 1, overflow: 'hidden', gap: 1 },
  ruledRow: { flexDirection: 'row', gap: 1 },
  bentoCell: { flex: 1, padding: 14 },
  bentoTitle: { fontSize: 13, fontWeight: '800', marginTop: 10, letterSpacing: -0.2 },
  bentoSub: { fontSize: 10, fontWeight: '600', marginTop: 2 },
  sep: { height: StyleSheet.hairlineWidth, marginVertical: 10 },
  input: {
    height: 42,
    borderRadius: Radius.md,
    borderWidth: 1,
    paddingHorizontal: 12,
    fontSize: 14,
  },
  daysRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 10 },
  dayChip: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inlineRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  strictChip: { paddingHorizontal: 12, height: 42, borderRadius: Radius.md, borderWidth: 1, justifyContent: 'center' },
  triggerGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  trigChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: Radius.pill,
    borderWidth: 1,
  },
  microLabel: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.0,
    marginBottom: 8,
  },
  condPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: Radius.pill,
    borderWidth: 1,
  },
  prioChip: {
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: Radius.pill,
    borderWidth: 1,
  },
});
