import React, { useCallback, useEffect, useState } from 'react';
import { AppState, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { RefreshCw, ShieldAlert, ShieldCheck, Wrench, X } from 'lucide-react-native';
import { useFocusLock } from '@/context/FocusLockContext';
import { DotGridBackdrop, IndexLabel, PulseDot, SegmentedMeter } from '@/components/ui/HudPrimitives';
import { FocusLockNative, type NativePermissionStatus } from '@/modules/focuslock-blocker/src';

interface ImmortalShieldModalProps {
  visible: boolean;
  onClose: () => void;
}

const SUBSYSTEMS: {
  key: keyof NativePermissionStatus;
  permType:
    | 'accessibility'
    | 'usageStats'
    | 'overlay'
    | 'notificationListener'
    | 'battery'
    | 'dnd'
    | 'deviceAdmin';
  label: string;
  critical: boolean;
}[] = [
  { key: 'accessibility', permType: 'accessibility', label: 'Accessibility Blocker', critical: true },
  { key: 'overlay', permType: 'overlay', label: 'Draw Over Apps Shield', critical: true },
  { key: 'usageStats', permType: 'usageStats', label: 'App Usage Telemetry', critical: true },
  { key: 'batteryUnrestricted', permType: 'battery', label: 'Unrestricted Battery', critical: true },
  { key: 'notificationListener', permType: 'notificationListener', label: 'Notification Vault', critical: false },
  { key: 'dndAccess', permType: 'dnd', label: 'Do Not Disturb Control', critical: false },
  { key: 'deviceAdmin', permType: 'deviceAdmin', label: 'Uninstall Guard', critical: false },
];

export const ImmortalShieldModal: React.FC<ImmortalShieldModalProps> = React.memo(
  function ImmortalShieldModal({ visible, onClose }) {
    const { theme, hapticTap } = useFocusLock();
    const [status, setStatus] = useState<NativePermissionStatus>(() =>
      FocusLockNative.getPermissionStatus()
    );

    const refresh = useCallback(() => {
      hapticTap('light');
      setStatus(FocusLockNative.getPermissionStatus());
    }, [hapticTap]);

    useEffect(() => {
      if (!visible) return;
      queueMicrotask(() => {
        setStatus(FocusLockNative.getPermissionStatus());
      });
      const sub = AppState.addEventListener('change', (state) => {
        if (state === 'active') {
          setStatus(FocusLockNative.getPermissionStatus());
        }
      });
      return () => sub.remove();
    }, [visible]);

    if (!visible) return null;

    const available = FocusLockNative.isAvailable();
    const armedCount = SUBSYSTEMS.filter((s) => !!status[s.key]).length;
    const integrityPct = Math.round((armedCount / SUBSYSTEMS.length) * 100);
    const healthy = integrityPct >= 70;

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
                borderColor: healthy ? theme.borderStrong : theme.danger,
              },
            ]}
          >
            <DotGridBackdrop spacing={14} opacity={0.4} />
            <View style={styles.body}>
              <View style={styles.topRow}>
                <View style={styles.topLeft}>
                  <PulseDot
                    size={6}
                    active
                    color={healthy ? theme.emerald : theme.danger}
                  />
                  <IndexLabel index="SYS" label="IMMORTAL SHIELD" />
                </View>
                <View style={styles.topActions}>
                  <Pressable
                    onPress={refresh}
                    hitSlop={8}
                    style={[styles.iconBtn, { backgroundColor: theme.surfaceAlt, borderColor: theme.border }]}
                  >
                    <RefreshCw size={13} color={theme.text} />
                  </Pressable>
                  <Pressable onPress={onClose} hitSlop={8}>
                    <X size={18} color={theme.textMuted} />
                  </Pressable>
                </View>
              </View>

              <View style={styles.scoreRow}>
                <View>
                  <Text style={[styles.scoreNum, { color: healthy ? theme.text : theme.danger }]}>
                    {integrityPct}%
                  </Text>
                  <Text style={[styles.scoreSub, { color: theme.textMuted }]}>
                    {available
                      ? `${armedCount}/${SUBSYSTEMS.length} SUBSYSTEMS ARMED`
                      : 'NATIVE ANDROID BUILD REQUIRED'}
                  </Text>
                </View>
                {healthy ? (
                  <ShieldCheck size={28} color={theme.emerald} />
                ) : (
                  <ShieldAlert size={28} color={theme.danger} />
                )}
              </View>

              <SegmentedMeter value={integrityPct / 100} segments={14} height={5} />

              <ScrollView style={{ maxHeight: 270 }} showsVerticalScrollIndicator={false}>
                <View style={{ gap: 7 }}>
                  {SUBSYSTEMS.map((sub) => {
                    const ok = !!status[sub.key];
                    return (
                      <View
                        key={sub.key}
                        style={[
                          styles.subRow,
                          {
                            backgroundColor: theme.surfaceAlt,
                            borderColor: ok ? theme.border : sub.critical ? theme.danger : theme.border,
                          },
                        ]}
                      >
                        <View style={{ flex: 1 }}>
                          <Text style={[styles.subTitle, { color: theme.text }]}>
                            {sub.label}
                          </Text>
                          <Text
                            style={[
                              styles.subState,
                              { color: ok ? theme.emerald : sub.critical ? theme.danger : theme.textMuted },
                            ]}
                          >
                            {ok ? 'ARMED · RUNNING' : sub.critical ? 'SLEEPING · CRITICAL' : 'INACTIVE · OPTIONAL'}
                          </Text>
                        </View>
                        {!ok && (
                          <Pressable
                            onPress={() => {
                              hapticTap('medium');
                              FocusLockNative.openPermissionSettings(sub.permType);
                            }}
                            style={[styles.repairBtn, { backgroundColor: theme.primary }]}
                          >
                            <Wrench size={11} color={theme.primaryText} />
                            <Text style={[styles.repairTxt, { color: theme.primaryText }]}>Repair</Text>
                          </Pressable>
                        )}
                      </View>
                    );
                  })}
                </View>
              </ScrollView>

              <Text style={[styles.oemNote, { color: theme.textMuted }]}>
                OneUI / HyperOS / ColorOS tip: Lock Peak in Recents and set Battery to Unrestricted so Android never sleeps the blocker.
              </Text>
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
    paddingHorizontal: 18,
  },
  card: {
    width: '100%',
    maxWidth: 380,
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
  topActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  iconBtn: {
    width: 28,
    height: 28,
    borderRadius: 9,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scoreRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  scoreNum: {
    fontSize: 32,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
    letterSpacing: -1.2,
  },
  scoreSub: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  subRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 11,
    paddingVertical: 9,
    gap: 8,
  },
  subTitle: {
    fontSize: 12.5,
    fontWeight: '800',
  },
  subState: {
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 0.6,
    marginTop: 1,
  },
  repairBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 9,
  },
  repairTxt: {
    fontSize: 11,
    fontWeight: '800',
  },
  oemNote: {
    fontSize: 10.5,
    lineHeight: 15,
    fontWeight: '600',
  },
});
