import React, { useMemo, useRef, useState } from 'react';
import { LayoutChangeEvent, PanResponder, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { SlidersHorizontal } from 'lucide-react-native';
import { usePeak } from '@/context/PeakContext';
import { ACCENT_PRESETS, AccentPresetId } from '@/constants/theme';

interface AccentSwatchBarProps {
  value: AccentPresetId;
  onChange: (next: AccentPresetId) => void;
}

type ToneMode = 'vivid' | 'soft' | 'deep';

function hslToHex(h: number, s: number, l: number): string {
  const sn = s / 100;
  const ln = l / 100;
  const k = (n: number) => (n + h / 30) % 12;
  const a = sn * Math.min(ln, 1 - ln);
  const f = (n: number) =>
    ln - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  const toHex = (x: number) =>
    Math.round(x * 255)
      .toString(16)
      .padStart(2, '0')
      .toUpperCase();
  return `#${toHex(f(0))}${toHex(f(8))}${toHex(f(4))}`;
}

function computeAccentHex(h: number, t: ToneMode): string {
  const clampedH = Math.max(0, Math.min(359, Math.round(h)));
  const sat = t === 'soft' ? 72 : 90;
  const light = t === 'deep' ? 42 : t === 'soft' ? 66 : 56;
  return hslToHex(clampedH, sat, light);
}

export const AccentSwatchBar: React.FC<AccentSwatchBarProps> = React.memo(function AccentSwatchBar({
  value,
  onChange,
}) {
  const { theme, db, updateSettings, hapticTap } = usePeak();
  const [customOpen, setCustomOpen] = useState(value === 'custom');
  const [hue, setHue] = useState(210);
  const [tone, setTone] = useState<ToneMode>('vivid');
  const [isDragging, setIsDragging] = useState(false);
  const [trackW, setTrackW] = useState(260);
  const trackWRef = useRef(260);
  const hueRef = useRef(210);
  const toneRef = useRef<ToneMode>('vivid');
  const updateSettingsRef = useRef(updateSettings);
  const hapticTapRef = useRef(hapticTap);
  toneRef.current = tone;
  updateSettingsRef.current = updateSettings;
  hapticTapRef.current = hapticTap;

  const liveHex = computeAccentHex(hue, tone);
  const customHex = isDragging ? liveHex : db.settings.customAccentHex || liveHex;
  const isCustomActive = value === 'custom';

  const commitHueAndTone = (nextHue: number, nextTone: ToneMode) => {
    const clampedH = Math.max(0, Math.min(359, Math.round(nextHue)));
    hueRef.current = clampedH;
    setHue(clampedH);
    updateSettingsRef.current({ accentPreset: 'custom', customAccentHex: computeAccentHex(clampedH, nextTone) });
  };

  const previewHueFromX = (locationX: number) => {
    const ratio = Math.max(0, Math.min(1, locationX / Math.max(1, trackWRef.current)));
    const nextH = Math.max(0, Math.min(359, Math.round(ratio * 359)));
    if (nextH !== hueRef.current) {
      hueRef.current = nextH;
      setHue(nextH);
    }
  };

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderTerminationRequest: () => false,
        onShouldBlockNativeResponder: () => true,
        onPanResponderGrant: (evt) => {
          hapticTapRef.current('light');
          setIsDragging(true);
          previewHueFromX(evt.nativeEvent.locationX);
        },
        onPanResponderMove: (evt) => {
          previewHueFromX(evt.nativeEvent.locationX);
        },
        onPanResponderRelease: () => {
          setIsDragging(false);
          commitHueAndTone(hueRef.current, toneRef.current);
        },
        onPanResponderTerminate: () => {
          setIsDragging(false);
          commitHueAndTone(hueRef.current, toneRef.current);
        },
      }),
    []
  );

  const handleTrackLayout = (e: LayoutChangeEvent) => {
    const w = e.nativeEvent.layout.width;
    if (w > 0) {
      trackWRef.current = w;
      setTrackW(w);
    }
  };

  const thumbLeft = Math.max(0, Math.min(trackW - 18, (hue / 359) * (trackW - 18)));

  return (
    <View style={{ gap: 8 }}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.row}
      >
        {ACCENT_PRESETS.map((acc) => {
          const active = value === acc.id;
          const swatch = theme.isDark ? acc.darkPrimary : acc.lightPrimary;
          return (
            <Pressable
              key={acc.id}
              accessibilityRole="button"
              accessibilityLabel={`${acc.label} accent color`}
              onPress={() => {
                hapticTap('light');
                setCustomOpen(false);
                onChange(acc.id);
              }}
              style={[
                styles.pill,
                {
                  backgroundColor: active ? theme.surface : theme.surfaceAlt,
                  borderColor: active ? swatch : theme.border,
                  borderWidth: active ? 1.5 : 1,
                },
              ]}
            >
              <View
                style={[
                  styles.dotOuter,
                  {
                    borderColor: active ? swatch : 'transparent',
                    borderWidth: active ? 1.5 : 0,
                  },
                ]}
              >
                <View
                  style={[
                    styles.dotInner,
                    {
                      width: active ? 8 : 11,
                      height: active ? 8 : 11,
                      backgroundColor: swatch,
                      borderWidth: acc.id === 'white' ? 1 : 0,
                      borderColor: 'rgba(128,128,128,0.38)',
                    },
                  ]}
                />
              </View>
              <Text
                style={[
                  styles.label,
                  {
                    color: active ? theme.text : theme.textSecondary,
                    fontWeight: active ? '800' : '600',
                  },
                ]}
              >
                {acc.label}
              </Text>
            </Pressable>
          );
        })}

        {/* Custom Color Spectrum Trigger */}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Custom accent color"
          onPress={() => {
            hapticTap('light');
            const nextOpen = !customOpen;
            setCustomOpen(nextOpen);
            if (nextOpen && !isCustomActive) {
              commitHueAndTone(hue, tone);
            }
          }}
          style={[
            styles.pill,
            {
              backgroundColor: isCustomActive || customOpen ? theme.surface : theme.surfaceAlt,
              borderColor: isCustomActive ? customHex : customOpen ? theme.borderStrong : theme.border,
              borderWidth: isCustomActive ? 1.5 : 1,
            },
          ]}
        >
          {isCustomActive ? (
            <View style={[styles.dotInner, { width: 11, height: 11, backgroundColor: customHex }]} />
          ) : (
            <SlidersHorizontal size={12} color={theme.textSecondary} />
          )}
          <Text
            style={[
              styles.label,
              {
                color: isCustomActive ? theme.text : theme.textSecondary,
                fontWeight: isCustomActive ? '800' : '600',
              },
            ]}
          >
            Custom
          </Text>
        </Pressable>
      </ScrollView>

      {customOpen && (
        <View style={[styles.spectrumBox, { backgroundColor: theme.surfaceAlt, borderColor: theme.border }]}>
          <View style={styles.spectrumHead}>
            <Text style={[styles.specLbl, { color: theme.textMuted }]}>CUSTOM SPECTRUM</Text>
            <View style={styles.hexBadge}>
              <View style={[styles.hexDot, { backgroundColor: customHex }]} />
              <Text style={[styles.hexTxt, { color: theme.text }]}>{customHex}</Text>
            </View>
          </View>

          <View
            pointerEvents="box-only"
            onLayout={handleTrackLayout}
            {...panResponder.panHandlers}
            style={styles.spectrumTrack}
          >
            <Svg width="100%" height={20} style={{ borderRadius: 10, overflow: 'hidden' }}>
              <Defs>
                <LinearGradient id="hueGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                  <Stop offset="0%" stopColor="#EF4444" />
                  <Stop offset="16%" stopColor="#F59E0B" />
                  <Stop offset="33%" stopColor="#84CC16" />
                  <Stop offset="50%" stopColor="#14B8A6" />
                  <Stop offset="66%" stopColor="#3B82F6" />
                  <Stop offset="83%" stopColor="#A855F7" />
                  <Stop offset="100%" stopColor="#EC4899" />
                </LinearGradient>
              </Defs>
              <Rect x="0" y="0" width="100%" height={20} rx={10} fill="url(#hueGrad)" />
            </Svg>
            <View
              pointerEvents="none"
              style={[
                styles.thumb,
                {
                  left: 0,
                  transform: [{ translateX: thumbLeft }],
                  backgroundColor: customHex,
                  borderColor: '#FFFFFF',
                },
              ]}
            />
          </View>

          <View style={styles.toneRow}>
            {(['vivid', 'soft', 'deep'] as const).map((t) => {
              const active = tone === t;
              return (
                <Pressable
                  key={t}
                  onPress={() => {
                    hapticTap('light');
                    setTone(t);
                    commitHueAndTone(hue, t);
                  }}
                  style={[
                    styles.toneChip,
                    {
                      backgroundColor: active ? theme.primary : theme.surface,
                      borderColor: active ? theme.primary : theme.border,
                    },
                  ]}
                >
                  <Text
                    style={{
                      fontSize: 10.5,
                      fontWeight: '800',
                      color: active ? theme.primaryText : theme.textSecondary,
                      textTransform: 'uppercase',
                    }}
                  >
                    {t}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      )}
    </View>
  );
});

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    gap: 6,
    paddingVertical: 1,
  },
  pill: {
    height: 36,
    paddingHorizontal: 11,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  dotOuter: {
    width: 15,
    height: 15,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dotInner: {
    borderRadius: 6,
  },
  label: {
    fontSize: 11.5,
    letterSpacing: -0.1,
  },
  spectrumBox: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 10,
    gap: 8,
  },
  spectrumHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  specLbl: {
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 1,
  },
  hexBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  hexDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  hexTxt: {
    fontSize: 10.5,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  spectrumTrack: {
    height: 24,
    justifyContent: 'center',
  },
  thumb: {
    position: 'absolute',
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 2.5,
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
    elevation: 2,
  },
  toneRow: {
    flexDirection: 'row',
    gap: 6,
  },
  toneChip: {
    flex: 1,
    height: 28,
    borderRadius: 9,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
