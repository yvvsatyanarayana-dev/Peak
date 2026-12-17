import React, { useEffect, useState } from 'react';
import { Animated, Easing, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Flame, Trophy, X } from 'lucide-react-native';
import { useFocusLock } from '@/context/FocusLockContext';

export const SessionCelebrationBanner: React.FC = React.memo(
  function SessionCelebrationBanner() {
    const insets = useSafeAreaInsets();
    const { theme, celebration, dismissCelebration } = useFocusLock();
    const [translateY] = useState(() => new Animated.Value(-90));
    const [opacity] = useState(() => new Animated.Value(0));

    useEffect(() => {
      if (!celebration) return;
      translateY.setValue(-90);
      opacity.setValue(0);
      Animated.parallel([
        Animated.spring(translateY, {
          toValue: 0,
          stiffness: 320,
          damping: 26,
          mass: 0.7,
          useNativeDriver: Platform.OS !== 'web',
        }),
        Animated.timing(opacity, {
          toValue: 1,
          duration: 180,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: Platform.OS !== 'web',
        }),
      ]).start();

      const timer = setTimeout(() => {
        dismissCelebration();
      }, 4500);
      return () => clearTimeout(timer);
    }, [celebration, dismissCelebration, opacity, translateY]);

    if (!celebration) return null;

    return (
      <Animated.View
        pointerEvents="box-none"
        style={[
          styles.wrap,
          {
            top: Math.max(insets.top + 8, 16),
            opacity,
            transform: [{ translateY }],
          },
        ]}
      >
        <Pressable
          onPress={dismissCelebration}
          style={[
            styles.card,
            {
              backgroundColor: theme.primary,
              borderColor: theme.borderStrong,
            },
          ]}
        >
          <View
            style={[
              styles.iconBox,
              {
                backgroundColor: theme.isDark ? 'rgba(0,0,0,0.12)' : 'rgba(255,255,255,0.18)',
              },
            ]}
          >
            {celebration.leveledUp ? (
              <Trophy size={16} color={theme.primaryText} />
            ) : (
              <Flame size={16} color={theme.primaryText} />
            )}
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.title, { color: theme.primaryText }]} numberOfLines={1}>
              {celebration.leveledUp
                ? `LEVEL ${celebration.level} REACHED!`
                : 'SESSION COMPLETE'}
            </Text>
            <Text style={[styles.sub, { color: theme.primaryText }]} numberOfLines={1}>
              +{celebration.xpEarned} XP · +{celebration.earnedMin}m wallet · {celebration.streakDays}d streak
            </Text>
          </View>
          <X size={15} color={theme.primaryText} />
        </Pressable>
      </Animated.View>
    );
  }
);

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    paddingHorizontal: 14,
    zIndex: 999,
    alignItems: 'center',
  },
  card: {
    width: '100%',
    maxWidth: 440,
    borderRadius: 18,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 11,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.25,
    shadowRadius: 12,
    elevation: 6,
  },
  iconBox: {
    width: 34,
    height: 34,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 12,
    fontWeight: '900',
    letterSpacing: 0.8,
  },
  sub: {
    fontSize: 11,
    fontWeight: '600',
    opacity: 0.82,
    marginTop: 1,
  },
});
