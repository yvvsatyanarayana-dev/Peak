import React from 'react';
import { Pressable, StyleSheet, Text, View, ViewStyle } from 'react-native';
import { useFocusLock } from '@/context/FocusLockContext';
import { Radius } from '@/constants/theme';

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

const ButtonImpl: React.FC<ButtonProps> = ({
  title,
  onPress,
  variant = 'primary',
  icon,
  disabled = false,
  compact = false,
  fullWidth = false,
  style,
}) => {
  const { theme, hapticTap } = useFocusLock();

  const handlePress = () => {
    if (disabled) return;
    hapticTap('light');
    onPress();
  };

  const height = compact ? 38 : 48;
  const fontSize = compact ? 12 : 14;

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
    ? theme.borderStrong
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
      onPress={handlePress}
      disabled={disabled}
      style={({ pressed }) => [
        styles.base,
        {
          height,
          borderRadius: compact ? Radius.sm : 14,
          backgroundColor: pressed
            ? variant === 'secondary'
              ? theme.surfacePressed
              : bg
            : bg,
          borderWidth: variant === 'ghost' ? 0 : 1,
          borderColor,
          opacity: disabled ? 0.32 : pressed ? 0.86 : 1,
          transform: [{ scale: pressed && !disabled ? 0.985 : 1 }],
        },
        fullWidth && { width: '100%' },
        style,
      ]}
    >
      {icon && <View style={styles.iconWrap}>{icon}</View>}
      <Text style={[styles.label, { color: fg, fontSize }]}>{title}</Text>
    </Pressable>
  );
};

export const Button = React.memo(ButtonImpl);

const styles = StyleSheet.create({
  base: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  iconWrap: {
    marginRight: 7,
  },
  label: {
    fontWeight: '800',
    letterSpacing: 0.45,
  },
});
