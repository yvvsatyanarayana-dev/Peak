import React, { useMemo, useState } from 'react';
import { Animated, Platform, Pressable, StyleSheet, View, ViewStyle } from 'react-native';
import { useFocusLock } from '@/context/FocusLockContext';
import { Radius, Spacing } from '@/constants/theme';

const USE_NATIVE_DRIVER = Platform.OS !== 'web';

const LAYOUT_KEYS = new Set([
  'flex',
  'flexGrow',
  'flexShrink',
  'flexBasis',
  'width',
  'minWidth',
  'maxWidth',
  'height',
  'minHeight',
  'maxHeight',
  'alignSelf',
  'position',
  'top',
  'right',
  'bottom',
  'left',
  'zIndex',
  'margin',
  'marginTop',
  'marginBottom',
  'marginLeft',
  'marginRight',
  'marginHorizontal',
  'marginVertical',
  'marginStart',
  'marginEnd',
]);

function splitCardStyle(style?: ViewStyle | ViewStyle[]): { outer: ViewStyle; inner: ViewStyle } {
  const flat = StyleSheet.flatten(style) as Record<string, unknown> | undefined;
  const outer: Record<string, unknown> = {};
  const inner: Record<string, unknown> = {};
  if (flat) {
    for (const [k, v] of Object.entries(flat)) {
      if (v === undefined) continue;
      if (LAYOUT_KEYS.has(k)) outer[k] = v;
      else inner[k] = v;
    }
  }
  return { outer: outer as ViewStyle, inner: inner as ViewStyle };
}

interface CardProps {
  children: React.ReactNode;
  style?: ViewStyle | ViewStyle[];
  onPress?: () => void;
  elevated?: boolean;
  inverted?: boolean;
  borderColor?: string;
  flush?: boolean;
}

export const Card: React.FC<CardProps> = React.memo(function Card({
  children,
  style,
  onPress,
  elevated = false,
  inverted = false,
  borderColor,
  flush = false,
}) {
  const { theme } = useFocusLock();
  const [pressScale] = useState(() => new Animated.Value(1));
  const { outer, inner } = useMemo(() => splitCardStyle(style), [style]);

  const base: ViewStyle = {
    backgroundColor: inverted
      ? theme.primary
      : elevated
      ? theme.surfaceAlt
      : theme.surface,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: borderColor ?? (inverted ? theme.primary : theme.border),
    borderTopColor:
      borderColor ??
      (inverted
        ? theme.primary
        : theme.isDark
        ? elevated
          ? '#4A4A52'
          : '#34343C'
        : '#D8D8DF'),
    borderBottomColor:
      borderColor ??
      (inverted
        ? theme.primary
        : theme.isDark
        ? '#121215'
        : '#E4E4E9'),
    padding: flush ? 0 : Spacing.lg,
    overflow: 'hidden',
  };

  if (onPress) {
    return (
      <Pressable
        onPress={onPress}
        onPressIn={() => {
          Animated.spring(pressScale, {
            toValue: 0.982,
            stiffness: 420,
            damping: 26,
            mass: 0.55,
            useNativeDriver: USE_NATIVE_DRIVER,
          }).start();
        }}
        onPressOut={() => {
          Animated.spring(pressScale, {
            toValue: 1,
            stiffness: 340,
            damping: 22,
            mass: 0.6,
            useNativeDriver: USE_NATIVE_DRIVER,
          }).start();
        }}
        style={outer}
      >
        <Animated.View style={[base, inner, { transform: [{ scale: pressScale }] }]}>
          {children}
        </Animated.View>
      </Pressable>
    );
  }
  return <View style={[base, style]}>{children}</View>;
});

export const Divider: React.FC<{ style?: ViewStyle }> = React.memo(function Divider({ style }) {
  const { theme } = useFocusLock();
  return <View style={[styles.divider, { backgroundColor: theme.border }, style]} />;
});

const styles = StyleSheet.create({
  divider: {
    height: 1,
    width: '100%',
    marginVertical: Spacing.sm,
  },
});
