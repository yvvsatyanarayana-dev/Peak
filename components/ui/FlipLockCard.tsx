import React, { useEffect, useRef, useState } from 'react';
import { Alert, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { Smartphone } from 'lucide-react-native';
import { usePeak } from '@/context/PeakContext';
import { Card } from '@/components/ui/Card';
import { IndexLabel } from '@/components/ui/HudPrimitives';
import { Radius } from '@/constants/theme';
import { sendInstantNotification } from '@/services/notificationService';

/**
 * "Phone Down" Flip-Lock Alarm (#1):
 * Uses real accelerometer to detect face-down lock & warns when lifted mid-session.
 */
export const FlipLockCard: React.FC = React.memo(function FlipLockCard() {
  const { theme, timer, logBlockEvent, hapticTap } = usePeak();
  const [armed, setArmed] = useState(false);
  const [faceDown, setFaceDown] = useState(false);
  const [lifts, setLifts] = useState(0);
  const wasFaceDownRef = useRef(false);
  const lastAlertMsRef = useRef(0);
  const timerRunningRef = useRef(timer.isRunning);
  useEffect(() => {
    timerRunningRef.current = timer.isRunning;
  }, [timer.isRunning]);

  useEffect(() => {
    if (!armed || Platform.OS === 'web') return;
    let cancelled = false;
    let sub: { remove: () => void } | null = null;
    (async () => {
      try {
        const Sensors = await import('expo-sensors');
        if (cancelled) return;
        const avail = await Sensors.Accelerometer.isAvailableAsync();
        if (cancelled) return;
        if (!avail) {
          Alert.alert('Sensor Unavailable', 'This device does not have an accelerometer for Flip-Lock.');
          setArmed(false);
          return;
        }
        Sensors.Accelerometer.setUpdateInterval(400);
        sub = Sensors.Accelerometer.addListener(({ x, y, z }) => {
          // Android face-down is z ≈ -1.0, face-up is z ≈ +1.0 (iOS is inverted) -> |z| > 0.82 & low tilt detects flat on any device
          const isFlat = Math.abs(z) > 0.82 && Math.abs(x) < 0.35 && Math.abs(y) < 0.35;
          const isLifted = Math.abs(z) < 0.65 || Math.abs(x) > 0.45 || Math.abs(y) > 0.45;
          if (isFlat) {
            wasFaceDownRef.current = true;
            setFaceDown(true);
          } else if (isLifted && wasFaceDownRef.current) {
            wasFaceDownRef.current = false;
            setFaceDown(false);
            const now = Date.now();
            if (now - lastAlertMsRef.current > 3000) {
              lastAlertMsRef.current = now;
              setLifts((n) => n + 1);
              hapticTap('error');
              const liftReason = timerRunningRef.current ? 'Phone lifted mid-focus session' : 'Phone lifted during Flip-Lock';
              logBlockEvent({
                itemId: null,
                itemName: 'Phone Flip-Lock',
                itemType: 'app',
                unlocked: false,
                unlockMethod: null,
                reason: liftReason,
                durationSec: 0,
              });
              sendInstantNotification('Flip-Lock Alert', liftReason).catch(() => {});
            }
          }
        });
      } catch {
        if (!cancelled) setArmed(false);
      }
    })();
    return () => {
      cancelled = true;
      sub?.remove();
    };
  }, [armed, hapticTap, logBlockEvent]);

  const handleToggle = () => {
    if (Platform.OS === 'web') {
      Alert.alert('Android Required', 'Phone Flip-Lock uses the real motion sensor on the installed Android app.');
      return;
    }
    if (!armed) {
      wasFaceDownRef.current = false;
      setFaceDown(false);
      setLifts(0);
      setArmed(true);
      hapticTap('medium');
    } else {
      setArmed(false);
      setFaceDown(false);
      hapticTap('light');
    }
  };

  return (
    <Card inverted={armed && faceDown} style={{ gap: 8 }}>
      <View style={styles.rowBetween}>
        <View style={styles.iconRow}>
          <Smartphone size={14} color={armed && faceDown ? theme.primaryText : theme.text} />
          <IndexLabel
            index="FLIP"
            label={armed ? (faceDown ? 'LOCKED DOWN' : 'ARMED') : 'FLIP-LOCK'}
            inverted={armed && faceDown}
          />
        </View>
        <Pressable
          onPress={handleToggle}
          style={[
            styles.btn,
            {
              backgroundColor: armed ? (faceDown ? theme.primaryText : theme.primary) : theme.surfaceAlt,
              borderColor: armed ? (faceDown ? theme.primaryText : theme.primary) : theme.borderStrong,
            },
          ]}
        >
          <Text
            style={{
              fontSize: 9,
              fontWeight: '900',
              letterSpacing: 0.7,
              color: armed ? (faceDown ? theme.primary : theme.primaryText) : theme.text,
            }}
          >
            {armed ? 'DISARM' : 'ARM'}
          </Text>
        </Pressable>
      </View>
      <Text
        style={{
          fontSize: 11.5,
          color: armed && faceDown ? theme.primaryText : theme.textMuted,
          opacity: armed && faceDown ? 0.75 : 1,
        }}
      >
        {armed
          ? faceDown
            ? 'Phone is face-down. Lifting it triggers a haptic alert & logs a mark.'
            : `Place your phone face-down now · Lifts detected: ${lifts}`
          : 'Lay your phone flat to lock in. Picking it up early logs a Lift Detected mark.'}
      </Text>
    </Card>
  );
});

const styles = StyleSheet.create({
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  iconRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  btn: {
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: Radius.pill,
    borderWidth: 1,
  },
});
