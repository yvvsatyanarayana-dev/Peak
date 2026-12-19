import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  PanResponder,
  Platform,
  StyleProp,
  StyleSheet,
  View,
  ViewStyle,
} from 'react-native';
import { useFocusLock } from '@/context/FocusLockContext';

const USE_NATIVE_DRIVER = Platform.OS !== 'web';

interface SwipeSheetProps {
  onClose: () => void;
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  showHandle?: boolean;
}

export const SwipeSheet: React.FC<SwipeSheetProps> = React.memo(function SwipeSheet({
  onClose,
  children,
  style,
  showHandle = true,
}) {
  const { theme } = useFocusLock();
  const [translateY] = useState(() => new Animated.Value(0));
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    translateY.setValue(0);
  }, [translateY]);

  const clampedTranslateY = useMemo(
    () =>
      translateY.interpolate({
        inputRange: [-40, 0, 520],
        outputRange: [-6, 0, 520],
        extrapolate: 'clamp',
      }),
    [translateY]
  );

  const sheetOpacity = useMemo(
    () =>
      translateY.interpolate({
        inputRange: [0, 320],
        outputRange: [1, 0.35],
        extrapolate: 'clamp',
      }),
    [translateY]
  );

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => false,
        onMoveShouldSetPanResponder: (_, g) =>
          g.dy > 6 && Math.abs(g.dy) > Math.abs(g.dx) * 1.2,
        onMoveShouldSetPanResponderCapture: (_, g) =>
          g.dy > 8 && Math.abs(g.dy) > Math.abs(g.dx) * 1.25,
        onPanResponderTerminationRequest: () => false,
        onPanResponderMove: Animated.event([null, { dy: translateY }], {
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
        onPanResponderRelease: (_, g) => {
          if (g.dy > 85 || g.vy > 0.65) {
            Animated.timing(translateY, {
              toValue: 360,
              duration: 140,
              useNativeDriver: USE_NATIVE_DRIVER,
            }).start(() => {
              onCloseRef.current();
            });
          } else {
            Animated.spring(translateY, {
              toValue: 0,
              useNativeDriver: USE_NATIVE_DRIVER,
              stiffness: 380,
              damping: 28,
              mass: 0.6,
            }).start();
          }
        },
        onPanResponderTerminate: () => {
          Animated.spring(translateY, {
            toValue: 0,
            useNativeDriver: USE_NATIVE_DRIVER,
            stiffness: 380,
            damping: 28,
            mass: 0.6,
          }).start();
        },
      }),
    [translateY]
  );

  return (
    <Animated.View
      renderToHardwareTextureAndroid
      style={[{ transform: [{ translateY: clampedTranslateY }], opacity: sheetOpacity }, style]}
      {...panResponder.panHandlers}
    >
      {showHandle && (
        <View style={styles.handleWrap}>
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
    paddingTop: 4,
    paddingBottom: 8,
  },
  handle: {
    width: 36,
    height: 4,
    borderRadius: 2,
  },
});
