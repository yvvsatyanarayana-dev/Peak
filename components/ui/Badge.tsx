import React from 'react';
import { StyleSheet, Text, View, ViewStyle } from 'react-native';
import { usePeakTheme } from '@/context/PeakContext';

type BadgeTone = 'primary' | 'emerald' | 'amber' | 'danger' | 'cyan' | 'violet' | 'muted';

interface BadgeProps {
  label: string;
  tone?: BadgeTone;
  dot?: boolean;
  solid?: boolean;
  style?: ViewStyle;
}

/**
 * Minimal borderless typographic status indicator with optional indicator dot.
 */
export const Badge: React.FC<BadgeProps> = React.memo(function Badge({
  label,
  tone = 'muted',
  dot = false,
  solid = false,
  style,
}) {
  const { theme } = usePeakTheme();
  const isDanger = tone === 'danger';
  const isStrong = tone === 'primary' || tone === 'emerald';

  const fg = isDanger
    ? theme.danger
    : isStrong
    ? theme.accent
    : solid
    ? theme.text
    : theme.textMuted;

  return (
    <View style={[styles.tag, style]}>
      {(dot || solid) && <View style={[styles.dot, { backgroundColor: isDanger ? theme.danger : theme.primary }]} />}
      <Text style={[styles.label, { color: fg }]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
});

const styles = StyleSheet.create({
  tag: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 5,
    paddingVertical: 1,
  },
  dot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
  },
  label: {
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 1.0,
    textTransform: 'uppercase',
  },
});
