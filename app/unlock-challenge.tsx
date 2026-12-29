import React, { useCallback, useEffect, useState } from 'react';
import { Alert, AppState, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter } from 'expo-router';
import {
  BatteryCharging,
  Footprints,
  Nfc,
  QrCode,
  RefreshCw,
  X,
} from 'lucide-react-native';
import { usePeak } from '@/context/PeakContext';
import { BentoCell, BentoHousing, Card } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { CollapsibleSection } from '@/components/ui/ToggleRow';
import { BentoPageHero } from '@/components/ui/BentoPageHero';
import { DotGridBackdrop, GlassAmbientBackdrop, IndexLabel, RegistrationCorners, SegmentedMeter } from '@/components/ui/HudPrimitives';
import { QrMatrix } from '@/components/ui/QrMatrix';
import { PeakNative } from '@/modules/peak-blocker/src';
import { generateQrSecret } from '@/utils/crypto';
import { Radius, Spacing } from '@/constants/theme';

let lastQrRewardAtMs = 0;

export default function UnlockChallengeScreen() {
  const router = useRouter();
  const { theme, db, env, updateSettings, addWalletSeconds, hapticTap } = usePeak();

  const [scanningQr, setScanningQr] = useState(false);
  const [CameraComp, setCameraComp] = useState<React.ComponentType<{
    style?: object;
    barcodeScannerSettings?: { barcodeTypes: string[] };
    onBarcodeScanned?: (event: { data: string }) => void;
  }> | null>(null);

  const [stepsCount, setStepsCount] = useState(0);
  const [pedometerActive, setPedometerActive] = useState(false);
  const [pedometerAvailable, setPedometerAvailable] = useState<boolean | null>(null);
  const [nfcStatus, setNfcStatus] = useState(() => PeakNative.getNfcStatus());

  useFocusEffect(
    useCallback(() => {
      setNfcStatus(PeakNative.getNfcStatus());
    }, [])
  );

  useEffect(() => {
    const sub = AppState.addEventListener('change', (next) => {
      if (next === 'active') setNfcStatus(PeakNative.getNfcStatus());
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (!pedometerActive || Platform.OS === 'web') return;
    let cancelled = false;
    let completed = false;
    let sub: { remove: () => void } | null = null;
    (async () => {
      try {
        const Sensors = await import('expo-sensors');
        const avail = await Sensors.Pedometer.isAvailableAsync();
        if (cancelled) return;
        setPedometerAvailable(avail);
        if (!avail) {
          setPedometerActive(false);
          return;
        }
        sub = Sensors.Pedometer.watchStepCount((res) => {
          if (cancelled || completed) return;
          setStepsCount(res.steps);
          if (res.steps >= db.settings.stepTarget) {
            completed = true;
            sub?.remove();
            sub = null;
            addWalletSeconds(db.settings.stepRewardMin * 60, `Step unlock (${res.steps} steps)`);
            hapticTap('success');
            setPedometerActive(false);
            Alert.alert('Steps Complete!', `Earned +${db.settings.stepRewardMin} min in your wallet.`);
          }
        });
      } catch {
        if (!cancelled) {
          setPedometerAvailable(false);
          setPedometerActive(false);
        }
      }
    })();
    return () => {
      cancelled = true;
      sub?.remove();
    };
  }, [pedometerActive, db.settings.stepTarget, db.settings.stepRewardMin, addWalletSeconds, hapticTap]);

  const handleGenerateQr = async () => {
    const now = Date.now();
    const lockdown = db.settings.lockdownActive && !!db.settings.lockdownUntil && db.settings.lockdownUntil > now;
    const quick = db.settings.quickBlockActive && !!db.settings.quickBlockUntil && db.settings.quickBlockUntil > now;
    if (db.settings.qrKeySecret && (lockdown || quick || db.settings.earnedOnlyAccessEnabled)) {
      Alert.alert('Shield Active', 'Cannot regenerate your physical QR key while a block shield or Earned-Only mode is active.');
      return;
    }
    const secret = await generateQrSecret();
    updateSettings({ qrKeySecret: secret });
    hapticTap('success');
  };

  const handleStartQrScan = async () => {
    try {
      const Cam = await import('expo-camera');
      const perms = await Cam.Camera.requestCameraPermissionsAsync();
      if (perms.status !== 'granted') {
        Alert.alert('Camera Needed', 'Allow camera permission to scan your physical QR unlock key.');
        return;
      }
      setCameraComp(() => Cam.CameraView as never);
      setScanningQr(true);
    } catch {
      Alert.alert('Camera Unavailable', 'QR scanning requires a device with camera support.');
    }
  };

  const handleQrScanned = ({ data }: { data: string }) => {
    setScanningQr(false);
    if (!db.settings.qrKeySecret) {
      updateSettings({ qrKeySecret: data });
      Alert.alert('QR Key Saved', 'This QR code is now bound as your physical unlock key.');
      return;
    }
    if (data.trim() === db.settings.qrKeySecret.trim()) {
      const now = Date.now();
      const lastQrTx = db.walletTransactions.find((tx) => tx.reason === 'Physical QR Key scan');
      const lastQrAt = Math.max(lastQrRewardAtMs, lastQrTx?.timestamp ?? 0);
      if (now - lastQrAt < 5 * 60 * 1000) {
        const waitMin = Math.ceil((5 * 60 * 1000 - (now - lastQrAt)) / 60_000);
        Alert.alert('Cooldown Active', `QR key reward is on cooldown. Try again in ${waitMin}m.`);
        return;
      }
      lastQrRewardAtMs = now;
      addWalletSeconds(5 * 60, 'Physical QR Key scan');
      hapticTap('success');
      Alert.alert('QR Key Verified!', 'Added +5 min reward to your screen time wallet.');
    } else {
      hapticTap('error');
      Alert.alert('Wrong QR Code', 'That code does not match your saved Peak QR key.');
    }
  };

  const stepProgress = Math.min(1, stepsCount / Math.max(1, db.settings.stepTarget));

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.bg }]} edges={['top']}>
      <GlassAmbientBackdrop />
      <ScrollView
        contentContainerStyle={styles.scroll}
        showsVerticalScrollIndicator={false}
        removeClippedSubviews={Platform.OS === 'android'}
      >
        <View style={styles.header}>
          <View>
            <IndexLabel index="KEY" label="REAL-WORLD VERIFICATION" />
            <Text style={[styles.title, { color: theme.text, marginTop: 2 }]}>UNLOCK KEYS</Text>
          </View>
          <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)'))} style={[styles.closeBtn, { backgroundColor: theme.surface, borderWidth: 1, borderColor: theme.border }]}>
            <X size={18} color={theme.text} />
          </Pressable>
        </View>

        <BentoPageHero
          index="KEY"
          eyebrow="VERIFICATION"
          pillText={db.settings.qrKeySecret ? 'KEY BOUND' : 'SETUP'}
          headline={`${stepsCount}/${db.settings.stepTarget}`}
          subtitle="Steps toward your walking unlock reward"
          inverted={pedometerActive}
          progress={stepProgress}
          stats={[
            { label: 'QR KEY', value: db.settings.qrKeySecret ? 'SET' : 'NONE' },
            { label: 'NFC', value: nfcStatus.enabled ? 'ON' : 'OFF' },
            { label: 'CHARGER', value: db.settings.chargerLockEnabled ? 'ON' : 'OFF' },
            { label: 'REWARD', value: `+${db.settings.stepRewardMin}M` },
          ]}
        />

        {/* QR Key */}
        <CollapsibleSection title="Physical QR Key">
        <Card>
          <DotGridBackdrop spacing={14} opacity={0.55} />
          <View style={styles.row}>
            <View style={[styles.iconBox, { backgroundColor: theme.primarySoft }]}>
              <QrCode size={22} color={theme.accent} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.cardTitle, { color: theme.text }]}>QR Key</Text>
              <Text style={[styles.cardSub, { color: theme.textSecondary }]}>
                {db.settings.qrKeySecret
                  ? `Key ID: ${db.settings.qrKeySecret}`
                  : 'Generate a secret key to print & stick in another room.'}
              </Text>
            </View>
          </View>
          {db.settings.qrKeySecret && (
            <View style={{ alignItems: 'center', marginTop: 14 }}>
              <QrMatrix value={db.settings.qrKeySecret} size={140} />
              <Text style={{ color: theme.textMuted, fontSize: 10, fontWeight: '700', letterSpacing: 0.8, marginTop: 8 }}>
                PRINTABLE QR UNLOCK KEY
              </Text>
            </View>
          )}
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
            <Button
              title={db.settings.qrKeySecret ? 'Scan Key' : 'Scan to Bind'}
              compact
              onPress={handleStartQrScan}
              style={{ flex: 1 }}
            />
            <Button
              title={db.settings.qrKeySecret ? 'Regenerate' : 'Generate Key'}
              variant="secondary"
              compact
              icon={<RefreshCw size={14} color={theme.text} />}
              onPress={handleGenerateQr}
              style={{ flex: 1 }}
            />
          </View>
          {scanningQr && CameraComp && (
            <View style={styles.camWrap}>
              <CameraComp
                style={StyleSheet.absoluteFill}
                barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
                onBarcodeScanned={handleQrScanned}
              />
              <RegistrationCorners color="#FFFFFF" size={18} inset={18} />
              <Button
                title="Cancel Scan"
                compact
                variant="danger"
                onPress={() => setScanningQr(false)}
                style={{ position: 'absolute', bottom: 12, alignSelf: 'center' }}
              />
            </View>
          )}
        </Card>
        </CollapsibleSection>

        {/* Step Unlock */}
        <CollapsibleSection title="Step Unlock (Live Step Counter)">
        <Card>
          <View style={styles.row}>
            <View style={[styles.iconBox, { backgroundColor: theme.emeraldSoft }]}>
              <Footprints size={22} color={theme.emerald} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.cardTitle, { color: theme.text }]}>
                {stepsCount} / {db.settings.stepTarget} steps
              </Text>
              <Text style={[styles.cardSub, { color: theme.textSecondary }]}>
                Walk {db.settings.stepTarget} steps to earn +{db.settings.stepRewardMin} min
              </Text>
            </View>
            <Badge label={pedometerActive ? 'COUNTING' : 'READY'} tone={pedometerActive ? 'emerald' : 'muted'} />
          </View>
          <SegmentedMeter value={stepProgress} segments={20} height={6} style={{ marginTop: 12 }} />
          {pedometerAvailable === false && (
            <Text style={{ color: theme.amber, fontSize: 11, marginTop: 8 }}>
              Step counter sensor is unavailable on this device/browser.
            </Text>
          )}
          <Button
            title={pedometerActive ? 'Stop Counting' : 'Start Walking Counter'}
            variant={pedometerActive ? 'secondary' : 'emerald'}
            compact
            fullWidth
            onPress={() => {
              setStepsCount(0);
              setPedometerActive(!pedometerActive);
            }}
            style={{ marginTop: 12 }}
          />
        </Card>
        </CollapsibleSection>

        {/* Seamless Ruled 1×2 Hardware Triggers */}
        <CollapsibleSection title="Hardware Triggers">
        <BentoHousing>
          <View style={{ flexDirection: 'row', gap: 1 }}>
            <BentoCell
              onPress={() => {
                const nfc = PeakNative.getNfcStatus();
                if (!nfc.supported) {
                  Alert.alert('NFC Unavailable', 'This device does not support NFC hardware.');
                  return;
                }
                if (!nfc.enabled) {
                  Alert.alert('NFC Disabled', 'Turn on NFC in Android Settings, tap your tag, then tap here.');
                  return;
                }
                const tag = PeakNative.readLastNfcTag();
                if (!tag) {
                  Alert.alert('Tap NFC Tag', 'Hold your NFC tag against the back of your phone to scan its UID.');
                  return;
                }
                const matchesRegisteredStation = db.nfcStations.some((s) => s.tagId === tag);
                if (!db.settings.nfcKeyId && !matchesRegisteredStation) {
                  updateSettings({ nfcKeyId: tag });
                  hapticTap('success');
                  Alert.alert('NFC Key Bound', `Bound hardware tag ${tag}. Tap it again anytime for instant unlock.`);
                  return;
                }
                if (db.settings.nfcKeyId === tag || matchesRegisteredStation) {
                  const now = Date.now();
                  const lastNfcTx = db.walletTransactions.find((tx) =>
                    tx.reason.startsWith('NFC hardware unlock')
                  );
                  if (lastNfcTx && now - lastNfcTx.timestamp < 5 * 60 * 1000) {
                    const waitMin = Math.ceil((5 * 60 * 1000 - (now - lastNfcTx.timestamp)) / 60_000);
                    Alert.alert('Cooldown Active', `NFC hardware reward is on cooldown. Try again in ${waitMin}m.`);
                    return;
                  }
                  addWalletSeconds(5 * 60, `NFC hardware unlock (${tag})`);
                  hapticTap('success');
                  Alert.alert('NFC Unlocked!', 'Hardware tag verified — +5 min added to Focus Wallet.');
                } else {
                  hapticTap('error');
                  Alert.alert('Wrong NFC Tag', `Scanned ${tag}, expected your bound hardware key.`);
                }
              }}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                <IndexLabel index="03" label="NFC" />
                <Nfc size={15} color={theme.text} />
              </View>
              <Text style={[styles.cardTitle, { color: theme.text, marginTop: 10 }]}>NFC Tag</Text>
              <Text style={[styles.cardSub, { color: theme.textMuted }]}>
                {(() => {
                  if (!nfcStatus.supported) return 'Not available';
                  if (!nfcStatus.enabled) return 'Enable in Settings';
                  return db.settings.nfcKeyId ? 'Tap to verify key' : 'Tap to bind tag';
                })()}
              </Text>
            </BentoCell>
            <BentoCell inverted={db.settings.chargerLockEnabled}>
              <DotGridBackdrop inverted={db.settings.chargerLockEnabled} spacing={12} opacity={0.5} />
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                <IndexLabel
                  index="04"
                  label={db.settings.chargerLockEnabled ? 'ON' : 'OFF'}
                  inverted={db.settings.chargerLockEnabled}
                />
                <BatteryCharging size={15} color={db.settings.chargerLockEnabled ? theme.primaryText : theme.textMuted} />
              </View>
              <Text style={[styles.cardTitle, { color: db.settings.chargerLockEnabled ? theme.primaryText : theme.text, marginTop: 10 }]}>
                {env.isCharging ? 'Charging' : 'Unplugged'}
              </Text>
              <Text
                style={[
                  styles.cardSub,
                  { color: db.settings.chargerLockEnabled ? theme.primaryText : theme.textMuted, opacity: db.settings.chargerLockEnabled ? 0.68 : 1 },
                ]}
              >
                {db.settings.chargerLockStart} – {db.settings.chargerLockEnd}
              </Text>
            </BentoCell>
          </View>
        </BentoHousing>
        </CollapsibleSection>

        <View style={{ height: 40 }} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { paddingHorizontal: Spacing.md, paddingTop: Spacing.sm },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8, paddingHorizontal: 2 },
  title: { fontSize: 20, fontWeight: '900', letterSpacing: 2.2 },
  sub: { fontSize: 12, marginTop: 2 },
  closeBtn: { width: 40, height: 40, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  iconBox: { width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  cardTitle: { fontSize: 15, fontWeight: '700' },
  cardSub: { fontSize: 12, marginTop: 2, lineHeight: 17 },
  camWrap: { height: 220, borderRadius: Radius.lg, overflow: 'hidden', marginTop: 12, backgroundColor: '#000' },
  track: { height: 8, borderRadius: 4, marginTop: 12, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 4 },
});
