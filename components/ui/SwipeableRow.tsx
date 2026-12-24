import React, { useMemo, useRef } from 'react';
import { Animated, PanResponder, Platform, StyleSheet, Text, View } from 'react-native';
import { Check, Trash2 } from 'lucide-react-native';
import { usePeakTheme } from '@/context/PeakContext';
import { getDensityTokens } from '@/constants/theme';

interface SwipeableRowProps {
  children: React.ReactNode;
  onSwipeRight?: () => void;
  onSwipeLeft?: () => void;
  rightLabel?: string;
  leftLabel?: string;
}

const THRESHOLD = 68;
const USE_NATIVE_DRIVER = Platform.OS !== 'web';

export const SwipeableRow: React.FC<SwipeableRowProps> = React.memo(function SwipeableRow({
  children,
  onSwipeRight,
  onSwipeLeft,
  rightLabel = 'DONE',
  leftLabel = 'DELETE',
}) {
  const { theme, cardDensity } = usePeakTheme();
  const cardRadius = getDensityTokens(cardDensity).cardRadius;
  const translateX = useRef(new Animated.Value(0)).current;
  const onRightRef = useRef(onSwipeRight);
  const onLeftRef = useRef(onSwipeLeft);
  onRightRef.current = onSwipeRight;
  onLeftRef.current = onSwipeLeft;

  const clampedTranslateX = useMemo(
    () =>
      translateX.interpolate({
        inputRange: [-110, 110],
        outputRange: [-110, 110],
        extrapolate: 'clamp',
      }),
    [translateX]
  );

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => false,
        onMoveShouldSetPanResponder: (_, g) =>
          Math.abs(g.dx) > 12 && Math.abs(g.dx) > Math.abs(g.dy) * 1.3,
        onMoveShouldSetPanResponderCapture: (_, g) =>
          Math.abs(g.dx) > 12 && Math.abs(g.dx) > Math.abs(g.dy) * 1.3,
        onPanResponderTerminationRequest: () => false,
        onPanResponderMove: Animated.event([null, { dx: translateX }], {
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
        onPanResponderRelease: (_, g) => {
          if (g.dx > THRESHOLD && onRightRef.current) {
            onRightRef.current();
          } else if (g.dx < -THRESHOLD && onLeftRef.current) {
            onLeftRef.current();
          }
          Animated.spring(translateX, {
            toValue: 0,
            stiffness: 340,
            damping: 26,
            useNativeDriver: USE_NATIVE_DRIVER,
          }).start();
        },
        onPanResponderTerminate: () => {
          Animated.spring(translateX, {
            toValue: 0,
            stiffness: 340,
            damping: 26,
            useNativeDriver: USE_NATIVE_DRIVER,
          }).start();
        },
      }),
    [translateX]
  );

  return (
    <View style={[styles.container, { borderRadius: cardRadius }]}>
      <View style={styles.underlay}>
        <View style={[styles.side, { backgroundColor: theme.emeraldSoft }]}>
          <Check size={14} color={theme.emerald} />
          <Text style={[styles.sideTxt, { color: theme.emerald }]}>{rightLabel}</Text>
        </View>
        <View style={[styles.side, { justifyContent: 'flex-end', backgroundColor: theme.dangerSoft }]}>
          <Text style={[styles.sideTxt, { color: theme.danger }]}>{leftLabel}</Text>
          <Trash2 size={14} color={theme.danger} />
        </View>
      </View>
      <Animated.View
        renderToHardwareTextureAndroid
        {...panResponder.panHandlers}
        style={{ transform: [{ translateX: clampedTranslateX }] }}
      >
        {children}
      </Animated.View>
    </View>
  );
});

const styles = StyleSheet.create({
  container: {
    position: 'relative',
    overflow: 'hidden',
    borderRadius: 24,
  },
  underlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    flexDirection: 'row',
  },
  side: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 18,
  },
  sideTxt: {
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 1,
  },
});
