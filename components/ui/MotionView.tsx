import React, { useCallback, useEffect } from 'react';
import { Pressable, ViewStyle } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

const PRESS_IN_SPRING = { stiffness: 460, damping: 30, mass: 0.55 } as const;
const PRESS_OUT_SPRING = { stiffness: 360, damping: 24, mass: 0.6 } as const;
const ENTRANCE_EASING = Easing.out(Easing.cubic);

/**
 * Shared UI-thread tactile press spring hook (zero JS-bridge overhead).
 */
export function usePressSpring(activeScale = 0.975, disabled = false) {
  const scale = useSharedValue(1);

  const onPressIn = useCallback(() => {
    if (disabled) return;
    scale.set(withSpring(activeScale, PRESS_IN_SPRING));
  }, [activeScale, disabled, scale]);

  const onPressOut = useCallback(() => {
    scale.set(withSpring(1, PRESS_OUT_SPRING));
  }, [scale]);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  return { animatedStyle, onPressIn, onPressOut };
}

interface MotionViewProps {
  children: React.ReactNode;
  delay?: number;
  distance?: number;
  style?: ViewStyle | ViewStyle[];
}

/**
 * UI-thread entrance transition with cubic ease-out fade + subtle vertical settle.
 */
export const MotionView: React.FC<MotionViewProps> = React.memo(function MotionView({
  children,
  delay = 0,
  distance = 6,
  style,
}) {
  const opacity = useSharedValue(0.92);
  const translateY = useSharedValue(Math.min(distance, 8));

  useEffect(() => {
    const cappedDelay = Math.min(delay, 60);
    opacity.value = withDelay(
      cappedDelay,
      withTiming(1, { duration: 150, easing: ENTRANCE_EASING })
    );
    translateY.value = withDelay(
      cappedDelay,
      withTiming(0, { duration: 170, easing: ENTRANCE_EASING })
    );
  }, [delay, opacity, translateY]);

  const animStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ translateY: translateY.value }],
  }));

  return <Animated.View style={[animStyle, style]}>{children}</Animated.View>;
});

interface PressScaleProps {
  children: React.ReactNode;
  onPress?: () => void;
  style?: ViewStyle | ViewStyle[];
  activeScale?: number;
  disabled?: boolean;
}

/**
 * Lightweight UI-thread spring press wrapper for tactile hardware feel.
 */
export const PressScale: React.FC<PressScaleProps> = React.memo(function PressScale({
  children,
  onPress,
  style,
  activeScale = 0.972,
  disabled = false,
}) {
  const { animatedStyle, onPressIn, onPressOut } = usePressSpring(activeScale, disabled);

  return (
    <Pressable
      disabled={disabled}
      onPress={onPress}
      onPressIn={onPressIn}
      onPressOut={onPressOut}
    >
      <Animated.View style={[animatedStyle, style]}>{children}</Animated.View>
    </Pressable>
  );
});

export const SpecularSweep: React.FC<{ inverted?: boolean; active?: boolean; width?: number }> = () => null;
