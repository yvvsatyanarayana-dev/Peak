import React, { useEffect, useMemo, useState } from 'react';
import { Modal, Platform, Pressable, StatusBar, StyleSheet, Text, View } from 'react-native';
import { Headphones, Pause, Play, X } from 'lucide-react-native';
import { usePeak } from '@/context/PeakContext';
import { formatClock, isTimeWithinWindow } from '@/utils/time';

interface ZenStandbyModalProps {
  visible: boolean;
  onClose: () => void;
}

export const ZenStandbyModal: React.FC<ZenStandbyModalProps> = React.memo(
  function ZenStandbyModal({ visible, onClose }) {
    const {
      db,
      timer,
      isTimerLocked,
      nowMs,
      soundPreset,
      setSoundPreset,
      pauseFocusSession,
      resumeFocusSession,
      hapticTap,
    } = usePeak();

    const [shiftOffset, setShiftOffset] = useState({ x: 0, y: 0 });
    const nowMinBucket = Math.floor(nowMs / 60_000);

    // Subtle OLED pixel-shift every 60s to prevent burn-in
    useEffect(() => {
      if (!visible) return;
      const idx = nowMinBucket % 4;
      const offsets = [
        { x: 0, y: 0 },
        { x: 3, y: 2 },
        { x: -2, y: 3 },
        { x: -3, y: -2 },
      ];
      setShiftOffset(offsets[idx]);
    }, [visible, nowMinBucket]);

    // Keep screen awake & hide status bar while Zen Standby desk clock is open
    useEffect(() => {
      if (!visible || Platform.OS === 'web') return;
      StatusBar.setHidden(true, 'fade');
      let active = true;
      import('expo-keep-awake')
        .then((m) => {
          if (active) m.activateKeepAwakeAsync('zen_standby').catch(() => {});
        })
        .catch(() => {});
      return () => {
        active = false;
        StatusBar.setHidden(false, 'fade');
        import('expo-keep-awake')
          .then((m) => m.deactivateKeepAwake('zen_standby'))
          .catch(() => {});
      };
    }, [visible]);

    const clockInfo = useMemo(() => {
      if (!visible) return { timeStr: '', dateStr: '', activeBlock: undefined };
      const dt = new Date(nowMinBucket * 60_000);
      const timeStr = dt.toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
        hour12: true,
      });
      const dateStr = dt.toLocaleDateString([], {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
      });
      const dow = dt.getDay();
      const activeBlock = db.timetableBlocks.find(
        (b) => b.day === dow && isTimeWithinWindow(b.startTime, b.endTime, dt)
      );
      return { timeStr, dateStr, activeBlock };
    }, [visible, nowMinBucket, db.timetableBlocks]);

    if (!visible) return null;

    return (
      <Modal
        visible={visible}
        animationType="fade"
        statusBarTranslucent
        onRequestClose={onClose}
      >
        <StatusBar hidden={visible} />
        <View style={styles.root}>
          <View
            style={[
              styles.content,
              { transform: [{ translateX: shiftOffset.x }, { translateY: shiftOffset.y }] },
            ]}
          >
            <Text style={styles.dateTxt}>{clockInfo.dateStr.toUpperCase()}</Text>
            <Text style={styles.giantClock} numberOfLines={1} adjustsFontSizeToFit>
              {timer.isRunning ? formatClock(timer.remainingSec) : clockInfo.timeStr}
            </Text>

            {timer.isRunning ? (
              <Text style={styles.subTxt}>
                {timer.phase.toUpperCase()} · {timer.label}
              </Text>
            ) : clockInfo.activeBlock ? (
              <Text style={styles.subTxt}>
                NOW · {clockInfo.activeBlock.title} ({clockInfo.activeBlock.startTime}–{clockInfo.activeBlock.endTime})
              </Text>
            ) : (
              <Text style={styles.subTxt}>ZEN STANDBY · {db.streak.current}D STREAK</Text>
            )}
          </View>

          <View style={styles.controls}>
            {timer.isRunning && !isTimerLocked && (
              <Pressable
                onPress={() => {
                  hapticTap('light');
                  if (timer.isPaused) resumeFocusSession();
                  else pauseFocusSession();
                }}
                style={styles.pillBtn}
              >
                {timer.isPaused ? (
                  <Play size={14} color="#FAFAFA" />
                ) : (
                  <Pause size={14} color="#FAFAFA" />
                )}
                <Text style={styles.pillTxt}>{timer.isPaused ? 'RESUME' : 'PAUSE'}</Text>
              </Pressable>
            )}
            <Pressable
              onPress={() => {
                hapticTap('light');
                setSoundPreset(soundPreset === 'off' ? 'lofi' : 'off');
              }}
              style={[
                styles.pillBtn,
                soundPreset !== 'off' && { borderColor: '#FAFAFA', backgroundColor: '#18181D' },
              ]}
            >
              <Headphones size={14} color="#FAFAFA" />
              <Text style={styles.pillTxt}>
                {soundPreset === 'off' ? 'LO-FI OFF' : soundPreset.toUpperCase()}
              </Text>
            </Pressable>
            <Pressable
              onPress={() => {
                hapticTap('light');
                onClose();
              }}
              style={styles.pillBtn}
            >
              <X size={14} color="#A1A1AA" />
              <Text style={[styles.pillTxt, { color: '#A1A1AA' }]}>EXIT</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    );
  }
);

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#000000',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  content: {
    alignItems: 'center',
    width: '100%',
  },
  dateTxt: {
    color: '#71717A',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 2.2,
    marginBottom: 8,
  },
  giantClock: {
    color: '#FAFAFA',
    fontSize: 78,
    fontWeight: '900',
    letterSpacing: -3,
    fontVariant: ['tabular-nums'],
  },
  subTxt: {
    color: '#A1A1AA',
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.8,
    marginTop: 10,
    textAlign: 'center',
  },
  controls: {
    position: 'absolute',
    bottom: 36,
    flexDirection: 'row',
    gap: 10,
  },
  pillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#27272A',
    backgroundColor: '#0B0B0D',
  },
  pillTxt: {
    color: '#FAFAFA',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.9,
  },
});
