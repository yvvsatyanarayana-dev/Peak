import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, PanResponder, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Line, Path, Text as SvgText } from 'react-native-svg';
import { Minus, Moon, Plus, Sun } from 'lucide-react-native';
import { useNowMinBucket, usePeak } from '@/context/PeakContext';
import { BentoCell, BentoHousing, Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { IndexLabel } from '@/components/ui/HudPrimitives';
import { format12h, isTimeWithinWindow, parseHHMM, todayKey } from '@/utils/time';

interface NightCurfewCardProps {
  showToggle?: boolean;
  index?: string;
}

const DIAL_SIZE = 188;
const CX = DIAL_SIZE / 2;
const CY = DIAL_SIZE / 2;
const RING_R = 72;
const TICKS_24 = Array.from({ length: 24 }, (_, i) => i);

function minToHHMM(min: number): string {
  const wrapped = ((min % 1440) + 1440) % 1440;
  const h = Math.floor(wrapped / 60);
  const m = wrapped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function minToAngle24(min: number): number {
  return (((min % 1440) + 1440) % 1440) * (360 / 1440);
}

function polar(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
}

function describeArc(cx: number, cy: number, r: number, startAngle: number, endAngle: number) {
  let sweep = (endAngle - startAngle + 360) % 360;
  if (sweep < 1) sweep = 1;
  if (sweep > 359.5) sweep = 359.5;
  const start = polar(cx, cy, r, startAngle);
  const end = polar(cx, cy, r, startAngle + sweep);
  const largeArc = sweep > 180 ? '1' : '0';
  return `M ${start.x} ${start.y} A ${r} ${r} 0 ${largeArc} 1 ${end.x} ${end.y}`;
}

export const NightCurfewCard: React.FC<NightCurfewCardProps> = React.memo(function NightCurfewCard({
  showToggle = false,
  index = 'SLEEP',
}) {
  const nowMinBucket = useNowMinBucket();
  const nowMs = nowMinBucket * 60_000;
  const { theme, db, updateSettings, queueDelayedChange, hapticTap } = usePeak();
  const savedStart = db.settings.nightCurfewStart ?? '23:00';
  const savedEnd = db.settings.nightCurfewEnd ?? '07:00';

  const [startMin, setStartMin] = useState(() => parseHHMM(savedStart));
  const [endMin, setEndMin] = useState(() => parseHHMM(savedEnd));
  const [activeHandle, setActiveHandle] = useState<'start' | 'end'>('start');

  useEffect(() => {
    setStartMin(parseHHMM(savedStart));
  }, [savedStart]);

  useEffect(() => {
    setEndMin(parseHHMM(savedEnd));
  }, [savedEnd]);

  const todayStr = todayKey(new Date(nowMs));
  const isLockedForToday =
    !!db.settings.nightCurfewEnabled && db.settings.nightCurfewLastSetDate === todayStr;

  const activeHandleRef = useRef(activeHandle);
  activeHandleRef.current = activeHandle;
  const lockedForTodayRef = useRef(isLockedForToday);
  lockedForTodayRef.current = isLockedForToday;

  const updateFromTouch = (x: number, y: number) => {
    if (lockedForTodayRef.current) return;
    const dx = x - CX;
    const dy = y - CY;
    let deg = (Math.atan2(dy, dx) * 180) / Math.PI + 90;
    if (deg < 0) deg += 360;
    const rawMin = Math.round((deg / 360) * 1440);
    const snapped = (Math.round(rawMin / 15) * 15) % 1440;
    if (activeHandleRef.current === 'start') {
      setStartMin(snapped);
    } else {
      setEndMin(snapped);
    }
  };

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: (evt) => {
          hapticTap('light');
          updateFromTouch(evt.nativeEvent.locationX, evt.nativeEvent.locationY);
        },
        onPanResponderMove: (evt) => {
          updateFromTouch(evt.nativeEvent.locationX, evt.nativeEvent.locationY);
        },
      }),
    [hapticTap]
  );

  const activeShieldReason = (() => {
    if (db.settings.lockdownActive && db.settings.lockdownUntil && db.settings.lockdownUntil > nowMs) {
      return 'Lockdown is active';
    }
    if (db.settings.quickBlockActive && db.settings.quickBlockUntil && db.settings.quickBlockUntil > nowMs) {
      return 'Quick Block is active';
    }
    if (db.settings.nightCurfewEnabled && isTimeWithinWindow(savedStart, savedEnd, new Date(nowMs))) {
      return 'Bedtime Lock is active';
    }
    return null;
  })();

  const applyRange = (s: string, e: string) => {
    if (isLockedForToday) {
      hapticTap('warning');
      Alert.alert(
        'Locked Until Tomorrow',
        'Bedtime Lock can only be set once per day. You can change it again tomorrow.'
      );
      return;
    }
    if (activeShieldReason) {
      Alert.alert('Rule Protected', `${activeShieldReason}. Bedtime schedule cannot be changed right now.`);
      return;
    }
    if (db.settings.delayedChangesEnabled) {
      queueDelayedChange({
        description: `Change Bedtime Lock to ${format12h(s)}–${format12h(e)}`,
        actionType: 'update_settings',
        payloadJson: JSON.stringify({
          patch: { nightCurfewStart: s, nightCurfewEnd: e, nightCurfewLastSetDate: todayStr },
        }),
        delayHours: 24,
      });
      Alert.alert(
        '24h Delay Queued',
        `Bedtime Lock will update to ${format12h(s)} – ${format12h(e)} after 24 hours.`
      );
      return;
    }
    hapticTap('success');
    updateSettings({
      nightCurfewEnabled: true,
      nightCurfewStart: s,
      nightCurfewEnd: e,
      nightCurfewLastSetDate: todayStr,
    });
    Alert.alert(
      'Bedtime Saved',
      `Bedtime Lock set to ${format12h(s)} – ${format12h(e)} and locked until tomorrow.`
    );
  };

  const startHHMM = minToHHMM(startMin);
  const endHHMM = minToHHMM(endMin);
  const durationMin = ((endMin - startMin + 1440) % 1440) || 480;
  const durH = Math.floor(durationMin / 60);
  const durM = durationMin % 60;
  const durLabel = durM === 0 ? `${durH}H` : `${durH}H ${durM}M`;
  const isDirty = startHHMM !== savedStart || endHHMM !== savedEnd;

  const startAngle = minToAngle24(startMin);
  const endAngle = minToAngle24(endMin);
  const startPt = polar(CX, CY, RING_R, startAngle);
  const endPt = polar(CX, CY, RING_R, endAngle);

  const adjustActive = (deltaMin: number) => {
    if (isLockedForToday) {
      hapticTap('warning');
      Alert.alert(
        'Locked Until Tomorrow',
        'Bedtime Lock was already set today. You can adjust it again tomorrow.'
      );
      return;
    }
    hapticTap('light');
    if (activeHandle === 'start') {
      setStartMin((v) => ((v + deltaMin) % 1440 + 1440) % 1440);
    } else {
      setEndMin((v) => ((v + deltaMin) % 1440 + 1440) % 1440);
    }
  };

  return (
    <Card style={{ marginTop: 10, gap: 12 }}>
      {/* Header */}
      <View style={styles.rowBetween}>
        <View style={{ flex: 1 }}>
          <IndexLabel index={index} label="BEDTIME LOCK" />
          <Text style={{ fontSize: 11, color: theme.textMuted, marginTop: 3 }}>
            {isLockedForToday
              ? `Locked until tomorrow · ${format12h(savedStart)} – ${format12h(savedEnd)}`
              : db.settings.nightCurfewEnabled
              ? `Active ${format12h(savedStart)} – ${format12h(savedEnd)} daily`
              : `Off · Default ${format12h(savedStart)} – ${format12h(savedEnd)}`}
          </Text>
        </View>
        {showToggle && (
          <Pressable
            onPress={() => {
              if (isLockedForToday) {
                hapticTap('warning');
                Alert.alert(
                  'Locked Until Tomorrow',
                  'Bedtime Lock was already set today. You can change it again tomorrow.'
                );
                return;
              }
              if (db.settings.nightCurfewEnabled && activeShieldReason) {
                Alert.alert('Rule Protected', `${activeShieldReason}. Bedtime Lock cannot be turned off until morning.`);
                return;
              }
              if (db.settings.nightCurfewEnabled && db.settings.delayedChangesEnabled) {
                queueDelayedChange({
                  description: 'Turn off Bedtime Lock',
                  actionType: 'update_settings',
                  payloadJson: JSON.stringify({ patch: { nightCurfewEnabled: false } }),
                  delayHours: 24,
                });
                Alert.alert('24h Delay Queued', 'Turning off Bedtime Lock will take effect after 24 hours.');
                return;
              }
              hapticTap('light');
              const nextOn = !db.settings.nightCurfewEnabled;
              updateSettings({
                nightCurfewEnabled: nextOn,
                ...(nextOn ? { nightCurfewLastSetDate: todayStr } : {}),
              });
            }}
            style={[
              styles.togglePill,
              {
                backgroundColor: db.settings.nightCurfewEnabled ? theme.primary : theme.surfaceAlt,
                borderColor: db.settings.nightCurfewEnabled ? theme.primary : theme.border,
              },
            ]}
          >
            <Text
              style={{
                fontSize: 10,
                fontWeight: '900',
                color: db.settings.nightCurfewEnabled ? theme.primaryText : theme.textSecondary,
              }}
            >
              {db.settings.nightCurfewEnabled ? 'ON' : 'OFF'}
            </Text>
          </Pressable>
        )}
      </View>

      {/* Interactive 24-Hour Sleep Clock Dial */}
      <View style={styles.clockSection}>
        <View style={styles.dialContainer} {...panResponder.panHandlers}>
          <Svg width={DIAL_SIZE} height={DIAL_SIZE}>
            <Circle
              cx={CX}
              cy={CY}
              r={RING_R}
              stroke={theme.surfaceAlt}
              strokeWidth={12}
              fill="none"
            />
            {TICKS_24.map((hr) => {
              const isCard = hr % 6 === 0;
              const p1 = polar(CX, CY, RING_R + 10, hr * 15);
              const p2 = polar(CX, CY, RING_R + (isCard ? 16 : 13), hr * 15);
              return (
                <Line
                  key={hr}
                  x1={p1.x}
                  y1={p1.y}
                  x2={p2.x}
                  y2={p2.y}
                  stroke={isCard ? theme.textSecondary : theme.borderStrong}
                  strokeWidth={isCard ? 1.6 : 1}
                  strokeOpacity={isCard ? 0.8 : 0.45}
                />
              );
            })}
            {[
              { deg: 0, lbl: '12A' },
              { deg: 90, lbl: '6A' },
              { deg: 180, lbl: '12P' },
              { deg: 270, lbl: '6P' },
            ].map((c) => {
              const pt = polar(CX, CY, RING_R - 20, c.deg);
              return (
                <SvgText
                  key={c.lbl}
                  x={pt.x}
                  y={pt.y + 3}
                  fill={theme.textMuted}
                  fontSize={8.5}
                  fontWeight="800"
                  textAnchor="middle"
                >
                  {c.lbl}
                </SvgText>
              );
            })}
            <Path
              d={describeArc(CX, CY, RING_R, startAngle, endAngle)}
              stroke={theme.accent}
              strokeWidth={12}
              strokeLinecap="round"
              fill="none"
            />
            {/* Start (Bedtime) & End (Wake) Handles */}
            <Circle
              cx={startPt.x}
              cy={startPt.y}
              r={activeHandle === 'start' ? 8 : 6}
              fill={activeHandle === 'start' ? theme.primary : theme.surface}
              stroke={theme.accent}
              strokeWidth={2}
            />
            <Circle
              cx={endPt.x}
              cy={endPt.y}
              r={activeHandle === 'end' ? 8 : 6}
              fill={activeHandle === 'end' ? theme.primary : theme.surface}
              stroke={theme.accent}
              strokeWidth={2}
            />
          </Svg>
          <View style={styles.dialCenter} pointerEvents="none">
            <Text style={[styles.dialDur, { color: theme.text }]}>{durLabel}</Text>
            <Text style={[styles.dialSub, { color: theme.textMuted }]}>SLEEP</Text>
          </View>
        </View>
      </View>

      {/* Bedtime & Wake Bento Selector */}
      <BentoHousing>
        <View style={{ flexDirection: 'row', gap: 1 }}>
          <BentoCell
            inverted={activeHandle === 'start'}
            onPress={() => {
              hapticTap('light');
              setActiveHandle('start');
            }}
            style={{ paddingVertical: 11 }}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
              <Moon size={12} color={activeHandle === 'start' ? theme.primaryText : theme.accent} />
              <Text
                style={{
                  fontSize: 9,
                  fontWeight: '800',
                  letterSpacing: 1,
                  color: activeHandle === 'start' ? theme.primaryText : theme.textMuted,
                  opacity: activeHandle === 'start' ? 0.78 : 1,
                }}
              >
                BEDTIME
              </Text>
            </View>
            <Text
              style={{
                fontSize: 15,
                fontWeight: '900',
                fontVariant: ['tabular-nums'],
                color: activeHandle === 'start' ? theme.primaryText : theme.text,
                marginTop: 3,
              }}
            >
              {format12h(startHHMM)}
            </Text>
          </BentoCell>

          <BentoCell
            inverted={activeHandle === 'end'}
            onPress={() => {
              hapticTap('light');
              setActiveHandle('end');
            }}
            style={{ paddingVertical: 11 }}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
              <Sun size={12} color={activeHandle === 'end' ? theme.primaryText : theme.accent} />
              <Text
                style={{
                  fontSize: 9,
                  fontWeight: '800',
                  letterSpacing: 1,
                  color: activeHandle === 'end' ? theme.primaryText : theme.textMuted,
                  opacity: activeHandle === 'end' ? 0.78 : 1,
                }}
              >
                WAKE UP
              </Text>
            </View>
            <Text
              style={{
                fontSize: 15,
                fontWeight: '900',
                fontVariant: ['tabular-nums'],
                color: activeHandle === 'end' ? theme.primaryText : theme.text,
                marginTop: 3,
              }}
            >
              {format12h(endHHMM)}
            </Text>
          </BentoCell>
        </View>
      </BentoHousing>

      {/* Fine ±15m Adjust + Save */}
      <View style={styles.actionRow}>
        <Pressable
          onPress={() => adjustActive(-15)}
          style={[styles.stepBtn, { backgroundColor: theme.surfaceAlt, borderColor: theme.border }]}
          accessibilityLabel="Minus 15 minutes"
        >
          <Minus size={14} color={theme.text} />
          <Text style={[styles.stepTxt, { color: theme.text }]}>15m</Text>
        </Pressable>
        <Pressable
          onPress={() => adjustActive(15)}
          style={[styles.stepBtn, { backgroundColor: theme.surfaceAlt, borderColor: theme.border }]}
          accessibilityLabel="Plus 15 minutes"
        >
          <Plus size={14} color={theme.text} />
          <Text style={[styles.stepTxt, { color: theme.text }]}>15m</Text>
        </Pressable>
        <Button
          title={isLockedForToday ? 'Locked Today' : isDirty ? 'Save Hours' : 'Apply'}
          compact
          variant={isLockedForToday ? 'secondary' : 'primary'}
          style={{ flex: 1, opacity: isLockedForToday ? 0.6 : 1 }}
          onPress={() => {
            if (startHHMM === endHHMM) {
              Alert.alert('Invalid Range', 'Bedtime and wake time must be different.');
              return;
            }
            applyRange(startHHMM, endHHMM);
          }}
        />
      </View>
    </Card>
  );
});

const styles = StyleSheet.create({
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  togglePill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
  clockSection: {
    alignItems: 'center',
    gap: 4,
  },
  dialContainer: {
    width: DIAL_SIZE,
    height: DIAL_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dialCenter: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dialDur: {
    fontSize: 20,
    fontWeight: '900',
    letterSpacing: -0.6,
    fontVariant: ['tabular-nums'],
  },
  dialSub: {
    fontSize: 8.5,
    fontWeight: '800',
    letterSpacing: 1.4,
    marginTop: 1,
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  stepBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    height: 36,
    paddingHorizontal: 11,
    borderRadius: 10,
    borderWidth: 1,
  },
  stepTxt: {
    fontSize: 11,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
});
