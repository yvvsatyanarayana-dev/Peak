import React, { useEffect, useState } from 'react';
import { LayoutAnimation, Platform, Pressable, StyleSheet, Text, UIManager, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { ChevronDown, ChevronUp } from 'lucide-react-native';
import { usePeakTheme } from '@/context/PeakContext';
import { getDensityTokens, Radius, Spacing } from '@/constants/theme';

if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

const KNOB_SPRING = { stiffness: 420, damping: 28, mass: 0.6 } as const;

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
  const { theme, cardDensity, hapticTap } = usePeakTheme();
  const density = getDensityTokens(cardDensity);
  const knobX = useSharedValue(value ? 18 : 0);

  useEffect(() => {
    knobX.value = withSpring(value ? 18 : 0, KNOB_SPRING);
  }, [value, knobX]);

  const knobAnimStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: knobX.value }],
  }));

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
        <Animated.View
          style={[
            styles.thumb,
            {
              backgroundColor: value ? theme.primaryText : theme.textMuted,
              shadowColor: theme.shadowColor,
              shadowOpacity: value ? 0.28 : 0.1,
              shadowRadius: 3,
              shadowOffset: { width: 0, height: 1 },
              elevation: 2,
            },
            knobAnimStyle,
          ]}
        >
          <View
            style={[
              styles.thumbLed,
              {
                backgroundColor: value ? theme.primary : 'transparent',
                opacity: value ? 0.9 : 0,
              },
            ]}
          />
        </Animated.View>
      </View>
    </Pressable>
  );
});

interface SectionHeaderProps {
  title: string;
  actionLabel?: string;
  onAction?: () => void;
  collapsible?: boolean;
  collapsed?: boolean;
  onToggle?: () => void;
}

export const SectionHeader: React.FC<SectionHeaderProps> = React.memo(function SectionHeader({
  title,
  actionLabel,
  onAction,
  collapsible = false,
  collapsed = false,
  onToggle,
}) {
  const { theme, cardDensity } = usePeakTheme();
  const density = getDensityTokens(cardDensity);
  const headerContent = (
    <>
      <Text style={[styles.secTitle, { color: theme.textMuted }]}>{title.toUpperCase()}</Text>
      <View style={[styles.secRule, { backgroundColor: theme.border }]} />
      {actionLabel && onAction ? (
        <Pressable
          onPress={(e) => {
            e.stopPropagation?.();
            onAction();
          }}
          hitSlop={8}
          style={[
            styles.secActionPill,
            { backgroundColor: theme.surfaceAlt, borderColor: theme.borderStrong },
          ]}
        >
          <Text style={[styles.secAction, { color: theme.text }]}>{actionLabel}</Text>
        </Pressable>
      ) : null}
      {collapsible ? (
        <View style={[styles.secChevPill, { backgroundColor: theme.surfaceAlt, borderColor: theme.border }]}>
          {collapsed ? (
            <ChevronDown size={13} color={theme.textMuted} />
          ) : (
            <ChevronUp size={13} color={theme.textMuted} />
          )}
        </View>
      ) : null}
    </>
  );

  if (collapsible && onToggle) {
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: !collapsed }}
        onPress={onToggle}
        hitSlop={4}
        style={[styles.secRow, { marginTop: density.sectionGapTop, marginBottom: density.sectionGapBottom }]}
      >
        {headerContent}
      </Pressable>
    );
  }

  return (
    <View style={[styles.secRow, { marginTop: density.sectionGapTop, marginBottom: density.sectionGapBottom }]}>
      {headerContent}
    </View>
  );
});

interface CollapsibleSectionProps {
  title: string;
  actionLabel?: string;
  onAction?: () => void;
  defaultCollapsed?: boolean;
  children: React.ReactNode;
}

export const CollapsibleSection: React.FC<CollapsibleSectionProps> = React.memo(function CollapsibleSection({
  title,
  actionLabel,
  onAction,
  defaultCollapsed = false,
  children,
}) {
  const { hapticTap } = usePeakTheme();
  const [collapsed, setCollapsed] = useState(defaultCollapsed);

  return (
    <>
      <SectionHeader
        title={title}
        actionLabel={actionLabel}
        onAction={onAction}
        collapsible
        collapsed={collapsed}
        onToggle={() => {
          hapticTap('light');
          LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
          setCollapsed((v) => !v);
        }}
      />
      {!collapsed ? children : null}
    </>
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
    alignItems: 'center',
    justifyContent: 'center',
  },
  thumbLed: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
  },
  secRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 24,
    marginBottom: 10,
    paddingHorizontal: 2,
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
  secChevPill: {
    width: 24,
    height: 22,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
