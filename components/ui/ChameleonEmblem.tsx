import React from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Path, Polygon } from 'react-native-svg';
import { useNowMinBucket, usePeak } from '@/context/PeakContext';

export type ChameleonState = 'idle' | 'locked' | 'broken';

interface ChameleonEmblemProps {
  size?: number;
}

/**
 * Dynamic Chameleon Peak Emblem (#1):
 * Automatically morphs based on your live state:
 * - idle: calm monochrome summit contour
 * - locked: stark inverted white shield summit during Lockdown / Quick Block
 * - broken: muted split summit when a previous streak was lost
 */
export const ChameleonEmblem: React.FC<ChameleonEmblemProps> = React.memo(
  function ChameleonEmblem({ size = 34 }) {
    const nowMinBucket = useNowMinBucket();
    const nowMs = nowMinBucket * 60_000;
    const { theme, db } = usePeak();
    const isLocked =
      (db.settings.lockdownActive && !!db.settings.lockdownUntil && db.settings.lockdownUntil > nowMs) ||
      (db.settings.quickBlockActive && !!db.settings.quickBlockUntil && db.settings.quickBlockUntil > nowMs);
    const isBroken = !isLocked && db.streak.best >= 3 && db.streak.current === 0;

    const state: ChameleonState = isLocked ? 'locked' : isBroken ? 'broken' : 'idle';
    const bg =
      state === 'locked'
        ? theme.primary
        : theme.surfaceAlt;
    const stroke =
      state === 'locked'
        ? theme.primaryText
        : state === 'broken'
        ? theme.textMuted
        : theme.text;
    const border =
      state === 'locked'
        ? theme.primary
        : theme.borderStrong;

    return (
      <View
        style={[
          styles.badge,
          {
            width: size,
            height: size,
            borderRadius: Math.round(size * 0.28),
            backgroundColor: bg,
            borderColor: border,
          },
        ]}
      >
        <Svg width={size * 0.62} height={size * 0.62} viewBox="0 0 24 24">
          {state === 'broken' ? (
            <>
              <Path d="M3 19L11 5L12 10L10.5 14L13 19H3Z" fill="none" stroke={stroke} strokeWidth={1.8} strokeLinejoin="round" />
              <Path d="M13 5L21 19H15L12.5 14L14 10L13 5Z" fill="none" stroke={stroke} strokeWidth={1.8} strokeLinejoin="round" />
            </>
          ) : state === 'locked' ? (
            <>
              <Polygon points="12,3 21,19 3,19" fill={stroke} />
              <Path d="M9.5 14H14.5M12 11.5V16.5" stroke={bg} strokeWidth={1.8} strokeLinecap="round" />
            </>
          ) : (
            <>
              <Polygon points="12,4 21,19 3,19" fill="none" stroke={stroke} strokeWidth={1.8} strokeLinejoin="round" />
              <Polygon points="12,10 17,19 7,19" fill="none" stroke={stroke} strokeWidth={1.4} strokeLinejoin="round" opacity={0.65} />
            </>
          )}
        </Svg>
      </View>
    );
  }
);

const styles = StyleSheet.create({
  badge: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
});
