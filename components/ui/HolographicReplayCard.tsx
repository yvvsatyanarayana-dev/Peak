import React, { useEffect, useMemo, useState } from 'react';
import { LayoutChangeEvent, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Ellipse, Line, Path } from 'react-native-svg';
import { ChevronLeft, ChevronRight, GitBranch, Pause, Play, Sparkles } from 'lucide-react-native';
import { usePeak } from '@/context/PeakContext';
import { Card } from '@/components/ui/Card';
import { DotGridBackdrop, IndexLabel } from '@/components/ui/HudPrimitives';
import { buildHolographicReplay, saveHolographicArchive } from '@/utils/holographicReplay';

const VIEW_W = 220;
const VIEW_H = 148;
const CX = VIEW_W / 2;
const CY = VIEW_H / 2;

export const HolographicReplayCard: React.FC = React.memo(function HolographicReplayCard() {
  const { theme, db, hapticTap } = usePeak();
  const [sessionIdx, setSessionIdx] = useState(0);
  const [frameIdx, setFrameIdx] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<1 | 2>(1);
  const [counterfactual, setCounterfactual] = useState(false);
  const [scrubW, setScrubW] = useState(0);

  const recentSessions = useMemo(
    () => [...db.sessions].sort((a, b) => b.startTime - a.startTime).slice(0, 10),
    [db.sessions]
  );

  const activeSession = recentSessions[sessionIdx] ?? null;

  const archive = useMemo(() => {
    if (!activeSession) return null;
    return buildHolographicReplay(activeSession, db.blockEvents, db.energyLogs);
  }, [activeSession, db.blockEvents, db.energyLogs]);

  // Persist compressed 4D replay blob to SQLite holographic_sessions table
  useEffect(() => {
    if (!archive) return;
    saveHolographicArchive(archive);
  }, [archive]);

  // Playback timer
  useEffect(() => {
    if (!playing || !archive) return;
    const ms = speed === 2 ? 140 : 280;
    const id = setInterval(() => {
      setFrameIdx((prev) => {
        if (prev + 1 >= archive.frames.length) {
          setPlaying(false);
          return prev;
        }
        return prev + 1;
      });
    }, ms);
    return () => clearInterval(id);
  }, [playing, speed, archive]);

  const frame = archive?.frames[Math.min(frameIdx, (archive?.frames.length ?? 1) - 1)] ?? null;

  const effectiveFlow = frame
    ? counterfactual && archive?.counterfactual.hasTrigger && frame.tNorm >= archive.counterfactual.resistedTNorm
      ? Math.min(0.98, frame.flowDepth + 0.28)
      : frame.flowDepth
    : 0.5;
  const effectiveEntropy = frame
    ? counterfactual && archive?.counterfactual.hasTrigger && frame.tNorm >= archive.counterfactual.resistedTNorm
      ? 0.06
      : frame.entropy
    : 0.1;

  const holoColor =
    effectiveEntropy >= 0.55
      ? theme.danger
      : counterfactual
      ? theme.emerald
      : effectiveFlow >= 0.72
      ? theme.cyan
      : theme.primary;

  // Build waveform path for scrubber
  const { actualPath, branchPath } = useMemo(() => {
    if (!archive || scrubW <= 0) return { actualPath: '', branchPath: '' };
    const h = 34;
    const pts = archive.frames.map((f, i) => {
      const x = (i / Math.max(1, archive.frames.length - 1)) * scrubW;
      const y = h - 4 - f.flowDepth * (h - 8);
      return `${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
    });
    const bPts = archive.frames.map((f, i) => {
      const x = (i / Math.max(1, archive.frames.length - 1)) * scrubW;
      const boosted =
        archive.counterfactual.hasTrigger && f.tNorm >= archive.counterfactual.resistedTNorm
          ? Math.min(0.98, f.flowDepth + 0.28)
          : f.flowDepth;
      const y = h - 4 - boosted * (h - 8);
      return `${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
    });
    return { actualPath: pts.join(' '), branchPath: bPts.join(' ') };
  }, [archive, scrubW]);

  if (!archive || !frame) {
    return (
      <Card flush style={{ padding: 14, gap: 8 }}>
        <IndexLabel index="4D" label="HOLOGRAPHIC FOCUS REPLAY" />
        <Text style={{ fontSize: 12, color: theme.textMuted }}>
          Complete a focus session to record your first 4D holographic spacetime replay.
        </Text>
      </Card>
    );
  }

  const timeDate = new Date(frame.timestampMs);
  const timeLabel = `${String(timeDate.getHours()).padStart(2, '0')}:${String(timeDate.getMinutes()).padStart(2, '0')}`;
  const tiltOffsetX = frame.tiltX * 14;
  const tiltOffsetY = frame.tiltY * 10;
  const radius = 38 + effectiveFlow * 18;

  const handleScrubLayout = (e: LayoutChangeEvent) => {
    const w = e.nativeEvent.layout.width;
    if (Math.abs(w - scrubW) > 1) setScrubW(w);
  };

  return (
    <Card flush style={{ padding: 14, gap: 10 }}>
      <DotGridBackdrop spacing={14} opacity={0.35} />
      <View style={styles.topRow}>
        <View style={styles.left}>
          <Sparkles size={13} color={holoColor} />
          <IndexLabel index="4D" label="HOLOGRAPHIC REPLAY" />
        </View>
        <View style={[styles.scorePill, { backgroundColor: theme.surfaceAlt, borderColor: theme.border }]}>
          <Text style={[styles.scoreTxt, { color: holoColor }]}>
            {counterfactual ? archive.counterfactual.projectedScore : archive.flowScore}% FLOW · {(archive.compressedSizeBytes / 1024).toFixed(1)}KB
          </Text>
        </View>
      </View>

      {/* Session Switcher */}
      <View style={styles.sessionBar}>
        <Pressable
          onPress={() => {
            hapticTap('light');
            setPlaying(false);
            setFrameIdx(0);
            setSessionIdx((i) => Math.min(recentSessions.length - 1, i + 1));
          }}
          disabled={sessionIdx >= recentSessions.length - 1}
          style={[styles.navBtn, { backgroundColor: theme.surfaceAlt, borderColor: theme.border, opacity: sessionIdx >= recentSessions.length - 1 ? 0.4 : 1 }]}
        >
          <ChevronLeft size={14} color={theme.text} />
        </Pressable>
        <View style={{ flex: 1, alignItems: 'center' }}>
          <Text style={[styles.sessionTitle, { color: theme.text }]} numberOfLines={1}>
            {archive.label}
          </Text>
          <Text style={[styles.sessionMeta, { color: theme.textMuted }]}>
            {archive.date} · {Math.round(archive.durationSec / 60)}m · {timeLabel}
          </Text>
        </View>
        <Pressable
          onPress={() => {
            hapticTap('light');
            setPlaying(false);
            setFrameIdx(0);
            setSessionIdx((i) => Math.max(0, i - 1));
          }}
          disabled={sessionIdx <= 0}
          style={[styles.navBtn, { backgroundColor: theme.surfaceAlt, borderColor: theme.border, opacity: sessionIdx <= 0 ? 0.4 : 1 }]}
        >
          <ChevronRight size={14} color={theme.text} />
        </Pressable>
      </View>

      {/* 3D Projected Wireframe Hologram */}
      <View style={styles.holoStage}>
        <Svg width={VIEW_W} height={VIEW_H}>
          {/* 3D Wireframe Latitude / Longitude Ellipses */}
          <Ellipse
            cx={CX + tiltOffsetX * 0.4}
            cy={CY + tiltOffsetY * 0.4}
            rx={radius}
            ry={radius * (0.45 + Math.abs(frame.tiltY) * 0.35)}
            stroke={holoColor}
            strokeWidth={1.2}
            fill="none"
            opacity={0.55}
          />
          <Ellipse
            cx={CX - tiltOffsetX * 0.3}
            cy={CY - tiltOffsetY * 0.3}
            rx={radius * (0.45 + Math.abs(frame.tiltX) * 0.35)}
            ry={radius}
            stroke={holoColor}
            strokeWidth={1.2}
            fill="none"
            opacity={0.45}
          />
          <Circle
            cx={CX}
            cy={CY}
            r={radius * (1 + effectiveEntropy * 0.22)}
            stroke={holoColor}
            strokeWidth={1.5}
            strokeDasharray={effectiveEntropy > 0.5 ? '4 4' : undefined}
            fill={`${holoColor}12`}
          />
          {/* Axial Pose Vector */}
          <Line
            x1={CX - radius - 8}
            y1={CY + tiltOffsetY}
            x2={CX + radius + 8}
            y2={CY - tiltOffsetY}
            stroke={theme.borderStrong}
            strokeWidth={1}
          />
          {/* Orbital Biometric Particles */}
          {Array.from({ length: 10 }).map((_, idx) => {
            const ang = (idx / 10) * Math.PI * 2 + frame.tNorm * Math.PI * 2;
            const pr = radius * (0.75 + effectiveEntropy * (idx % 2 === 0 ? 0.5 : -0.2));
            const px = CX + Math.cos(ang) * pr + tiltOffsetX * 0.6;
            const py = CY + Math.sin(ang) * pr * 0.72 + tiltOffsetY * 0.6;
            return (
              <Circle
                key={idx}
                cx={px}
                cy={py}
                r={idx % 3 === 0 ? 3 : 2}
                fill={holoColor}
                opacity={0.85}
              />
            );
          })}
        </Svg>

        <View pointerEvents="none" style={styles.holoOverlay}>
          <Text style={[styles.holoState, { color: holoColor }]}>
            {frame.eventKind.toUpperCase()} · {Math.round(effectiveFlow * 100)}%
          </Text>
          <Text style={[styles.holoLabel, { color: theme.text }]} numberOfLines={1}>
            {counterfactual && frame.eventKind === 'urge' ? 'Urge Resisted (Counterfactual)' : frame.label}
          </Text>
          <Text style={[styles.holoBio, { color: theme.textMuted }]}>
            HR {frame.hrBpm} BPM · Entropy {Math.round(effectiveEntropy * 100)}%
          </Text>
        </View>
      </View>

      {/* Interactive Spacetime Waveform Scrubber */}
      <Pressable
        onLayout={handleScrubLayout}
        onPress={(e) => {
          if (scrubW <= 0) return;
          const ratio = Math.max(0, Math.min(1, e.nativeEvent.locationX / scrubW));
          setPlaying(false);
          setFrameIdx(Math.round(ratio * (archive.frames.length - 1)));
          hapticTap('light');
        }}
        style={[styles.scrubWrap, { backgroundColor: theme.surfaceAlt, borderColor: theme.border }]}
      >
        {scrubW > 0 && (
          <Svg width={scrubW} height={34}>
            {counterfactual && branchPath ? (
              <Path d={branchPath} stroke={theme.emerald} strokeWidth={2} fill="none" strokeDasharray="4 3" />
            ) : null}
            {actualPath ? (
              <Path d={actualPath} stroke={theme.primary} strokeWidth={2} fill="none" />
            ) : null}
            {archive.frames.map((f, idx) => {
              if (f.eventKind !== 'urge' && f.eventKind !== 'block') return null;
              const x = (idx / Math.max(1, archive.frames.length - 1)) * scrubW;
              const y = 30 - f.flowDepth * 26;
              return <Circle key={idx} cx={x} cy={y} r={3.5} fill={theme.danger} />;
            })}
            <Line
              x1={(frameIdx / Math.max(1, archive.frames.length - 1)) * scrubW}
              y1={2}
              x2={(frameIdx / Math.max(1, archive.frames.length - 1)) * scrubW}
              y2={32}
              stroke={holoColor}
              strokeWidth={2}
            />
          </Svg>
        )}
      </Pressable>

      {/* Playback & Counterfactual Controls */}
      <View style={styles.ctrlRow}>
        <Pressable
          onPress={() => {
            hapticTap('medium');
            if (!playing && frameIdx >= archive.frames.length - 1) setFrameIdx(0);
            setPlaying((p) => !p);
          }}
          style={[styles.playBtn, { backgroundColor: theme.primary }]}
        >
          {playing ? (
            <Pause size={12} color={theme.primaryText} fill={theme.primaryText} />
          ) : (
            <Play size={12} color={theme.primaryText} fill={theme.primaryText} />
          )}
          <Text style={[styles.playTxt, { color: theme.primaryText }]}>
            {playing ? 'PAUSE' : 'REPLAY'}
          </Text>
        </Pressable>

        <Pressable
          onPress={() => {
            hapticTap('light');
            setSpeed((s) => (s === 1 ? 2 : 1));
          }}
          style={[styles.subBtn, { backgroundColor: theme.surfaceAlt, borderColor: theme.border }]}
        >
          <Text style={[styles.subTxt, { color: theme.text }]}>{speed}×</Text>
        </Pressable>

        <Pressable
          onPress={() => {
            hapticTap('light');
            setCounterfactual((c) => !c);
          }}
          style={[
            styles.branchBtn,
            {
              backgroundColor: counterfactual ? theme.emeraldSoft : theme.surfaceAlt,
              borderColor: counterfactual ? theme.emerald : theme.border,
            },
          ]}
        >
          <GitBranch size={12} color={counterfactual ? theme.emerald : theme.textSecondary} />
          <Text
            style={[
              styles.subTxt,
              { color: counterfactual ? theme.emerald : theme.textSecondary },
            ]}
          >
            {counterfactual && archive.counterfactual.hasTrigger
              ? `+${archive.counterfactual.gainMin}m WHAT-IF`
              : 'WHAT-IF'}
          </Text>
        </Pressable>
      </View>
    </Card>
  );
});

const styles = StyleSheet.create({
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  left: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  scorePill: {
    borderRadius: 7,
    borderWidth: 1,
    paddingHorizontal: 7,
    paddingVertical: 3,
  },
  scoreTxt: {
    fontSize: 9,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
    letterSpacing: 0.5,
  },
  sessionBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  navBtn: {
    width: 28,
    height: 28,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sessionTitle: {
    fontSize: 12,
    fontWeight: '800',
  },
  sessionMeta: {
    fontSize: 9.5,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  holoStage: {
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  holoOverlay: {
    position: 'absolute',
    alignItems: 'center',
    paddingHorizontal: 14,
  },
  holoState: {
    fontSize: 8.5,
    fontWeight: '900',
    letterSpacing: 0.8,
  },
  holoLabel: {
    fontSize: 11.5,
    fontWeight: '800',
    marginTop: 2,
    maxWidth: 140,
  },
  holoBio: {
    fontSize: 8.5,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
    marginTop: 2,
  },
  scrubWrap: {
    height: 36,
    borderRadius: 10,
    borderWidth: 1,
    overflow: 'hidden',
    justifyContent: 'center',
  },
  ctrlRow: {
    flexDirection: 'row',
    gap: 6,
  },
  playBtn: {
    flex: 1.2,
    height: 34,
    borderRadius: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  playTxt: {
    fontSize: 10.5,
    fontWeight: '900',
    letterSpacing: 0.5,
  },
  subBtn: {
    width: 44,
    height: 34,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  branchBtn: {
    flex: 1.3,
    height: 34,
    borderRadius: 10,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  subTxt: {
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.4,
  },
});
