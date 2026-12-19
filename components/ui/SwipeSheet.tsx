import React, { useEffect, useMemo, useRef } from 'react';
import {
  PanResponder,
  StyleProp,
  StyleSheet,
  View,
  ViewStyle,
} from 'react-native';
import Animated, {
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { usePeak } from '@/context/PeakContext';

interface SwipeSheetProps {
  onClose: () => void;
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  showHandle?: boolean;
}

function createSheetResponder(
  captureOnStart: boolean,
  translateY: { value: number },
  onCloseRef: React.MutableRefObject<() => void>
) {
  const finishClose = () => {
    onCloseRef.current();
  };
  return PanResponder.create({
    onStartShouldSetPanResponder: () => captureOnStart,
    onStartShouldSetPanResponderCapture: () => captureOnStart,
    onMoveShouldSetPanResponder: (_, g) =>
      g.dy > 3 && Math.abs(g.dy) > Math.abs(g.dx) * 1.15,
    onMoveShouldSetPanResponderCapture: (_, g) =>
      g.dy > 3 && Math.abs(g.dy) > Math.abs(g.dx) * 1.15,
    onPanResponderTerminationRequest: () => false,
    onPanResponderMove: (_, g) => {
      translateY.value = g.dy > 0 ? g.dy : 0;
    },
    onPanResponderRelease: (_, g) => {
      if (g.dy > 72 || g.vy > 0.55) {
        translateY.value = withTiming(420, { duration: 150 }, (finished) => {
          if (finished) runOnJS(finishClose)();
        });
      } else {
        translateY.value = withSpring(0, { damping: 24, stiffness: 360 });
      }
    },
    onPanResponderTerminate: () => {
      translateY.value = withSpring(0, { damping: 24, stiffness: 360 });
    },
  });
}

export const SwipeSheet: React.FC<SwipeSheetProps> = React.memo(function SwipeSheet({
  onClose,
  children,
  style,
  showHandle = true,
}) {
  const { theme } = usePeak();
  const translateY = useSharedValue(0);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    translateY.value = 0;
  }, [translateY]);

  const sheetAnimStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: Math.max(-8, translateY.value) }],
    opacity: interpolate(translateY.value, [0, 320], [1, 0.35], 'clamp'),
  }));

  const handlePan = useMemo(() => createSheetResponder(true, translateY, onCloseRef), [translateY]);
  const bodyPan = useMemo(() => createSheetResponder(false, translateY, onCloseRef), [translateY]);

  return (
    <Animated.View
      renderToHardwareTextureAndroid
      style={[sheetAnimStyle, style]}
      {...bodyPan.panHandlers}
    >
      {showHandle && (
        <View style={styles.handleWrap} {...handlePan.panHandlers}>
          <View
            style={[
              styles.handle,
              { backgroundColor: theme.borderStrong },
            ]}
          />
        </View>
      )}
      {children}
    </Animated.View>
  );
});

const styles = StyleSheet.create({
  handleWrap: {
    alignItems: 'center',
    paddingTop: 10,
    paddingBottom: 12,
  },
  handle: {
    width: 42,
    height: 4.5,
    borderRadius: 3,
  },
});
