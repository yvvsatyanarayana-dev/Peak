import React, { useCallback, useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View, type AlertButton } from 'react-native';
import { useFocusLock } from '@/context/FocusLockContext';
import { DotGridBackdrop, IndexLabel, PulseDot } from '@/components/ui/HudPrimitives';
import {
  registerPeakDialogListener,
  type PeakDialogRequest,
} from '@/utils/peakAlert';

export const PeakDialogHost: React.FC = React.memo(function PeakDialogHost() {
  const { theme, hapticTap } = useFocusLock();
  const [queue, setQueue] = useState<PeakDialogRequest[]>([]);

  useEffect(() => {
    registerPeakDialogListener((req) => {
      setQueue((prev) => [...prev, req]);
    });
    return () => registerPeakDialogListener(null);
  }, []);

  const active = queue[0] ?? null;

  const dismissActive = useCallback((runOnDismiss = false) => {
    setQueue((prev) => {
      const current = prev[0];
      if (runOnDismiss && current?.onDismiss) {
        setTimeout(() => current.onDismiss?.(), 0);
      }
      return prev.slice(1);
    });
  }, []);

  const handleButtonPress = useCallback(
    (btn: AlertButton) => {
      hapticTap(btn.style === 'destructive' ? 'warning' : 'light');
      dismissActive(false);
      if (btn.onPress) {
        setTimeout(() => btn.onPress?.(), 60);
      }
    },
    [dismissActive, hapticTap]
  );

  if (!active) return null;

  const hasDestructive = active.buttons.some((b) => b.style === 'destructive');
  const isConfirm = active.buttons.length > 1;
  const tagLabel = hasDestructive ? 'WARNING' : isConfirm ? 'CONFIRM' : 'SYSTEM';
  const dotColor = hasDestructive ? theme.danger : theme.primary;
  const twoCol = active.buttons.length === 2;

  return (
    <Modal
      visible
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={() => {
        if (!active.cancelable) return;
        hapticTap('light');
        dismissActive(true);
      }}
    >
      <View style={styles.backdrop}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={() => {
            if (!active.cancelable) return;
            hapticTap('light');
            dismissActive(true);
          }}
        />
        <View
          style={[
            styles.card,
            {
              backgroundColor: theme.bgElevated,
              borderColor: hasDestructive ? theme.danger : theme.borderStrong,
            },
          ]}
        >
          <DotGridBackdrop spacing={14} opacity={0.45} />
          <View style={styles.content}>
            <View style={styles.metaRow}>
              <PulseDot size={5} active color={dotColor} />
              <IndexLabel index="00" label={tagLabel} />
            </View>

            <Text style={[styles.title, { color: theme.text }]}>{active.title}</Text>
            {!!active.message && (
              <Text style={[styles.message, { color: theme.textSecondary }]}>
                {active.message}
              </Text>
            )}

            <View style={[styles.btnContainer, twoCol ? styles.btnRow : styles.btnStack]}>
              {active.buttons.map((btn, idx) => {
                const isCancel = btn.style === 'cancel';
                const isDestructive = btn.style === 'destructive';
                const isLastDefault =
                  !isCancel &&
                  !isDestructive &&
                  idx === active.buttons.length - 1;
                const isPrimary =
                  isLastDefault ||
                  (!isCancel && !isDestructive && active.buttons.length === 1);

                const bg = isDestructive
                  ? theme.danger
                  : isPrimary
                  ? theme.primary
                  : theme.surfaceAlt;
                const fg = isDestructive
                  ? '#FFFFFF'
                  : isPrimary
                  ? theme.primaryText
                  : theme.textSecondary;
                const borderCol = isDestructive
                  ? theme.danger
                  : isPrimary
                  ? theme.primary
                  : theme.border;

                return (
                  <Pressable
                    key={`${btn.text ?? 'btn'}_${idx}`}
                    onPress={() => handleButtonPress(btn)}
                    style={({ pressed }) => [
                      styles.btn,
                      twoCol && styles.btnHalf,
                      {
                        backgroundColor: bg,
                        borderColor: borderCol,
                        opacity: pressed ? 0.82 : 1,
                        transform: [{ scale: pressed ? 0.98 : 1 }],
                      },
                    ]}
                  >
                    <Text style={[styles.btnText, { color: fg }]} numberOfLines={1}>
                      {btn.text ?? 'OK'}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        </View>
      </View>
    </Modal>
  );
});

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.68)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  card: {
    width: '100%',
    maxWidth: 360,
    borderRadius: 24,
    borderWidth: 1,
    overflow: 'hidden',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 14 },
    shadowOpacity: 0.34,
    shadowRadius: 22,
    elevation: 16,
  },
  content: {
    padding: 20,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 10,
  },
  title: {
    fontSize: 18,
    fontWeight: '900',
    letterSpacing: -0.4,
  },
  message: {
    fontSize: 13.5,
    fontWeight: '500',
    lineHeight: 19,
    marginTop: 6,
  },
  btnContainer: {
    marginTop: 18,
    gap: 8,
  },
  btnRow: {
    flexDirection: 'row',
  },
  btnStack: {
    flexDirection: 'column',
  },
  btn: {
    height: 44,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
  },
  btnHalf: {
    flex: 1,
  },
  btnText: {
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: 0.2,
  },
});
