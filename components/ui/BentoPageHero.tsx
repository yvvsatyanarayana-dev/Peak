import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { usePeak } from '@/context/PeakContext';
import { getDensityTokens } from '@/constants/theme';
import { Card } from '@/components/ui/Card';
import { MotionView, SpecularSweep } from '@/components/ui/MotionView';
import { DotGridBackdrop, IndexLabel, PulseDot, RegistrationCorners, SegmentedMeter } from '@/components/ui/HudPrimitives';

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
  const { theme, db } = usePeak();
  const density = getDensityTokens(db.settings.cardDensity);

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

  return (
    <MotionView distance={12}>
      <Card
        flush
        inverted={inv}
        borderColor={danger ? theme.danger : undefined}
        style={{ marginTop: 8 }}
      >
      <DotGridBackdrop inverted={inv} spacing={16} opacity={0.35} />
      <RegistrationCorners size={9} inset={10} color={ruleColor} />
      <SpecularSweep inverted={inv} />

      <View style={[styles.body, { paddingHorizontal: density.heroPadH, paddingTop: density.heroPadV, paddingBottom: density.heroPadV - 2 }]}>
        <View style={styles.topRow}>
          <View style={styles.leftRow}>
            <PulseDot size={5} active={inv || danger} color={danger ? theme.danger : fg} />
            <IndexLabel index={index} label={eyebrow} inverted={inv} />
          </View>
          <View style={[styles.statusPill, { borderColor: danger ? 'rgba(229,72,77,0.45)' : ruleColor }]}>
            <Text style={[styles.statusTxt, { color: danger ? theme.danger : fgMuted }]}>
              {pillText}
            </Text>
          </View>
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
          <SegmentedMeter
            value={progress}
            segments={18}
            height={5}
            inverted={inv}
            style={{ marginTop: 14 }}
          />
        )}
      </View>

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
        {stats.map((s, idx) => (
          <React.Fragment key={s.label}>
            {idx > 0 && <View style={[styles.fDiv, { backgroundColor: ruleColor }]} />}
            <View style={[styles.fCell, { paddingVertical: density.footerPadV }]}>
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
  body: {
    paddingHorizontal: 20,
    paddingTop: 18,
    paddingBottom: 16,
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
  statusPill: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  statusTxt: {
    fontSize: 8.5,
    fontWeight: '900',
    letterSpacing: 1.3,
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
    letterSpacing: -2.2,
    lineHeight: 51,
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
