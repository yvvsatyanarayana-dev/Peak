import React, { useEffect, useRef } from 'react';
import { Animated, PanResponder, Platform, StyleSheet, Text, View } from 'react-native';
import { usePeakTheme } from '@/context/PeakContext';

interface FlapDigitProps {
  char: string;
  compact?: boolean;
}

const FlapDigit: React.FC<FlapDigitProps> = React.memo(function FlapDigit({ char, compact = false }) {
  const { theme } = usePeakTheme();
  const anim = useRef(new Animated.Value(0)).current;
  const prevRef = useRef(char);

  useEffect(() => {
    if (prevRef.current !== char) {
      prevRef.current = char;
      anim.setValue(-1);
      Animated.spring(anim, {
        toValue: 0,
        stiffness: 360,
        damping: 22,
        mass: 0.55,
        useNativeDriver: Platform.OS !== 'web',
      }).start();
    }
  }, [char, anim]);

  const translateY = anim.interpolate({
    inputRange: [-1, 0],
    outputRange: [-7, 0],
  });
  const scaleY = anim.interpolate({
    inputRange: [-1, -0.4, 0],
    outputRange: [0.84, 0.94, 1],
  });

  if (char === ':') {
    return (
      <Text
        style={[
          styles.colon,
          {
            color: theme.textMuted,
            fontSize: compact ? 22 : 30,
          },
        ]}
      >
        :
      </Text>
    );
  }

  return (
    <View
      style={[
        styles.tile,
        compact ? styles.tileCompact : null,
        {
          backgroundColor: theme.isDark ? '#121217' : '#F4F4F8',
          borderColor: theme.borderStrong,
        },
      ]}
    >
      <Animated.Text
        style={[
          styles.digit,
          compact ? styles.digitCompact : null,
          {
            color: theme.text,
            transform: [{ translateY }, { scaleY }],
          },
        ]}
      >
        {char}
      </Animated.Text>
      <View
        pointerEvents="none"
        style={[
          styles.hinge,
          { backgroundColor: theme.isDark ? 'rgba(0,0,0,0.55)' : 'rgba(9,9,11,0.12)' },
        ]}
      />
    </View>
  );
});

interface SplitFlapClockProps {
  formatted: string;
  scrubMinutes?: number;
  canScrub?: boolean;
  onScrubMinutes?: (nextMin: number) => void;
  onScrubTick?: () => void;
}

export const SplitFlapClock: React.FC<SplitFlapClockProps> = React.memo(function SplitFlapClock({
  formatted,
  scrubMinutes = 25,
  canScrub = false,
  onScrubMinutes,
  onScrubTick,
}) {
  const { theme } = usePeakTheme();
  const compact = formatted.length > 5;
  const startMinRef = useRef(scrubMinutes);
  const lastEmitRef = useRef(scrubMinutes);
  const isScrubbingRef = useRef(false);
  const canScrubRef = useRef(canScrub);
  const onScrubRef = useRef(onScrubMinutes);
  const onTickRef = useRef(onScrubTick);

  useEffect(() => {
    if (!canScrub || isScrubbingRef.current) return;
    startMinRef.current = scrubMinutes;
    lastEmitRef.current = scrubMinutes;
  }, [scrubMinutes, canScrub]);

  useEffect(() => {
    canScrubRef.current = canScrub;
    onScrubRef.current = onScrubMinutes;
    onTickRef.current = onScrubTick;
  }, [canScrub, onScrubMinutes, onScrubTick]);

  const panResponder = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) =>
        canScrubRef.current && Math.abs(g.dy) > 8 && Math.abs(g.dy) > Math.abs(g.dx),
      onPanResponderGrant: () => {
        isScrubbingRef.current = true;
        startMinRef.current = lastEmitRef.current;
      },
      onPanResponderMove: (_, g) => {
        if (!canScrubRef.current || !onScrubRef.current) return;
        const deltaSteps = Math.round(-g.dy / 14);
        const next = Math.max(5, Math.min(180, startMinRef.current + deltaSteps * 5));
        if (next !== lastEmitRef.current) {
          lastEmitRef.current = next;
          onTickRef.current?.();
          onScrubRef.current(next);
        }
      },
      onPanResponderRelease: () => {
        isScrubbingRef.current = false;
      },
      onPanResponderTerminate: () => {
        isScrubbingRef.current = false;
      },
    })
  ).current;

  return (
    <View {...(canScrub ? panResponder.panHandlers : {})} style={styles.wrap}>
      <View style={styles.row}>
        {formatted.split('').map((ch, idx) => (
          <FlapDigit key={`${idx}-${ch === ':' ? 'c' : 'd'}`} char={ch} compact={compact} />
        ))}
      </View>
      {canScrub && (
        <Text style={[styles.hint, { color: theme.textMuted }]}>
          DRAG ↕ TO DIAL MINUTES
        </Text>
      )}
    </View>
  );
});

const styles = StyleSheet.create({
  wrap: {
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 6,
    marginBottom: 4,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  tile: {
    width: 31,
    height: 44,
    borderRadius: 9,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  tileCompact: {
    width: 22,
    height: 36,
    borderRadius: 7,
  },
  digit: {
    fontSize: 27,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
    letterSpacing: -0.5,
  },
  digitCompact: {
    fontSize: 20,
  },
  colon: {
    fontWeight: '900',
    marginHorizontal: 1,
    marginTop: -2,
  },
  hinge: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: '50%',
    height: 1,
  },
  hint: {
    fontSize: 8.5,
    fontWeight: '800',
    letterSpacing: 1,
    marginTop: 5,
  },
});
