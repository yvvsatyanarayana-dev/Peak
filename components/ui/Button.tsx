import React, { useMemo, useState } from 'react';
import { Animated, Platform, Pressable, StyleSheet, Text, View, ViewStyle } from 'react-native';
import { usePeak } from '@/context/PeakContext';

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

function splitButtonStyle(style?: ViewStyle): { outer: ViewStyle; inner: ViewStyle } {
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

type ButtonVariant = 'primary' | 'secondary' | 'emerald' | 'danger' | 'ghost';

interface ButtonProps {
  title: string;
  onPress: () => void;
  variant?: ButtonVariant;
  icon?: React.ReactNode;
  disabled?: boolean;
  compact?: boolean;
  fullWidth?: boolean;
  style?: ViewStyle;
}

function ButtonImpl({
  title,
  onPress,
  variant = 'primary',
  icon,
  disabled = false,
  compact = false,
  fullWidth = false,
  style,
}: ButtonProps) {
  const { theme, hapticTap } = usePeak();
  const [pressScale] = useState(() => new Animated.Value(1));
  const { outer, inner } = useMemo(() => splitButtonStyle(style), [style]);

  const handlePress = () => {
    if (disabled) return;
    hapticTap('light');
    onPress();
  };

  const minHeight = compact ? 40 : 48;
  const fontSize = compact ? 12.5 : 14;

  const isSolid = variant === 'primary' || variant === 'emerald';
  const isDanger = variant === 'danger';

  const bg = isDanger
    ? theme.danger
    : isSolid
    ? theme.primary
    : variant === 'secondary'
    ? theme.surfaceAlt
    : 'transparent';

  const borderColor = isDanger
    ? theme.danger
    : isSolid
    ? theme.primary
    : variant === 'secondary'
    ? theme.isDark
      ? '#2E2E36'
      : '#DFDFE5'
    : 'transparent';

  const fg = isDanger
    ? '#FFFFFF'
    : isSolid
    ? theme.primaryText
    : variant === 'ghost'
    ? theme.textSecondary
    : theme.text;

  return (
    <Pressable
      accessibilityRole="button"
      onPress={handlePress}
      disabled={disabled}
      onPressIn={() => {
        if (disabled) return;
        Animated.spring(pressScale, {
          toValue: 0.968,
          stiffness: 460,
          damping: 25,
          mass: 0.5,
          useNativeDriver: USE_NATIVE_DRIVER,
        }).start();
      }}
      onPressOut={() => {
        Animated.spring(pressScale, {
          toValue: 1,
          stiffness: 350,
          damping: 22,
          mass: 0.55,
          useNativeDriver: USE_NATIVE_DRIVER,
        }).start();
      }}
      style={[outer, fullWidth && { width: '100%' }]}
    >
      <Animated.View
        style={[
          styles.base,
          {
            minHeight,
            paddingHorizontal: compact ? 12 : 16,
            paddingVertical: compact ? 8 : 12,
            borderRadius: compact ? 12 : 16,
            backgroundColor: bg,
            borderWidth: variant === 'secondary' ? 1 : 0,
            borderColor,
            overflow: 'hidden',
            opacity: disabled ? 0.32 : 1,
            transform: [{ scale: pressScale }],
            ...(isSolid || isDanger
              ? {
                  shadowColor: theme.shadowColor,
                  shadowOpacity: theme.isDark ? 0.38 : 0.14,
                  shadowRadius: 10,
                  shadowOffset: { width: 0, height: 4 },
                  elevation: 3,
                }
              : null),
          },
          outer.flex !== undefined ? { flex: 1 } : null,
          fullWidth && { width: '100%' },
          inner,
        ]}
      >
      {variant !== 'ghost' && (
        <View
          pointerEvents="none"
          style={[
            styles.topHighlight,
            {
              backgroundColor:
                isSolid || isDanger
                  ? theme.isDark
                    ? 'rgba(255,255,255,0.22)'
                    : 'rgba(255,255,255,0.35)'
                  : theme.isDark
                    ? 'rgba(255,255,255,0.08)'
                    : 'rgba(255,255,255,0.85)',
            },
          ]}
        />
      )}
      {icon && <View style={styles.iconWrap}>{icon}</View>}
      <Text
        style={[styles.label, { color: fg, fontSize, textAlign: 'center', flexShrink: 1 }]}
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.85}
      >
        {title}
      </Text>
      </Animated.View>
    </Pressable>
  );
}

export const Button = React.memo(ButtonImpl);

const styles = StyleSheet.create({
  base: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  topHighlight: {
    position: 'absolute',
    top: 0,
    left: 14,
    right: 14,
    height: 1,
  },
  iconWrap: {
    marginRight: 7,
  },
  label: {
    fontWeight: '800',
    letterSpacing: 0.45,
  },
});
