import React, { useEffect, useState } from 'react';
import { Animated, Easing, Platform, StyleSheet, View } from 'react-native';
import Svg, { Circle, Line } from 'react-native-svg';
import { usePeakTheme } from '@/context/PeakContext';

interface ProgressRingProps {
  size: number;
  strokeWidth: number;
  progress: number; // 0..1
  color?: string;
  secondaryColor?: string;
  trackColor?: string;
  showTicks?: boolean;
  breathing?: boolean;
  children?: React.ReactNode;
}

export const ProgressRing: React.FC<ProgressRingProps> = React.memo(function ProgressRing({
  size,
  strokeWidth,
  progress,
  color,
  trackColor,
  showTicks = false,
  breathing = false,
  children,
}) {
  const { theme } = usePeakTheme();
  const [haloScale] = useState(() => new Animated.Value(1));
  const [haloOpacity] = useState(() => new Animated.Value(0));

  useEffect(() => {
    if (!breathing) {
      haloScale.setValue(1);
      haloOpacity.setValue(0);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.parallel([
          Animated.timing(haloScale, {
            toValue: 1.045,
            duration: 1800,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: Platform.OS !== 'web',
          }),
          Animated.timing(haloOpacity, {
            toValue: 0.32,
            duration: 1800,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: Platform.OS !== 'web',
          }),
        ]),
        Animated.parallel([
          Animated.timing(haloScale, {
            toValue: 1,
            duration: 1800,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: Platform.OS !== 'web',
          }),
          Animated.timing(haloOpacity, {
            toValue: 0.1,
            duration: 1800,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: Platform.OS !== 'web',
          }),
        ]),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [breathing, haloScale, haloOpacity]);

  const clamped = Math.max(0, Math.min(1, progress));
  const half = size / 2;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference * (1 - clamped);
  const ringColor = color ?? theme.primary;

  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      {breathing && (
        <Animated.View
          pointerEvents="none"
          style={[
            StyleSheet.absoluteFill,
            {
              borderRadius: half,
              borderWidth: 2,
              borderColor: ringColor,
              opacity: haloOpacity,
              transform: [{ scale: haloScale }],
            },
          ]}
        />
      )}
      <Svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        style={[StyleSheet.absoluteFill, { transform: [{ rotate: '-90deg' }] }]}
      >
        {showTicks &&
          Array.from({ length: 60 }).map((_, i) => {
            const angle = (i / 60) * Math.PI * 2;
            const isMajor = i % 5 === 0;
            const rOut = radius - strokeWidth / 2 - 4;
            const rIn = rOut - (isMajor ? 7 : 3.5);
            const isLit = i / 60 <= clamped && clamped > 0;
            return (
              <Line
                key={i}
                x1={half + Math.cos(angle) * rIn}
                y1={half + Math.sin(angle) * rIn}
                x2={half + Math.cos(angle) * rOut}
                y2={half + Math.sin(angle) * rOut}
                stroke={isLit ? ringColor : theme.borderStrong}
                strokeOpacity={isLit ? 0.9 : isMajor ? 0.85 : 0.45}
                strokeWidth={isMajor ? 1.5 : 1}
              />
            );
          })}
        <Circle
          cx={half}
          cy={half}
          r={radius}
          stroke={trackColor ?? theme.borderStrong}
          strokeWidth={strokeWidth}
          fill="none"
        />
        <Circle
          cx={half}
          cy={half}
          r={radius}
          stroke={ringColor}
          strokeWidth={strokeWidth}
          fill="none"
          strokeDasharray={`${circumference}`}
          strokeDashoffset={`${offset}`}
          strokeLinecap="round"
        />
        {clamped > 0.01 && clamped < 0.995 && (
          <Circle
            cx={half + Math.cos(clamped * Math.PI * 2) * radius}
            cy={half + Math.sin(clamped * Math.PI * 2) * radius}
            r={Math.max(2.5, strokeWidth * 0.42)}
            fill={theme.surface}
            stroke={ringColor}
            strokeWidth={2}
          />
        )}
      </Svg>
      <View style={styles.center}>{children}</View>
    </View>
  );
});

const styles = StyleSheet.create({
  center: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});
