import React, { useCallback, useMemo, useState } from 'react';
import { Alert, Modal, Platform, Pressable, Share, Text, TextInput, View } from 'react-native';
import { Camera, X } from 'lucide-react-native';
import { useFocusLock, useFocusStats } from '@/context/FocusLockContext';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { DotGridBackdrop, IndexLabel } from '@/components/ui/HudPrimitives';
import { QrMatrix } from '@/components/ui/QrMatrix';
import { computeCleanPhoneGrade } from '@/services/pdfReportService';

interface DuelBreakdown {
  fMin: number;
  fStreak: number;
  fScore: number;
  fGrade: string;
  winner: 'you' | 'friend' | 'tie';
  diffMin: number;
}

/**
 * Reusable ruled monochrome Bento QR Duel Ticket.
 * Displays a real scannable ISO/IEC 18004 QR code encoding your live weekly stats,
 * plus a built-in QR scanner (via expo-camera) and code paste fallback.
 */
export const FocusDuelTicket: React.FC = React.memo(function FocusDuelTicket() {
  const { theme, db } = useFocusLock();
  const stats = useFocusStats();
  const [friendCode, setFriendCode] = useState('');
  const [duel, setDuel] = useState<DuelBreakdown | null>(null);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [scanLocked, setScanLocked] = useState(false);
  const [CameraComp, setCameraComp] = useState<React.ComponentType<{
    style?: object;
    facing?: 'back' | 'front';
    barcodeScannerSettings?: { barcodeTypes: string[] };
    onBarcodeScanned?: (event: { data: string }) => void;
  }> | null>(null);

  const cleanGrade = useMemo(
    () =>
      computeCleanPhoneGrade({
        todayFocusMin: stats.todayFocusMin,
        dailyGoalMin: db.settings.dailyGoalMinutes,
        todayDeflected: stats.todayDeflected,
        todayUnlocked: stats.todayUnlocked,
        todayScrollEvents: db.settings.totalScrollEvents || 0,
      }),
    [
      stats.todayFocusMin,
      db.settings.dailyGoalMinutes,
      stats.todayDeflected,
      stats.todayUnlocked,
      db.settings.totalScrollEvents,
    ]
  );

  const weeklyFocusMin = useMemo(
    () => stats.weeklyDays.reduce((acc, d) => acc + d.focusMin, 0),
    [stats.weeklyDays]
  );

  const myDuelCode = useMemo(
    () => `PEAK|${weeklyFocusMin}|${db.streak.current}|${cleanGrade.score}|${cleanGrade.grade}`,
    [weeklyFocusMin, db.streak, cleanGrade.score, cleanGrade.grade]
  );

  const evaluateCode = useCallback(
    (raw: string) => {
      const parts = raw.trim().split('|');
      if (parts.length !== 5 || parts[0] !== 'PEAK') {
        Alert.alert('Invalid Code', 'Scan or paste a valid PEAK|... duel code from a friend.');
        return false;
      }
      const fMin = parseInt(parts[1], 10) || 0;
      const fStreak = parseInt(parts[2], 10) || 0;
      const fScore = parseInt(parts[3], 10) || 0;
      const fGrade = parts[4] || 'F';
      const diffMin = weeklyFocusMin - fMin;
      const winner: DuelBreakdown['winner'] =
        diffMin > 0 ? 'you' : diffMin < 0 ? 'friend' : 'tie';
      setFriendCode(raw.trim());
      setDuel({ fMin, fStreak, fScore, fGrade, winner, diffMin });
      return true;
    },
    [weeklyFocusMin]
  );

  const openScanner = useCallback(async () => {
    if (Platform.OS === 'web') {
      Alert.alert(
        'Camera Unavailable on Web',
        'Ask your friend to tap Share Code and paste their PEAK|... code below.'
      );
      return;
    }
    try {
      const Cam = await import('expo-camera');
      const perm = await Cam.Camera.requestCameraPermissionsAsync();
      if (!perm.granted) {
        Alert.alert('Camera Needed', 'Allow camera access to scan a friend’s Focus Duel QR code.');
        return;
      }
      setCameraComp(() => Cam.CameraView as never);
      setScanLocked(false);
      setScannerOpen(true);
    } catch {
      Alert.alert('Scanner Unavailable', 'Paste your friend’s PEAK|... code below instead.');
    }
  }, []);

  const handleBarcodeScanned = useCallback(
    ({ data }: { data: string }) => {
      if (scanLocked) return;
      setScanLocked(true);
      const ok = evaluateCode(data);
      setScannerOpen(false);
      if (!ok) {
        setTimeout(() => setScanLocked(false), 600);
      }
    },
    [scanLocked, evaluateCode]
  );

  return (
    <Card flush style={{ overflow: 'hidden' }}>
      <DotGridBackdrop spacing={14} opacity={0.4} />
      <View style={{ flexDirection: 'row', alignItems: 'stretch' }}>
        <View style={{ flex: 1, padding: 14, justifyContent: 'space-between', gap: 10 }}>
          <IndexLabel index="DUEL" label="YOUR TICKET" />
          <View style={{ gap: 6 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <Text style={{ fontSize: 10, fontWeight: '700', letterSpacing: 0.8, color: theme.textMuted }}>
                WEEKLY
              </Text>
              <Text style={{ fontSize: 12, fontWeight: '900', color: theme.text, fontVariant: ['tabular-nums'] }}>
                {weeklyFocusMin}m
              </Text>
            </View>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <Text style={{ fontSize: 10, fontWeight: '700', letterSpacing: 0.8, color: theme.textMuted }}>
                STREAK
              </Text>
              <Text style={{ fontSize: 12, fontWeight: '900', color: theme.text, fontVariant: ['tabular-nums'] }}>
                {db.streak.current}d
              </Text>
            </View>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <Text style={{ fontSize: 10, fontWeight: '700', letterSpacing: 0.8, color: theme.textMuted }}>
                GRADE
              </Text>
              <Text style={{ fontSize: 12, fontWeight: '900', color: theme.text, fontVariant: ['tabular-nums'] }}>
                {cleanGrade.grade} · {cleanGrade.score}
              </Text>
            </View>
          </View>
          <View style={{ flexDirection: 'row', gap: 6 }}>
            <View style={{ flex: 1 }}>
              <Button
                title="Share"
                compact
                variant="secondary"
                onPress={() => {
                  Share.share({ message: myDuelCode }).catch(() => {});
                }}
              />
            </View>
            <Pressable
              accessibilityLabel="Scan friend QR code"
              onPress={openScanner}
              style={{
                width: 38,
                height: 36,
                borderRadius: 10,
                borderWidth: 1,
                borderColor: theme.border,
                backgroundColor: theme.surfaceAlt,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Camera size={15} color={theme.text} strokeWidth={2.2} />
            </Pressable>
          </View>
        </View>
        <View
          style={{
            width: 146,
            borderLeftWidth: 1,
            borderLeftColor: theme.border,
            backgroundColor: theme.surfaceAlt,
            alignItems: 'center',
            justifyContent: 'center',
            padding: 12,
            gap: 6,
          }}
        >
          <QrMatrix value={myDuelCode} size={114} />
          <Text
            style={{
              fontSize: 8.5,
              fontWeight: '800',
              letterSpacing: 0.6,
              color: theme.textMuted,
              fontVariant: ['tabular-nums'],
            }}
            numberOfLines={1}
          >
            {myDuelCode}
          </Text>
        </View>
      </View>

      <View
        style={{
          borderTopWidth: 1,
          borderTopColor: theme.border,
          padding: 12,
          gap: 8,
        }}
      >
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <TextInput
            value={friendCode}
            onChangeText={setFriendCode}
            placeholder="Scan QR or paste PEAK|... code"
            placeholderTextColor={theme.textMuted}
            style={{
              flex: 1,
              height: 40,
              borderRadius: 10,
              borderWidth: 1,
              borderColor: theme.border,
              backgroundColor: theme.surfaceAlt,
              color: theme.text,
              paddingHorizontal: 10,
              fontSize: 12,
            }}
          />
          <Button title="Duel" compact onPress={() => evaluateCode(friendCode)} />
        </View>

        {duel && (
          <View
            style={{
              borderRadius: 10,
              borderWidth: 1,
              borderColor: theme.border,
              backgroundColor: theme.surfaceAlt,
              overflow: 'hidden',
            }}
          >
            <View
              style={{
                paddingVertical: 7,
                paddingHorizontal: 10,
                backgroundColor: theme.primary,
                flexDirection: 'row',
                justifyContent: 'space-between',
                alignItems: 'center',
              }}
            >
              <Text style={{ color: theme.primaryText, fontSize: 11, fontWeight: '900', letterSpacing: 0.6 }}>
                {duel.winner === 'you'
                  ? `YOU LEAD BY ${Math.abs(duel.diffMin)}M`
                  : duel.winner === 'friend'
                    ? `FRIEND LEADS BY ${Math.abs(duel.diffMin)}M`
                    : 'DEAD TIE'}
              </Text>
              <Pressable onPress={() => setDuel(null)} hitSlop={8}>
                <X size={13} color={theme.primaryText} strokeWidth={2.5} />
              </Pressable>
            </View>
            <View style={{ flexDirection: 'row', paddingVertical: 8, paddingHorizontal: 10 }}>
              {[
                { label: 'WEEKLY', you: `${weeklyFocusMin}m`, friend: `${duel.fMin}m` },
                { label: 'STREAK', you: `${db.streak.current}d`, friend: `${duel.fStreak}d` },
                { label: 'GRADE', you: `${cleanGrade.grade}·${cleanGrade.score}`, friend: `${duel.fGrade}·${duel.fScore}` },
              ].map((col, idx) => (
                <View
                  key={col.label}
                  style={{
                    flex: 1,
                    alignItems: 'center',
                    borderLeftWidth: idx === 0 ? 0 : 1,
                    borderLeftColor: theme.border,
                    gap: 2,
                  }}
                >
                  <Text style={{ fontSize: 9, fontWeight: '800', letterSpacing: 0.6, color: theme.textMuted }}>
                    {col.label}
                  </Text>
                  <Text style={{ fontSize: 12, fontWeight: '900', color: theme.text, fontVariant: ['tabular-nums'] }}>
                    {col.you}
                  </Text>
                  <Text style={{ fontSize: 10, fontWeight: '700', color: theme.textMuted, fontVariant: ['tabular-nums'] }}>
                    vs {col.friend}
                  </Text>
                </View>
              ))}
            </View>
          </View>
        )}

        <Text style={{ fontSize: 10, color: theme.textMuted, textAlign: 'center' }}>
          100% offline — tap the camera icon on a friend’s phone to scan, or tap Share.
        </Text>
      </View>

      <Modal visible={scannerOpen} animationType="slide" onRequestClose={() => setScannerOpen(false)}>
        <View style={{ flex: 1, backgroundColor: '#000000', justifyContent: 'center' }}>
          {CameraComp && (
            <CameraComp
              style={{ flex: 1 }}
              facing="back"
              barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
              onBarcodeScanned={handleBarcodeScanned}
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
              SCAN FRIEND QR
            </Text>
            <Pressable
              onPress={() => setScannerOpen(false)}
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
          <View
            style={{
              position: 'absolute',
              bottom: 56,
              left: 24,
              right: 24,
              padding: 14,
              borderRadius: 12,
              backgroundColor: 'rgba(0,0,0,0.72)',
              borderWidth: 1,
              borderColor: 'rgba(255,255,255,0.2)',
            }}
          >
            <Text style={{ color: '#FFFFFF', fontSize: 12, fontWeight: '600', textAlign: 'center' }}>
              Point the camera at your friend’s Peak Duel QR code on their Home screen.
            </Text>
          </View>
        </View>
      </Modal>
    </Card>
  );
});
