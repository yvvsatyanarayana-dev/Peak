import React from 'react';
import { StyleSheet, Text, View, ViewStyle } from 'react-native';
import { useFocusLock } from '@/context/FocusLockContext';
import { Radius } from '@/constants/theme';

type BadgeTone = 'primary' | 'emerald' | 'amber' | 'danger' | 'cyan' | 'violet' | 'muted';

interface BadgeProps {
  label: string;
  tone?: BadgeTone;
  dot?: boolean;
  solid?: boolean;
  style?: ViewStyle;
}

/**
 * Machined monochrome hardware tag with hairline border and optional indicator dot.
 */
export const Badge: React.FC<BadgeProps> = React.memo(function Badge({
  label,
  tone = 'muted',
  dot = false,
  solid = false,
  style,
}) {
  const { theme } = useFocusLock();
  const isDanger = tone === 'danger';
  const isStrong = tone === 'primary' || tone === 'emerald';

  const bg = solid
    ? isDanger
      ? theme.danger
      : theme.primary
    : isDanger
    ? theme.dangerSoft
    : isStrong
    ? theme.primarySoft
    : theme.surfaceAlt;

  const borderColor = solid
    ? isDanger
      ? theme.danger
      : theme.primary
    : isDanger
    ? 'rgba(240,68,68,0.35)'
    : isStrong
    ? theme.borderStrong
    : theme.border;

  const fg = solid
    ? isDanger
      ? '#FFFFFF'
      : theme.primaryText
    : isDanger
    ? theme.danger
    : tone === 'muted'
    ? theme.textMuted
    : theme.text;

  return (
    <View style={[styles.tag, { backgroundColor: bg, borderColor }, style]}>
      {dot && <View style={[styles.dot, { backgroundColor: fg }]} />}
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
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: Radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  dot: {
    width: 4,
    height: 4,
    borderRadius: 2,
  },
  label: {
    fontSize: 8.5,
    fontWeight: '800',
    letterSpacing: 1.0,
    textTransform: 'uppercase',
  },
});
