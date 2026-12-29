import React, { useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter } from 'expo-router';
import {
  Disc3,
  Headphones,
  Minus,
  Music,
  Pause,
  Play,
  Plus,
  Repeat,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react-native';
import { usePeak, usePeakTimer } from '@/context/PeakContext';
import { BentoCell, BentoHousing, Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { DotGridBackdrop, GlassAmbientBackdrop, IndexLabel, PulseDot, SegmentedMeter } from '@/components/ui/HudPrimitives';
import { PeakNative } from '@/modules/peak-blocker/src';
import { FOCUS_SOUND_OPTIONS, soundEngine } from '@/services/soundEngine';
import { Radius, Spacing } from '@/constants/theme';
import { formatClock } from '@/utils/time';

export default function SoundStudioScreen() {
  const router = useRouter();
  const timer = usePeakTimer();
  const {
    theme,
    db,
    soundPreset,
    setSoundPreset,
    updateSettings,
    hapticTap,
  } = usePeak();
  const [volume, setVolume] = useState(() => soundEngine.getVolume());
  const [activeTrackId, setActiveTrackId] = useState<string | null>(() => soundEngine.getActiveTrackId());
  const [loopTrack, setLoopTrack] = useState(true);

  useFocusEffect(
    React.useCallback(() => {
      setActiveTrackId(soundEngine.getActiveTrackId());
      setVolume(soundEngine.getVolume());
    }, [])
  );

  const customTracks = db.settings.customTracks ?? [];
  const activeCustomTrack = customTracks.find((t) => t.id === activeTrackId) ?? null;
  const activeOption = FOCUS_SOUND_OPTIONS.find((o) => o.id === soundPreset) ?? FOCUS_SOUND_OPTIONS[0];
  const isPlaying = soundPreset !== 'off' || !!activeCustomTrack;

  const setVol = (nextRaw: number) => {
    const next = Math.max(0, Math.min(1, Math.round(nextRaw * 100) / 100));
    setVolume(next);
    soundEngine.setVolume(next);
    hapticTap('light');
  };

  const handleUploadSong = async () => {
    try {
      const DocPicker = await import('expo-document-picker');
      const res = await DocPicker.getDocumentAsync({
        type: 'audio/*',
        copyToCacheDirectory: true,
      });
      if (res.canceled || !res.assets?.length) return;
      const asset = res.assets[0];
      const track = {
        id: `trk_${Date.now()}`,
        name: (asset.name || 'Study Track').replace(/\.[^.]+$/, ''),
        uri: asset.uri,
        addedAt: Date.now(),
      };
      updateSettings({ customTracks: [track, ...customTracks] });
      setSoundPreset('off');
      soundEngine.playCustomTrack(track.uri, track.id, loopTrack);
      setActiveTrackId(track.id);
      hapticTap('success');
    } catch {
      hapticTap('error');
    }
  };

  const handleToggleCustom = (trackId: string, uri: string) => {
    if (activeTrackId === trackId) {
      soundEngine.stop();
      setActiveTrackId(null);
      hapticTap('light');
      return;
    }
    setSoundPreset('off');
    soundEngine.playCustomTrack(uri, trackId, loopTrack);
    setActiveTrackId(trackId);
    hapticTap('medium');
  };

  const handleDeleteCustom = (trackId: string) => {
    if (activeTrackId === trackId) {
      soundEngine.stop();
      setActiveTrackId(null);
    }
    updateSettings({ customTracks: customTracks.filter((t) => t.id !== trackId) });
    hapticTap('light');
  };

  const nowTitle = activeCustomTrack ? activeCustomTrack.name : activeOption.label;
  const nowSubtitle = activeCustomTrack
    ? loopTrack
      ? 'Your uploaded song · Repeating'
      : 'Your uploaded song · Playing once'
    : activeOption.id === 'off'
    ? timer.isRunning
      ? `Timer active · ${formatClock(timer.remainingSec)}`
      : 'Pure Lo-Fi & relaxing study music · Offline'
    : timer.isRunning
    ? `${activeOption.subtitle} · ${formatClock(timer.remainingSec)}`
    : `${activeOption.subtitle} · 100% offline`;

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.bg }]} edges={['top']}>
      <GlassAmbientBackdrop />
      <ScrollView
        contentContainerStyle={styles.scroll}
        showsVerticalScrollIndicator={false}
        removeClippedSubviews={Platform.OS === 'android'}
      >
        {/* Header */}
        <View style={styles.header}>
          <View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <PulseDot size={5} active={isPlaying} color={isPlaying ? theme.text : theme.textMuted} />
              <IndexLabel index="MUSIC" label={isPlaying ? 'NOW PLAYING' : 'STANDBY'} />
            </View>
            <Text style={[styles.title, { color: theme.text }]}>LO-FI STUDIO</Text>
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
            <IndexLabel index="00" label="NOW PLAYING" inverted={isPlaying} />
            {isPlaying ? (
              <Volume2 size={16} color={theme.primaryText} />
            ) : (
              <VolumeX size={16} color={theme.textMuted} />
            )}
          </View>

          <View>
            <Text
              numberOfLines={1}
              style={[
                styles.bigState,
                { color: isPlaying ? theme.primaryText : theme.text },
              ]}
            >
              {nowTitle.toUpperCase()}
            </Text>
            <Text
              numberOfLines={1}
              style={{
                fontSize: 12,
                marginTop: 4,
                color: isPlaying ? theme.primaryText : theme.textMuted,
                opacity: isPlaying ? 0.72 : 1,
              }}
            >
              {nowSubtitle}
            </Text>
          </View>

          <SegmentedMeter
            value={isPlaying ? volume : 0}
            segments={18}
            height={7}
            inverted={isPlaying}
          />

          <View style={styles.volRow}>
            <Pressable
              onPress={() => setVol(volume - 0.1)}
              style={[
                styles.volBtn,
                {
                  backgroundColor: isPlaying ? 'rgba(0,0,0,0.12)' : theme.surfaceAlt,
                  borderColor: isPlaying ? 'rgba(0,0,0,0.2)' : theme.borderStrong,
                },
              ]}
            >
              <Minus size={16} color={isPlaying ? theme.primaryText : theme.text} />
            </Pressable>
            <Text style={[styles.volPct, { color: isPlaying ? theme.primaryText : theme.text }]}>
              {Math.round(volume * 100)}%
            </Text>
            <Pressable
              onPress={() => setVol(volume + 0.1)}
              style={[
                styles.volBtn,
                {
                  backgroundColor: isPlaying ? 'rgba(0,0,0,0.12)' : theme.surfaceAlt,
                  borderColor: isPlaying ? 'rgba(0,0,0,0.2)' : theme.borderStrong,
                },
              ]}
            >
              <Plus size={16} color={isPlaying ? theme.primaryText : theme.text} />
            </Pressable>
          </View>

          <View style={styles.volPresets}>
            {[0.25, 0.5, 0.75, 1].map((presetVol) => {
              const selected = Math.abs(volume - presetVol) < 0.05;
              return (
                <Pressable
                  key={presetVol}
                  onPress={() => setVol(presetVol)}
                  style={[
                    styles.volChip,
                    {
                      backgroundColor: selected
                        ? isPlaying
                          ? theme.primaryText
                          : theme.primary
                        : isPlaying
                        ? 'rgba(0,0,0,0.10)'
                        : theme.surfaceAlt,
                      borderColor: selected
                        ? isPlaying
                          ? theme.primaryText
                          : theme.primary
                        : isPlaying
                        ? 'rgba(0,0,0,0.18)'
                        : theme.border,
                    },
                  ]}
                >
                  <Text
                    style={{
                      fontSize: 10,
                      fontWeight: '800',
                      color: selected
                        ? isPlaying
                          ? theme.primary
                          : theme.primaryText
                        : isPlaying
                        ? theme.primaryText
                        : theme.textSecondary,
                    }}
                  >
                    {Math.round(presetVol * 100)}%
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </Card>

        {/* Relaxing Lo-Fi Music Channels (2x3 Ruled Pocket-Synth Bento Matrix) */}
        <Text style={[styles.secLbl, { color: theme.textMuted }]}>LO-FI & RELAXED MUSIC</Text>
        <BentoHousing>
          {[
            FOCUS_SOUND_OPTIONS.slice(0, 2),
            FOCUS_SOUND_OPTIONS.slice(2, 4),
            FOCUS_SOUND_OPTIONS.slice(4, 6),
          ].map((row, rIdx) => (
            <View key={rIdx} style={styles.padRow}>
              {row.map((opt) => {
                const idx = FOCUS_SOUND_OPTIONS.findIndex((o) => o.id === opt.id);
                const active = !activeTrackId && soundPreset === opt.id;
                return (
                  <BentoCell
                    key={opt.id}
                    inverted={active}
                    onPress={() => {
                      hapticTap('light');
                      setActiveTrackId(null);
                      setSoundPreset(opt.id);
                    }}
                  >
                    {active && <DotGridBackdrop inverted spacing={12} opacity={0.55} />}
                    <View style={styles.rowBetween}>
                      <IndexLabel index={`0${idx + 1}`} label={opt.mood} inverted={active} />
                      {active && opt.id !== 'off' ? (
                        <Pause size={13} color={theme.primaryText} />
                      ) : opt.id === 'off' ? (
                        <VolumeX size={13} color={active ? theme.primaryText : theme.textMuted} />
                      ) : (
                        <Disc3 size={13} color={theme.textMuted} />
                      )}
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
                        numberOfLines={1}
                        style={{
                          fontSize: 11,
                          marginTop: 2,
                          color: active ? theme.primaryText : theme.textMuted,
                          opacity: active ? 0.7 : 1,
                        }}
                      >
                        {opt.subtitle}
                      </Text>
                    </View>
                  </BentoCell>
                );
              })}
            </View>
          ))}
        </BentoHousing>

        {/* Your Uploaded Music Library */}
        <View style={styles.libHeader}>
          <Text style={[styles.secLbl, { color: theme.textMuted, marginTop: 0, marginBottom: 0 }]}>
            YOUR UPLOADED SONGS
          </Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Pressable
              onPress={() => {
                hapticTap('light');
                setLoopTrack((v) => !v);
              }}
              style={[
                styles.smallActionBtn,
                {
                  backgroundColor: loopTrack ? theme.primary : theme.surface,
                  borderColor: loopTrack ? theme.primary : theme.border,
                },
              ]}
            >
              <Repeat size={12} color={loopTrack ? theme.primaryText : theme.textMuted} />
              <Text style={{ fontSize: 10, fontWeight: '800', color: loopTrack ? theme.primaryText : theme.textMuted }}>
                LOOP
              </Text>
            </Pressable>
            <Pressable
              onPress={handleUploadSong}
              style={[styles.smallActionBtn, { backgroundColor: theme.surfaceAlt, borderColor: theme.borderStrong }]}
            >
              <Upload size={12} color={theme.text} />
              <Text style={{ fontSize: 10, fontWeight: '800', color: theme.text }}>ADD SONG</Text>
            </Pressable>
          </View>
        </View>

        <Card style={{ gap: 10 }}>
          {customTracks.length === 0 ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <View style={[styles.emptyIcon, { backgroundColor: theme.surfaceAlt, borderColor: theme.border }]}>
                <Music size={16} color={theme.textMuted} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={{ color: theme.text, fontSize: 13, fontWeight: '700' }}>
                  Bring your own study playlist
                </Text>
                <Text style={{ color: theme.textMuted, fontSize: 11, marginTop: 2 }}>
                  Import MP3, WAV, M4A, or OGG files — plays 100% offline.
                </Text>
              </View>
            </View>
          ) : (
            customTracks.map((trk) => {
              const playing = activeTrackId === trk.id;
              return (
                <View
                  key={trk.id}
                  style={[
                    styles.trackRow,
                    {
                      backgroundColor: playing ? theme.primary : theme.surfaceAlt,
                      borderColor: playing ? theme.primary : theme.border,
                    },
                  ]}
                >
                  <Pressable
                    onPress={() => handleToggleCustom(trk.id, trk.uri)}
                    style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 }}
                  >
                    {playing ? (
                      <Pause size={15} color={theme.primaryText} />
                    ) : (
                      <Play size={15} color={theme.text} />
                    )}
                    <Text
                      numberOfLines={1}
                      style={{
                        flex: 1,
                        fontSize: 13,
                        fontWeight: '700',
                        color: playing ? theme.primaryText : theme.text,
                      }}
                    >
                      {trk.name}
                    </Text>
                  </Pressable>
                  <Pressable onPress={() => handleDeleteCustom(trk.id)} hitSlop={8}>
                    <Trash2 size={14} color={playing ? theme.primaryText : theme.textMuted} />
                  </Pressable>
                </View>
              );
            })
          )}
        </Card>

        <Button
          title={isPlaying ? 'Stop Music' : 'Play Lo-Fi Rhodes'}
          variant={isPlaying ? 'secondary' : 'primary'}
          fullWidth
          style={{ marginTop: 18 }}
          onPress={() => {
            hapticTap('medium');
            if (isPlaying) {
              soundEngine.stop();
              setActiveTrackId(null);
              setSoundPreset('off');
            } else {
              setActiveTrackId(null);
              setSoundPreset('lofi');
            }
          }}
        />

        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: 16 }}>
          <Headphones size={11} color={theme.textMuted} />
          <Text style={[styles.note, { color: theme.textMuted }]}>
            OFFLINE LO-FI & RELAXED MUSIC
          </Text>
        </View>

        {Platform.OS !== 'web' && !PeakNative.isAvailable() && (
          <Card style={{ marginTop: 12 }} borderColor={theme.borderStrong}>
            <Text style={{ color: theme.textSecondary, fontSize: 11, lineHeight: 16, textAlign: 'center' }}>
              Native audio engine requires the installed Peak Android build.
            </Text>
          </Card>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { paddingHorizontal: Spacing.md, paddingTop: Spacing.sm, paddingBottom: 42 },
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
  bigState: { fontSize: 26, fontWeight: '900', letterSpacing: -0.6 },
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
  volPresets: { flexDirection: 'row', gap: 8 },
  volChip: {
    flex: 1,
    paddingVertical: 6,
    borderRadius: Radius.sm,
    borderWidth: 1,
    alignItems: 'center',
  },
  secLbl: { fontSize: 10, fontWeight: '700', letterSpacing: 1.4, marginTop: 20, marginBottom: 8, paddingHorizontal: 2 },
  padHousing: { borderRadius: Radius.lg, borderWidth: 1, overflow: 'hidden', gap: 1 },
  padRow: { flexDirection: 'row', gap: 1 },
  pad: {
    flex: 1,
    padding: 14,
    overflow: 'hidden',
  },
  libHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 22,
    marginBottom: 8,
    paddingHorizontal: 2,
  },
  smallActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
  emptyIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  trackRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 11,
    borderRadius: Radius.sm,
    borderWidth: 1,
  },
  note: { fontSize: 9, fontWeight: '700', letterSpacing: 1.0, textAlign: 'center' },
});
