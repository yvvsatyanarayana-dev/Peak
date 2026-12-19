import React, { useRef, useState } from 'react';
import { Animated, Platform, Pressable, StyleSheet, Text, View, ViewStyle } from 'react-native';
import { Cpu, RotateCw } from 'lucide-react-native';
import { useFocusLock } from '@/context/FocusLockContext';
import { DotGridBackdrop, IndexLabel, PulseDot } from '@/components/ui/HudPrimitives';

export interface TelemetryMetricRow {
  label: string;
  value: string;
}

interface FlipTelemetryCardProps {
  children: React.ReactNode;
  backIndex?: string;
  backTitle: string;
  metrics: TelemetryMetricRow[];
  footerNote?: string;
  style?: ViewStyle;
}

export const FlipTelemetryCard: React.FC<FlipTelemetryCardProps> = React.memo(
  function FlipTelemetryCard({
    children,
    backIndex = 'PCB',
    backTitle,
    metrics,
    footerNote,
    style,
  }) {
    const { theme, hapticTap } = useFocusLock();
    const [flipped, setFlipped] = useState(false);
    const anim = useRef(new Animated.Value(0)).current;

    const toggleFlip = () => {
      const next = !flipped;
      setFlipped(next);
      hapticTap('light');
      Animated.spring(anim, {
        toValue: next ? 1 : 0,
        stiffness: 220,
        damping: 22,
        mass: 0.75,
        useNativeDriver: Platform.OS !== 'web',
      }).start();
    };

    const frontRotate = anim.interpolate({
      inputRange: [0, 1],
      outputRange: ['0deg', '180deg'],
    });
    const backRotate = anim.interpolate({
      inputRange: [0, 1],
      outputRange: ['180deg', '360deg'],
    });
    const frontOpacity = anim.interpolate({
      inputRange: [0, 0.49, 0.5, 1],
      outputRange: [1, 1, 0, 0],
    });
    const backOpacity = anim.interpolate({
      inputRange: [0, 0.49, 0.5, 1],
      outputRange: [0, 0, 1, 1],
    });

    return (
      <View style={[styles.container, style]}>
        {/* Front Face */}
        <Animated.View
          pointerEvents={flipped ? 'none' : 'auto'}
          style={[
            styles.face,
            {
              opacity: frontOpacity,
              transform: [{ perspective: 1000 }, { rotateY: frontRotate }],
            },
          ]}
        >
          {children}
          <Pressable
            onPress={toggleFlip}
            hitSlop={10}
            accessibilityLabel="Flip card for telemetry"
            style={[
              styles.flipBtn,
              {
                backgroundColor: theme.surfaceAlt,
                borderColor: theme.border,
              },
            ]}
          >
            <RotateCw size={10} color={theme.textMuted} />
          </Pressable>
        </Animated.View>

        {/* Backplate Telemetry Face */}
        <Animated.View
          pointerEvents={flipped ? 'auto' : 'none'}
          style={[
            styles.backFace,
            {
              opacity: backOpacity,
              backgroundColor: theme.bgElevated,
              borderColor: theme.borderStrong,
              transform: [{ perspective: 1000 }, { rotateY: backRotate }],
            },
          ]}
        >
          <DotGridBackdrop spacing={12} opacity={0.5} />
          <View style={styles.backInner}>
            <View style={styles.backHead}>
              <View style={styles.backHeadLeft}>
                <PulseDot size={5} active color={theme.primary} />
                <IndexLabel index={backIndex} label={backTitle} />
              </View>
              <Pressable
                onPress={toggleFlip}
                hitSlop={10}
                style={[
                  styles.flipBtnInline,
                  { backgroundColor: theme.primary, borderColor: theme.primary },
                ]}
              >
                <Cpu size={10} color={theme.primaryText} />
                <Text style={[styles.flipTxt, { color: theme.primaryText }]}>FRONT</Text>
              </Pressable>
            </View>

            <View style={styles.grid}>
              {metrics.map((m) => (
                <View
                  key={m.label}
                  style={[
                    styles.cell,
                    { backgroundColor: theme.surfaceAlt, borderColor: theme.border },
                  ]}
                >
                  <Text style={[styles.cellLbl, { color: theme.textMuted }]}>{m.label}</Text>
                  <Text style={[styles.cellVal, { color: theme.text }]} numberOfLines={1}>
                    {m.value}
                  </Text>
                </View>
              ))}
            </View>

            {!!footerNote && (
              <Text style={[styles.footerNote, { color: theme.textMuted }]} numberOfLines={1}>
                {footerNote}
              </Text>
            )}
          </View>
        </Animated.View>
      </View>
    );
  }
);

const styles = StyleSheet.create({
  container: {
    position: 'relative',
  },
  face: {
    backfaceVisibility: 'hidden',
  },
  backFace: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderRadius: 20,
    borderWidth: 1,
    overflow: 'hidden',
    backfaceVisibility: 'hidden',
  },
  backInner: {
    flex: 1,
    padding: 13,
    justifyContent: 'space-between',
  },
  backHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  backHeadLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  flipBtn: {
    position: 'absolute',
    bottom: 8,
    right: 8,
    width: 22,
    height: 22,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  flipBtnInline: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
  },
  flipTxt: {
    fontSize: 8.5,
    fontWeight: '900',
    letterSpacing: 0.7,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  cell: {
    minWidth: '47%',
    flex: 1,
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 9,
    paddingVertical: 6,
  },
  cellLbl: {
    fontSize: 8,
    fontWeight: '800',
    letterSpacing: 0.9,
  },
  cellVal: {
    fontSize: 13,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
    marginTop: 1,
  },
  footerNote: {
    fontSize: 9.5,
    fontWeight: '700',
    letterSpacing: 0.4,
  },
});
