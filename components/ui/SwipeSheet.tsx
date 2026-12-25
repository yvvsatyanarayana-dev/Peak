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
import { usePeakTheme } from '@/context/PeakContext';

interface SwipeSheetProps {
  onClose: () => void;
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  showHandle?: boolean;
  isScrolledToTopRef?: React.MutableRefObject<boolean>;
}

function createSheetResponder(
  captureOnStart: boolean,
  minDy: number,
  translateY: { value: number },
  onCloseRef: React.MutableRefObject<() => void>,
  canCaptureRef?: React.MutableRefObject<boolean>
) {
  const finishClose = () => {
    onCloseRef.current();
  };
  return PanResponder.create({
    onStartShouldSetPanResponder: () => captureOnStart,
    onStartShouldSetPanResponderCapture: () => captureOnStart,
    onMoveShouldSetPanResponder: (_, g) =>
      (canCaptureRef ? canCaptureRef.current : true) &&
      g.dy > minDy &&
      Math.abs(g.dy) > Math.abs(g.dx) * 1.2,
    onMoveShouldSetPanResponderCapture: (_, g) =>
      (canCaptureRef ? canCaptureRef.current : true) &&
      g.dy > minDy &&
      Math.abs(g.dy) > Math.abs(g.dx) * 1.2,
    onPanResponderTerminationRequest: () => false,
    onPanResponderMove: (_, g) => {
      translateY.value = g.dy > 0 ? g.dy : 0;
    },
    onPanResponderRelease: (_, g) => {
      if (g.dy > 64 || g.vy > 0.48) {
        translateY.value = withTiming(440, { duration: 150 }, (finished) => {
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
  isScrolledToTopRef,
}) {
  const { theme } = usePeakTheme();
  const translateY = useSharedValue(0);
  const onCloseRef = useRef(onClose);
  const defaultTopRef = useRef(true);
  const activeTopRef = isScrolledToTopRef ?? defaultTopRef;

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

  // Dedicated top handle responder: always claims touch on the handle strip
  const handlePan = useMemo(
    () => createSheetResponder(true, 3, translateY, onCloseRef),
    [translateY]
  );
  // Body responder: captures downward swipes when there's no ScrollView or ScrollView is at top (y <= 2)
  const bodyPan = useMemo(
    () => createSheetResponder(false, 6, translateY, onCloseRef, activeTopRef),
    [translateY, activeTopRef]
  );

  return (
    <Animated.View renderToHardwareTextureAndroid style={[sheetAnimStyle, style]}>
      <View style={styles.innerWrap} {...bodyPan.panHandlers}>
        {showHandle ? (
          <View style={styles.handleWrap} {...handlePan.panHandlers}>
            <View
              style={[
                styles.handle,
                { backgroundColor: theme.borderStrong },
              ]}
            />
          </View>
        ) : (
          <View
            style={styles.hiddenHeaderDragZone}
            {...handlePan.panHandlers}
          />
        )}
        {children}
      </View>
    </Animated.View>
  );
});

const styles = StyleSheet.create({
  innerWrap: {
    position: 'relative',
  },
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
  hiddenHeaderDragZone: {
    position: 'absolute',
    top: 0,
    left: 24,
    right: 52,
    height: 36,
    zIndex: 20,
  },
});
