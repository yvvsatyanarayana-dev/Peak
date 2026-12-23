import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Minus, Plus } from 'lucide-react-native';
import { usePeak } from '@/context/PeakContext';
import { BentoCell, BentoHousing } from '@/components/ui/Card';

interface StepperCellProps {
  label: string;
  value: number;
  unit?: string;
  min: number;
  max: number;
  step: number;
  onChange: (next: number) => void;
}

export const BentoStepperCell: React.FC<StepperCellProps> = React.memo(function BentoStepperCell({
  label,
  value,
  unit = '',
  min,
  max,
  step,
  onChange,
}) {
  const { theme, hapticTap } = usePeak();

  const adjust = (delta: number) => {
    const next = Math.max(min, Math.min(max, value + delta));
    if (next === value) return;
    hapticTap('light');
    onChange(next);
  };

  return (
    <BentoCell style={{ alignItems: 'center', paddingVertical: 11, paddingHorizontal: 8 }}>
      <Text style={[styles.cellLbl, { color: theme.textMuted }]}>{label}</Text>
      <Text style={[styles.cellVal, { color: theme.text }]}>
        {value}
        <Text style={{ fontSize: 12, fontWeight: '700', color: theme.textSecondary }}>{unit}</Text>
      </Text>
      <View style={styles.btnRow}>
        <Pressable
          onPress={() => adjust(-step)}
          hitSlop={6}
          style={[styles.miniBtn, { backgroundColor: theme.surfaceAlt, borderColor: theme.border }]}
        >
          <Minus size={12} color={theme.text} />
        </Pressable>
        <Pressable
          onPress={() => adjust(step)}
          hitSlop={6}
          style={[styles.miniBtn, { backgroundColor: theme.surfaceAlt, borderColor: theme.border }]}
        >
          <Plus size={12} color={theme.text} />
        </Pressable>
      </View>
    </BentoCell>
  );
});

function parseHHMMToMin(hhmm: string, fallback: number): number {
  const parts = hhmm.split(':').map(Number);
  if (parts.length !== 2 || Number.isNaN(parts[0]) || Number.isNaN(parts[1])) return fallback;
  return Math.max(0, Math.min(1439, parts[0] * 60 + parts[1]));
}

function minToHHMM(totalMin: number): string {
  const wrapped = ((totalMin % 1440) + 1440) % 1440;
  const h = Math.floor(wrapped / 60);
  const m = wrapped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function format12h(hhmm: string, fallbackMin: number): string {
  const total = parseHHMMToMin(hhmm, fallbackMin);
  const h = Math.floor(total / 60);
  const m = total % 60;
  const ampm = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${ampm}`;
}

interface TimeRangeProps {
  startTime: string;
  endTime: string;
  onChangeStart: (next: string) => void;
  onChangeEnd: (next: string) => void;
  stepMin?: number;
}

export const BentoTimeRangePicker: React.FC<TimeRangeProps> = React.memo(function BentoTimeRangePicker({
  startTime,
  endTime,
  onChangeStart,
  onChangeEnd,
  stepMin = 15,
}) {
  const { theme, hapticTap } = usePeak();

  const shiftStart = (delta: number) => {
    hapticTap('light');
    const cur = parseHHMMToMin(startTime, 9 * 60);
    onChangeStart(minToHHMM(cur + delta));
  };

  const shiftEnd = (delta: number) => {
    hapticTap('light');
    const cur = parseHHMMToMin(endTime, 12 * 60);
    onChangeEnd(minToHHMM(cur + delta));
  };

  return (
    <BentoHousing>
      <View style={{ flexDirection: 'row', gap: 1 }}>
        <BentoCell style={{ paddingVertical: 10, paddingHorizontal: 10 }}>
          <Text style={[styles.cellLbl, { color: theme.textMuted }]}>START</Text>
          <Text style={[styles.timeVal, { color: theme.text }]} numberOfLines={1}>
            {format12h(startTime, 9 * 60)}
          </Text>
          <View style={[styles.btnRow, { marginTop: 8 }]}>
            <Pressable
              onPress={() => shiftStart(-stepMin)}
              hitSlop={6}
              style={[styles.wideBtn, { backgroundColor: theme.surfaceAlt, borderColor: theme.border }]}
            >
              <Minus size={12} color={theme.text} />
              <Text style={[styles.btnTxt, { color: theme.textSecondary }]}>{stepMin}m</Text>
            </Pressable>
            <Pressable
              onPress={() => shiftStart(stepMin)}
              hitSlop={6}
              style={[styles.wideBtn, { backgroundColor: theme.surfaceAlt, borderColor: theme.border }]}
            >
              <Plus size={12} color={theme.text} />
              <Text style={[styles.btnTxt, { color: theme.textSecondary }]}>{stepMin}m</Text>
            </Pressable>
          </View>
        </BentoCell>

        <BentoCell style={{ paddingVertical: 10, paddingHorizontal: 10 }}>
          <Text style={[styles.cellLbl, { color: theme.textMuted }]}>END</Text>
          <Text style={[styles.timeVal, { color: theme.text }]} numberOfLines={1}>
            {format12h(endTime, 12 * 60)}
          </Text>
          <View style={[styles.btnRow, { marginTop: 8 }]}>
            <Pressable
              onPress={() => shiftEnd(-stepMin)}
              hitSlop={6}
              style={[styles.wideBtn, { backgroundColor: theme.surfaceAlt, borderColor: theme.border }]}
            >
              <Minus size={12} color={theme.text} />
              <Text style={[styles.btnTxt, { color: theme.textSecondary }]}>{stepMin}m</Text>
            </Pressable>
            <Pressable
              onPress={() => shiftEnd(stepMin)}
              hitSlop={6}
              style={[styles.wideBtn, { backgroundColor: theme.surfaceAlt, borderColor: theme.border }]}
            >
              <Plus size={12} color={theme.text} />
              <Text style={[styles.btnTxt, { color: theme.textSecondary }]}>{stepMin}m</Text>
            </Pressable>
          </View>
        </BentoCell>
      </View>
    </BentoHousing>
  );
});

const styles = StyleSheet.create({
  cellLbl: {
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 1,
  },
  cellVal: {
    fontSize: 21,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
    marginTop: 3,
  },
  timeVal: {
    fontSize: 16,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
    marginTop: 3,
  },
  btnRow: {
    flexDirection: 'row',
    gap: 6,
    marginTop: 7,
  },
  miniBtn: {
    width: 28,
    height: 26,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  wideBtn: {
    flex: 1,
    height: 28,
    borderRadius: 8,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
  },
  btnTxt: {
    fontSize: 10,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
});
