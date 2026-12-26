import React, { useMemo } from 'react';
import { Alert, Modal, Pressable, Share, StyleSheet, Text, View } from 'react-native';
import { ShieldAlert, ShieldCheck, Share2, X } from 'lucide-react-native';
import { useFocusStats, useNowMinBucket, usePeak } from '@/context/PeakContext';
import { DotGridBackdrop, IndexLabel, PulseDot } from '@/components/ui/HudPrimitives';
import { QrMatrix } from '@/components/ui/QrMatrix';
import { buildFocusProofCertificate } from '@/utils/focusProof';
import { todayKey } from '@/utils/time';

interface FocusProofModalProps {
  visible: boolean;
  onClose: () => void;
}

export const FocusProofModal: React.FC<FocusProofModalProps> = React.memo(
  function FocusProofModal({ visible, onClose }) {
    if (!visible) return null;
    return <FocusProofModalContent visible={visible} onClose={onClose} />;
  }
);

const FocusProofModalContent: React.FC<FocusProofModalProps> = React.memo(
  function FocusProofModalContent({ visible, onClose }) {
    const nowMinBucket = useNowMinBucket();
    const nowMs = nowMinBucket * 60_000;
    const { theme, db, hapticTap } = usePeak();
    const stats = useFocusStats();

    const today = todayKey();
    const sessionsToday = useMemo(
      () =>
        db.sessions.filter(
          (s) => s.completed && todayKey(new Date(s.startTime)) === today
        ).length,
      [db.sessions, today]
    );

    const tamperFlags = useMemo(
      () =>
        db.blockEvents.filter(
          (e) =>
            todayKey(new Date(e.timestamp)) === today &&
            e.reason.toLowerCase().includes('tamper')
        ).length,
      [db.blockEvents, today]
    );

    const streakDays = db.streak.current;
    const isLockdown =
      db.settings.lockdownActive &&
      !!db.settings.lockdownUntil &&
      db.settings.lockdownUntil > nowMs;

    const cert = useMemo(
      () =>
        buildFocusProofCertificate({
          dateKey: today,
          focusMinToday: stats.todayFocusMin,
          sessionsToday,
          blockedToday: stats.todayDeflected,
          streakDays,
          level: stats.level,
          tamperFlags,
          lockdownActive: isLockdown,
        }),
      [
        today,
        stats.todayFocusMin,
        sessionsToday,
        stats.todayDeflected,
        streakDays,
        stats.level,
        tamperFlags,
        isLockdown,
      ]
    );

    if (!visible) return null;

    const handleShare = async () => {
      hapticTap('medium');
      try {
        await Share.share({
          title: `PEAK Focus Proof · ${cert.dateKey}`,
          message: cert.shareText,
        });
      } catch {
        Alert.alert('Share Unavailable', 'Could not open system share sheet.');
      }
    };

    return (
      <Modal
        visible
        transparent
        animationType="fade"
        statusBarTranslucent
        onRequestClose={onClose}
      >
        <View style={styles.backdrop}>
          <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
          <View
            style={[
              styles.card,
              {
                backgroundColor: theme.bgElevated,
                borderColor: cert.tamperFree ? theme.borderStrong : theme.danger,
              },
            ]}
          >
            <DotGridBackdrop spacing={14} opacity={0.45} />
            <View style={styles.body}>
              <View style={styles.topRow}>
                <View style={styles.topLeft}>
                  <PulseDot
                    size={6}
                    active
                    color={cert.tamperFree ? theme.emerald : theme.danger}
                  />
                  <IndexLabel index="00" label="FOCUS PROOF" />
                </View>
                <Pressable onPress={onClose} hitSlop={8}>
                  <X size={18} color={theme.textMuted} />
                </Pressable>
              </View>

              <View
                style={[
                  styles.statusPill,
                  {
                    backgroundColor: cert.tamperFree
                      ? theme.emeraldSoft
                      : theme.dangerSoft,
                    borderColor: cert.tamperFree ? theme.emerald : theme.danger,
                  },
                ]}
              >
                {cert.tamperFree ? (
                  <ShieldCheck size={14} color={theme.emerald} />
                ) : (
                  <ShieldAlert size={14} color={theme.danger} />
                )}
                <Text
                  style={[
                    styles.statusTxt,
                    { color: cert.tamperFree ? theme.emerald : theme.danger },
                  ]}
                >
                  {cert.tamperFree
                    ? `VERIFIED · ${cert.dateKey}`
                    : `${tamperFlags} TIME CHANGE ALERT`}
                </Text>
              </View>

              <View style={styles.qrFrame}>
                <View style={styles.qrBox}>
                  <QrMatrix value={cert.qrPayload} size={136} />
                </View>
              </View>

              <View style={[styles.metricsGrid, { borderColor: theme.border }]}>
                <View style={styles.metricCell}>
                  <Text style={[styles.mLbl, { color: theme.textMuted }]}>FOCUS</Text>
                  <Text style={[styles.mVal, { color: theme.text }]}>
                    {cert.focusMinToday}m
                  </Text>
                </View>
                <View style={[styles.mDiv, { backgroundColor: theme.border }]} />
                <View style={styles.metricCell}>
                  <Text style={[styles.mLbl, { color: theme.textMuted }]}>SESSIONS</Text>
                  <Text style={[styles.mVal, { color: theme.text }]}>
                    {cert.sessionsToday}
                  </Text>
                </View>
                <View style={[styles.mDiv, { backgroundColor: theme.border }]} />
                <View style={styles.metricCell}>
                  <Text style={[styles.mLbl, { color: theme.textMuted }]}>BLOCKED</Text>
                  <Text style={[styles.mVal, { color: theme.text }]}>
                    {cert.blockedToday}
                  </Text>
                </View>
                <View style={[styles.mDiv, { backgroundColor: theme.border }]} />
                <View style={styles.metricCell}>
                  <Text style={[styles.mLbl, { color: theme.textMuted }]}>STREAK</Text>
                  <Text style={[styles.mVal, { color: theme.text }]}>
                    {cert.streakDays}D
                  </Text>
                </View>
              </View>

              <View
                style={[
                  styles.hashBox,
                  { backgroundColor: theme.surfaceAlt, borderColor: theme.border },
                ]}
              >
                <Text style={[styles.hashLbl, { color: theme.textMuted }]}>
                  CRYPTOGRAPHIC DIGEST
                </Text>
                <Text style={[styles.hashVal, { color: theme.text }]} selectable>
                  {cert.digest}
                </Text>
              </View>

              <Pressable
                onPress={handleShare}
                style={[styles.shareBtn, { backgroundColor: theme.primary }]}
              >
                <Share2 size={15} color={theme.primaryText} />
                <Text style={[styles.shareTxt, { color: theme.primaryText }]}>
                  Share Proof Certificate
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    );
  }
);

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.72)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
  },
  card: {
    width: '100%',
    maxWidth: 368,
    borderRadius: 24,
    borderWidth: 1,
    overflow: 'hidden',
  },
  body: {
    padding: 18,
    gap: 12,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  topLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 7,
    paddingHorizontal: 12,
    borderRadius: 12,
    borderWidth: 1,
  },
  statusTxt: {
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 0.7,
  },
  qrFrame: {
    alignItems: 'center',
    paddingVertical: 4,
  },
  qrBox: {
    backgroundColor: '#FFFFFF',
    padding: 10,
    borderRadius: 16,
  },
  metricsGrid: {
    flexDirection: 'row',
    borderWidth: 1,
    borderRadius: 14,
    overflow: 'hidden',
  },
  metricCell: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 9,
  },
  mDiv: {
    width: 1,
  },
  mLbl: {
    fontSize: 8,
    fontWeight: '800',
    letterSpacing: 0.9,
  },
  mVal: {
    fontSize: 14,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
    marginTop: 2,
  },
  hashBox: {
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 9,
    alignItems: 'center',
  },
  hashLbl: {
    fontSize: 8.5,
    fontWeight: '800',
    letterSpacing: 1.1,
  },
  hashVal: {
    fontSize: 12,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
    letterSpacing: 0.7,
    marginTop: 2,
  },
  shareBtn: {
    height: 44,
    borderRadius: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  shareTxt: {
    fontSize: 13,
    fontWeight: '800',
  },
});
