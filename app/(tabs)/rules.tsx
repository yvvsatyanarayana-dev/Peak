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
import {
  BatteryCharging,
  CalendarClock,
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
import { useFocusLock, useFocusStats } from '@/context/FocusLockContext';
import { Card } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { SectionHeader, ToggleRow } from '@/components/ui/ToggleRow';
import { SleepLockModal } from '@/components/ui/SleepLockModal';
import { SignaturePadModal } from '@/components/ui/SignaturePadModal';
import { BentoPageHero } from '@/components/ui/BentoPageHero';
import { MotionView } from '@/components/ui/MotionView';
import { GlassAmbientBackdrop, IndexLabel, RegistrationCorners } from '@/components/ui/HudPrimitives';
import { promptBiometricAuth, verifyPinWithGuard } from '@/services/authGuard';
import { AutomationTriggerType } from '@/types/models';
import { Radius, Spacing } from '@/constants/theme';
import { formatRemainingMs } from '@/utils/time';

const DAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

export default function RulesScreen() {
  const {
    theme,
    db,
    nowMs,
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
    hapticTap,
  } = useFocusLock();
  const stats = useFocusStats();

  // Schedule form
  const [schName, setSchName] = useState('');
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

  // Automation rule form
  const [ruleName, setRuleName] = useState('');
  const [triggerType, setTriggerType] = useState<AutomationTriggerType>('charging');
  const [triggerValue, setTriggerValue] = useState('Night Charge');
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
  const autoPromptedRef = useRef(false);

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

  const handleSaveEditedSchedule = () => {
    if (!editingSchId || !editSchName.trim()) return;
    if (isLockdown) {
      Alert.alert('Lockdown Active', 'Schedules cannot be changed until lockdown ends.');
      return;
    }
    updateSchedule(editingSchId, {
      name: editSchName.trim(),
      startTime: editSchStart.trim() || '09:00',
      endTime: editSchEnd.trim() || '12:00',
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

  const handleCaptureLocation = async () => {
    try {
      const Location = await import('expo-location');
      const perm = await Location.requestForegroundPermissionsAsync();
      if (perm.status !== 'granted') {
        Alert.alert('Location Denied', 'Grant location permission to create GPS geofence rules.');
        return;
      }
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      setTriggerType('location');
      setTriggerValue(`${pos.coords.latitude.toFixed(4)}, ${pos.coords.longitude.toFixed(4)}`);
      setLocStatus('Live GPS coordinates captured');
      addAutomationRule({
        name: ruleName.trim() || 'Study Zone Geofence',
        triggerType: 'location',
        triggerValue: `${pos.coords.latitude.toFixed(4)}, ${pos.coords.longitude.toFixed(4)}`,
        latitude: pos.coords.latitude,
        longitude: pos.coords.longitude,
        radiusMeters: 200,
        profileId: resolvedProfileId,
        enabled: true,
      });
      setRuleName('');
      hapticTap('success');
    } catch {
      Alert.alert('GPS Unavailable', 'Unable to read location on this device right now.');
    }
  };

  const handleAddRule = () => {
    if (!ruleName.trim()) return;
    addAutomationRule({
      name: ruleName.trim(),
      triggerType,
      triggerValue: triggerValue.trim() || triggerType,
      latitude: null,
      longitude: null,
      radiusMeters: 200,
      profileId: resolvedProfileId,
      enabled: true,
    });
    setRuleName('');
  };

  const handleAddSchedule = () => {
    if (!schName.trim() || schDays.length === 0) return;
    addSchedule({
      name: schName.trim(),
      profileId: resolvedProfileId,
      days: schDays,
      startTime: schStart || '09:00',
      endTime: schEnd || '12:00',
      strict: schStrict,
      reminderMinutesBefore: 10,
      enabled: true,
    });
    setSchName('');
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
        contentContainerStyle={styles.scroll}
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
        <SectionHeader title="Focus Profiles" />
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
                  setSelectedProfileId(p.id);
                  updateSettings({ activeProfileId: active ? null : p.id });
                }}
                borderColor={active ? theme.primary : theme.border}
                style={{ width: 132, padding: 14 }}
              >
                <View style={styles.rowBetween}>
                  <Badge label={p.mode === 'allow_only' ? 'ALLOW-ONLY' : 'BLOCK'} tone={p.strict && !active ? 'danger' : 'muted'} />
                  {!p.isSystem && (
                    <Pressable
                      hitSlop={8}
                      onPress={() => {
                        if (isLockdown) {
                          Alert.alert('Lockdown Active', 'Cannot delete profiles during lockdown.');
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
                  {active ? 'ACTIVE NOW' : 'TAP TO ENGAGE'}
                </Text>
              </Card>
            );
          })}
        </ScrollView>

        {/* Commitment & Lockdown */}
        <SectionHeader title="Commitment Controls" />
        <Card borderColor={isLockdown ? theme.danger : theme.border}>
          <RegistrationCorners color={isLockdown ? theme.danger : theme.borderStrong} size={8} inset={9} />
          <View style={styles.rowBetween}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}>
              <View style={[styles.iconBox, { backgroundColor: theme.dangerSoft }]}>
                <Lock size={18} color={theme.danger} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.cardTitle, { color: theme.text }]}>
                  {isLockdown ? `Lockdown: ${formatRemainingMs(db.settings.lockdownUntil, nowMs)}` : 'Lockdown Mode'}
                </Text>
                <Text style={[styles.cardSub, { color: theme.textSecondary }]}>
                  Rules cannot be edited or deleted until the timer expires.
                </Text>
              </View>
            </View>
          </View>
          {!isLockdown && (
            <View style={styles.lockRow}>
              {[30, 60, 180].map((m) => (
                <Button
                  key={m}
                  title={`Lock ${m >= 60 ? `${m / 60}h` : `${m}m`}`}
                  variant="danger"
                  compact
                  style={{ flex: 1 }}
                  onPress={() =>
                    Alert.alert(
                      'Start Lockdown?',
                      `You won't be able to disable blocking rules for ${m >= 60 ? `${m / 60} hour(s)` : `${m} minutes`}.`,
                      [
                        { text: 'Cancel', style: 'cancel' },
                        { text: 'Lock Rules', style: 'destructive', onPress: () => startLockdown(m) },
                      ]
                    )
                  }
                />
              ))}
            </View>
          )}
        </Card>

        {/* Seamless 2×2 Ruled Bento Commitment Matrix */}
        <MotionView delay={60} distance={8}>
        <View style={[styles.ruledHousing, { borderColor: theme.border, backgroundColor: theme.border, marginTop: 8 }]}>
          {[
            [
              {
                idx: '01',
                title: 'Rising Friction',
                sub: '30s → 1m → 5m → 10m',
                active: db.settings.risingFrictionEnabled,
                toggle: () => updateSettings({ risingFrictionEnabled: !db.settings.risingFrictionEnabled }),
              },
              {
                idx: '02',
                title: '24h Rule Delay',
                sub: 'Cool-down on removals',
                active: db.settings.delayedChangesEnabled,
                toggle: () => updateSettings({ delayedChangesEnabled: !db.settings.delayedChangesEnabled }),
              },
            ],
            [
              {
                idx: '03',
                title: 'Charger Lock',
                sub: 'Auto-block night charge',
                active: db.settings.chargerLockEnabled,
                toggle: () => updateSettings({ chargerLockEnabled: !db.settings.chargerLockEnabled }),
              },
              {
                idx: '04',
                title: 'Exam Strict',
                sub: stats.examDaysLeft !== null ? `${stats.examDaysLeft}d remaining` : 'Tighten near exam',
                active: db.settings.examStrictnessAuto,
                toggle: () => updateSettings({ examStrictnessAuto: !db.settings.examStrictnessAuto }),
              },
            ],
          ].map((pair, rIdx) => (
            <View key={rIdx} style={styles.ruledRow}>
              {pair.map((tile) => (
                <Pressable
                  key={tile.idx}
                  onPress={() => {
                    hapticTap('light');
                    tile.toggle();
                  }}
                  style={[
                    styles.bentoCell,
                    { backgroundColor: tile.active ? theme.primary : theme.surface },
                  ]}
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
                </Pressable>
              ))}
            </View>
          ))}
        </View>
        </MotionView>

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
            <SectionHeader title="Pending 24h Delayed Changes" />
            {pendingChanges.map((c) => (
              <Card key={c.id} style={{ marginBottom: 8 }}>
                <View style={styles.rowBetween}>
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: theme.text, fontWeight: '700', fontSize: 13 }}>{c.description}</Text>
                    <Text style={{ color: theme.amber, fontSize: 11, marginTop: 2 }}>
                      Applies in {formatRemainingMs(c.executeAfter, nowMs)}
                    </Text>
                  </View>
                  <Button title="Cancel" variant="secondary" compact onPress={() => cancelDelayedChange(c.id)} />
                </View>
              </Card>
            ))}
          </>
        )}

        {/* Schedules */}
        <SectionHeader title="Schedules" />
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
                  {sch.startTime} – {sch.endTime} · {getProfileName(sch.profileId)} · {sch.days.map((d) => DAYS[d]).join(' ')}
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
                  if (isLockdown && sch.enabled) {
                    Alert.alert('Lockdown Active', 'Cannot pause schedules during lockdown.');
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
                  if (isLockdown) {
                    Alert.alert('Lockdown Active', 'Cannot delete schedules during lockdown.');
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

        {/* Smart Rule Builder */}
        <SectionHeader title="Smart Automation (IF → THEN)" />
        <Card>
          <TextInput
            value={ruleName}
            onChangeText={setRuleName}
            placeholder="Rule name (e.g. Library Focus)"
            placeholderTextColor={theme.textMuted}
            style={[styles.input, { backgroundColor: theme.surfaceAlt, color: theme.text, borderColor: theme.border, marginBottom: 8 }]}
          />
          <View style={styles.triggerGrid}>
            {[
              { id: 'charging' as const, label: 'Charging', icon: BatteryCharging },
              { id: 'battery' as const, label: 'Battery %', icon: Shield },
              { id: 'wifi' as const, label: 'Wi-Fi', icon: Wifi },
              { id: 'time' as const, label: 'Time', icon: Clock },
              { id: 'location' as const, label: 'GPS Place', icon: MapPin },
            ].map((t) => {
              const Icon = t.icon;
              const active = triggerType === t.id;
              return (
                <Pressable
                  key={t.id}
                  onPress={() => setTriggerType(t.id)}
                  style={[
                    styles.trigChip,
                    {
                      backgroundColor: active ? theme.primarySoft : theme.surfaceAlt,
                      borderColor: active ? theme.primary : theme.border,
                    },
                  ]}
                >
                  <Icon size={12} color={active ? theme.accent : theme.textMuted} />
                  <Text style={{ fontSize: 11, fontWeight: '700', color: active ? theme.accent : theme.textSecondary }}>
                    {t.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          <TextInput
            value={triggerValue}
            onChangeText={setTriggerValue}
            placeholder="Trigger condition (e.g. <20%, Campus-WiFi, 08:00-11:00)"
            placeholderTextColor={theme.textMuted}
            style={[styles.input, { backgroundColor: theme.surfaceAlt, color: theme.text, borderColor: theme.border, marginTop: 8 }]}
          />
          <View style={styles.inlineRow}>
            <Button title="Add Rule" compact onPress={handleAddRule} style={{ flex: 1, marginTop: 8 }} />
            <Button
              title="Use Current GPS"
              variant="secondary"
              compact
              icon={<MapPin size={14} color={theme.text} />}
              onPress={handleCaptureLocation}
              style={{ flex: 1, marginTop: 8 }}
            />
          </View>
          {locStatus && <Text style={{ color: theme.emerald, fontSize: 11, marginTop: 6 }}>{locStatus}</Text>}
        </Card>

        {db.automationRules.map((r) => (
          <Card key={r.id} style={{ marginTop: 8 }}>
            <View style={styles.rowBetween}>
              <View style={{ flex: 1 }}>
                <Text style={{ color: theme.text, fontWeight: '700', fontSize: 14 }}>{r.name}</Text>
                <Text style={{ color: theme.textMuted, fontSize: 11, marginTop: 2 }}>
                  IF {r.triggerType.toUpperCase()} ({r.triggerValue}) → {getProfileName(r.profileId)}
                </Text>
              </View>
              <Pressable
                onPress={() => {
                  if (isLockdown && r.enabled) {
                    Alert.alert('Lockdown Active', 'Cannot pause automation rules during lockdown.');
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
                  if (isLockdown) {
                    Alert.alert('Lockdown Active', 'Cannot delete automation rules during lockdown.');
                    return;
                  }
                  deleteAutomationRule(r.id);
                }}
              >
                <Trash2 size={15} color={theme.textMuted} />
              </Pressable>
            </View>
          </Card>
        ))}

        {/* Exam Countdown */}
        <SectionHeader title="Exam Countdown Lock" />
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
          <View style={styles.inlineRow}>
            <TextInput
              value={examDate}
              onChangeText={setExamDate}
              placeholder="YYYY-MM-DD"
              placeholderTextColor={theme.textMuted}
              style={[styles.input, { backgroundColor: theme.surfaceAlt, color: theme.text, borderColor: theme.border, flex: 1 }]}
            />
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
          <ToggleRow
            title="Auto-tighten rules near exam"
            subtitle="Increase friction automatically as exam day approaches"
            value={db.settings.examStrictnessAuto}
            onToggle={(v) => updateSettings({ examStrictnessAuto: v })}
          />
        </Card>

        <View style={{ height: 116 }} />
      </ScrollView>

      {/* Edit Schedule Modal */}
      <Modal visible={editingSchId !== null} animationType="slide" transparent>
        <View
          style={{
            flex: 1,
            backgroundColor: 'rgba(0,0,0,0.65)',
            justifyContent: 'flex-end',
          }}
        >
          <View
            style={{
              backgroundColor: theme.bgElevated,
              borderTopLeftRadius: 24,
              borderTopRightRadius: 24,
              borderWidth: 1,
              borderColor: theme.border,
              padding: 18,
              paddingBottom: 28,
            }}
          >
            <View style={styles.rowBetween}>
              <Text style={{ color: theme.text, fontSize: 17, fontWeight: '800' }}>
                Edit Schedule
              </Text>
              <Pressable onPress={() => setEditingSchId(null)}>
                <X size={22} color={theme.textSecondary} />
              </Pressable>
            </View>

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

            <View style={styles.inlineRow}>
              <TextInput
                value={editSchStart}
                onChangeText={setEditSchStart}
                placeholder="09:00"
                placeholderTextColor={theme.textMuted}
                style={[styles.input, { flex: 1, backgroundColor: theme.surface, color: theme.text, borderColor: theme.border }]}
              />
              <Text style={{ color: theme.textMuted, fontWeight: '700' }}>to</Text>
              <TextInput
                value={editSchEnd}
                onChangeText={setEditSchEnd}
                placeholder="12:00"
                placeholderTextColor={theme.textMuted}
                style={[styles.input, { flex: 1, backgroundColor: theme.surface, color: theme.text, borderColor: theme.border }]}
              />
              <Pressable
                onPress={() => setEditSchStrict(!editSchStrict)}
                style={[
                  styles.strictChip,
                  {
                    backgroundColor: editSchStrict ? theme.dangerSoft : theme.surfaceAlt,
                    borderColor: editSchStrict ? theme.danger : theme.border,
                  },
                ]}
              >
                <Text style={{ fontSize: 11, fontWeight: '700', color: editSchStrict ? theme.danger : theme.textSecondary }}>
                  Strict
                </Text>
              </Pressable>
            </View>

            <Button title="Save Schedule" fullWidth onPress={handleSaveEditedSchedule} style={{ marginTop: 14 }} />
          </View>
        </View>
      </Modal>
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
});
