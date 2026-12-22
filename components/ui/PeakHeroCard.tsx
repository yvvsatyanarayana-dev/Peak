import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Lock, Shield, ShieldCheck } from 'lucide-react-native';
import { usePeak } from '@/context/PeakContext';
import { getDensityTokens } from '@/constants/theme';
import { Card } from '@/components/ui/Card';
import { MotionView, SpecularSweep } from '@/components/ui/MotionView';
import { DotGridBackdrop, IndexLabel, PulseDot, RegistrationCorners, SegmentedMeter } from '@/components/ui/HudPrimitives';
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
  const { theme, db } = usePeak();
  const density = getDensityTokens(db.settings.cardDensity);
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

  return (
    <MotionView distance={12}>
      <Card
        flush
        inverted={inv}
        borderColor={isLockdown ? theme.danger : undefined}
        onPress={onPressGoal}
      >
      <DotGridBackdrop
        inverted={inv}
        spacing={16}
        opacity={activeHero ? 0.45 : 0.35}
        breathing={activeHero && !isLockdown}
      />
      <RegistrationCorners size={10} inset={11} color={ruleColor} />
      <SpecularSweep inverted={inv} />

      {/* Main Content */}
      <View style={[styles.body, { paddingHorizontal: density.heroPadH, paddingTop: density.heroPadV, paddingBottom: density.heroPadV }]}>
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
          <View style={[styles.stateInline, { borderWidth: 1, borderColor: isLockdown ? 'rgba(229,72,77,0.45)' : ruleColor, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3 }]}>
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
          segments={20}
          height={5}
          inverted={inv}
          style={{ marginTop: 16 }}
        />
      </View>

      {/* Integrated Hairline Footer Bar */}
      <View
        style={[
          styles.footer,
          {
            borderTopColor: ruleColor,
            backgroundColor: inv
              ? theme.isDark
                ? 'rgba(0,0,0,0.08)'
                : 'rgba(0,0,0,0.10)'
              : theme.isDark
              ? 'rgba(255,255,255,0.03)'
              : 'rgba(0,0,0,0.025)',
          },
        ]}
      >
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
  body: {
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 18,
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
    fontSize: 62,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
    letterSpacing: -3.2,
    lineHeight: 65,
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
