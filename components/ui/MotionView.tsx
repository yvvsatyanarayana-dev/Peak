import React, { useEffect, useMemo, useState } from 'react';
import { Animated, Easing, Platform, Pressable, StyleSheet, View, ViewStyle } from 'react-native';

interface MotionViewProps {
  children: React.ReactNode;
  delay?: number;
  distance?: number;
  style?: ViewStyle | ViewStyle[];
}

const USE_NATIVE_DRIVER = Platform.OS !== 'web';

/**
 * Hardware-accelerated tactile entrance animation:
 * crisp cubic fade + weighted spring settle on the native UI thread (zero JS lag).
 */
export const MotionView: React.FC<MotionViewProps> = React.memo(function MotionView({
  children,
  delay = 0,
  distance = 12,
  style,
}) {
  const [opacity] = useState(() => new Animated.Value(0));
  const [translateY] = useState(() => new Animated.Value(distance));
  const [scale] = useState(() => new Animated.Value(0.968));

  useEffect(() => {
    const cappedDelay = Math.min(delay, 90);
    const anim = Animated.parallel([
      Animated.timing(opacity, {
        toValue: 1,
        duration: 220,
        delay: cappedDelay,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
      Animated.spring(translateY, {
        toValue: 0,
        delay: cappedDelay,
        stiffness: 340,
        damping: 26,
        mass: 0.65,
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
      Animated.spring(scale, {
        toValue: 1,
        delay: cappedDelay,
        stiffness: 330,
        damping: 24,
        mass: 0.65,
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
    ]);
    anim.start();
    return () => anim.stop();
  }, [delay, opacity, translateY, scale]);

  return (
    <Animated.View style={[{ opacity, transform: [{ translateY }, { scale }] }, style]}>
      {children}
    </Animated.View>
  );
});

interface PressScaleProps {
  children: React.ReactNode;
  onPress?: () => void;
  style?: ViewStyle | ViewStyle[];
  activeScale?: number;
  disabled?: boolean;
}

/**
 * Ultra-lightweight native-driver spring press wrapper for tactile hardware feel.
 */
export const PressScale: React.FC<PressScaleProps> = React.memo(function PressScale({
  children,
  onPress,
  style,
  activeScale = 0.972,
  disabled = false,
}) {
  const [scale] = useState(() => new Animated.Value(1));

  const pressIn = () => {
    Animated.spring(scale, {
      toValue: activeScale,
      stiffness: 420,
      damping: 28,
      mass: 0.55,
      useNativeDriver: USE_NATIVE_DRIVER,
    }).start();
  };

  const pressOut = () => {
    Animated.spring(scale, {
      toValue: 1,
      stiffness: 340,
      damping: 22,
      mass: 0.6,
      useNativeDriver: USE_NATIVE_DRIVER,
    }).start();
  };

  return (
    <Pressable
      disabled={disabled}
      onPress={onPress}
      onPressIn={pressIn}
      onPressOut={pressOut}
    >
      <Animated.View style={[{ transform: [{ scale }] }, style]}>{children}</Animated.View>
    </Pressable>
  );
});

/**
 * Subtle one-shot monochrome specular sweep across hero surfaces.
 * Runs purely on the GPU compositor (`translateX` + `opacity`).
 */
export const SpecularSweep: React.FC<{ inverted?: boolean }> = React.memo(function SpecularSweep({
  inverted = false,
}) {
  const [tx] = useState(() => new Animated.Value(-240));
  const [op] = useState(() => new Animated.Value(0));
  const txTrail = useMemo(() => Animated.subtract(tx, 22), [tx]);

  useEffect(() => {
    const anim = Animated.sequence([
      Animated.delay(110),
      Animated.parallel([
        Animated.timing(tx, {
          toValue: 520,
          duration: 860,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
        Animated.sequence([
          Animated.timing(op, {
            toValue: 1,
            duration: 210,
            useNativeDriver: USE_NATIVE_DRIVER,
          }),
          Animated.timing(op, {
            toValue: 0,
            duration: 650,
            useNativeDriver: USE_NATIVE_DRIVER,
          }),
        ]),
      ]),
    ]);
    anim.start();
    return () => anim.stop();
  }, [tx, op]);

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Animated.View
        style={{
          position: 'absolute',
          top: -36,
          bottom: -36,
          width: 76,
          opacity: op,
          transform: [{ translateX: tx }, { rotate: '18deg' }],
          backgroundColor: inverted ? 'rgba(255,255,255,0.12)' : 'rgba(255,255,255,0.065)',
        }}
      />
      <Animated.View
        style={{
          position: 'absolute',
          top: -36,
          bottom: -36,
          width: 14,
          opacity: op,
          transform: [{ translateX: txTrail }, { rotate: '18deg' }],
          backgroundColor: inverted ? 'rgba(255,255,255,0.18)' : 'rgba(255,255,255,0.10)',
        }}
      />
    </View>
  );
});
