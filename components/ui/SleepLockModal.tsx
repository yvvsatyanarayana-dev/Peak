import React, { useEffect, useState } from 'react';
import { Modal, Pressable, StatusBar, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Moon, Sun } from 'lucide-react-native';
import { usePeakTheme } from '@/context/PeakContext';

interface SleepLockModalProps {
  visible: boolean;
  streakDays: number;
  onClose: () => void;
}

/**
 * Pure OLED black Nightstand Clock for bedtime Sleep-Lock (#4).
 * Uses zero gradients and updates once per second only while visible.
 */
export const SleepLockModal: React.FC<SleepLockModalProps> = React.memo(function SleepLockModal({
  visible,
  streakDays,
  onClose,
}) {
  const { timeFormat } = usePeakTheme();
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    if (!visible) return;
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, [visible]);

  if (!visible) return null;

  const rawH = now.getHours();
  const is24h = timeFormat === '24h';
  const ampm = is24h ? '24H' : rawH >= 12 ? 'PM' : 'AM';
  const hh = is24h ? String(rawH).padStart(2, '0') : String(rawH % 12 === 0 ? 12 : rawH % 12);
  const mm = String(now.getMinutes()).padStart(2, '0');
  const ss = String(now.getSeconds()).padStart(2, '0');
  const dateStr = now.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' }).toUpperCase();

  return (
    <Modal visible={visible} animationType="fade" presentationStyle="fullScreen" onRequestClose={onClose}>
      <StatusBar barStyle="light-content" />
      <SafeAreaView style={styles.container}>
        <View style={styles.topRow}>
          <Moon size={16} color="#71717A" />
          <Text style={styles.eyebrow}>BEDTIME CLOCK</Text>
        </View>

        <View style={styles.clockWrap}>
          <Text style={styles.clock}>
            {hh}:{mm}
          </Text>
          <Text style={styles.seconds}>{ss} · {ampm}</Text>
          <Text style={styles.date}>{dateStr}</Text>
          <View style={styles.pill}>
            <Text style={styles.pillText}>{streakDays}-DAY STREAK PROTECTED</Text>
          </View>
        </View>

        <Pressable onPress={onClose} style={styles.exitBtn}>
          <Sun size={16} color="#000000" />
          <Text style={styles.exitText}>Morning Check-In · Exit</Text>
        </Pressable>
      </SafeAreaView>
    </Modal>
  );
});

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000000',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 24,
    paddingVertical: 32,
  },
  topRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  eyebrow: { color: '#71717A', fontSize: 10, fontWeight: '800', letterSpacing: 2.0 },
  clockWrap: { alignItems: 'center' },
  clock: {
    color: '#FAFAFA',
    fontSize: 96,
    fontWeight: '900',
    letterSpacing: -3,
    fontVariant: ['tabular-nums'],
  },
  seconds: {
    color: '#52525B',
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: 4,
    fontVariant: ['tabular-nums'],
    marginTop: -6,
  },
  date: {
    color: '#8E8E98',
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 2.2,
    marginTop: 18,
  },
  pill: {
    marginTop: 18,
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#27272A',
    backgroundColor: '#0C0C0E',
  },
  pillText: { color: '#C4C4CC', fontSize: 9.5, fontWeight: '800', letterSpacing: 1.4 },
  exitBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 22,
    paddingVertical: 14,
    borderRadius: 999,
    backgroundColor: '#FFFFFF',
  },
  exitText: { color: '#000000', fontSize: 13, fontWeight: '900', letterSpacing: 0.4 },
});
