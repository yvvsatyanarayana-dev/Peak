import React, { useEffect, useRef, useState } from 'react';
import {
  Alert,
  AppState,
  Image,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import {
  ArrowRight,
  Bell,
  BookOpen,
  Check,
  DatabaseBackup,
  KeyRound,
  Lock,
  Moon,
  ShieldCheck,
  Smartphone,
  Sun,
  Trash2,
  Upload,
  Volume2,
  X,
} from 'lucide-react-native';
import { usePeak } from '@/context/PeakContext';
import { Card } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { SectionHeader, ToggleRow } from '@/components/ui/ToggleRow';
import { BentoPageHero } from '@/components/ui/BentoPageHero';
import { BentoSegmentedTabs } from '@/components/ui/BentoSegmentedTabs';
import { DotGridBackdrop, GlassAmbientBackdrop, IndexLabel } from '@/components/ui/HudPrimitives';
import { ImmortalShieldModal } from '@/components/ui/ImmortalShieldModal';
import { PeakNative } from '@/modules/peak-blocker/src';
import { buildBackupJson, parseBackupJson, pickTextFile, shareTextFile } from '@/services/exportService';
import {
  applyDownloadedOtaUpdate,
  checkAndFetchOtaUpdate,
  checkLatestGithubRelease,
  getAppVersionLabel,
} from '@/services/updateService';
import { promptBiometricAuth, verifyPinWithGuard } from '@/services/authGuard';
import {
  NOTIFICATION_SOUND_OPTIONS,
  NotificationSoundId,
  sendTestNotification,
} from '@/services/notificationService';
import { hashPin } from '@/utils/crypto';
import { ACCENT_PRESETS, Radius, Spacing, ThemeMode } from '@/constants/theme';

export default function SettingsScreen() {
  const router = useRouter();
  const {
    theme,
    db,
    timer,
    nowMs,
    updateSettings,
    restoreSnapshot,
    resetAllData,
    hapticTap,
  } = usePeak();

  const [pinInput, setPinInput] = useState('');
  const [backupPass, setBackupPass] = useState('');
  const [goalInput, setGoalInput] = useState(String(db.settings.dailyGoalMinutes));
  const [ratioFocus, setRatioFocus] = useState(String(db.settings.earnRatioFocusMin));
  const [ratioReward, setRatioReward] = useState(String(db.settings.earnRatioRewardMin));
  const [bankCapInput, setBankCapInput] = useState(String(db.settings.focusBankCapMin ?? 120));
  const [personalMsg, setPersonalMsg] = useState(db.settings.personalMessage ?? '');
  const [gatePin, setGatePin] = useState('');
  const [updateStatus, setUpdateStatus] = useState<string | null>(null);
  const [updateReady, setUpdateReady] = useState(false);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [apkUrl, setApkUrl] = useState<string | null>(null);
  const [shieldMonitorOpen, setShieldMonitorOpen] = useState(false);
  const [unlocked, setUnlocked] = useState(
    () => !(db.settings.biometricLockEnabled || (db.settings.parentModeEnabled && !!db.settings.pinHash))
  );
  const [showFallbackGate, setShowFallbackGate] = useState(
    () => !db.settings.biometricLockEnabled
  );
  const autoPromptedRef = useRef(false);
  const [perms, setPerms] = useState(() => PeakNative.getPermissionStatus());

  // Immediately pop up native Android/iOS fingerprint dialog on mount (clean blank backdrop first!)
  useEffect(() => {
    if (unlocked || !db.settings.biometricLockEnabled || autoPromptedRef.current) return;
    autoPromptedRef.current = true;
    const t = setTimeout(() => {
      promptBiometricAuth('Unlock Peak Settings')
        .then((res) => {
          if (res.ok) {
            hapticTap('success');
            setUnlocked(true);
          } else {
            setShowFallbackGate(true);
          }
        })
        .catch(() => setShowFallbackGate(true));
    }, 60);
    return () => clearTimeout(t);
  }, [unlocked, db.settings.biometricLockEnabled, hapticTap]);

  // Refresh live Android permission status only when returning to Settings
  // (avoids synchronous native bridge calls on every keystroke/re-render)
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        setPerms(PeakNative.getPermissionStatus());
      }
    });
    return () => sub.remove();
  }, []);

  const isLockdown =
    db.settings.lockdownActive && !!db.settings.lockdownUntil && db.settings.lockdownUntil > nowMs;
  const isQuickActive =
    db.settings.quickBlockActive && !!db.settings.quickBlockUntil && db.settings.quickBlockUntil > nowMs;
  const isShielded = isLockdown || isQuickActive || timer.isRunning;

  const handleSavePin = async () => {
    if (isShielded && db.settings.pinHash) {
      Alert.alert('Shield Active', 'Partner PIN cannot be changed while a focus timer, Lockdown, or Quick Block is active.');
      return;
    }
    const clean = pinInput.trim();
    if (!/^\d{4,12}$/.test(clean)) {
      Alert.alert('Invalid PIN', 'Enter 4 to 12 digits for Partner PIN.');
      return;
    }
    const allSame = /^(\d)\1+$/.test(clean);
    const weakSeq = new Set(['0123', '1234', '2345', '3456', '4567', '5678', '6789', '9876', '4321', '123456', '654321']);
    if (allSame || weakSeq.has(clean)) {
      Alert.alert('Weak PIN', 'Avoid easy PINs like 0000 or 1234. Choose a stronger PIN.');
      return;
    }
    const hashed = await hashPin(clean);
    updateSettings({ pinHash: hashed });
    setPinInput('');
    hapticTap('success');
    Alert.alert('Partner PIN Set', 'Saved with v3 salted encryption on your phone.');
  };

  const handleBackup = async () => {
    try {
      const json = await buildBackupJson(db, backupPass.trim() || undefined);
      const dateStamp = new Date().toISOString().slice(0, 10);
      await shareTextFile(
        `peak-backup-${dateStamp}.peak`,
        json,
        'application/octet-stream'
      );
      updateSettings({ lastBackupAt: Date.now() });
      hapticTap('success');
    } catch {
      Alert.alert('Backup Error', 'Failed to create .peak backup file.');
    }
  };

  const handleRestore = async () => {
    if (isShielded) {
      Alert.alert('Shield Active', 'Backups cannot be restored while a focus timer, Lockdown, or Quick Block is active.');
      return;
    }
    try {
      const raw = await pickTextFile();
      if (!raw) return;
      const parsed = await parseBackupJson(raw, backupPass.trim() || undefined);
      await restoreSnapshot(parsed);
      Alert.alert('Restore Complete', 'Your Peak database has been restored offline.');
    } catch (e) {
      Alert.alert('Restore Failed', e instanceof Error ? e.message : 'Invalid backup file.');
    }
  };

  const handleReset = () => {
    if (isShielded) {
      Alert.alert('Shield Active', 'Local data cannot be reset while a focus timer, Lockdown, or Quick Block is active.');
      return;
    }
    Alert.alert(
      'Reset All Data?',
      'This deletes all blocked apps, schedules, timetable, tasks, sessions, streaks, and stats from this device. Your Android app permissions will remain enabled.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Reset Everything',
          style: 'destructive',
          onPress: () => resetAllData(),
        },
      ]
    );
  };

  const handleUnlockBiometric = async () => {
    const res = await promptBiometricAuth('Unlock Peak Settings');
    if (res.ok) {
      hapticTap('success');
      setUnlocked(true);
    } else if (res.reason) {
      Alert.alert('Authentication Failed', res.reason);
    }
  };

  const handleUnlockPin = async () => {
    if (!db.settings.pinHash) return;
    const res = await verifyPinWithGuard(gatePin.trim(), db.settings.pinHash);
    if (res.ok) {
      hapticTap('success');
      setGatePin('');
      setUnlocked(true);
    } else {
      hapticTap('error');
      Alert.alert('Access Denied', res.reason ?? 'Enter the correct Partner PIN to open Settings.');
    }
  };

  if (!unlocked) {
    if (!showFallbackGate) {
      return <SafeAreaView style={[styles.safe, { backgroundColor: theme.bg }]} />;
    }
    return (
      <SafeAreaView style={[styles.safe, { backgroundColor: theme.bg, justifyContent: 'center', padding: 20 }]}>
        <Card style={{ gap: 12, padding: 20 }}>
          <IndexLabel index="LOCK" label="SETTINGS PROTECTED" />
          <Text style={{ color: theme.text, fontSize: 22, fontWeight: '900' }}>
            Verify to Continue
          </Text>
          <Text style={{ color: theme.textSecondary, fontSize: 13 }}>
            {db.settings.biometricLockEnabled
              ? 'Fingerprint / Face lock is enabled for Settings.'
              : 'Parent Mode requires your Partner PIN.'}
          </Text>
          {db.settings.biometricLockEnabled && (
            <Button
              title="Unlock with Fingerprint"
              fullWidth
              onPress={handleUnlockBiometric}
            />
          )}
          {db.settings.pinHash && (
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 4 }}>
              <TextInput
                value={gatePin}
                onChangeText={setGatePin}
                placeholder="Enter Partner PIN"
                placeholderTextColor={theme.textMuted}
                secureTextEntry
                keyboardType="number-pad"
                style={[styles.input, { flex: 1, backgroundColor: theme.surfaceAlt, color: theme.text, borderColor: theme.border }]}
              />
              <Button title="Unlock" compact onPress={handleUnlockPin} />
            </View>
          )}
          <Button title="Go Back" variant="secondary" fullWidth onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)'))} />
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
        <View style={styles.header}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Image
              source={require('../assets/images/icon.png')}
              style={{ width: 32, height: 32, borderRadius: 9 }}
            />
            <View>
              <IndexLabel index="SYS" label="CONFIGURATION" />
              <Text style={[styles.title, { color: theme.text, marginTop: 2 }]}>SETTINGS</Text>
            </View>
          </View>
          <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)'))} style={[styles.closeBtn, { backgroundColor: theme.surface, borderWidth: 1, borderColor: theme.border }]}>
            <X size={18} color={theme.text} />
          </Pressable>
        </View>

        <BentoPageHero
          index="SYS"
          eyebrow="CONFIGURATION"
          pillText={PeakNative.isAvailable() ? 'ACTIVE' : 'STANDBY'}
          headline={db.settings.theme.toUpperCase()}
          subtitle={`Goal ${db.settings.dailyGoalMinutes}m · ${db.settings.earnRatioFocusMin}:${db.settings.earnRatioRewardMin} earn ratio`}
          inverted={PeakNative.isAvailable()}
          stats={[
            { label: 'ENGINE', value: PeakNative.isAvailable() ? 'ON' : 'OFF' },
            { label: 'PIN', value: db.settings.pinHash ? 'SET' : 'NONE' },
            { label: 'HAPTICS', value: db.settings.hapticsEnabled ? 'ON' : 'OFF' },
            { label: 'SOUNDS', value: db.settings.soundsEnabled ? 'ON' : 'OFF' },
          ]}
        />

        {/* App Guide */}
        <Pressable
          onPress={() => {
            hapticTap('light');
            router.push('/guide' as never);
          }}
          style={{
            marginTop: 10,
            padding: 14,
            borderRadius: Radius.lg,
            borderWidth: 1,
            borderColor: theme.border,
            backgroundColor: theme.surface,
            flexDirection: 'row',
            alignItems: 'center',
            gap: 12,
          }}
        >
          <View
            style={{
              width: 38,
              height: 38,
              borderRadius: 11,
              backgroundColor: theme.primary,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <BookOpen size={17} color={theme.primaryText} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 14, fontWeight: '800', color: theme.text }}>
              App Guide & How-To
            </Text>
            <Text style={{ fontSize: 12, color: theme.textSecondary, marginTop: 2 }}>
              Simple step-by-step instructions for every feature
            </Text>
          </View>
          <ArrowRight size={17} color={theme.textMuted} />
        </Pressable>

        {/* Appearance */}
        <SectionHeader title="Appearance" />
        <Card>
          <View style={styles.themeRow}>
            {([
              { id: 'dark', label: 'Dark', icon: Moon },
              { id: 'light', label: 'Light', icon: Sun },
              { id: 'system', label: 'System', icon: Smartphone },
            ] as { id: ThemeMode; label: string; icon: typeof Moon }[]).map((opt) => {
              const Icon = opt.icon;
              const active = db.settings.theme === opt.id;
              return (
                <Pressable
                  key={opt.id}
                  onPress={() => {
                    hapticTap('light');
                    updateSettings({ theme: opt.id });
                  }}
                  style={[
                    styles.themeChip,
                    {
                      backgroundColor: active ? theme.primary : theme.surfaceAlt,
                      borderColor: active ? theme.primary : theme.border,
                    },
                  ]}
                >
                  <Icon size={15} color={active ? theme.primaryText : theme.textMuted} />
                  <Text style={{ fontSize: 12, fontWeight: '800', color: active ? theme.primaryText : theme.textSecondary }}>
                    {opt.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          {(() => {
            const currentId = db.settings.accentPreset ?? 'white';
            const currentAcc = ACCENT_PRESETS.find((a) => a.id === currentId) ?? ACCENT_PRESETS[0];
            const currentCode = currentAcc.id === 'white' ? 'MONO' : (theme.isDark ? currentAcc.darkPrimary : currentAcc.lightPrimary);
            return (
              <View style={{ marginTop: 14, marginBottom: 6 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                  <Text style={[styles.lbl, { color: theme.textMuted, marginBottom: 0 }]}>
                    Accent Tint
                  </Text>
                  <Text style={{ fontSize: 10, fontWeight: '800', color: theme.textMuted, letterSpacing: 0.6 }}>
                    {currentAcc.shortLabel} · {currentCode}
                  </Text>
                </View>
                <View style={{ flexDirection: 'row', gap: 6 }}>
                  {ACCENT_PRESETS.map((acc) => {
                    const active = currentId === acc.id;
                    const swatch = theme.isDark ? acc.darkPrimary : acc.lightPrimary;
                    return (
                      <Pressable
                        key={acc.id}
                        accessibilityRole="button"
                        accessibilityLabel={`${acc.label} accent tint`}
                        onPress={() => {
                          hapticTap('light');
                          updateSettings({ accentPreset: acc.id });
                        }}
                        style={{
                          flex: 1,
                          alignItems: 'center',
                          justifyContent: 'center',
                          paddingVertical: 10,
                          paddingHorizontal: 2,
                          borderRadius: 14,
                          borderWidth: active ? 1.5 : 1,
                          backgroundColor: active ? theme.surface : theme.surfaceAlt,
                          borderColor: active ? swatch : theme.border,
                        }}
                      >
                        <View
                          style={{
                            width: 18,
                            height: 18,
                            borderRadius: 9,
                            alignItems: 'center',
                            justifyContent: 'center',
                            borderWidth: active ? 1.5 : 0,
                            borderColor: swatch,
                            marginBottom: 6,
                          }}
                        >
                          <View
                            style={{
                              width: active ? 10 : 12,
                              height: active ? 10 : 12,
                              borderRadius: 6,
                              backgroundColor: swatch,
                              borderWidth: acc.id === 'white' ? 1 : 0,
                              borderColor: 'rgba(128,128,128,0.35)',
                            }}
                          />
                        </View>
                        <Text
                          numberOfLines={1}
                          style={{
                            fontSize: 9.5,
                            fontWeight: active ? '900' : '700',
                            letterSpacing: 0.3,
                            color: active ? theme.text : theme.textMuted,
                          }}
                        >
                          {acc.shortLabel}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
                <View
                  style={{
                    marginTop: 8,
                    paddingHorizontal: 10,
                    paddingVertical: 8,
                    borderRadius: 12,
                    borderWidth: 1,
                    borderColor: theme.borderStrong,
                    backgroundColor: theme.surfaceAlt,
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                  }}
                >
                  <View style={{ paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, backgroundColor: theme.primary }}>
                    <Text style={{ fontSize: 9, fontWeight: '900', color: theme.primaryText, letterSpacing: 0.8 }}>
                      ARMED
                    </Text>
                  </View>
                  <View style={{ flex: 1, height: 4, borderRadius: 2, backgroundColor: theme.border, overflow: 'hidden' }}>
                    <View style={{ width: '68%', height: '100%', backgroundColor: theme.primary }} />
                  </View>
                  <View style={{ paddingHorizontal: 7, paddingVertical: 3, borderRadius: 999, backgroundColor: theme.primarySoft }}>
                    <Text style={{ fontSize: 9, fontWeight: '900', color: theme.accent }}>+5M</Text>
                  </View>
                </View>
              </View>
            );
          })()}
          <Text style={[styles.lbl, { color: theme.textMuted, marginTop: 10, marginBottom: 6 }]}>
            Card Density
          </Text>
          <BentoSegmentedTabs
            items={[
              { id: 'compact', label: 'COMPACT' },
              { id: 'standard', label: 'STANDARD' },
              { id: 'spacious', label: 'SPACIOUS' },
            ]}
            value={db.settings.cardDensity ?? 'standard'}
            onChange={(d) => updateSettings({ cardDensity: d })}
          />
          <View
            style={{
              flexDirection: 'row',
              borderRadius: 12,
              borderWidth: 1,
              borderColor: theme.border,
              backgroundColor: theme.border,
              overflow: 'hidden',
              gap: 1,
            }}
          >
            {[
              { label: 'HAPTICS', active: db.settings.hapticsEnabled, toggle: () => updateSettings({ hapticsEnabled: !db.settings.hapticsEnabled }) },
              { label: 'SOUNDS', active: db.settings.soundsEnabled, toggle: () => updateSettings({ soundsEnabled: !db.settings.soundsEnabled }) },
              { label: 'INTENT', active: db.settings.intentPromptEnabled, toggle: () => updateSettings({ intentPromptEnabled: !db.settings.intentPromptEnabled }) },
            ].map((chip) => (
              <Pressable
                key={chip.label}
                onPress={() => {
                  hapticTap('light');
                  chip.toggle();
                }}
                style={{
                  flex: 1,
                  height: 38,
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 6,
                  backgroundColor: chip.active ? theme.primary : theme.surfaceAlt,
                }}
              >
                <View
                  style={{
                    width: 5,
                    height: 5,
                    borderRadius: 2.5,
                    backgroundColor: chip.active ? theme.primaryText : theme.textMuted,
                  }}
                />
                <Text style={{ fontSize: 10, fontWeight: '900', letterSpacing: 0.6, color: chip.active ? theme.primaryText : theme.textSecondary }}>
                  {chip.label}
                </Text>
              </Pressable>
            ))}
          </View>
        </Card>

        {/* Notification Sound */}
        <SectionHeader title="Notification Sound" />
        <Card flush style={{ overflow: 'hidden' }}>
          {NOTIFICATION_SOUND_OPTIONS.map((opt, idx) => {
            const active = (db.settings.notificationSound ?? 'default') === opt.id;
            return (
              <View
                key={opt.id}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 10,
                  paddingVertical: 12,
                  paddingHorizontal: 14,
                  borderTopWidth: idx === 0 ? 0 : 1,
                  borderTopColor: theme.border,
                  backgroundColor: active ? theme.surfaceAlt : theme.surface,
                }}
              >
                <Pressable
                  onPress={() => {
                    updateSettings({ notificationSound: opt.id as NotificationSoundId });
                    hapticTap('medium');
                  }}
                  style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 }}
                >
                  <View
                    style={{
                      width: 30,
                      height: 30,
                      borderRadius: 15,
                      borderWidth: 1,
                      borderColor: active ? theme.primary : theme.border,
                      backgroundColor: active ? theme.primary : theme.surface,
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    {active ? (
                      <Check size={14} color={theme.primaryText} strokeWidth={2.8} />
                    ) : (
                      <Bell size={13} color={theme.textMuted} strokeWidth={2} />
                    )}
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: 13.5, fontWeight: active ? '900' : '700', color: theme.text }}>
                      {opt.label}
                    </Text>
                    <Text style={{ fontSize: 10.5, color: theme.textMuted, marginTop: 1 }}>
                      {opt.subtitle}
                    </Text>
                  </View>
                </Pressable>
                <Pressable
                  accessibilityLabel={`Test ${opt.label} notification`}
                  onPress={async () => {
                    updateSettings({ notificationSound: opt.id as NotificationSoundId });
                    hapticTap('light');
                    const sent = await sendTestNotification(opt.id as NotificationSoundId);
                    if (!sent && Platform.OS === 'web') {
                      Alert.alert('Preview on Android', 'Install the preview APK to hear notification sounds in the Android shade.');
                    }
                  }}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 4,
                    paddingHorizontal: 10,
                    paddingVertical: 7,
                    borderRadius: 8,
                    borderWidth: 1,
                    borderColor: theme.border,
                    backgroundColor: theme.surface,
                  }}
                >
                  <Volume2 size={13} color={theme.text} strokeWidth={2.2} />
                  <Text style={{ fontSize: 10, fontWeight: '800', color: theme.text }}>TEST</Text>
                </Pressable>
              </View>
            );
          })}
        </Card>

        {/* Block Screen Message */}
        <SectionHeader title="Block Screen Message" />
        <Card>
          <TextInput
            value={personalMsg}
            onChangeText={setPersonalMsg}
            placeholder="Write a reminder shown on your Block Screen..."
            placeholderTextColor={theme.textMuted}
            style={[
              styles.input,
              {
                backgroundColor: theme.surfaceAlt,
                color: theme.text,
                borderColor: theme.border,
                marginBottom: 8,
              },
            ]}
          />
          <Button
            title="Save Block Screen Message"
            compact
            fullWidth
            onPress={() => {
              updateSettings({ personalMessage: personalMsg.trim() || null });
              hapticTap('success');
              Alert.alert('Saved', 'Your message will appear on the Block Screen.');
            }}
          />
        </Card>

        {/* Goals & Time Wallet Ratio */}
        <SectionHeader title="Goal & Earn-Time Ratio" />
        <Card>
          <View style={styles.inlineRow}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.lbl, { color: theme.textMuted }]}>Daily Goal (m)</Text>
              <TextInput
                value={goalInput}
                onChangeText={setGoalInput}
                keyboardType="number-pad"
                style={[styles.input, { backgroundColor: theme.surfaceAlt, color: theme.text, borderColor: theme.border }]}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.lbl, { color: theme.textMuted }]}>Focus (m)</Text>
              <TextInput
                value={ratioFocus}
                onChangeText={setRatioFocus}
                keyboardType="number-pad"
                style={[styles.input, { backgroundColor: theme.surfaceAlt, color: theme.text, borderColor: theme.border }]}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.lbl, { color: theme.textMuted }]}>Earns (m)</Text>
              <TextInput
                value={ratioReward}
                onChangeText={setRatioReward}
                keyboardType="number-pad"
                style={[styles.input, { backgroundColor: theme.surfaceAlt, color: theme.text, borderColor: theme.border }]}
              />
            </View>
          </View>
          <Button
            title="Save Goal & Ratio"
            compact
            fullWidth
            style={{ marginTop: 10 }}
            onPress={() => {
              updateSettings({
                dailyGoalMinutes: Math.max(10, parseInt(goalInput, 10) || 120),
                earnRatioFocusMin: Math.max(5, parseInt(ratioFocus, 10) || 30),
                earnRatioRewardMin: Math.max(1, parseInt(ratioReward, 10) || 5),
                focusBankCapMin: Math.max(15, parseInt(bankCapInput, 10) || 120),
              });
              hapticTap('success');
            }}
          />
        </Card>

        {/* Focus Bank (Rollover Rewards) */}
        <SectionHeader title="Focus Bank (Rollover Rewards)" />
        <Card style={{ gap: 10 }}>
          <ToggleRow
            title="Save unused reward minutes"
            subtitle={
              db.settings.focusBankEnabled
                ? `Banked: ${db.settings.focusBankBalanceMin || 0}m / ${db.settings.focusBankCapMin ?? 120}m cap`
                : 'Off (strict mode — unused minutes expire at midnight)'
            }
            value={Boolean(db.settings.focusBankEnabled)}
            onToggle={(v) => {
              updateSettings({ focusBankEnabled: v });
              hapticTap('light');
            }}
          />
          {db.settings.focusBankEnabled && (
            <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
              <Text style={{ fontSize: 11, fontWeight: '700', color: theme.textSecondary, flex: 1 }}>
                Max Bank Cap (minutes)
              </Text>
              <TextInput
                value={bankCapInput}
                onChangeText={setBankCapInput}
                keyboardType="number-pad"
                style={[
                  styles.input,
                  { backgroundColor: theme.surfaceAlt, color: theme.text, borderColor: theme.border, width: 78 },
                ]}
              />
              <Button
                title="Save"
                compact
                onPress={() => {
                  updateSettings({ focusBankCapMin: Math.max(15, parseInt(bankCapInput, 10) || 120) });
                  hapticTap('success');
                }}
              />
            </View>
          )}
        </Card>

        {/* Partner PIN */}
        <SectionHeader title="Partner PIN" />
        <Card>
          <View style={styles.rowBetween}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <KeyRound size={16} color={theme.accent} />
              <Text style={{ color: theme.text, fontWeight: '700', fontSize: 14 }}>
                {db.settings.pinHash ? 'Partner PIN Active' : 'No Partner PIN Set'}
              </Text>
            </View>
            {db.settings.pinHash && (
              <Pressable
                onPress={async () => {
                  if (isLockdown) {
                    Alert.alert('Lockdown Active', 'Partner PIN cannot be removed during active lockdown.');
                    return;
                  }
                  const currentCheck = pinInput.trim();
                  if (currentCheck.length >= 4) {
                    const res = await verifyPinWithGuard(currentCheck, db.settings.pinHash);
                    if (!res.ok) {
                      Alert.alert('Verification Failed', res.reason ?? 'Enter your current PIN to remove it.');
                      return;
                    }
                    setPinInput('');
                    updateSettings({ pinHash: null });
                    hapticTap('medium');
                    return;
                  }
                  if (db.settings.biometricLockEnabled) {
                    const bio = await promptBiometricAuth('Verify identity to remove Partner PIN');
                    if (bio.ok) {
                      updateSettings({ pinHash: null });
                      hapticTap('medium');
                      return;
                    }
                  }
                  Alert.alert('Confirm Current PIN', 'Enter your current Partner PIN in the box below, then tap Remove.');
                }}
              >
                <Text style={{ color: theme.danger, fontSize: 12, fontWeight: '700' }}>Remove</Text>
              </Pressable>
            )}
          </View>
          <View style={[styles.inlineRow, { marginTop: 10 }]}>
            <TextInput
              value={pinInput}
              onChangeText={setPinInput}
              secureTextEntry
              keyboardType="number-pad"
              placeholder="New 4+ digit PIN"
              placeholderTextColor={theme.textMuted}
              style={[styles.input, { backgroundColor: theme.surfaceAlt, color: theme.text, borderColor: theme.border, flex: 1 }]}
            />
            <Button title="Set PIN" compact onPress={handleSavePin} />
          </View>
        </Card>

        {/* Android Quick Settings Tile & Live Home Widgets */}
        {Platform.OS === 'android' && (
          <>
            <SectionHeader title="Quick Tile & Live Widgets" />
            <Card style={{ gap: 10 }}>
              <View style={styles.rowBetween}>
                <IndexLabel index="SYS" label="ANDROID SHADE & HOME" />
                <Text style={{ fontSize: 10, fontWeight: '700', color: theme.textMuted }}>
                  1-TAP PIN
                </Text>
              </View>
              <Text style={{ fontSize: 11.5, color: theme.textSecondary, lineHeight: 16 }}>
                Add the Peak Focus tile to your Android Quick Settings shade or pin live Bento widgets to your home screen.
              </Text>
              <ToggleRow
                title="Floating Study Pill (Over Apps)"
                subtitle="Show live timer pill on top of allowed study apps on Android"
                value={db.settings.floatingStudyPillEnabled !== false}
                onToggle={(v) => {
                  updateSettings({ floatingStudyPillEnabled: v });
                  if (!v) PeakNative.hideStudyPill();
                  hapticTap('light');
                }}
              />
              <Button
                title="Protection Health Monitor"
                variant="secondary"
                compact
                onPress={() => {
                  hapticTap('light');
                  setShieldMonitorOpen(true);
                }}
              />
              <Button
                title="Add Quick Settings Tile"
                compact
                onPress={() => {
                  const res = PeakNative.requestAddQuickTile();
                  if (res === 'requested') {
                    Alert.alert('Quick Tile Prompted', 'Tap Add in the system prompt to pin Peak Focus to your notification shade.');
                  } else if (res === 'manual') {
                    Alert.alert(
                      'Add Quick Settings Tile',
                      'Swipe down twice from the top of your screen, tap the Edit (pencil) icon, and drag the Peak tile into your active tiles.'
                    );
                  } else {
                    Alert.alert('Native Build Required', 'Quick Settings Tile pinning requires the native Android build.');
                  }
                }}
              />
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                {(
                  [
                    { id: 'shield', label: 'Shield Widget' },
                    { id: 'quicklock', label: 'Quick Lock' },
                    { id: 'streak', label: 'Streak' },
                    { id: 'stats', label: 'Live Stats' },
                    { id: 'intent', label: 'Today Win' },
                  ] as const
                ).map((w) => (
                  <Pressable
                    key={w.id}
                    onPress={() => {
                      hapticTap('light');
                      const ok = PeakNative.requestPinWidget(w.id);
                      if (!ok) {
                        Alert.alert(
                          'Pin Widget',
                          'Long-press your Android home screen → Widgets → Peak to place this widget.'
                        );
                      }
                    }}
                    style={{
                      paddingHorizontal: 10,
                      paddingVertical: 7,
                      borderRadius: 10,
                      borderWidth: 1,
                      backgroundColor: theme.surfaceAlt,
                      borderColor: theme.border,
                    }}
                  >
                    <Text style={{ fontSize: 11, fontWeight: '800', color: theme.text }}>
                      + {w.label}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </Card>
          </>
        )}

        {/* App Updates (Live OTA + GitHub APK Releases) */}
        <SectionHeader title="App Updates" />
        <Card style={{ gap: 10 }}>
          <View style={styles.rowBetween}>
            <IndexLabel index="VER" label={`PEAK V${getAppVersionLabel()}`} />
            <Text style={{ fontSize: 10, fontWeight: '700', color: theme.textMuted }}>
              LIVE + APK UPDATES
            </Text>
          </View>
          <Text style={{ fontSize: 11.5, color: theme.textSecondary, lineHeight: 16 }}>
            Checks for silent live updates without downloading a new APK, or checks GitHub Releases for newer native APKs.
          </Text>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button
              title={checkingUpdate ? 'Checking...' : 'Live Update'}
              compact
              disabled={checkingUpdate}
              style={{ flex: 1 }}
              onPress={async () => {
                setCheckingUpdate(true);
                setApkUrl(null);
                const res = await checkAndFetchOtaUpdate();
                setUpdateReady(res.status === 'ready');
                setUpdateStatus(res.message);
                setCheckingUpdate(false);
                hapticTap(res.status === 'ready' ? 'success' : 'light');
              }}
            />
            <Button
              title="Check APK"
              compact
              variant="secondary"
              disabled={checkingUpdate}
              style={{ flex: 1 }}
              onPress={async () => {
                setCheckingUpdate(true);
                const res = await checkLatestGithubRelease();
                setUpdateStatus(res.message);
                setApkUrl(res.status === 'update_available' ? res.apkUrl ?? res.releaseUrl ?? null : null);
                setCheckingUpdate(false);
                hapticTap(res.status === 'update_available' ? 'success' : 'light');
              }}
            />
          </View>
          {updateStatus && (
            <Text style={{ fontSize: 11.5, fontWeight: '700', color: theme.text }}>
              {updateStatus}
            </Text>
          )}
          {updateReady && (
            <Button
              title="Restart Peak to Apply Update"
              compact
              fullWidth
              onPress={() => {
                applyDownloadedOtaUpdate().catch(() => {});
              }}
            />
          )}
          {apkUrl && (
            <Button
              title="Download New APK Release"
              compact
              fullWidth
              onPress={() => {
                Linking.openURL(apkUrl).catch(() => {});
              }}
            />
          )}
        </Card>

        {/* Offline Encrypted .peak Backup & Restore */}
        <SectionHeader title="Backup & Restore (.peak)" />
        <Card>
          <View style={[styles.rowBetween, { marginBottom: 8 }]}>
            <IndexLabel index="VAULT" label="PORTABLE .PEAK SNAPSHOT" />
            <Text style={{ fontSize: 10, fontWeight: '700', color: theme.textMuted }}>
              {db.settings.lastBackupAt
                ? `LAST ${new Date(db.settings.lastBackupAt).toLocaleDateString()}`
                : 'NEVER BACKED UP'}
            </Text>
          </View>
          <Text style={{ fontSize: 11, color: theme.textSecondary, marginBottom: 10 }}>
            {db.blockedItems.length} Rules · {db.timetableBlocks.length} Timetable · {db.sessions.length} Sessions · {db.encryptedVaultItems?.length ?? 0} Vault Notes
          </Text>
          <Text style={[styles.lbl, { color: theme.textMuted }]}>
            Optional passphrase (AES-style encrypted .peak file)
          </Text>
          <TextInput
            value={backupPass}
            onChangeText={setBackupPass}
            secureTextEntry
            placeholder="Optional password to lock your .peak backup"
            placeholderTextColor={theme.textMuted}
            style={[styles.input, { backgroundColor: theme.surfaceAlt, color: theme.text, borderColor: theme.border, marginBottom: 10 }]}
          />
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Button
              title="Export .peak"
              compact
              icon={<DatabaseBackup size={14} color={theme.primaryText} />}
              onPress={handleBackup}
              style={{ flex: 1 }}
            />
            <Button
              title="Restore .peak"
              variant="secondary"
              compact
              icon={<Upload size={14} color={theme.text} />}
              onPress={handleRestore}
              style={{ flex: 1 }}
            />
          </View>
          <Button
            title={`Open Private Vault${(db.encryptedVaultItems?.length ?? 0) > 0 ? ` (${db.encryptedVaultItems.length})` : ''}`}
            variant="secondary"
            compact
            fullWidth
            icon={<Lock size={14} color={theme.text} />}
            onPress={() => router.push('/vault' as never)}
            style={{ marginTop: 10 }}
          />
        </Card>

        {/* Android Native & Uninstall Protection */}
        <SectionHeader title="Protection Engine" />
        <Card>
          <DotGridBackdrop spacing={14} opacity={0.45} />
          <View style={styles.rowBetween}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <ShieldCheck size={18} color={PeakNative.isAvailable() ? theme.emerald : theme.amber} />
              <Text style={{ color: theme.text, fontWeight: '700', fontSize: 14 }}>
                Offline Blocking Engine
              </Text>
            </View>
            <Badge
              label={PeakNative.isAvailable() ? 'ACTIVE' : 'STANDBY'}
              tone={PeakNative.isAvailable() ? 'emerald' : 'muted'}
            />
          </View>
          <View style={{ marginTop: 12, gap: 6 }}>
            {(() => {
              const rows: {
                key: 'accessibility' | 'usageStats' | 'overlay' | 'notificationListener' | 'battery' | 'dnd' | 'deviceAdmin' | 'appInfo';
                label: string;
                ok?: boolean;
              }[] = [
                { key: 'accessibility', label: 'Accessibility (App Blocker)', ok: perms.accessibility },
                { key: 'usageStats', label: 'Usage Access (Daily Limits)', ok: perms.usageStats },
                { key: 'overlay', label: 'Display Over Apps (Block Screen)', ok: perms.overlay },
                { key: 'notificationListener', label: 'Notification Access (Vault)', ok: perms.notificationListener },
                { key: 'battery', label: 'Battery Unrestricted (Keep Alive)', ok: perms.batteryUnrestricted },
                { key: 'dnd', label: 'Do Not Disturb Access (Auto-Silence)', ok: perms.dndAccess },
                { key: 'deviceAdmin', label: 'Device Admin (Uninstall Guard)', ok: perms.deviceAdmin },
                { key: 'appInfo', label: 'App Info (Samsung Restricted Settings)' },
              ];
              return rows.map((row) => (
                <Pressable
                  key={row.key}
                  onPress={() => {
                    hapticTap('light');
                    PeakNative.openPermissionSettings(row.key);
                  }}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    paddingVertical: 10,
                    paddingHorizontal: 12,
                    borderRadius: 10,
                    borderWidth: 1,
                    borderColor: theme.border,
                    backgroundColor: theme.surfaceAlt,
                  }}
                >
                  <Text style={{ color: theme.text, fontSize: 12, fontWeight: '700' }}>
                    {row.label}
                  </Text>
                  <Text
                    style={{
                      color: row.ok ? theme.emerald : theme.textMuted,
                      fontSize: 11,
                      fontWeight: '800',
                    }}
                  >
                    {row.ok === undefined ? 'OPEN →' : row.ok ? 'ON' : 'TURN ON →'}
                  </Text>
                </Pressable>
              ));
            })()}
          </View>
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
            <Pressable
              onPress={() => {
                hapticTap('light');
                const next = !db.settings.autoDndEnabled;
                if (next && !perms.dndAccess) {
                  PeakNative.openPermissionSettings('dnd');
                }
                updateSettings({ autoDndEnabled: next });
              }}
              style={{
                flex: 1,
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                paddingVertical: 11,
                paddingHorizontal: 12,
                borderRadius: 10,
                borderWidth: 1,
                borderColor: db.settings.autoDndEnabled ? theme.primary : theme.border,
                backgroundColor: db.settings.autoDndEnabled ? theme.primary : theme.surfaceAlt,
              }}
            >
              <View style={{ flex: 1, paddingRight: 8 }}>
                <Text
                  style={{
                    color: db.settings.autoDndEnabled ? theme.primaryText : theme.text,
                    fontSize: 12,
                    fontWeight: '800',
                  }}
                >
                  Auto-DND During Focus
                </Text>
                <Text
                  style={{
                    color: db.settings.autoDndEnabled ? theme.primaryText : theme.textMuted,
                    fontSize: 10,
                    marginTop: 2,
                    opacity: db.settings.autoDndEnabled ? 0.75 : 1,
                  }}
                >
                  Silences alerts &amp; restores sound mode when focus ends
                </Text>
              </View>
              <Text
                style={{
                  color: db.settings.autoDndEnabled ? theme.primaryText : theme.textMuted,
                  fontSize: 11,
                  fontWeight: '900',
                }}
              >
                {db.settings.autoDndEnabled ? 'ON' : 'OFF'}
              </Text>
            </Pressable>
          </View>
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
            <Button
              title="Run Setup Wizard"
              variant="secondary"
              compact
              onPress={() => router.push('/onboarding')}
              style={{ flex: 1 }}
            />
          </View>
          <Button
            title="Open Pro Suite (Anti-Bypass · Auto-DND · Battery Shield)"
            variant="secondary"
            fullWidth
            style={{ marginTop: 8 }}
            onPress={() => router.push('/pro-hub')}
          />
        </Card>

        {/* Danger Zone */}
        <SectionHeader title="Danger Zone" />
        <Card borderColor="rgba(239,68,68,0.3)">
          <Button
            title="Reset All Local Data"
            variant="danger"
            fullWidth
            icon={<Trash2 size={16} color="#fff" />}
            onPress={handleReset}
          />
        </Card>

        <View style={{ marginTop: 18, alignItems: 'center', gap: 4 }}>
          <Text style={{ fontSize: 9, fontWeight: '800', letterSpacing: 1.4, color: theme.textMuted }}>
            PEAK · VERSION 1.0
          </Text>
          <Text style={{ fontSize: 9, fontWeight: '700', letterSpacing: 1.0, color: theme.textMuted }}>
            PRIVATE · ON-DEVICE · CALLS & SMS ALWAYS ALLOWED
          </Text>
        </View>

        <View style={{ height: 48 }} />
      </ScrollView>
      {shieldMonitorOpen && (
        <ImmortalShieldModal
          visible={shieldMonitorOpen}
          onClose={() => setShieldMonitorOpen(false)}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { paddingHorizontal: Spacing.md, paddingTop: Spacing.sm, paddingBottom: 120 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4, paddingHorizontal: 2 },
  title: { fontSize: 20, fontWeight: '900', letterSpacing: 2.2 },
  closeBtn: { width: 40, height: 40, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  themeRow: { flexDirection: 'row', gap: 8, marginBottom: 8 },
  prefChip: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 9,
    borderRadius: 10,
    borderWidth: 1,
  },
  themeChip: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    borderRadius: Radius.md,
    borderWidth: 1,
  },
  inlineRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  lbl: { fontSize: 11, fontWeight: '600', marginBottom: 4 },
  input: {
    height: 42,
    borderRadius: Radius.md,
    borderWidth: 1,
    paddingHorizontal: 12,
    fontSize: 14,
  },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
});
