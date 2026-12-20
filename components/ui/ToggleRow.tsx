import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { usePeak } from '@/context/PeakContext';
import { getDensityTokens, Radius, Spacing } from '@/constants/theme';

interface ToggleRowProps {
  title: string;
  subtitle?: string;
  value: boolean;
  onToggle: (next: boolean) => void;
  icon?: React.ReactNode;
  iconBg?: string;
  disabled?: boolean;
}

export const ToggleRow: React.FC<ToggleRowProps> = React.memo(function ToggleRow({
  title,
  subtitle,
  value,
  onToggle,
  icon,
  iconBg,
  disabled = false,
}) {
  const { theme, db, hapticTap } = usePeak();
  const density = getDensityTokens(db.settings.cardDensity);

  const handlePress = () => {
    if (disabled) return;
    hapticTap('light');
    onToggle(!value);
  };

  return (
    <Pressable
      onPress={handlePress}
      disabled={disabled}
      style={({ pressed }) => [
        styles.row,
        { paddingVertical: density.rowPadV, opacity: disabled ? 0.4 : pressed ? 0.8 : 1 },
      ]}
    >
      {icon && (
        <View style={[styles.iconBox, { backgroundColor: iconBg ?? theme.surfaceAlt, borderColor: theme.border }]}>
          {icon}
        </View>
      )}
      <View style={styles.meta}>
        <Text style={[styles.title, { color: theme.text }]}>{title}</Text>
        {subtitle ? (
          <Text style={[styles.subtitle, { color: theme.textMuted }]}>{subtitle}</Text>
        ) : null}
      </View>
      <View
        style={[
          styles.track,
          {
            backgroundColor: value ? theme.primary : theme.surfaceAlt,
            borderColor: value ? theme.primary : theme.borderStrong,
          },
        ]}
      >
        <View
          style={[
            styles.thumb,
            {
              transform: [{ translateX: value ? 18 : 0 }],
              backgroundColor: value ? theme.primaryText : theme.textMuted,
            },
          ]}
        />
      </View>
    </Pressable>
  );
});

interface SectionHeaderProps {
  title: string;
  actionLabel?: string;
  onAction?: () => void;
}

export const SectionHeader: React.FC<SectionHeaderProps> = React.memo(function SectionHeader({
  title,
  actionLabel,
  onAction,
}) {
  const { theme, db } = usePeak();
  const density = getDensityTokens(db.settings.cardDensity);
  return (
    <View style={[styles.secRow, { marginTop: density.sectionGapTop, marginBottom: density.sectionGapBottom }]}>
      <View style={[styles.secPip, { backgroundColor: theme.primary }]} />
      <Text style={[styles.secTitle, { color: theme.textMuted }]}>{title.toUpperCase()}</Text>
      <View style={[styles.secRule, { backgroundColor: theme.border }]} />
      {actionLabel && onAction ? (
        <Pressable
          onPress={onAction}
          hitSlop={8}
          style={[
            styles.secActionPill,
            { backgroundColor: theme.surfaceAlt, borderColor: theme.borderStrong },
          ]}
        >
          <Text style={[styles.secAction, { color: theme.text }]}>{actionLabel}</Text>
        </Pressable>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    gap: Spacing.md,
  },
  iconBox: {
    width: 34,
    height: 34,
    borderRadius: 11,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  meta: { flex: 1 },
  title: { fontSize: 14, fontWeight: '700', letterSpacing: -0.15 },
  subtitle: { fontSize: 11.5, marginTop: 2, lineHeight: 15.5 },
  track: {
    width: 44,
    height: 26,
    borderRadius: 13,
    padding: 3,
    borderWidth: 1,
    justifyContent: 'center',
  },
  thumb: {
    width: 18,
    height: 18,
    borderRadius: 9,
  },
  secRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 24,
    marginBottom: 10,
    paddingHorizontal: 2,
  },
  secPip: {
    width: 4,
    height: 4,
    borderRadius: 1,
  },
  secRule: {
    flex: 1,
    height: StyleSheet.hairlineWidth,
  },
  secTitle: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.5,
  },
  secActionPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Radius.pill,
    borderWidth: 1,
  },
  secAction: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
});
