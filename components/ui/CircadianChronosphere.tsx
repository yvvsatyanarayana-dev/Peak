import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Line, Path, Text as SvgText } from 'react-native-svg';
import { Sparkles } from 'lucide-react-native';
import { useFocusLock } from '@/context/FocusLockContext';
import { Card } from '@/components/ui/Card';
import { DotGridBackdrop, IndexLabel } from '@/components/ui/HudPrimitives';
import type { TimetableBlock } from '@/types/models';
import { computePrimeTimeProfile, findSuboptimalStudyBlock } from '@/utils/primeTime';
import { parseHHMM } from '@/utils/time';

interface CircadianChronosphereProps {
  blocks: TimetableBlock[];
  selectedDay: number;
  nowMin: number;
  onSelectBlock?: (block: TimetableBlock) => void;
  onOptimizeBlock?: (block: TimetableBlock, targetStartHour: number) => void;
}

const SIZE = 216;
const CX = SIZE / 2;
const CY = SIZE / 2;
const R_RING = 78;

function polarToXY(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function describeArc(cx: number, cy: number, r: number, startMin: number, endMin: number): string {
  const a1 = (startMin / 1440) * 360;
  const a2 = (endMin / 1440) * 360;
  const sweep = Math.max(2, a2 - a1);
  const p1 = polarToXY(cx, cy, r, a1);
  const p2 = polarToXY(cx, cy, r, a1 + sweep);
  const largeArc = sweep > 180 ? 1 : 0;
  return `M ${p1.x.toFixed(2)} ${p1.y.toFixed(2)} A ${r} ${r} 0 ${largeArc} 1 ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`;
}

function fmtHourShort(h: number): string {
  const hh = ((h % 24) + 24) % 24;
  return `${String(hh).padStart(2, '0')}:00`;
}

export const CircadianChronosphere: React.FC<CircadianChronosphereProps> = React.memo(
  function CircadianChronosphere({
    blocks,
    selectedDay,
    nowMin,
    onSelectBlock,
    onOptimizeBlock,
  }) {
    const { theme, db, hapticTap } = useFocusLock();
    const [pickedId, setPickedId] = useState<string | null>(null);

    const dayBlocks = useMemo(
      () =>
        blocks
          .filter((b) => b.day === selectedDay)
          .sort((a, b) => parseHHMM(a.startTime) - parseHHMM(b.startTime)),
      [blocks, selectedDay]
    );

    const profile = useMemo(
      () => computePrimeTimeProfile(db.sessions, db.blockEvents, db.energyLogs),
      [db.sessions, db.blockEvents, db.energyLogs]
    );

    const suboptimal = useMemo(
      () => findSuboptimalStudyBlock(blocks, selectedDay, profile),
      [blocks, selectedDay, profile]
    );

    const pickedBlock = useMemo(
      () => dayBlocks.find((b) => b.id === pickedId) ?? null,
      [dayBlocks, pickedId]
    );

    const nowPos = polarToXY(CX, CY, R_RING, (nowMin / 1440) * 360);
    const peakArcPath = describeArc(
      CX,
      CY,
      R_RING + 12,
      profile.peakStartHour * 60,
      profile.peakEndHour * 60
    );

    const getCatColor = (cat: TimetableBlock['category'], autoBlock: boolean) => {
      if (!autoBlock) return theme.borderStrong;
      switch (cat) {
        case 'study':
          return theme.primary;
        case 'lab':
          return theme.emerald;
        case 'class':
          return theme.cyan;
        case 'work':
          return theme.amber;
        default:
          return theme.textMuted;
      }
    };

    return (
      <Card flush style={{ padding: 14, gap: 10 }}>
        <DotGridBackdrop spacing={14} opacity={0.35} />
        <View style={styles.topRow}>
          <IndexLabel index="24H" label="CIRCADIAN CHRONOSPHERE" />
          <Text style={[styles.peakBadge, { color: theme.emerald }]}>
            PEAK {fmtHourShort(profile.peakStartHour)}–{fmtHourShort(profile.peakEndHour)}
          </Text>
        </View>

        <View style={styles.dialWrap}>
          <Svg width={SIZE} height={SIZE}>
            {/* Base 24h Ring */}
            <Circle
              cx={CX}
              cy={CY}
              r={R_RING}
              stroke={theme.surfaceAlt}
              strokeWidth={12}
              fill="none"
            />

            {/* Prime-Time Halo Arc */}
            <Path
              d={peakArcPath}
              stroke={theme.emerald}
              strokeWidth={3}
              strokeLinecap="round"
              fill="none"
              opacity={0.75}
            />

            {/* Timetable Block Arcs */}
            {dayBlocks.map((b) => {
              const sM = parseHHMM(b.startTime);
              const eM = parseHHMM(b.endTime);
              const effEnd = eM > sM ? eM : 1440;
              const path = describeArc(CX, CY, R_RING, sM, effEnd);
              const col = getCatColor(b.category, b.autoBlock);
              const selected = pickedId === b.id;
              return (
                <Path
                  key={b.id}
                  d={path}
                  stroke={col}
                  strokeWidth={selected ? 15 : 11}
                  strokeLinecap="butt"
                  fill="none"
                  onPress={() => {
                    hapticTap('light');
                    setPickedId(b.id);
                    onSelectBlock?.(b);
                  }}
                />
              );
            })}

            {/* Cardinal Hour Labels */}
            {[
              { h: 0, label: '00' },
              { h: 6, label: '06' },
              { h: 12, label: '12' },
              { h: 18, label: '18' },
            ].map((m) => {
              const p = polarToXY(CX, CY, R_RING - 24, (m.h / 24) * 360);
              return (
                <SvgText
                  key={m.label}
                  x={p.x}
                  y={p.y + 3}
                  fontSize="9"
                  fontWeight="800"
                  fill={theme.textMuted}
                  textAnchor="middle"
                >
                  {m.label}
                </SvgText>
              );
            })}

            {/* Live Time Needle */}
            <Line
              x1={CX}
              y1={CY}
              x2={nowPos.x}
              y2={nowPos.y}
              stroke={theme.danger}
              strokeWidth={1.6}
            />
            <Circle cx={nowPos.x} cy={nowPos.y} r={4} fill={theme.danger} />
            <Circle cx={CX} cy={CY} r={3.5} fill={theme.text} />
          </Svg>

          {/* Center Readout */}
          <View pointerEvents="none" style={styles.centerOverlay}>
            <Text style={[styles.centerBig, { color: theme.text }]}>
              {dayBlocks.length} BLK
            </Text>
            <Text style={[styles.centerSub, { color: theme.textMuted }]}>
              {pickedBlock ? pickedBlock.startTime : `${fmtHourShort(profile.peakStartHour)} PEAK`}
            </Text>
          </View>
        </View>

        {pickedBlock && (
          <View style={[styles.infoBar, { backgroundColor: theme.surfaceAlt, borderColor: theme.border }]}>
            <Text style={[styles.infoTitle, { color: theme.text }]} numberOfLines={1}>
              {pickedBlock.title}
            </Text>
            <Text style={[styles.infoTime, { color: theme.textMuted }]}>
              {pickedBlock.startTime}–{pickedBlock.endTime} · {pickedBlock.category.toUpperCase()}
            </Text>
          </View>
        )}

        {suboptimal && onOptimizeBlock && (
          <Pressable
            onPress={() => {
              hapticTap('success');
              onOptimizeBlock(suboptimal, profile.peakStartHour);
            }}
            style={[
              styles.optBtn,
              { backgroundColor: theme.primarySoft, borderColor: theme.primary },
            ]}
          >
            <Sparkles size={13} color={theme.primary} />
            <Text style={[styles.optTxt, { color: theme.primary }]} numberOfLines={1}>
              Move “{suboptimal.title}” to Prime-Time ({fmtHourShort(profile.peakStartHour)})
            </Text>
          </Pressable>
        )}
      </Card>
    );
  }
);

const styles = StyleSheet.create({
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  peakBadge: {
    fontSize: 9.5,
    fontWeight: '900',
    letterSpacing: 0.8,
  },
  dialWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  centerOverlay: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
  centerBig: {
    fontSize: 15,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
    letterSpacing: -0.4,
  },
  centerSub: {
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.6,
    marginTop: 1,
  },
  infoBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 7,
    gap: 8,
  },
  infoTitle: {
    flex: 1,
    fontSize: 12,
    fontWeight: '800',
  },
  infoTime: {
    fontSize: 10,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  optBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  optTxt: {
    fontSize: 11,
    fontWeight: '800',
  },
});
