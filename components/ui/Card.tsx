import React, { useMemo } from 'react';
import { Pressable, StyleSheet, View, ViewStyle } from 'react-native';
import Animated from 'react-native-reanimated';
import { usePeakTheme } from '@/context/PeakContext';
import { usePressSpring } from '@/components/ui/MotionView';
import { getDensityTokens, Spacing } from '@/constants/theme';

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
  const { theme, cardDensity } = usePeakTheme();
  const { animatedStyle: pressAnimStyle, onPressIn, onPressOut } = usePressSpring(0.982, !onPress);
  const { outer, inner } = useMemo(
    () => (onPress ? splitCardStyle(style) : { outer: {}, inner: {} }),
    [onPress, style]
  );
  const density = getDensityTokens(cardDensity);

  const base = useMemo<ViewStyle>(
    () => ({
      backgroundColor: inverted
        ? theme.primary
        : elevated
        ? theme.surfaceAlt
        : theme.surface,
      borderRadius: density.cardRadius,
      borderWidth: 1,
      borderColor:
        borderColor ??
        (inverted
          ? theme.primary
          : elevated
          ? theme.borderStrong
          : theme.border),
      padding: flush ? 0 : density.cardPad,
      overflow: 'hidden',
      ...(theme.isDark
        ? { elevation: 0 }
        : inverted
        ? {
            shadowColor: theme.shadowColor,
            shadowOpacity: 0.12,
            shadowRadius: 14,
            shadowOffset: { width: 0, height: 5 },
            elevation: 3,
          }
        : {
            shadowColor: theme.shadowColor,
            shadowOpacity: 0.05,
            shadowRadius: 8,
            shadowOffset: { width: 0, height: 2 },
            elevation: 1,
          }),
    }),
    [inverted, elevated, theme.primary, theme.surfaceAlt, theme.surface, theme.border, theme.borderStrong, theme.isDark, theme.shadowColor, borderColor, flush, density.cardPad, density.cardRadius]
  );

  const rimColor = theme.isDark ? 'rgba(255,255,255,0.085)' : 'rgba(255,255,255,0.92)';
  const rimHighlight = !inverted ? (
    <View
      pointerEvents="none"
      style={[
        styles.topRim,
        { backgroundColor: rimColor, left: density.cardRadius, right: density.cardRadius },
      ]}
    />
  ) : null;

  if (onPress) {
    return (
      <Pressable
        accessibilityRole="button"
        onPress={onPress}
        onPressIn={onPressIn}
        onPressOut={onPressOut}
        style={outer}
      >
        <Animated.View
          style={[
            base,
            inner,
            outer.flex !== undefined ? { flex: 1 } : null,
            pressAnimStyle,
          ]}
        >
          {rimHighlight}
          {children}
        </Animated.View>
      </Pressable>
    );
  }
  return (
    <View style={[base, style]}>
      {rimHighlight}
      {children}
    </View>
  );
});

export const Divider: React.FC<{ style?: ViewStyle }> = React.memo(function Divider({ style }) {
  const { theme } = usePeakTheme();
  return <View style={[styles.divider, { backgroundColor: theme.border }, style]} />;
});

/**
 * Unified architectural Bento housing with density-matched corner radius
 * and 1px hairline internal grid dividers.
 */
export const BentoHousing: React.FC<{
  children: React.ReactNode;
  style?: ViewStyle | ViewStyle[];
}> = React.memo(function BentoHousing({ children, style }) {
  const { theme, cardDensity } = usePeakTheme();
  const density = getDensityTokens(cardDensity);
  const rimColor = theme.isDark ? 'rgba(255,255,255,0.085)' : 'rgba(255,255,255,0.92)';
  return (
    <View
      style={[
        {
          borderRadius: density.cardRadius,
          borderWidth: 1,
          borderColor: theme.border,
          backgroundColor: theme.border,
          overflow: 'hidden',
          gap: 1,
          ...(theme.isDark
            ? { elevation: 0 }
            : {
                shadowColor: theme.shadowColor,
                shadowOpacity: 0.04,
                shadowRadius: 8,
                shadowOffset: { width: 0, height: 2 },
                elevation: 1,
              }),
        },
        style,
      ]}
    >
      <View
        pointerEvents="none"
        style={[
          styles.topRim,
          { backgroundColor: rimColor, left: density.cardRadius, right: density.cardRadius, zIndex: 2 },
        ]}
      />
      {children}
    </View>
  );
});

/**
 * Individual cell inside a BentoHousing row.
 */
export const BentoCell: React.FC<{
  children: React.ReactNode;
  inverted?: boolean;
  onPress?: () => void;
  style?: ViewStyle | ViewStyle[];
}> = React.memo(function BentoCell({ children, inverted = false, onPress, style }) {
  const { theme, cardDensity } = usePeakTheme();
  const { animatedStyle: pressAnimStyle, onPressIn, onPressOut } = usePressSpring(0.978, !onPress);
  const density = getDensityTokens(cardDensity);
  const cellStyle = useMemo<ViewStyle>(
    () => ({
      flex: 1,
      padding: density.cellPad,
      backgroundColor: inverted ? theme.primary : theme.surface,
    }),
    [density.cellPad, inverted, theme.primary, theme.surface]
  );
  if (onPress) {
    return (
      <Pressable
        accessibilityRole="button"
        onPress={onPress}
        onPressIn={onPressIn}
        onPressOut={onPressOut}
        style={{ flex: 1 }}
      >
        <Animated.View style={[cellStyle, style, pressAnimStyle]}>
          {children}
        </Animated.View>
      </Pressable>
    );
  }
  return <View style={[cellStyle, style]}>{children}</View>;
});

const styles = StyleSheet.create({
  topRim: {
    position: 'absolute',
    top: 0,
    left: 20,
    right: 20,
    height: 1,
  },
  divider: {
    height: 1,
    width: '100%',
    marginVertical: Spacing.sm,
  },
});
