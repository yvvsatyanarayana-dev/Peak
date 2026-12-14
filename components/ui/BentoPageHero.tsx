import React, { useEffect, useState } from 'react';
import { Animated, Easing, Platform, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Line, Polygon } from 'react-native-svg';
import { useFocusLock } from '@/context/FocusLockContext';
import { Card } from '@/components/ui/Card';
import { MotionView, SpecularSweep } from '@/components/ui/MotionView';
import { DotGridBackdrop, IndexLabel, PulseDot, SegmentedMeter } from '@/components/ui/HudPrimitives';

interface HeroStat {
  label: string;
  value: string;
}

interface BentoPageHeroProps {
  index: string;
  eyebrow: string;
  pillText: string;
  headline: string;
  subtitle?: string;
  inverted?: boolean;
  danger?: boolean;
  progress?: number;
  stats: HeroStat[];
  rightSlot?: React.ReactNode;
}

/**
 * Unified architectural Bento hero matching PeakHeroCard:
 * etched mountain wireframe + dot-matrix backdrop + status pill +
 * monumental readout + integrated hairline footer.
 */
export const BentoPageHero: React.FC<BentoPageHeroProps> = React.memo(function BentoPageHero({
  index,
  eyebrow,
  pillText,
  headline,
  subtitle,
  inverted = true,
  danger = false,
  progress,
  stats,
  rightSlot,
}) {
  const { theme } = useFocusLock();
  const [etchDrift] = useState(() => new Animated.Value(0));

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(etchDrift, {
          toValue: -3,
          duration: 2800,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: Platform.OS !== 'web',
        }),
        Animated.timing(etchDrift, {
          toValue: 3,
          duration: 2800,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: Platform.OS !== 'web',
        }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [etchDrift]);

  const inv = inverted && !danger;
  const fg = danger ? theme.text : inv ? theme.primaryText : theme.text;
  const fgMuted = danger
    ? theme.textSecondary
    : inv
    ? theme.isDark
      ? 'rgba(0,0,0,0.62)'
      : 'rgba(255,255,255,0.68)'
    : theme.textMuted;
  const ruleColor = danger
    ? 'rgba(229,72,77,0.35)'
    : inv
    ? theme.isDark
      ? 'rgba(0,0,0,0.12)'
      : 'rgba(255,255,255,0.18)'
    : theme.border;
  const etchStroke = inv
    ? theme.isDark
      ? 'rgba(0,0,0,0.08)'
      : 'rgba(255,255,255,0.09)'
    : theme.isDark
    ? 'rgba(255,255,255,0.05)'
    : 'rgba(9,9,11,0.045)';

  return (
    <MotionView distance={12}>
      <Card
        flush
        inverted={inv}
        borderColor={danger ? theme.danger : undefined}
        style={{ marginTop: 8 }}
      >
      <DotGridBackdrop inverted={inv} spacing={14} opacity={0.8} />
      <SpecularSweep inverted={inv} />

      <Animated.View pointerEvents="none" style={[styles.etch, { transform: [{ translateY: etchDrift }] }]}>
        <Svg width={180} height={122} viewBox="0 0 180 122">
          <Polygon points="8,122 96,12 174,122" fill="none" stroke={etchStroke} strokeWidth={1.3} />
          <Polygon points="44,122 96,56 144,122" fill="none" stroke={etchStroke} strokeWidth={0.9} />
          <Polygon points="70,122 96,86 122,122" fill="none" stroke={etchStroke} strokeWidth={0.7} />
          <Line x1="96" y1="12" x2="96" y2="122" stroke={etchStroke} strokeWidth={0.9} strokeDasharray="3 4" />
          <Line x1="28" y1="90" x2="160" y2="90" stroke={etchStroke} strokeWidth={0.6} strokeDasharray="2 5" />
          <Circle cx={96} cy={12} r={2.8} fill={fg} opacity={0.35} />
        </Svg>
      </Animated.View>

      <View style={styles.body}>
        <View style={styles.topRow}>
          <View style={styles.leftRow}>
            <PulseDot size={5} active={inv || danger} color={danger ? theme.danger : fg} />
            <IndexLabel index={index} label={eyebrow} inverted={inv} />
          </View>
          <Text style={[styles.statusTxt, { color: danger ? theme.danger : fgMuted }]}>
            {pillText}
          </Text>
        </View>

        <View style={styles.midRow}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.headline, { color: fg }]} numberOfLines={1} adjustsFontSizeToFit>
              {headline}
            </Text>
            {subtitle ? (
              <Text style={[styles.sub, { color: fgMuted }]} numberOfLines={1}>
                {subtitle}
              </Text>
            ) : null}
          </View>
          {rightSlot}
        </View>

        {typeof progress === 'number' && (
          <>
            <SegmentedMeter
              value={progress}
              segments={20}
              height={5}
              inverted={inv}
              style={{ marginTop: 12 }}
            />
            <View style={styles.rulerRow}>
              {Array.from({ length: 21 }, (_, idx) => (
                <View
                  key={idx}
                  style={{
                    width: 1,
                    height: idx % 5 === 0 ? 6 : 3,
                    backgroundColor: ruleColor,
                    opacity: idx % 5 === 0 ? 1 : 0.55,
                  }}
                />
              ))}
            </View>
          </>
        )}
      </View>

      <View style={[styles.footer, { borderTopColor: ruleColor }]}>
        {stats.map((s, idx) => (
          <React.Fragment key={s.label}>
            {idx > 0 && <View style={[styles.fDiv, { backgroundColor: ruleColor }]} />}
            <View style={styles.fCell}>
              <Text style={[styles.fLbl, { color: fgMuted }]}>{s.label}</Text>
              <Text style={[styles.fVal, { color: fg }]}>{s.value}</Text>
            </View>
          </React.Fragment>
        ))}
      </View>
      </Card>
    </MotionView>
  );
});

const styles = StyleSheet.create({
  etch: {
    position: 'absolute',
    right: -14,
    bottom: 26,
  },
  body: {
    paddingHorizontal: 18,
    paddingTop: 15,
    paddingBottom: 13,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  leftRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  statusTxt: {
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 1.4,
  },
  midRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: 12,
  },
  headline: {
    fontSize: 46,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
    letterSpacing: -2.4,
    lineHeight: 49,
  },
  sub: {
    fontSize: 11.5,
    fontWeight: '600',
    marginTop: 3,
  },
  rulerRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    marginTop: 6,
    paddingHorizontal: 1,
  },
  footer: {
    flexDirection: 'row',
    borderTopWidth: 1,
    alignItems: 'stretch',
  },
  fDiv: {
    width: 1,
  },
  fCell: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 11,
  },
  fLbl: {
    fontSize: 8,
    fontWeight: '800',
    letterSpacing: 1.2,
  },
  fVal: {
    fontSize: 13,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
    marginTop: 2,
  },
});
