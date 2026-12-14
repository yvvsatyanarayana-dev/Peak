import React from 'react';
import { StyleSheet, Text, ViewStyle } from 'react-native';
import { useFocusLock } from '@/context/FocusLockContext';

type BadgeTone = 'primary' | 'emerald' | 'amber' | 'danger' | 'cyan' | 'violet' | 'muted';

interface BadgeProps {
  label: string;
  tone?: BadgeTone;
  dot?: boolean;
  solid?: boolean;
  style?: ViewStyle;
}

/**
 * Clean borderless micro-label (no rounded pill boxes or status dots).
 */
export const Badge: React.FC<BadgeProps> = React.memo(function Badge({
  label,
  tone = 'muted',
  style,
}) {
  const { theme } = useFocusLock();
  const isDanger = tone === 'danger';

  const fg = isDanger
    ? theme.danger
    : tone === 'muted'
    ? theme.textMuted
    : theme.textSecondary;

  return (
    <Text style={[styles.label, { color: fg }, style]} numberOfLines={1}>
      {label}
    </Text>
  );
});

const styles = StyleSheet.create({
  label: {
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 1.0,
    textTransform: 'uppercase',
  },
});
