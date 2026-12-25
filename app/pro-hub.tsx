import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  AppState,
  Image,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import {
  Camera,
  CheckCircle2,
  Circle,
  Download,
  Fingerprint,
  Lock,
  Plus,
  QrCode,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react-native';
import { useNowMs, usePeak, useFocusStats } from '@/context/PeakContext';
import { BentoCell, BentoHousing, Card } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { BentoPageHero } from '@/components/ui/BentoPageHero';
import { DotGridBackdrop, GlassAmbientBackdrop, IndexLabel, SegmentedMeter } from '@/components/ui/HudPrimitives';
import { SectionHeader, ToggleRow } from '@/components/ui/ToggleRow';
import { buildQrSvgString, QrMatrix } from '@/components/ui/QrMatrix';
import { BoxBreathingModal } from '@/components/ui/BoxBreathingModal';
import { computeCleanPhoneGrade, printHtmlOnWeb } from '@/services/pdfReportService';
import { PeakNative } from '@/modules/peak-blocker/src';
import { shareTextFile } from '@/services/exportService';
import { promptBiometricAuth, verifyPinWithGuard } from '@/services/authGuard';
import { FocusTemplate } from '@/types/models';
import { Radius, Spacing } from '@/constants/theme';
import { formatMinutesCompact, todayKey } from '@/utils/time';

type ProTab = 'work' | 'deep' | 'share';

export default function ProHubScreen() {
  const router = useRouter();
  const nowTick = useNowMs();
  const {
    theme,
    db,
    env,
    updateSettings,
    startFocusSession,
    setSoundPreset,
    logBlockEvent,
    addBlockedItem,
    addProfile,
    addProject,
    addProjectFocusSeconds,
    deleteProject,
    addDistractionNote,
    toggleDistractionNote,
    deleteDistractionNote,
    saveDailyReview,
    hapticTap,
  } = usePeak();
  const stats = useFocusStats();

  const [tab, setTab] = useState<ProTab>('work');
  const needsGate =
    Boolean(db.settings.biometricLockEnabled) ||
    Boolean(db.settings.parentModeEnabled && db.settings.pinHash);
  const [proUnlocked, setProUnlocked] = useState(!needsGate);
  const [proGatePin, setProGatePin] = useState('');

  useEffect(() => {
    if (!needsGate || proUnlocked) return;
    if (db.settings.biometricLockEnabled) {
      promptBiometricAuth('Unlock Peak Pro Suite').then((res) => {
        if (res.ok) setProUnlocked(true);
      });
    }
  }, [needsGate, proUnlocked, db.settings.biometricLockEnabled]);

  const handleUnlockProBiometric = async () => {
    const res = await promptBiometricAuth('Unlock Peak Pro Suite');
    if (res.ok) {
      hapticTap('success');
      setProUnlocked(true);
    } else if (res.reason) {
      Alert.alert('Biometric Failed', res.reason);
    }
  };

  const handleUnlockProPin = async () => {
    const res = await verifyPinWithGuard(proGatePin.trim(), db.settings.pinHash, 'pin');
    if (res.ok) {
      hapticTap('success');
      setProGatePin('');
      setProUnlocked(true);
    } else {
      hapticTap('error');
      Alert.alert(res.remainingSec ? 'PIN Locked' : 'Incorrect PIN', res.reason ?? 'Partner PIN did not match.');
    }
  };
  const [projName, setProjName] = useState('');
  const [noteText, setNoteText] = useState('');
  const [tplName, setTplName] = useState('');
  const [tplFocusMin, setTplFocusMin] = useState('50');
  const [tplBreakMin, setTplBreakMin] = useState('10');
  const [tplCycles, setTplCycles] = useState('2');
  const [tplSound, setTplSound] = useState<FocusTemplate['soundPreset']>('lofi');
  const [tplDnd, setTplDnd] = useState(true);
  const [tplProjectId, setTplProjectId] = useState<string | null>(null);
  const [breathOpen, setBreathOpen] = useState(false);
  const [hourlyRateInput, setHourlyRateInput] = useState(String(db.settings.hourlyValue ?? 500));
  const [ruleCodeInput, setRuleCodeInput] = useState('');
  const [ruleImportResult, setRuleImportResult] = useState<string | null>(null);
  const [ruleScannerOpen, setRuleScannerOpen] = useState(false);
  const [ruleScanLocked, setRuleScanLocked] = useState(false);
  const [RuleCameraComp, setRuleCameraComp] = useState<React.ComponentType<{
    style?: object;
    facing?: 'back' | 'front';
    barcodeScannerSettings?: { barcodeTypes: string[] };
    onBarcodeScanned?: (event: { data: string }) => void;
  }> | null>(null);

  const today = todayKey();
  const existingReview = useMemo(
    () => db.dailyReviews.find((r) => r.date === today),
    [db.dailyReviews, today]
  );
  const [morningPlan, setMorningPlan] = useState(existingReview?.morningPlan ?? '');
  const [eveningReflection, setEveningReflection] = useState(existingReview?.eveningReflection ?? '');
  const [rating, setRating] = useState(existingReview?.rating ?? 4);
  const [btName, setBtName] = useState(db.settings.bluetoothDeviceName ?? '');
  const [goalTitle, setGoalTitle] = useState(db.settings.reclaimedGoalTitle ?? '');
  const [goalHours, setGoalHours] = useState(String(db.settings.reclaimedGoalHours || 10));
  const [buddyName, setBuddyName] = useState(db.settings.buddyName ?? '');
  const [buddyMin, setBuddyMin] = useState(String(db.settings.buddyFocusMin || 0));
  const [buddyStreak, setBuddyStreak] = useState(String(db.settings.buddyStreakDays || 0));

  const [perms, setPerms] = useState(() => PeakNative.getPermissionStatus());
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') setPerms(PeakNative.getPermissionStatus());
    });
    return () => sub.remove();
  }, []);

  const activeLayers = useMemo(
    () =>
      [
        db.settings.rebootResume,
        db.settings.clockTamperGuard,
        db.settings.splitScreenBlock,
        db.settings.inAppBrowserBlock,
        perms.accessibility || !PeakNative.isAvailable(),
      ].filter(Boolean).length,
    [
      db.settings.rebootResume,
      db.settings.clockTamperGuard,
      db.settings.splitScreenBlock,
      db.settings.inAppBrowserBlock,
      perms.accessibility,
    ]
  );

  const activeProfile = useMemo(
    () => db.profiles.find((p) => p.id === db.settings.activeProfileId) ?? db.profiles[0],
    [db.profiles, db.settings.activeProfileId]
  );
  const shareIds = useMemo(
    () =>
      db.blockedItems
        .filter((i) => i.isEnabled && !i.isWhitelisted)
        .map((i) => i.identifier)
        .slice(0, 8),
    [db.blockedItems]
  );
  const safeProfileName = (activeProfile?.name ?? 'Peak').replace(/[|]/g, '').trim() || 'Peak';
  const sharePayload = useMemo(
    () =>
      `PEAKRULE|v1|${safeProfileName}|${activeProfile?.mode ?? 'block'}|${activeProfile?.strict ? 1 : 0}|${shareIds.join(',')}`,
    [safeProfileName, activeProfile?.mode, activeProfile?.strict, shareIds]
  );

  const whitelistedCount = useMemo(
    () => db.blockedItems.reduce((acc, i) => (i.isWhitelisted ? acc + 1 : acc), 0),
    [db.blockedItems]
  );

  const todayLostMin = useMemo(() => {
    let sec = 0;
    for (const e of db.blockEvents) {
      if (e.unlocked && todayKey(new Date(e.timestamp)) === today) {
        sec += e.durationSec || 0;
      }
    }
    return Math.round(sec / 60);
  }, [db.blockEvents, today]);

  const importRulePayload = useCallback(
    (raw: string) => {
      const trimmed = raw.trim();
      let name = 'Shared Profile';
      let mode: 'block' | 'allow_only' = 'block';
      let strict = false;
      let items: string[] = [];

      if (trimmed.startsWith('PEAKRULE|v1|')) {
        const parts = trimmed.split('|');
        if (parts.length < 6) {
          Alert.alert('Invalid Rule QR', 'Could not read that PEAKRULE code.');
          return false;
        }
        name = parts[2].trim() || 'Shared Profile';
        mode = parts[3] === 'allow_only' ? 'allow_only' : 'block';
        strict = parts[4] === '1';
        items = parts[5]
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
      } else {
        try {
          const parsed = JSON.parse(trimmed) as {
            v?: number;
            name?: string;
            mode?: string;
            strict?: boolean;
            items?: string[];
          };
          if (!parsed || !Array.isArray(parsed.items)) {
            throw new Error('bad');
          }
          name = String(parsed.name || 'Shared Profile').trim();
          mode = parsed.mode === 'allow_only' ? 'allow_only' : 'block';
          strict = Boolean(parsed.strict);
          items = parsed.items.map((s) => String(s).trim()).filter(Boolean);
        } catch {
          Alert.alert('Invalid Rule Code', 'Scan or paste a valid PEAKRULE|v1|... code from a friend.');
          return false;
        }
      }

      const existingIds = new Set(db.blockedItems.map((b) => b.identifier.toLowerCase()));
      let addedCount = 0;
      const addedItemIds: string[] = [];
      for (const id of items) {
        const partsDot = id.split('.');
        const isAndroidPkg =
          !id.includes(' ') &&
          partsDot.length >= 3 &&
          !id.startsWith('www.') &&
          !id.endsWith('.com') &&
          !id.endsWith('.org') &&
          !id.endsWith('.net') &&
          !id.endsWith('.io');
        const isSite = id.includes('.') && !id.includes(' ') && !isAndroidPkg;
        if (!existingIds.has(id.toLowerCase())) {
          const rawLabel = isAndroidPkg
            ? [...partsDot].reverse().find((seg) => seg !== 'app' && seg !== 'android' && seg.length > 1) ||
              partsDot[partsDot.length - 1]
            : partsDot[0] || id;
          const niceName = rawLabel.charAt(0).toUpperCase() + rawLabel.slice(1);
          const created = addBlockedItem({
            type: isSite ? 'website' : 'app',
            name: niceName,
            identifier: id,
            category: 'Shared',
            dailyLimitMin: 0,
            blockReels: true,
            blockExplore: true,
          });
          addedItemIds.push(created.id);
          existingIds.add(id.toLowerCase());
          addedCount++;
        } else {
          const match = db.blockedItems.find((b) => b.identifier.toLowerCase() === id.toLowerCase());
          if (match) addedItemIds.push(match.id);
        }
      }

      addProfile({
        name: `${name} (Shared)`,
        icon: 'shield',
        color: '#FFFFFF',
        mode,
        strict,
        itemIds: addedItemIds,
      });

      const msg = `Imported "${name}" · ${addedCount} new rule${addedCount === 1 ? '' : 's'} added (${items.length} total).`;
      setRuleCodeInput(trimmed);
      setRuleImportResult(msg);
      hapticTap('success');
      return true;
    },
    [db.blockedItems, addBlockedItem, addProfile, hapticTap]
  );

  const openRuleScanner = useCallback(async () => {
    if (Platform.OS === 'web') {
      Alert.alert('Camera Unavailable on Web', 'Tap Share on your friend’s phone and paste the PEAKRULE code below.');
      return;
    }
    try {
      const Cam = await import('expo-camera');
      const perm = await Cam.Camera.requestCameraPermissionsAsync();
      if (!perm.granted) {
        Alert.alert('Camera Needed', 'Allow camera access to scan a friend’s Rule QR code.');
        return;
      }
      setRuleCameraComp(() => Cam.CameraView as never);
      setRuleScanLocked(false);
      setRuleScannerOpen(true);
    } catch {
      Alert.alert('Scanner Unavailable', 'Paste your friend’s PEAKRULE code below instead.');
    }
  }, []);

  const handleExportTimesheet = async () => {
    const lines = ['Project,Minutes,Hours'];
    for (const p of db.projects) {
      const m = Math.round(p.totalFocusSec / 60);
      lines.push(`"${p.name.replace(/"/g, '""')}",${m},${(m / 60).toFixed(2)}`);
    }
    try {
      await shareTextFile(`peak-timesheet-${today}.csv`, lines.join('\n'), 'text/csv');
    } catch {
      Alert.alert('Export Error', 'Unable to export timesheet right now.');
    }
  };

  if (needsGate && !proUnlocked) {
    return (
      <SafeAreaView style={[styles.safe, { backgroundColor: theme.bg, justifyContent: 'center', padding: 20 }]}>
        <Card style={{ gap: 12, padding: 20 }}>
          <IndexLabel index="LOCK" label="PRO SUITE PROTECTED" />
          <Text style={{ color: theme.text, fontSize: 22, fontWeight: '900' }}>
            Verify to Continue
          </Text>
          <Text style={{ color: theme.textSecondary, fontSize: 13 }}>
            {db.settings.biometricLockEnabled
              ? 'Biometric lock is enabled for Pro Suite.'
              : 'Parent Mode requires your Partner PIN.'}
          </Text>
          {db.settings.biometricLockEnabled && (
            <Button title="Unlock with Fingerprint" fullWidth onPress={handleUnlockProBiometric} />
          )}
          {db.settings.pinHash && (
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 4 }}>
              <TextInput
                value={proGatePin}
                onChangeText={setProGatePin}
                placeholder="Enter Partner PIN"
                placeholderTextColor={theme.textMuted}
                secureTextEntry
                keyboardType="number-pad"
                style={[styles.input, { flex: 1, backgroundColor: theme.surfaceAlt, color: theme.text, borderColor: theme.border }]}
              />
              <Button title="Unlock" compact onPress={handleUnlockProPin} />
            </View>
          )}
          <Button
            title="Go Back"
            variant="secondary"
            fullWidth
            onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)'))}
          />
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
              <IndexLabel index="PRO" label="WORK · LOCKS · SHARE" />
              <Text style={[styles.title, { color: theme.text }]}>PRO SUITE</Text>
            </View>
          </View>
          <Pressable
            onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)'))}
            style={[styles.closeBtn, { backgroundColor: theme.surface, borderColor: theme.border }]}
          >
            <X size={18} color={theme.text} />
          </Pressable>
        </View>

        <BentoPageHero
          index="PRO"
          eyebrow="PROTECTION & WORK"
          pillText={activeLayers >= 4 ? 'STRONG' : 'REVIEW'}
          headline={`${activeLayers}/5`}
          subtitle="Security layers active right now"
          progress={activeLayers / 5}
          stats={[
            { label: 'PROJECTS', value: String(db.projects.length) },
            { label: 'NOTES', value: String(db.distractionNotes.filter((n) => !n.resolved).length) },
            { label: 'TASKS', value: String(db.tasks.filter((t) => !t.done).length) },
            { label: 'ALLOW', value: String(whitelistedCount) },
          ]}
        />

        {/* Segmented Bento Tabs */}
        <View style={[styles.segment, { backgroundColor: theme.isDark ? '#0D0D10' : '#EAEAEF', borderColor: theme.border, marginTop: 10 }]}>
          {[
            { id: 'work' as const, label: 'WORK TOOLS' },
            { id: 'deep' as const, label: 'PROTECTION' },
            { id: 'share' as const, label: 'SHARE' },
          ].map((s) => {
            const active = tab === s.id;
            return (
              <Pressable
                key={s.id}
                onPress={() => {
                  hapticTap('light');
                  setTab(s.id);
                }}
                style={[
                  styles.segItem,
                  active && { backgroundColor: theme.primary, borderColor: theme.primary },
                ]}
              >
                <Text style={[styles.segTxt, { color: active ? theme.primaryText : theme.textSecondary }]}>
                  {s.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {tab === 'work' && (
          <>
            {/* Seamless Ruled 1×2 Work Overview Strip */}
            <Card flush style={{ marginTop: 8, flexDirection: 'row', alignItems: 'stretch' }}>
              <DotGridBackdrop spacing={13} opacity={0.55} />
              <View style={{ flex: 1, padding: 14 }}>
                <IndexLabel index="01" label="PROJECTS" />
                <Text style={{ color: theme.text, fontSize: 28, fontWeight: '900', fontVariant: ['tabular-nums'], marginTop: 4 }}>
                  {db.projects.length}
                </Text>
              </View>
              <View style={{ width: 1, backgroundColor: theme.border, marginVertical: 12 }} />
              <View style={{ flex: 1, padding: 14 }}>
                <IndexLabel index="02" label="OPEN NOTES" />
                <Text style={{ color: theme.text, fontSize: 28, fontWeight: '900', fontVariant: ['tabular-nums'], marginTop: 4 }}>
                  {db.distractionNotes.filter((n) => !n.resolved).length}
                </Text>
              </View>
            </Card>

            {/* Projects & Time Tracking */}
            <SectionHeader
              title="Projects & Timesheet"
              actionLabel="Export CSV"
              onAction={handleExportTimesheet}
            />
            <Card>
              <View style={styles.inlineRow}>
                <TextInput
                  value={projName}
                  onChangeText={setProjName}
                  placeholder="Project or subject name..."
                  placeholderTextColor={theme.textMuted}
                  style={[styles.input, { backgroundColor: theme.surfaceAlt, color: theme.text, borderColor: theme.border, flex: 1 }]}
                />
                <Button
                  title="Add"
                  compact
                  icon={<Plus size={14} color={theme.primaryText} />}
                  onPress={() => {
                    if (!projName.trim()) return;
                    addProject(projName.trim());
                    setProjName('');
                  }}
                />
              </View>
              {db.projects.length === 0 ? (
                <Text style={{ color: theme.textMuted, fontSize: 11, marginTop: 10 }}>
                  Add projects to track focused hours and export clean CSV timesheets.
                </Text>
              ) : (
                db.projects.map((p) => (
                  <View key={p.id} style={[styles.itemRow, { borderTopColor: theme.border }]}>
                    <View style={{ flex: 1 }}>
                      <Text style={{ color: theme.text, fontWeight: '700', fontSize: 14 }}>{p.name}</Text>
                      <Text style={{ color: theme.textMuted, fontSize: 11 }}>
                        {formatMinutesCompact(p.totalFocusSec / 60)} logged
                      </Text>
                    </View>
                    <Pressable
                      onPress={() => addProjectFocusSeconds(p.id, 25 * 60)}
                      style={[styles.miniBtn, { backgroundColor: theme.surfaceAlt, borderColor: theme.border }]}
                    >
                      <Text style={{ color: theme.text, fontSize: 10, fontWeight: '800' }}>+25M</Text>
                    </Pressable>
                    <Pressable onPress={() => deleteProject(p.id)} style={{ padding: 6 }}>
                      <Trash2 size={14} color={theme.textMuted} />
                    </Pressable>
                  </View>
                ))
              )}
            </Card>

            {/* Seamless 2×2 Ruled Priority Matrix (Q1–Q4) */}
            {/* Focus Session Templates (One-Tap Workflows) */}
            <SectionHeader title="Focus Session Templates" />
            <Card style={{ gap: 10 }}>
              <IndexLabel index="QUICK" label="ONE-TAP FOCUS ROUTINES" />
              <TextInput
                value={tplName}
                onChangeText={setTplName}
                placeholder="Template name (e.g. Thesis Writing)"
                placeholderTextColor={theme.textMuted}
                style={[styles.input, { backgroundColor: theme.surfaceAlt, color: theme.text, borderColor: theme.border }]}
              />
              <View style={styles.inlineRow}>
                <View style={{ flex: 1, gap: 3 }}>
                  <Text style={{ fontSize: 9, fontWeight: '800', color: theme.textMuted }}>FOCUS MIN</Text>
                  <TextInput
                    value={tplFocusMin}
                    onChangeText={setTplFocusMin}
                    keyboardType="number-pad"
                    style={[styles.input, { backgroundColor: theme.surfaceAlt, color: theme.text, borderColor: theme.border }]}
                  />
                </View>
                <View style={{ flex: 1, gap: 3 }}>
                  <Text style={{ fontSize: 9, fontWeight: '800', color: theme.textMuted }}>BREAK MIN</Text>
                  <TextInput
                    value={tplBreakMin}
                    onChangeText={setTplBreakMin}
                    keyboardType="number-pad"
                    style={[styles.input, { backgroundColor: theme.surfaceAlt, color: theme.text, borderColor: theme.border }]}
                  />
                </View>
                <View style={{ flex: 1, gap: 3 }}>
                  <Text style={{ fontSize: 9, fontWeight: '800', color: theme.textMuted }}>CYCLES</Text>
                  <TextInput
                    value={tplCycles}
                    onChangeText={setTplCycles}
                    keyboardType="number-pad"
                    style={[styles.input, { backgroundColor: theme.surfaceAlt, color: theme.text, borderColor: theme.border }]}
                  />
                </View>
              </View>
              <View style={{ flexDirection: 'row', gap: 5 }}>
                {(['off', 'lofi', 'piano', 'pad', 'acoustic', 'ambient'] as const).map((snd) => {
                  const sel = tplSound === snd;
                  return (
                    <Pressable
                      key={snd}
                      onPress={() => setTplSound(snd)}
                      style={{
                        flex: 1,
                        paddingVertical: 7,
                        borderRadius: 8,
                        borderWidth: 1,
                        borderColor: sel ? theme.primary : theme.border,
                        backgroundColor: sel ? theme.primary : theme.surfaceAlt,
                        alignItems: 'center',
                      }}
                    >
                      <Text style={{ fontSize: 9.5, fontWeight: '800', color: sel ? theme.primaryText : theme.textSecondary }}>
                        {snd.toUpperCase()}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
              {db.projects.length > 0 && (
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                  {db.projects.slice(0, 6).map((p) => {
                    const sel = tplProjectId === p.id;
                    return (
                      <Pressable
                        key={p.id}
                        onPress={() => setTplProjectId(sel ? null : p.id)}
                        style={{
                          paddingHorizontal: 10,
                          paddingVertical: 6,
                          borderRadius: 8,
                          borderWidth: 1,
                          borderColor: sel ? theme.primary : theme.border,
                          backgroundColor: sel ? theme.primary : theme.surfaceAlt,
                        }}
                      >
                        <Text style={{ fontSize: 10, fontWeight: '800', color: sel ? theme.primaryText : theme.textSecondary }}>
                          {p.name}
                        </Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>
              )}
              <View style={styles.inlineRow}>
                <Pressable
                  onPress={() => setTplDnd((v) => !v)}
                  style={{
                    paddingHorizontal: 12,
                    height: 36,
                    borderRadius: 8,
                    borderWidth: 1,
                    borderColor: tplDnd ? theme.primary : theme.border,
                    backgroundColor: tplDnd ? theme.primary : theme.surfaceAlt,
                    justifyContent: 'center',
                  }}
                >
                  <Text style={{ fontSize: 10, fontWeight: '900', color: tplDnd ? theme.primaryText : theme.textSecondary }}>
                    DND: {tplDnd ? 'ON' : 'OFF'}
                  </Text>
                </Pressable>
                <View style={{ flex: 1 }}>
                  <Button
                    title="Save Template"
                    compact
                    fullWidth
                    onPress={() => {
                      const clean = tplName.trim();
                      if (!clean) {
                        Alert.alert('Name Required', 'Enter a template name first.');
                        return;
                      }
                      const nextTpl: FocusTemplate = {
                        id: `tpl_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                        name: clean,
                        mode: 'pomodoro',
                        focusMin: Math.max(5, parseInt(tplFocusMin, 10) || 50),
                        breakMin: Math.max(1, parseInt(tplBreakMin, 10) || 10),
                        cycles: Math.max(1, parseInt(tplCycles, 10) || 2),
                        soundPreset: tplSound,
                        enableDnd: tplDnd,
                        projectId: tplProjectId,
                        profileId: db.settings.activeProfileId,
                        createdAt: Date.now(),
                      };
                      updateSettings({ focusTemplates: [nextTpl, ...(db.settings.focusTemplates ?? [])] });
                      setTplName('');
                      hapticTap('success');
                    }}
                  />
                </View>
              </View>

              {(db.settings.focusTemplates ?? []).length > 0 && (
                <View style={{ gap: 6, borderTopWidth: 1, borderTopColor: theme.border, paddingTop: 8 }}>
                  {(db.settings.focusTemplates ?? []).map((tpl) => {
                    const proj = tpl.projectId ? db.projects.find((p) => p.id === tpl.projectId) : null;
                    return (
                      <View
                        key={tpl.id}
                        style={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          gap: 8,
                          paddingVertical: 8,
                          paddingHorizontal: 10,
                          borderRadius: 10,
                          borderWidth: 1,
                          borderColor: theme.border,
                          backgroundColor: theme.surfaceAlt,
                        }}
                      >
                        <View style={{ flex: 1, gap: 2 }}>
                          <Text style={{ fontSize: 13, fontWeight: '800', color: theme.text }}>{tpl.name}</Text>
                          <Text style={{ fontSize: 10, fontWeight: '700', color: theme.textMuted, fontVariant: ['tabular-nums'] }}>
                            {tpl.focusMin}/{tpl.breakMin} × {tpl.cycles} · {tpl.soundPreset.toUpperCase()}
                            {tpl.enableDnd ? ' · DND' : ''}
                            {proj ? ` · ${proj.name}` : ''}
                          </Text>
                        </View>
                        <Button
                          title="Launch"
                          compact
                          onPress={() => {
                            if (tpl.enableDnd) updateSettings({ autoDndEnabled: true });
                            if (tpl.profileId) updateSettings({ activeProfileId: tpl.profileId });
                            setSoundPreset(tpl.soundPreset);
                            startFocusSession({
                              label: tpl.name,
                              mode: tpl.mode,
                              focusMin: tpl.focusMin,
                              breakMin: tpl.breakMin,
                              cyclesTarget: tpl.cycles,
                              profileId: tpl.profileId ?? null,
                            });
                            hapticTap('success');
                            router.push('/(tabs)/focus');
                          }}
                        />
                        <Pressable
                          onPress={() =>
                            updateSettings({
                              focusTemplates: (db.settings.focusTemplates ?? []).filter((t) => t.id !== tpl.id),
                            })
                          }
                          hitSlop={8}
                          style={{ padding: 4 }}
                        >
                          <Trash2 size={14} color={theme.textMuted} />
                        </Pressable>
                      </View>
                    );
                  })}
                </View>
              )}
            </Card>

            {/* Distraction Cost Calculator & Context-Switch Penalty */}
            <SectionHeader title="Distraction Cost & Focus Tax" />
            {(() => {
              const currency = db.settings.currencySymbol || '₹';
              const rate = Math.max(0, db.settings.hourlyValue ?? 500);
              const penaltyMin = db.settings.switchPenaltyMin ?? 15;
              const savedMinTotal = stats.totalSavedMin || 0;
              const savedValue = Math.round(((savedMinTotal - todayLostMin) / 60) * rate);
              const switchesToday = stats.todayDeflected + stats.todayUnlocked;
              const refocusLostMin = switchesToday * penaltyMin;
              const taxLevel = switchesToday <= 3 ? 'CALM' : switchesToday <= 8 ? 'DRIFTING' : 'FRAGMENTED';
              return (
                <Card style={{ gap: 12 }}>
                  <View style={styles.inlineRow}>
                    <View style={{ flex: 1, gap: 2 }}>
                      <IndexLabel index="COST" label="NET VALUE SAVED" />
                      <Text style={{ fontSize: 26, fontWeight: '900', color: theme.text, fontVariant: ['tabular-nums'] }}>
                        {currency}{Math.max(0, savedValue).toLocaleString()}
                      </Text>
                      <Text style={{ fontSize: 10, fontWeight: '700', color: theme.textMuted, fontVariant: ['tabular-nums'] }}>
                        {Math.round(savedMinTotal / 60)}h reclaimed · {todayLostMin}m unlocked today
                      </Text>
                    </View>
                    <View style={{ alignItems: 'flex-end', gap: 2 }}>
                      <IndexLabel index="TAX" label="SWITCHES" />
                      <Text style={{ fontSize: 22, fontWeight: '900', color: theme.text, fontVariant: ['tabular-nums'] }}>
                        {switchesToday}
                      </Text>
                      <Text style={{ fontSize: 10, fontWeight: '800', color: theme.textMuted, fontVariant: ['tabular-nums'] }}>
                        {taxLevel} · {refocusLostMin}m tax
                      </Text>
                    </View>
                  </View>

                  <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center', borderTopWidth: 1, borderTopColor: theme.border, paddingTop: 10 }}>
                    {(['₹', '$', '€', '£'] as const).map((sym) => {
                      const sel = currency === sym;
                      return (
                        <Pressable
                          key={sym}
                          onPress={() => {
                            updateSettings({ currencySymbol: sym });
                            hapticTap('light');
                          }}
                          style={{
                            width: 32,
                            height: 34,
                            borderRadius: 8,
                            borderWidth: 1,
                            borderColor: sel ? theme.primary : theme.border,
                            backgroundColor: sel ? theme.primary : theme.surfaceAlt,
                            alignItems: 'center',
                            justifyContent: 'center',
                          }}
                        >
                          <Text style={{ fontSize: 12, fontWeight: '900', color: sel ? theme.primaryText : theme.textSecondary }}>
                            {sym}
                          </Text>
                        </Pressable>
                      );
                    })}
                    <TextInput
                      value={hourlyRateInput}
                      onChangeText={setHourlyRateInput}
                      keyboardType="number-pad"
                      placeholder="Rate/hr"
                      placeholderTextColor={theme.textMuted}
                      style={[styles.input, { backgroundColor: theme.surfaceAlt, color: theme.text, borderColor: theme.border, flex: 1 }]}
                    />
                    <Button
                      title="Save"
                      compact
                      onPress={() => {
                        updateSettings({ hourlyValue: Math.max(0, parseInt(hourlyRateInput, 10) || 0) });
                        hapticTap('success');
                      }}
                    />
                  </View>

                  <View style={{ flexDirection: 'row', gap: 5, alignItems: 'center' }}>
                    <Text style={{ fontSize: 9.5, fontWeight: '800', color: theme.textMuted, flex: 1 }}>
                      REFOCUS PENALTY / SWITCH
                    </Text>
                    {[5, 10, 15, 23].map((p) => {
                      const sel = penaltyMin === p;
                      return (
                        <Pressable
                          key={p}
                          onPress={() => updateSettings({ switchPenaltyMin: p })}
                          style={{
                            paddingHorizontal: 10,
                            paddingVertical: 5,
                            borderRadius: 7,
                            borderWidth: 1,
                            borderColor: sel ? theme.primary : theme.border,
                            backgroundColor: sel ? theme.primary : theme.surfaceAlt,
                          }}
                        >
                          <Text style={{ fontSize: 10, fontWeight: '800', color: sel ? theme.primaryText : theme.textSecondary, fontVariant: ['tabular-nums'] }}>
                            {p}m
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </Card>
              );
            })()}

            <SectionHeader title="Task Priority (4 Quadrants)" />
            <BentoHousing>
              {[
                [
                  { key: 'q1', idx: '01', label: 'DO NOW', sub: 'Urgent + Important' },
                  { key: 'q2', idx: '02', label: 'SCHEDULE', sub: 'Important' },
                ],
                [
                  { key: 'q3', idx: '03', label: 'DELEGATE', sub: 'Urgent' },
                  { key: 'q4', idx: '04', label: 'DROP', sub: 'Low impact' },
                ],
              ].map((pair, rIdx) => (
                <View key={rIdx} style={styles.ruledRow}>
                  {pair.map((q) => {
                    const count = db.tasks.filter((t) => !t.done && (t.priority ?? 'q1') === q.key).length;
                    return (
                      <BentoCell key={q.key}>
                        <IndexLabel index={q.idx} label={q.label} />
                        <Text style={{ color: theme.text, fontSize: 24, fontWeight: '900', fontVariant: ['tabular-nums'], marginTop: 6 }}>
                          {count}
                        </Text>
                        <Text style={{ color: theme.textMuted, fontSize: 10 }}>{q.sub}</Text>
                      </BentoCell>
                    );
                  })}
                </View>
              ))}
            </BentoHousing>

            {/* Distraction Notepad */}
            <SectionHeader title="Distraction Notepad" />
            <Card>
              <View style={styles.inlineRow}>
                <TextInput
                  value={noteText}
                  onChangeText={setNoteText}
                  placeholder="Capture a stray thought & return to focus..."
                  placeholderTextColor={theme.textMuted}
                  style={[styles.input, { backgroundColor: theme.surfaceAlt, color: theme.text, borderColor: theme.border, flex: 1 }]}
                />
                <Button
                  title="Save"
                  compact
                  onPress={() => {
                    if (!noteText.trim()) return;
                    addDistractionNote(noteText.trim());
                    setNoteText('');
                  }}
                />
              </View>
              {db.distractionNotes.slice(0, 6).map((n) => (
                <View key={n.id} style={[styles.itemRow, { borderTopColor: theme.border }]}>
                  <Pressable onPress={() => toggleDistractionNote(n.id)}>
                    {n.resolved ? (
                      <CheckCircle2 size={18} color={theme.text} />
                    ) : (
                      <Circle size={18} color={theme.textMuted} />
                    )}
                  </Pressable>
                  <Text
                    style={{
                      flex: 1,
                      fontSize: 13,
                      color: n.resolved ? theme.textMuted : theme.text,
                      textDecorationLine: n.resolved ? 'line-through' : 'none',
                    }}
                  >
                    {n.text}
                  </Text>
                  <Pressable onPress={() => deleteDistractionNote(n.id)}>
                    <Trash2 size={14} color={theme.textMuted} />
                  </Pressable>
                </View>
              ))}
            </Card>

            {/* Daily Review */}
            <SectionHeader title="Daily Review" />
            <Card>
              <Text style={[styles.lbl, { color: theme.textMuted }]}>MORNING PLAN</Text>
              <TextInput
                value={morningPlan}
                onChangeText={setMorningPlan}
                placeholder="Top 1–3 outcomes for today..."
                placeholderTextColor={theme.textMuted}
                style={[styles.input, { backgroundColor: theme.surfaceAlt, color: theme.text, borderColor: theme.border, marginBottom: 10 }]}
              />
              <Text style={[styles.lbl, { color: theme.textMuted }]}>EVENING REFLECTION</Text>
              <TextInput
                value={eveningReflection}
                onChangeText={setEveningReflection}
                placeholder="What broke focus today? What worked?"
                placeholderTextColor={theme.textMuted}
                style={[styles.input, { backgroundColor: theme.surfaceAlt, color: theme.text, borderColor: theme.border, marginBottom: 10 }]}
              />
              <View style={[styles.rowBetween, { marginBottom: 12 }]}>
                <Text style={[styles.lbl, { color: theme.textMuted, marginBottom: 0 }]}>DAY RATING</Text>
                <View style={{ flexDirection: 'row', gap: 6 }}>
                  {[1, 2, 3, 4, 5].map((n) => (
                    <Pressable
                      key={n}
                      onPress={() => setRating(n)}
                      style={[
                        styles.rateChip,
                        {
                          backgroundColor: rating === n ? theme.primary : theme.surfaceAlt,
                          borderColor: rating === n ? theme.primary : theme.border,
                        },
                      ]}
                    >
                      <Text style={{ fontSize: 12, fontWeight: '800', color: rating === n ? theme.primaryText : theme.text }}>
                        {n}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </View>
              <Button
                title="Save Daily Review"
                compact
                fullWidth
                onPress={() => {
                  saveDailyReview({ date: today, morningPlan, eveningReflection, rating });
                  Alert.alert('Review Saved', `Logged for ${today}.`);
                }}
              />
            </Card>
          </>
        )}

        {tab === 'deep' && (
          <>
            {/* Protection Health Check */}
            <Card style={{ marginTop: 10 }}>
              <View style={styles.rowBetween}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <ShieldCheck size={20} color={theme.text} />
                  <View>
                    <IndexLabel index="CHK" label="PROTECTION HEALTH" />
                    <Text style={{ color: theme.text, fontSize: 18, fontWeight: '800', marginTop: 2 }}>
                      {activeLayers}/5 Layers Ready
                    </Text>
                  </View>
                </View>
                <Badge label={activeLayers >= 4 ? 'STRONG' : 'CHECK'} solid={activeLayers >= 4} />
              </View>
              <SegmentedMeter value={activeLayers / 5} segments={5} height={5} style={{ marginTop: 12 }} />
            </Card>

            {/* Lock Protection Bento Grid (2 + 2 + 1) */}
            <SectionHeader title="Lock Protection" />
            <BentoHousing>
              {[
                [
                  { idx: '01', title: 'Reboot Resume', sub: 'Keep blocking after restart', active: db.settings.rebootResume, toggle: () => updateSettings({ rebootResume: !db.settings.rebootResume }) },
                  { idx: '02', title: 'Clock Guard', sub: 'Stop time changes', active: db.settings.clockTamperGuard, toggle: () => updateSettings({ clockTamperGuard: !db.settings.clockTamperGuard }) },
                ],
                [
                  { idx: '03', title: 'Settings Guard', sub: 'Protect permissions', active: db.settings.settingsGuard, toggle: () => updateSettings({ settingsGuard: !db.settings.settingsGuard }) },
                  { idx: '04', title: 'Split-Screen', sub: 'Block floating windows', active: db.settings.splitScreenBlock, toggle: () => updateSettings({ splitScreenBlock: !db.settings.splitScreenBlock }) },
                ],
                [
                  { idx: '05', title: 'In-App Browser', sub: 'Filter links opened inside apps', active: db.settings.inAppBrowserBlock, toggle: () => updateSettings({ inAppBrowserBlock: !db.settings.inAppBrowserBlock }) },
                ],
              ].map((row, rIdx) => (
                <View key={rIdx} style={styles.ruledRow}>
                  {row.map((t) => (
                    <BentoCell
                      key={t.idx}
                      inverted={t.active}
                      onPress={() => {
                        const lockdown =
                          db.settings.lockdownActive &&
                          !!db.settings.lockdownUntil &&
                          db.settings.lockdownUntil > nowTick;
                        const quick =
                          db.settings.quickBlockActive &&
                          !!db.settings.quickBlockUntil &&
                          db.settings.quickBlockUntil > nowTick;
                        const strictActive =
                          !!db.settings.earnedOnlyAccessEnabled ||
                          !!db.settings.nightCurfewEnabled ||
                          !!db.settings.morningDopamineGateEnabled;
                        if (t.active && (lockdown || quick || strictActive)) {
                          Alert.alert(
                            'Protection Locked',
                            `${t.title} cannot be turned off while Lockdown, Quick Block, or a Strict Discipline Mode is active.`
                          );
                          return;
                        }
                        hapticTap('light');
                        t.toggle();
                      }}
                    >
                      <IndexLabel index={t.idx} label={t.active ? 'ON' : 'OFF'} inverted={t.active} />
                      <Text style={{ color: t.active ? theme.primaryText : theme.text, fontSize: 13.5, fontWeight: '800', marginTop: 10 }}>
                        {t.title}
                      </Text>
                      <Text style={{ color: t.active ? theme.primaryText : theme.textMuted, opacity: t.active ? 0.72 : 1, fontSize: 10.5, fontWeight: '600', marginTop: 2 }}>
                        {t.sub}
                      </Text>
                    </BentoCell>
                  ))}
                </View>
              ))}
            </BentoHousing>

            {/* Deep Focus Bento Grid (2 + 2 + 1) */}
            <SectionHeader title="Deep Focus Controls" />
            <BentoHousing>
              {[
                [
                  {
                    idx: '01',
                    title: 'Do Not Disturb',
                    sub: 'Silence notifications',
                    active: db.settings.autoDndEnabled,
                    toggle: () => {
                      const next = !db.settings.autoDndEnabled;
                      if (next) {
                        const perms = PeakNative.getPermissionStatus();
                        if (!perms.dndAccess) {
                          Alert.alert(
                            'Enable DND Access',
                            'Allow Do Not Disturb access so Peak can silence alerts during Focus sessions and restore your sound mode afterwards.',
                            [
                              { text: 'Later', style: 'cancel' },
                              { text: 'Open Settings', onPress: () => PeakNative.openPermissionSettings('dnd') },
                            ]
                          );
                        }
                      }
                      updateSettings({ autoDndEnabled: next });
                    },
                  },
                  {
                    idx: '02',
                    title: 'Calendar Block',
                    sub: 'Sync busy events',
                    active: db.settings.calendarBlockingEnabled,
                    toggle: async () => {
                      const next = !db.settings.calendarBlockingEnabled;
                      if (next && Platform.OS !== 'web') {
                        try {
                          const Cal = await import('expo-calendar');
                          const perm = await Cal.requestCalendarPermissionsAsync();
                          if (perm.status !== 'granted') {
                            Alert.alert('Calendar Permission Needed', 'Allow Calendar access so Peak can auto-block during busy events.');
                            return;
                          }
                        } catch {
                          // non-fatal
                        }
                      }
                      updateSettings({ calendarBlockingEnabled: next });
                    },
                  },
                ],
                [
                  { idx: '03', title: 'Wind-Down', sub: `After ${db.settings.windDownStart}`, active: db.settings.windDownEnabled, toggle: () => updateSettings({ windDownEnabled: !db.settings.windDownEnabled }) },
                  { idx: '04', title: 'Break Coach', sub: '20-20-20 eye rest', active: db.settings.breakCoachEnabled, toggle: () => updateSettings({ breakCoachEnabled: !db.settings.breakCoachEnabled }) },
                ],
                [
                  { idx: '05', title: 'Headphone Mode', sub: 'Auto-focus on connect', active: db.settings.bluetoothTriggerEnabled, toggle: () => updateSettings({ bluetoothTriggerEnabled: !db.settings.bluetoothTriggerEnabled }) },
                ],
              ].map((row, rIdx) => (
                <View key={rIdx} style={styles.ruledRow}>
                  {row.map((t) => (
                    <BentoCell
                      key={t.idx}
                      inverted={t.active}
                      onPress={() => {
                        const lockdown =
                          db.settings.lockdownActive &&
                          !!db.settings.lockdownUntil &&
                          db.settings.lockdownUntil > nowTick;
                        const quick =
                          db.settings.quickBlockActive &&
                          !!db.settings.quickBlockUntil &&
                          db.settings.quickBlockUntil > nowTick;
                        const strictActive =
                          !!db.settings.earnedOnlyAccessEnabled ||
                          !!db.settings.nightCurfewEnabled ||
                          !!db.settings.morningDopamineGateEnabled;
                        if (t.active && (lockdown || quick || strictActive)) {
                          Alert.alert(
                            'Protection Locked',
                            `${t.title} cannot be turned off while Lockdown, Quick Block, or a Strict Discipline Mode is active.`
                          );
                          return;
                        }
                        hapticTap('light');
                        t.toggle();
                      }}
                    >
                      <View style={styles.rowBetween}>
                        <IndexLabel index={t.idx} label={t.active ? 'ON' : 'OFF'} inverted={t.active} />
                        <View
                          style={{
                            width: 6,
                            height: 6,
                            borderRadius: 3,
                            backgroundColor: t.active ? theme.primaryText : theme.borderStrong,
                          }}
                        />
                      </View>
                      <Text style={{ color: t.active ? theme.primaryText : theme.text, fontSize: 13, fontWeight: '800', marginTop: 10 }}>
                        {t.title}
                      </Text>
                      <Text style={{ color: t.active ? theme.primaryText : theme.textMuted, opacity: t.active ? 0.68 : 1, fontSize: 10, fontWeight: '600', marginTop: 2 }}>
                        {t.sub}
                      </Text>
                    </BentoCell>
                  ))}
                </View>
              ))}
            </BentoHousing>
            {db.settings.bluetoothTriggerEnabled && (
              <Card style={{ marginTop: 8 }}>
                <View style={styles.inlineRow}>
                  <TextInput
                    value={btName}
                    onChangeText={setBtName}
                    placeholder="Device name (e.g. Sony WH-1000)"
                    placeholderTextColor={theme.textMuted}
                    style={[styles.input, { backgroundColor: theme.surfaceAlt, color: theme.text, borderColor: theme.border, flex: 1 }]}
                  />
                  <Button
                    title="Save"
                    compact
                    onPress={() => updateSettings({ bluetoothDeviceName: btName.trim() || null })}
                  />
                </View>
              </Card>
            )}

            {/* Minimal Launcher */}
            <SectionHeader title="Smart Battery-Saver Shield" />
            <Card style={{ gap: 10 }}>
              {(() => {
                const pct = env.batteryLevel !== null ? Math.round(env.batteryLevel * 100) : null;
                const thresh = db.settings.batterySaverThresholdPct ?? 20;
                const active = Boolean(db.settings.batterySaverShieldEnabled) && !env.isCharging && pct !== null && pct <= thresh;
                return (
                  <>
                    <ToggleRow
                      title="Low-Battery Shield Mode"
                      subtitle={
                        active
                          ? `Active (${pct}%) — saving battery while app blocking stays 100% ON`
                          : pct !== null
                            ? `Standby · Battery ${pct}%${env.isCharging ? ' (charging)' : ''} · turns on at ${thresh}% or below`
                            : 'Reduces background checks on low battery; app blocking stays 100% ON'
                      }
                      value={Boolean(db.settings.batterySaverShieldEnabled)}
                      onToggle={(v) => {
                        updateSettings({ batterySaverShieldEnabled: v });
                        hapticTap('light');
                      }}
                    />
                    {db.settings.batterySaverShieldEnabled && (
                      <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
                        <Text style={{ fontSize: 10.5, fontWeight: '700', color: theme.textMuted, flex: 1 }}>
                          Trigger below
                        </Text>
                        {[15, 20, 30].map((val) => {
                          const sel = thresh === val;
                          return (
                            <Pressable
                              key={val}
                              onPress={() => {
                                updateSettings({ batterySaverThresholdPct: val });
                                hapticTap('light');
                              }}
                              style={{
                                paddingHorizontal: 14,
                                paddingVertical: 6,
                                borderRadius: 8,
                                borderWidth: 1,
                                borderColor: sel ? theme.primary : theme.border,
                                backgroundColor: sel ? theme.primary : theme.surfaceAlt,
                              }}
                            >
                              <Text style={{ fontSize: 11, fontWeight: '800', color: sel ? theme.primaryText : theme.textSecondary, fontVariant: ['tabular-nums'] }}>
                                {val}%
                              </Text>
                            </Pressable>
                          );
                        })}
                      </View>
                    )}
                  </>
                );
              })()}
            </Card>

            <SectionHeader title="Emergency Unlock & Breathing" />
            <Card style={{ gap: 10 }}>
              {(() => {
                const waitMin = db.settings.breakGlassWaitMin ?? 10;
                const unlockAt = db.settings.breakGlassUnlockAt ?? null;
                const remSec = unlockAt ? Math.max(0, Math.ceil((unlockAt - nowTick) / 1000)) : 0;
                const ready = unlockAt !== null && remSec === 0;
                return (
                  <>
                    <View style={styles.rowBetween}>
                      <IndexLabel index="PAUSE" label="EMERGENCY UNLOCK" />
                      <Text style={{ fontSize: 10, fontWeight: '800', color: theme.textMuted, fontVariant: ['tabular-nums'] }}>
                        {unlockAt ? (ready ? 'READY TO CONFIRM' : `${Math.floor(remSec / 60)}:${String(remSec % 60).padStart(2, '0')} LEFT`) : `${waitMin}M WAIT`}
                      </Text>
                    </View>
                    <View style={{ flexDirection: 'row', gap: 6 }}>
                      {[2, 5, 10].map((m) => {
                        const sel = waitMin === m;
                        return (
                          <Pressable
                            key={m}
                            disabled={unlockAt !== null}
                            onPress={() => updateSettings({ breakGlassWaitMin: m })}
                            style={{
                              flex: 1,
                              paddingVertical: 6,
                              borderRadius: 8,
                              borderWidth: 1,
                              borderColor: sel ? theme.primary : theme.border,
                              backgroundColor: sel ? theme.primary : theme.surfaceAlt,
                              alignItems: 'center',
                              opacity: unlockAt ? 0.5 : 1,
                            }}
                          >
                            <Text style={{ fontSize: 10.5, fontWeight: '800', color: sel ? theme.primaryText : theme.textSecondary }}>
                              {m} MIN
                            </Text>
                          </Pressable>
                        );
                      })}
                    </View>
                    {!unlockAt ? (
                      <Button
                        title={`Request Emergency Unlock (${waitMin}m Wait)`}
                        variant="secondary"
                        compact
                        fullWidth
                        onPress={() => {
                          updateSettings({ breakGlassUnlockAt: Date.now() + waitMin * 60_000 });
                          hapticTap('warning');
                        }}
                      />
                    ) : ready ? (
                      <View style={styles.inlineRow}>
                        <View style={{ flex: 1 }}>
                          <Button
                            title="Confirm 15m Unlock"
                            compact
                            fullWidth
                            onPress={() => {
                              updateSettings({
                                breakGlassUnlockAt: null,
                                lockdownActive: false,
                                lockdownUntil: null,
                                quickBlockActive: false,
                                quickBlockUntil: null,
                              });
                              PeakNative.setQuickBlock(0);
                              logBlockEvent({
                                itemId: null,
                                itemName: 'Break Glass',
                                itemType: 'app',
                                unlocked: true,
                                unlockMethod: 'emergency',
                                reason: 'Break Glass cooldown completed',
                                durationSec: 15 * 60,
                              });
                              hapticTap('warning');
                              Alert.alert('Unlocked for 15m', 'Temporary emergency access granted and logged.');
                            }}
                          />
                        </View>
                        <Button title="Cancel" variant="secondary" compact onPress={() => updateSettings({ breakGlassUnlockAt: null })} />
                      </View>
                    ) : (
                      <Button
                        title={`Cooling Down · ${Math.floor(remSec / 60)}:${String(remSec % 60).padStart(2, '0')} (Tap to Cancel)`}
                        variant="secondary"
                        compact
                        fullWidth
                        onPress={() => updateSettings({ breakGlassUnlockAt: null })}
                      />
                    )}
                    <View style={{ borderTopWidth: 1, borderTopColor: theme.border, paddingTop: 10 }}>
                      <Button
                        title="Start Breathing Exercise"
                        compact
                        fullWidth
                        variant="secondary"
                        onPress={() => setBreathOpen(true)}
                      />
                    </View>
                  </>
                );
              })()}
            </Card>

            <SectionHeader title="Auto-Tighten Through the Day" />
            <Card style={{ gap: 8 }}>
              {(() => {
                const hr = new Date().getHours();
                const aft = db.settings.strictnessAfternoonHour ?? 13;
                const night = db.settings.strictnessNightHour ?? 21;
                const stage = hr >= night || hr < 5 ? 'NIGHT · STRICT LOCK' : hr >= aft ? 'AFTERNOON · INTENT PROMPT' : 'MORNING · NORMAL';
                return (
                  <ToggleRow
                    title="Auto-Tighten Rules Daily"
                    subtitle={
                      db.settings.strictnessScheduleEnabled
                        ? `Current: ${stage} (Afternoon ${aft}:00 · Night ${night}:00)`
                        : 'Morning normal → Afternoon intent prompt → Night strict guard'
                    }
                    value={Boolean(db.settings.strictnessScheduleEnabled)}
                    onToggle={(v) => {
                      updateSettings({ strictnessScheduleEnabled: v });
                      hapticTap('light');
                    }}
                  />
                );
              })()}
            </Card>

            <SectionHeader title="Minimal Launcher Apps" />
            <Card>
              <Text style={{ color: theme.textSecondary, fontSize: 12, lineHeight: 17 }}>
                {whitelistedCount} allowed apps configured
              </Text>
              <Button
                title="Manage Allowed Apps"
                variant="secondary"
                compact
                fullWidth
                style={{ marginTop: 10 }}
                onPress={() => router.push('/(tabs)/block')}
              />
            </Card>

            {/* Family & App Lock (grouped logically with Protection) */}
            <SectionHeader title="Family & App Lock" />
            <Card>
              <ToggleRow
                title="Parent Mode"
                subtitle="PIN-protected rules for a child's device"
                value={db.settings.parentModeEnabled}
                onToggle={(v) => {
                  if (v && !db.settings.pinHash) {
                    Alert.alert(
                      'Set Partner PIN First',
                      'Parent Mode needs a 4+ digit Partner PIN in Settings to lock your rules.',
                      [
                        { text: 'Cancel', style: 'cancel' },
                        { text: 'Open Settings', onPress: () => router.push('/settings') },
                      ]
                    );
                    return;
                  }
                  if (!v && db.settings.pinHash) {
                    Alert.alert(
                      'Verify in Settings',
                      'To turn off Parent Mode safely, unlock Settings with your Partner PIN first.',
                      [
                        { text: 'Cancel', style: 'cancel' },
                        { text: 'Open Settings', onPress: () => router.push('/settings') },
                      ]
                    );
                    return;
                  }
                  updateSettings({ parentModeEnabled: v });
                }}
                icon={<Lock size={16} color={theme.text} />}
              />
              <ToggleRow
                title="Fingerprint / Biometric Lock"
                subtitle="Require biometrics to open Settings & rules"
                value={db.settings.biometricLockEnabled}
                onToggle={async (v) => {
                  const res = await promptBiometricAuth(
                    v ? 'Enable Fingerprint Lock for Peak' : 'Disable Fingerprint Lock'
                  );
                  if (res.ok) {
                    hapticTap('success');
                    updateSettings({ biometricLockEnabled: v });
                  } else if (res.reason) {
                    Alert.alert('Biometric Lock', res.reason);
                  }
                }}
                icon={<Fingerprint size={16} color={theme.text} />}
              />
            </Card>
          </>
        )}

        {tab === 'share' && (
          <>
            {/* Rule Sharing via QR */}
            <SectionHeader title="Rule Sharing via QR (Offline)" />
            <Card style={{ alignItems: 'center', gap: 10 }}>
              <QrMatrix value={sharePayload} size={168} />
              <View style={{ alignItems: 'center' }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <QrCode size={14} color={theme.text} />
                  <Text style={{ color: theme.text, fontWeight: '800', fontSize: 13 }}>
                    {activeProfile?.name ?? 'Default'} Profile QR
                  </Text>
                </View>
                <Text style={{ color: theme.textMuted, fontSize: 11, textAlign: 'center', marginTop: 3 }}>
                  {shareIds.length} active rule{shareIds.length === 1 ? '' : 's'} encoded · Scan on a friend’s Peak or tap Share.
                </Text>
              </View>
              <View style={[styles.inlineRow, { width: '100%' }]}>
                <View style={{ flex: 1 }}>
                  <Button
                    title="Share Code"
                    compact
                    fullWidth
                    variant="secondary"
                    onPress={() => {
                      Share.share({ message: sharePayload }).catch(() => {});
                    }}
                  />
                </View>
                <Pressable
                  accessibilityLabel="Scan friend rule QR"
                  onPress={openRuleScanner}
                  style={{
                    width: 44,
                    height: 36,
                    borderRadius: 10,
                    borderWidth: 1,
                    borderColor: theme.border,
                    backgroundColor: theme.surfaceAlt,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Camera size={16} color={theme.text} strokeWidth={2.2} />
                </Pressable>
              </View>
              <View style={[styles.inlineRow, { width: '100%' }]}>
                <TextInput
                  value={ruleCodeInput}
                  onChangeText={setRuleCodeInput}
                  placeholder="Paste friend's PEAKRULE|... code"
                  placeholderTextColor={theme.textMuted}
                  style={[styles.input, { backgroundColor: theme.surfaceAlt, color: theme.text, borderColor: theme.border, flex: 1 }]}
                />
                <Button title="Import" compact onPress={() => importRulePayload(ruleCodeInput)} />
              </View>
              {ruleImportResult && (
                <View
                  style={{
                    width: '100%',
                    paddingVertical: 8,
                    paddingHorizontal: 10,
                    borderRadius: 8,
                    backgroundColor: theme.primary,
                    flexDirection: 'row',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 8,
                  }}
                >
                  <Text style={{ color: theme.primaryText, fontSize: 11.5, fontWeight: '800', flex: 1 }}>
                    {ruleImportResult}
                  </Text>
                  <Pressable onPress={() => setRuleImportResult(null)} hitSlop={8}>
                    <X size={13} color={theme.primaryText} strokeWidth={2.5} />
                  </Pressable>
                </View>
              )}
            </Card>

            <Modal visible={ruleScannerOpen} animationType="slide" onRequestClose={() => setRuleScannerOpen(false)}>
              <View style={{ flex: 1, backgroundColor: '#000000', justifyContent: 'center' }}>
                {RuleCameraComp && (
                  <RuleCameraComp
                    style={{ flex: 1 }}
                    facing="back"
                    barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
                    onBarcodeScanned={({ data }) => {
                      if (ruleScanLocked) return;
                      setRuleScanLocked(true);
                      const ok = importRulePayload(data);
                      setRuleScannerOpen(false);
                      if (!ok) setTimeout(() => setRuleScanLocked(false), 600);
                    }}
                  />
                )}
                <View
                  style={{
                    position: 'absolute',
                    top: 52,
                    left: 20,
                    right: 20,
                    flexDirection: 'row',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                  }}
                >
                  <Text style={{ color: '#FFFFFF', fontSize: 15, fontWeight: '900', letterSpacing: 0.6 }}>
                    SCAN RULE QR
                  </Text>
                  <Pressable
                    onPress={() => setRuleScannerOpen(false)}
                    style={{
                      width: 38,
                      height: 38,
                      borderRadius: 19,
                      backgroundColor: 'rgba(0,0,0,0.65)',
                      borderWidth: 1,
                      borderColor: 'rgba(255,255,255,0.3)',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <X size={18} color="#FFFFFF" />
                  </Pressable>
                </View>
              </View>
            </Modal>

            <SectionHeader title="Shareable Progress Wallpaper" />
            <Card style={{ gap: 10 }}>
              <Button
                title="Export Progress Wallpaper"
                compact
                fullWidth
                onPress={async () => {
                  try {
                    const grade = computeCleanPhoneGrade({
                      todayFocusMin: stats.todayFocusMin,
                      dailyGoalMin: db.settings.dailyGoalMinutes,
                      todayDeflected: stats.todayDeflected,
                      todayUnlocked: stats.todayUnlocked,
                      todayScrollEvents: db.settings.totalScrollEvents || 0,
                    });
                    const wkMin = stats.weeklyDays.reduce((a, d) => a + d.focusMin, 0);
                    const duelCode = `PEAK|${wkMin}|${db.streak.current}|${grade.score}|${grade.grade}`;
                    const qrSvg = buildQrSvgString(duelCode, 118);
                    const html = `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<style>
  @page { size: 108mm 192mm; margin: 0; }
  * { box-sizing: border-box; }
  body { margin: 0; width: 100vw; height: 100vh; background: #000000; color: #FFFFFF; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; display: flex; flex-direction: column; justify-content: space-between; padding: 48px 34px; }
  .eyebrow { font-size: 11px; letter-spacing: 5px; font-weight: 900; color: #A1A1AA; }
  .date { font-size: 10px; letter-spacing: 2px; color: #71717A; margin-top: 6px; }
  .big { font-size: 76px; font-weight: 900; line-height: 0.95; letter-spacing: -2px; }
  .label { font-size: 10px; letter-spacing: 2.2px; color: #A1A1AA; font-weight: 800; margin-top: 8px; }
  .grid { display: flex; border-top: 1px solid #27272A; border-bottom: 1px solid #27272A; padding: 18px 0; gap: 16px; }
  .cell { flex: 1; }
  .cVal { font-size: 26px; font-weight: 900; }
  .cLbl { font-size: 9px; letter-spacing: 1.5px; color: #71717A; font-weight: 800; margin-top: 3px; }
  .qrWrap { display: flex; align-items: center; gap: 16px; }
  .qrBox { background: #FFFFFF; padding: 8px; border-radius: 10px; line-height: 0; }
  .foot { font-size: 9px; letter-spacing: 1.6px; color: #71717A; font-weight: 700; }
</style>
</head>
<body>
  <div>
    <div class="eyebrow">PEAK · OFFLINE DISCIPLINE</div>
    <div class="date">${today}</div>
  </div>
  <div>
    <div class="big">${db.streak.current}D</div>
    <div class="label">CURRENT STREAK</div>
  </div>
  <div class="grid">
    <div class="cell"><div class="cVal">${(stats.totalSavedMin / 60).toFixed(1)}H</div><div class="cLbl">RECLAIMED</div></div>
    <div class="cell"><div class="cVal">${stats.todayDeflected}</div><div class="cLbl">BLOCKED</div></div>
    <div class="cell"><div class="cVal">${grade.grade}·${grade.score}</div><div class="cLbl">GRADE</div></div>
  </div>
  <div class="qrWrap">
    <div class="qrBox">${qrSvg}</div>
    <div>
      <div style="font-size:13px;font-weight:900;letter-spacing:1px;">DUEL ME</div>
      <div class="foot" style="margin-top:4px;">${duelCode}</div>
    </div>
  </div>
</body>
</html>`;
                    if (Platform.OS === 'web') {
                      if (!printHtmlOnWeb(html)) {
                        const Print = await import('expo-print');
                        await Print.printAsync({ html });
                      }
                      return;
                    }
                    const Print = await import('expo-print');
                    const Sharing = await import('expo-sharing');
                    const { uri } = await Print.printToFileAsync({ html });
                    if (await Sharing.isAvailableAsync()) {
                      await Sharing.shareAsync(uri, {
                        mimeType: 'application/pdf',
                        dialogTitle: `Peak Achievement Poster (${today})`,
                        UTI: 'com.adobe.pdf',
                      });
                    }
                  } catch {
                    Alert.alert('Export Error', 'Could not generate poster right now.');
                  }
                }}
              />
            </Card>

            <SectionHeader title="Reclaimed Time Goal" />
            <Card>
              <View style={styles.rowBetween}>
                <IndexLabel index="GOAL" label="RECLAIMED TIME" />
                <Text style={{ color: theme.text, fontSize: 12, fontWeight: '800', fontVariant: ['tabular-nums'] }}>
                  {(stats.totalSavedMin / 60).toFixed(1)}h / {db.settings.reclaimedGoalHours}h
                </Text>
              </View>
              <SegmentedMeter
                value={Math.min(1, stats.totalSavedMin / Math.max(60, db.settings.reclaimedGoalHours * 60))}
                segments={10}
                height={6}
                style={{ marginVertical: 10 }}
              />
              <View style={styles.inlineRow}>
                <TextInput
                  value={goalTitle}
                  onChangeText={setGoalTitle}
                  placeholder="Goal (e.g. Finish a book)"
                  placeholderTextColor={theme.textMuted}
                  style={[styles.input, { backgroundColor: theme.surfaceAlt, color: theme.text, borderColor: theme.border, flex: 1 }]}
                />
                <TextInput
                  value={goalHours}
                  onChangeText={setGoalHours}
                  keyboardType="number-pad"
                  placeholder="Hrs"
                  placeholderTextColor={theme.textMuted}
                  style={[styles.input, { backgroundColor: theme.surfaceAlt, color: theme.text, borderColor: theme.border, width: 64 }]}
                />
                <Button
                  title="Save"
                  compact
                  onPress={() => {
                    updateSettings({
                      reclaimedGoalTitle: goalTitle.trim() || null,
                      reclaimedGoalHours: Math.max(1, parseInt(goalHours, 10) || 10),
                    });
                    hapticTap('success');
                  }}
                />
              </View>
            </Card>

            {/* Shareable Progress Card */}
            <SectionHeader title="Weekly Progress Card" />
            <Card inverted style={{ gap: 14 }}>
              <View style={styles.rowBetween}>
                <IndexLabel index="PEAK" label="REPORT CARD" inverted />
                <Text style={{ fontSize: 10, fontWeight: '900', color: theme.primaryText }}>
                  LV {stats.level}
                </Text>
              </View>
              <Text style={{ fontSize: 44, fontWeight: '900', letterSpacing: -2, color: theme.primaryText, fontVariant: ['tabular-nums'] }}>
                {stats.focusScore}
              </Text>
              <Text style={{ fontSize: 11, fontWeight: '700', color: theme.primaryText, opacity: 0.65, marginTop: -10 }}>
                FOCUS SCORE / 100
              </Text>
              <View style={styles.rowBetween}>
                <View>
                  <Text style={{ fontSize: 9, fontWeight: '800', color: theme.primaryText, opacity: 0.55 }}>STREAK</Text>
                  <Text style={{ fontSize: 16, fontWeight: '800', color: theme.primaryText }}>{db.streak.current}D</Text>
                </View>
                <View>
                  <Text style={{ fontSize: 9, fontWeight: '800', color: theme.primaryText, opacity: 0.55 }}>MONTH</Text>
                  <Text style={{ fontSize: 16, fontWeight: '800', color: theme.primaryText }}>{formatMinutesCompact(stats.monthlyFocusMin)}</Text>
                </View>
                <View>
                  <Text style={{ fontSize: 9, fontWeight: '800', color: theme.primaryText, opacity: 0.55 }}>SAVED</Text>
                  <Text style={{ fontSize: 16, fontWeight: '800', color: theme.primaryText }}>{formatMinutesCompact(stats.totalSavedMin)}</Text>
                </View>
              </View>
            </Card>

            {/* Buddy Challenge (Offline Comparison) */}
            <SectionHeader title="Buddy Challenge" />
            <Card>
              <View style={styles.inlineRow}>
                <TextInput
                  value={buddyName}
                  onChangeText={setBuddyName}
                  placeholder="Friend name"
                  placeholderTextColor={theme.textMuted}
                  style={[styles.input, { backgroundColor: theme.surfaceAlt, color: theme.text, borderColor: theme.border, flex: 1 }]}
                />
                <TextInput
                  value={buddyMin}
                  onChangeText={setBuddyMin}
                  keyboardType="number-pad"
                  placeholder="Min"
                  placeholderTextColor={theme.textMuted}
                  style={[styles.input, { backgroundColor: theme.surfaceAlt, color: theme.text, borderColor: theme.border, width: 64 }]}
                />
                <TextInput
                  value={buddyStreak}
                  onChangeText={setBuddyStreak}
                  keyboardType="number-pad"
                  placeholder="Days"
                  placeholderTextColor={theme.textMuted}
                  style={[styles.input, { backgroundColor: theme.surfaceAlt, color: theme.text, borderColor: theme.border, width: 64 }]}
                />
              </View>
              <Button
                title="Update Buddy Score"
                variant="secondary"
                compact
                fullWidth
                style={{ marginTop: 8 }}
                onPress={() => {
                  updateSettings({
                    buddyName: buddyName.trim() || null,
                    buddyFocusMin: Math.max(0, parseInt(buddyMin, 10) || 0),
                    buddyStreakDays: Math.max(0, parseInt(buddyStreak, 10) || 0),
                  });
                  hapticTap('success');
                }}
              />
              {db.settings.buddyName ? (
                <View style={[styles.rowBetween, { marginTop: 12, paddingTop: 10, borderTopWidth: 1, borderTopColor: theme.border }]}>
                  <View>
                    <IndexLabel index="YOU" label={`${stats.totalFocusMin}M · ${db.streak.current}D`} />
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <IndexLabel index={db.settings.buddyName.toUpperCase()} label={`${db.settings.buddyFocusMin}M · ${db.settings.buddyStreakDays}D`} />
                  </View>
                </View>
              ) : null}
            </Card>

            <Button
              title="Export Progress Snapshot"
              variant="secondary"
              fullWidth
              icon={<Download size={15} color={theme.text} />}
              style={{ marginTop: 12 }}
              onPress={() =>
                shareTextFile(
                  `peak-card-${today}.txt`,
                  `Peak Report (${today})\nFocus Score: ${stats.focusScore}/100\nStreak: ${db.streak.current}d\nMonthly Focus: ${formatMinutesCompact(stats.monthlyFocusMin)}\nTime Saved: ${formatMinutesCompact(stats.totalSavedMin)}`,
                  'text/plain'
                )
              }
            />
          </>
        )}

        <View style={{ height: 48 }} />
      </ScrollView>
      <BoxBreathingModal visible={breathOpen} onClose={() => setBreathOpen(false)} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { paddingHorizontal: Spacing.md, paddingTop: Spacing.sm },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12, paddingHorizontal: 2 },
  title: { fontSize: 20, fontWeight: '900', letterSpacing: 2.2, marginTop: 2 },
  closeBtn: { width: 40, height: 40, borderRadius: 14, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  segment: { flexDirection: 'row', padding: 4, borderRadius: 14, borderWidth: 1, gap: 4 },
  segItem: { flex: 1, alignItems: 'center', paddingVertical: 9, borderRadius: 10, borderWidth: 1, borderColor: 'transparent' },
  segTxt: { fontSize: 10, fontWeight: '800', letterSpacing: 0.9 },
  inlineRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  input: { height: 42, borderRadius: Radius.sm, borderWidth: 1, paddingHorizontal: 12, fontSize: 13 },
  itemRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 10, paddingTop: 10, borderTopWidth: 1 },
  miniBtn: { paddingHorizontal: 9, paddingVertical: 5, borderRadius: 6, borderWidth: 1 },
  ruledHousing: { borderRadius: Radius.lg, borderWidth: 1, overflow: 'hidden', gap: 1 },
  ruledRow: { flexDirection: 'row', gap: 1 },
  ruledCell: { flex: 1, padding: 14 },
  matrixGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  matrixCell: { flexGrow: 1, flexBasis: '46%', minWidth: 140, padding: 14 },
  lbl: { fontSize: 10, fontWeight: '700', letterSpacing: 1.0, marginBottom: 4 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  rateChip: { width: 32, height: 32, borderRadius: 8, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
});
