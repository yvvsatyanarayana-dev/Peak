import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Line, Polygon } from 'react-native-svg';
import { Lock, Shield, ShieldCheck } from 'lucide-react-native';
import { useFocusLock } from '@/context/FocusLockContext';
import { Card } from '@/components/ui/Card';
import { MotionView } from '@/components/ui/MotionView';
import { DotGridBackdrop, IndexLabel, PulseDot, SegmentedMeter } from '@/components/ui/HudPrimitives';
import { ProgressRing } from '@/components/ui/ProgressRing';

interface PeakHeroCardProps {
  activeHero: boolean;
  isLockdown: boolean;
  statusLabel: string;
  clockText: string;
  subText: string;
  progress: number;
  goalMinutes: number;
  enabledRules: number;
  streakDays: number;
  level: number;
  onPressGoal?: () => void;
}

/**
 * Signature architectural Peak Bento hero module:
 * etched geometric mountain silhouette + dot-matrix backdrop +
 * monumental 58px readout + live hairline status footer.
 */
export const PeakHeroCard: React.FC<PeakHeroCardProps> = React.memo(function PeakHeroCard({
  activeHero,
  isLockdown,
  statusLabel,
  clockText,
  subText,
  progress,
  goalMinutes,
  enabledRules,
  streakDays,
  level,
  onPressGoal,
}) {
  const { theme } = useFocusLock();
  const inv = activeHero && !isLockdown;
  const fg = isLockdown ? theme.text : inv ? theme.primaryText : theme.text;
  const fgMuted = isLockdown
    ? theme.textSecondary
    : inv
    ? theme.isDark
      ? 'rgba(0,0,0,0.62)'
      : 'rgba(255,255,255,0.68)'
    : theme.textMuted;
  const ruleColor = isLockdown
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
        borderColor={isLockdown ? theme.danger : undefined}
        onPress={onPressGoal}
      >
      <DotGridBackdrop inverted={inv} spacing={14} opacity={0.85} />

      {/* Subtle etched mountain wireframe matching Peak icon geometry */}
      <View pointerEvents="none" style={styles.peakEtch}>
        <Svg width={216} height={144} viewBox="0 0 216 144">
          <Polygon
            points="10,144 114,12 210,144"
            fill="none"
            stroke={etchStroke}
            strokeWidth={1.4}
          />
          <Polygon
            points="52,144 114,62 174,144"
            fill="none"
            stroke={etchStroke}
            strokeWidth={0.95}
          />
          <Polygon
            points="82,144 114,100 146,144"
            fill="none"
            stroke={etchStroke}
            strokeWidth={0.7}
          />
          <Line x1="114" y1="12" x2="114" y2="144" stroke={etchStroke} strokeWidth={0.9} strokeDasharray="3 4" />
          <Line x1="34" y1="104" x2="192" y2="104" stroke={etchStroke} strokeWidth={0.6} strokeDasharray="2 5" />
          <Circle cx={114} cy={12} r={3} fill={fg} opacity={0.35} />
        </Svg>
      </View>

      {/* Main Content */}
      <View style={styles.body}>
        {/* Top Row: Status + Hardware Icon */}
        <View style={styles.topRow}>
          <View style={styles.statusLeft}>
            <PulseDot
              size={5}
              active={activeHero || isLockdown}
              color={isLockdown ? theme.danger : fg}
            />
            <IndexLabel index="00" label={statusLabel} inverted={inv} />
          </View>
          <View style={styles.stateInline}>
            {isLockdown ? (
              <Lock size={11} color={theme.danger} />
            ) : inv ? (
              <ShieldCheck size={11} color={fg} />
            ) : (
              <Shield size={11} color={fgMuted} />
            )}
            <Text style={[styles.stateTxt, { color: isLockdown ? theme.danger : fgMuted }]}>
              {isLockdown ? 'LOCKED' : inv ? 'LIVE' : 'READY'}
            </Text>
          </View>
        </View>

        {/* Middle Asymmetric Readout: 58px Clock + Embedded Goal Ring */}
        <View style={styles.midRow}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.clock, { color: fg }]} numberOfLines={1} adjustsFontSizeToFit>
              {clockText}
            </Text>
            <Text style={[styles.sub, { color: fgMuted }]} numberOfLines={1}>
              {subText}
            </Text>
          </View>
          <View style={styles.ringWrap}>
            <ProgressRing
              size={76}
              strokeWidth={6}
              progress={progress}
              color={isLockdown ? theme.danger : fg}
              trackColor={
                inv
                  ? theme.isDark
                    ? 'rgba(0,0,0,0.12)'
                    : 'rgba(255,255,255,0.20)'
                  : theme.surfaceAlt
              }
            >
              <Text style={[styles.ringPct, { color: fg }]}>
                {Math.round(progress * 100)}%
              </Text>
            </ProgressRing>
          </View>
        </View>

        <SegmentedMeter
          value={progress}
          segments={24}
          height={5}
          inverted={inv}
          style={{ marginTop: 14 }}
        />

        {/* Precision Hardware Coordinate Ruler (5% increments) */}
        <View style={styles.rulerRow}>
          {Array.from({ length: 21 }, (_, idx) => (
            <View
              key={idx}
              style={{
                width: 1,
                height: idx % 5 === 0 ? 7 : 3.5,
                backgroundColor: ruleColor,
                opacity: idx % 5 === 0 ? 1 : 0.6,
              }}
            />
          ))}
        </View>
      </View>

      {/* Integrated Hairline Footer Bar */}
      <View style={[styles.footer, { borderTopColor: ruleColor }]}>
        {[
          { lbl: 'RULES', val: String(enabledRules) },
          { lbl: 'GOAL', val: `${goalMinutes}M` },
          { lbl: 'STREAK', val: `${streakDays}D` },
          { lbl: 'LEVEL', val: `LV ${level}` },
        ].map((item, idx) => (
          <React.Fragment key={item.lbl}>
            {idx > 0 && <View style={[styles.fDiv, { backgroundColor: ruleColor }]} />}
            <View style={styles.fCell}>
              <Text style={[styles.fLbl, { color: fgMuted }]}>{item.lbl}</Text>
              <Text style={[styles.fVal, { color: fg }]}>{item.val}</Text>
            </View>
          </React.Fragment>
        ))}
      </View>
      </Card>
    </MotionView>
  );
});

const styles = StyleSheet.create({
  peakEtch: {
    position: 'absolute',
    right: -18,
    bottom: 28,
  },
  body: {
    paddingHorizontal: 18,
    paddingTop: 16,
    paddingBottom: 14,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  statusLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  stateInline: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  stateTxt: {
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 1.4,
  },
  midRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: 14,
  },
  clock: {
    fontSize: 58,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
    letterSpacing: -3,
    lineHeight: 62,
  },
  sub: {
    fontSize: 12,
    fontWeight: '600',
    marginTop: 2,
  },
  ringWrap: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  ringPct: {
    fontSize: 16,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
  },
  rulerRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    marginTop: 7,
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
