import React, { useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import {
  Headphones,
  Minus,
  Plus,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react-native';
import { useFocusLock } from '@/context/FocusLockContext';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { DotGridBackdrop, GlassAmbientBackdrop, IndexLabel, PulseDot, SegmentedMeter } from '@/components/ui/HudPrimitives';
import { FocusLockNative } from '@/modules/focuslock-blocker/src';
import { FOCUS_SOUND_OPTIONS, soundEngine } from '@/services/soundEngine';
import { Radius, Spacing } from '@/constants/theme';
import { formatClock } from '@/utils/time';

export default function SoundStudioScreen() {
  const router = useRouter();
  const { theme, timer, soundPreset, setSoundPreset, hapticTap } = useFocusLock();
  const [volume, setVolume] = useState(0.35);

  const adjustVolume = (delta: number) => {
    const next = Math.max(0, Math.min(1, Math.round((volume + delta) * 10) / 10));
    setVolume(next);
    soundEngine.setVolume(next);
    hapticTap('light');
  };

  const isPlaying = soundPreset !== 'off';

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.bg }]} edges={['top']}>
      <GlassAmbientBackdrop />
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        {/* Header */}
        <View style={styles.header}>
          <View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <PulseDot size={5} active={isPlaying} color={isPlaying ? theme.text : theme.textMuted} />
              <IndexLabel index="AUDIO" label={isPlaying ? 'NOW PLAYING' : 'STANDBY'} />
            </View>
            <Text style={[styles.title, { color: theme.text }]}>SOUND STUDIO</Text>
          </View>
          <Pressable
            onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)'))}
            style={[styles.closeBtn, { backgroundColor: theme.surface, borderColor: theme.border }]}
          >
            <X size={18} color={theme.text} />
          </Pressable>
        </View>

        {/* Master Output Bento Card */}
        <Card inverted={isPlaying} style={{ marginTop: 10, gap: 14 }}>
          <DotGridBackdrop inverted={isPlaying} spacing={14} />
          <View style={styles.rowBetween}>
            <IndexLabel index="00" label="MASTER OUTPUT" inverted={isPlaying} />
            {isPlaying ? (
              <Volume2 size={16} color={theme.primaryText} />
            ) : (
              <VolumeX size={16} color={theme.textMuted} />
            )}
          </View>

          <View>
            <Text
              style={[
                styles.bigState,
                { color: isPlaying ? theme.primaryText : theme.text },
              ]}
            >
              {FOCUS_SOUND_OPTIONS.find((o) => o.id === soundPreset)?.label.toUpperCase() ?? 'SILENCE'}
            </Text>
            <Text
              style={{
                fontSize: 12,
                marginTop: 4,
                color: isPlaying ? theme.primaryText : theme.textMuted,
                opacity: isPlaying ? 0.68 : 1,
              }}
            >
              {timer.isRunning
                ? `Synced with active timer · ${formatClock(timer.remainingSec)}`
                : 'Real-time synthesized audio · 100% offline'}
            </Text>
          </View>

          <SegmentedMeter
            value={isPlaying ? volume : 0}
            segments={16}
            height={7}
            inverted={isPlaying}
          />

          <View style={styles.volRow}>
            <Pressable
              onPress={() => adjustVolume(-0.1)}
              style={[
                styles.volBtn,
                {
                  backgroundColor: isPlaying
                    ? theme.isDark
                      ? 'rgba(0,0,0,0.12)'
                      : 'rgba(255,255,255,0.16)'
                    : theme.surfaceAlt,
                  borderColor: isPlaying
                    ? theme.isDark
                      ? 'rgba(0,0,0,0.2)'
                      : 'rgba(255,255,255,0.25)'
                    : theme.borderStrong,
                },
              ]}
            >
              <Minus size={16} color={isPlaying ? theme.primaryText : theme.text} />
            </Pressable>
            <Text
              style={[
                styles.volPct,
                { color: isPlaying ? theme.primaryText : theme.text },
              ]}
            >
              {Math.round(volume * 100)}%
            </Text>
            <Pressable
              onPress={() => adjustVolume(0.1)}
              style={[
                styles.volBtn,
                {
                  backgroundColor: isPlaying
                    ? theme.isDark
                      ? 'rgba(0,0,0,0.12)'
                      : 'rgba(255,255,255,0.16)'
                    : theme.surfaceAlt,
                  borderColor: isPlaying
                    ? theme.isDark
                      ? 'rgba(0,0,0,0.2)'
                      : 'rgba(255,255,255,0.25)'
                    : theme.borderStrong,
                },
              ]}
            >
              <Plus size={16} color={isPlaying ? theme.primaryText : theme.text} />
            </Pressable>
          </View>
        </Card>

        {/* Sound Pads Ruled Pocket-Synth Bento Matrix */}
        <Text style={[styles.secLbl, { color: theme.textMuted }]}>PRESET CHANNELS</Text>
        <View style={[styles.padHousing, { borderColor: theme.border, backgroundColor: theme.border }]}>
          {[
            FOCUS_SOUND_OPTIONS.slice(0, 2),
            FOCUS_SOUND_OPTIONS.slice(2, 4),
            FOCUS_SOUND_OPTIONS.slice(4, 5),
          ]
            .filter((row) => row.length > 0)
            .map((row, rIdx) => (
              <View key={rIdx} style={styles.padRow}>
                {row.map((opt) => {
                  const idx = FOCUS_SOUND_OPTIONS.findIndex((o) => o.id === opt.id);
                  const active = soundPreset === opt.id;
                  return (
                    <Pressable
                      key={opt.id}
                      onPress={() => {
                        hapticTap('light');
                        setSoundPreset(opt.id);
                      }}
                      style={[
                        styles.pad,
                        { backgroundColor: active ? theme.primary : theme.surface },
                      ]}
                    >
                      {active && <DotGridBackdrop inverted spacing={12} opacity={0.55} />}
                      <View style={styles.rowBetween}>
                        <IndexLabel index={`0${idx + 1}`} label={active ? 'ON' : 'OFF'} inverted={active} />
                        <Headphones size={14} color={active ? theme.primaryText : theme.textMuted} />
                      </View>
                      <View style={{ marginTop: 18 }}>
                        <Text
                          style={{
                            fontSize: 15,
                            fontWeight: '800',
                            color: active ? theme.primaryText : theme.text,
                          }}
                        >
                          {opt.label}
                        </Text>
                        <Text
                          style={{
                            fontSize: 11,
                            marginTop: 2,
                            color: active ? theme.primaryText : theme.textMuted,
                            opacity: active ? 0.68 : 1,
                          }}
                        >
                          {opt.subtitle}
                        </Text>
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            ))}
        </View>

        <Button
          title={isPlaying ? 'Mute Studio' : 'Start 40Hz Gamma'}
          variant={isPlaying ? 'secondary' : 'primary'}
          fullWidth
          style={{ marginTop: 16 }}
          onPress={() => {
            hapticTap('medium');
            setSoundPreset(isPlaying ? 'off' : 'binaural');
          }}
        />

        <Text style={[styles.note, { color: theme.textMuted }]}>
          WORKS OFFLINE · NO DOWNLOADS NEEDED
        </Text>
        {Platform.OS !== 'web' && !FocusLockNative.isAvailable() && (
          <Card style={{ marginTop: 12 }} borderColor={theme.borderStrong}>
            <Text style={{ color: theme.textSecondary, fontSize: 11, lineHeight: 16, textAlign: 'center' }}>
              Audio engine requires the installed Peak app build on this device.
            </Text>
          </Card>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { paddingHorizontal: Spacing.md, paddingTop: Spacing.sm, paddingBottom: 40 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
    paddingHorizontal: 2,
  },
  title: { fontSize: 20, fontWeight: '900', letterSpacing: 2.2, marginTop: 2 },
  closeBtn: {
    width: 40,
    height: 40,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  bigState: { fontSize: 28, fontWeight: '900', letterSpacing: -0.8 },
  volRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  volBtn: {
    width: 44,
    height: 38,
    borderRadius: Radius.sm,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  volPct: { fontSize: 20, fontWeight: '800', fontVariant: ['tabular-nums'] },
  secLbl: { fontSize: 10, fontWeight: '700', letterSpacing: 1.4, marginTop: 20, marginBottom: 8, paddingHorizontal: 2 },
  padHousing: { borderRadius: Radius.lg, borderWidth: 1, overflow: 'hidden', gap: 1 },
  padRow: { flexDirection: 'row', gap: 1 },
  pad: {
    flex: 1,
    padding: 14,
    overflow: 'hidden',
  },
  note: { fontSize: 9, fontWeight: '700', letterSpacing: 1.0, textAlign: 'center', marginTop: 18 },
});
