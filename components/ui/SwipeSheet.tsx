import React, { useEffect, useMemo, useState } from 'react';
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

  useEffect(() => {
    translateY.setValue(0);
  }, [translateY]);

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: (_, g) =>
          g.dy > 6 && Math.abs(g.dy) > Math.abs(g.dx) * 1.2,
        onMoveShouldSetPanResponderCapture: (_, g) =>
          g.dy > 8 && Math.abs(g.dy) > Math.abs(g.dx) * 1.25,
        onPanResponderTerminationRequest: () => false,
        onPanResponderMove: (_, g) => {
          if (g.dy > 0) {
            translateY.setValue(g.dy);
          }
        },
        onPanResponderRelease: (_, g) => {
          if (g.dy > 90 || g.vy > 0.75) {
            Animated.timing(translateY, {
              toValue: 320,
              duration: 150,
              useNativeDriver: Platform.OS !== 'web',
            }).start(() => {
              onClose();
            });
          } else {
            Animated.spring(translateY, {
              toValue: 0,
              useNativeDriver: Platform.OS !== 'web',
              bounciness: 5,
            }).start();
          }
        },
        onPanResponderTerminate: () => {
          Animated.spring(translateY, {
            toValue: 0,
            useNativeDriver: Platform.OS !== 'web',
          }).start();
        },
      }),
    [translateY, onClose]
  );

  return (
    <Animated.View
      style={[{ transform: [{ translateY }] }, style]}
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
