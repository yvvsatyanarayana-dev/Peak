import React, { useCallback, useEffect, useState } from 'react';
import { Animated, Easing, Modal, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { X } from 'lucide-react-native';
import { usePeakTheme } from '@/context/PeakContext';
import { Button } from '@/components/ui/Button';

interface BoxBreathingModalProps {
  visible: boolean;
  onClose: () => void;
}

const PHASES: { label: string; cue: string; targetScale: number }[] = [
  { label: 'INHALE', cue: 'Breathe in slowly through your nose', targetScale: 1.0 },
  { label: 'HOLD', cue: 'Keep lungs gently full', targetScale: 1.0 },
  { label: 'EXHALE', cue: 'Release slowly and evenly', targetScale: 0.56 },
  { label: 'HOLD', cue: 'Stay still before the next breath', targetScale: 0.56 },
];

/**
 * 4-4-4-4 animated monochrome Box Breathing pacer synced with subtle haptic pulses.
 * Resets dopamine urges in 16 seconds per cycle — 100% offline.
 */
export const BoxBreathingModal: React.FC<BoxBreathingModalProps> = React.memo(function BoxBreathingModal({ visible, onClose }) {
  const { theme, hapticTap } = usePeakTheme();
  const [phaseIdx, setPhaseIdx] = useState(0);
  const [secLeft, setSecLeft] = useState(4);
  const [cyclesDone, setCyclesDone] = useState(0);
  const [scale] = useState(() => new Animated.Value(0.56));

  const handleClose = useCallback(() => {
    setPhaseIdx(0);
    setSecLeft(4);
    setCyclesDone(0);
    scale.setValue(0.56);
    onClose();
  }, [onClose, scale]);

  useEffect(() => {
    if (!visible) return;

    const animatePhase = (idx: number) => {
      Animated.timing(scale, {
        toValue: PHASES[idx].targetScale,
        duration: 3800,
        easing: Easing.inOut(Easing.ease),
        useNativeDriver: Platform.OS !== 'web',
      }).start();
    };

    animatePhase(0);
    hapticTap('light');

    let curPhase = 0;
    let curSec = 4;
    const id = setInterval(() => {
      curSec -= 1;
      if (curSec <= 0) {
        curPhase = (curPhase + 1) % PHASES.length;
        curSec = 4;
        setPhaseIdx(curPhase);
        animatePhase(curPhase);
        hapticTap(curPhase === 0 ? 'medium' : 'light');
        if (curPhase === 0) setCyclesDone((c) => c + 1);
      }
      setSecLeft(curSec);
    }, 1000);

    return () => clearInterval(id);
  }, [visible, scale, hapticTap]);

  if (!visible) return null;

  const phase = PHASES[phaseIdx];

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={handleClose}>
      <View style={[styles.backdrop, { backgroundColor: 'rgba(0,0,0,0.92)' }]}>
        <Pressable onPress={handleClose} style={styles.closeBtn} hitSlop={10}>
          <X size={20} color="#FFFFFF" />
        </Pressable>

        <Text style={styles.eyebrow}>BOX BREATHING · 4-4-4-4</Text>
        <Text style={styles.phaseLabel}>{phase.label}</Text>
        <Text style={styles.cue}>{phase.cue}</Text>

        <View style={styles.ringStage}>
          <View style={styles.outerGuide} />
          <Animated.View
            style={[
              styles.breathCircle,
              {
                transform: [{ scale }],
              },
            ]}
          />
          <Text style={styles.secCount}>{secLeft}</Text>
        </View>

        <Text style={styles.cycleMeta}>
          {cyclesDone === 0 ? 'CYCLE 1 IN PROGRESS' : `${cyclesDone} CYCLE${cyclesDone === 1 ? '' : 'S'} COMPLETE`}
        </Text>

        <View style={{ width: 220, marginTop: 16 }}>
          <Button
            title={cyclesDone >= 1 ? 'Done — Urge Passed' : 'Close'}
            fullWidth
            variant="secondary"
            onPress={handleClose}
            style={{ backgroundColor: theme.isDark ? '#18181B' : '#FFFFFF' }}
          />
        </View>
      </View>
    </Modal>
  );
});

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  closeBtn: {
    position: 'absolute',
    top: 52,
    right: 22,
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.28)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  eyebrow: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.8,
    color: '#A1A1AA',
  },
  phaseLabel: {
    fontSize: 32,
    fontWeight: '900',
    letterSpacing: 4,
    color: '#FFFFFF',
    marginTop: 10,
  },
  cue: {
    fontSize: 12.5,
    color: '#A1A1AA',
    marginTop: 6,
    textAlign: 'center',
  },
  ringStage: {
    width: 220,
    height: 220,
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: 28,
  },
  outerGuide: {
    position: 'absolute',
    width: 204,
    height: 204,
    borderRadius: 102,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.2)',
    borderStyle: 'dashed',
  },
  breathCircle: {
    width: 190,
    height: 190,
    borderRadius: 95,
    backgroundColor: 'rgba(255,255,255,0.14)',
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  secCount: {
    position: 'absolute',
    fontSize: 44,
    fontWeight: '900',
    color: '#FFFFFF',
    fontVariant: ['tabular-nums'],
  },
  cycleMeta: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.4,
    color: '#71717A',
    fontVariant: ['tabular-nums'],
  },
});
