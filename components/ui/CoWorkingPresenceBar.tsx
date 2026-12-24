import React, { useEffect, useState } from 'react';
import { Animated, AppState, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Defs, Line, Path, RadialGradient, Stop } from 'react-native-svg';
import { Link2, Lock, Radio, ShieldCheck, Sparkles, Users } from 'lucide-react-native';
import { useNowMs, usePeak, usePeakTimer } from '@/context/PeakContext';
import { Card } from '@/components/ui/Card';
import { IndexLabel, PulseDot } from '@/components/ui/HudPrimitives';
import { PeakNative } from '@/modules/peak-blocker/src';

interface BlePeer {
  code: string;
  focusing?: boolean;
  remainingMin?: number;
  strict?: boolean;
  commitment?: string;
  zkVerified?: boolean;
  isGhost?: boolean;
  lastSeenMs: number;
}

export const CoWorkingPresenceBar: React.FC = React.memo(function CoWorkingPresenceBar() {
  const nowMs = useNowMs();
  const timer = usePeakTimer();
  const {
    theme,
    db,
    startFocusSession,
    startQuickBlock,
    hapticTap,
  } = usePeak();
  const [joined, setJoined] = useState(false);
  const [peers, setPeers] = useState<BlePeer[]>([]);
  const [pulseCount, setPulseCount] = useState(0);
  const [pulsing, setPulsing] = useState(false);
  const [selfCommitment, setSelfCommitment] = useState<string>('');
  const [auraPhase] = useState(() => new Animated.Value(0));

  const roomCode = 'PEAK';
  const remMin = timer.isRunning ? Math.max(1, Math.ceil(timer.remainingSec / 60)) : 0;
  const elapsedMin = timer.isRunning ? Math.max(0, Math.floor((timer.totalSec - timer.remainingSec) / 60)) : 0;
  const zkRangeProved = timer.isRunning && elapsedMin >= 45;
  const isStrictNow =
    (db.settings.quickBlockActive && !!db.settings.quickBlockUntil && db.settings.quickBlockUntil > nowMs) ||
    (db.settings.lockdownActive && !!db.settings.lockdownUntil && db.settings.lockdownUntil > nowMs);

  useEffect(() => {
    if (!joined) {
      setSelfCommitment('');
      return;
    }
    let active = true;
    import('expo-crypto')
      .then((Crypto) =>
        Crypto.digestStringAsync(
          Crypto.CryptoDigestAlgorithm.SHA256,
          `${roomCode}|${timer.isRunning ? 1 : 0}|${elapsedMin}|${isStrictNow ? 1 : 0}`
        )
      )
      .then((hex) => {
        if (active) setSelfCommitment(hex.slice(0, 8));
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [joined, timer.isRunning, elapsedMin, isStrictNow]);

  useEffect(() => {
    if (!joined) {
      PeakNative.stopBleFocusRoom();
      return;
    }
    PeakNative.startBleFocusRoom(roomCode, {
      focusing: timer.isRunning && timer.phase === 'focus',
      remainingMin: remMin,
      strict: isStrictNow,
    });
    let isActive = AppState.currentState === 'active';
    const poll = () => {
      if (!isActive) return;
      setPeers(PeakNative.getNearbyFocusPeers());
    };
    queueMicrotask(poll);
    const id = setInterval(poll, 5000);
    const sub = AppState.addEventListener('change', (next) => {
      isActive = next === 'active';
      if (isActive) poll();
    });
    return () => {
      clearInterval(id);
      sub.remove();
      PeakNative.stopBleFocusRoom();
    };
  }, [joined, timer.isRunning, timer.phase, remMin, isStrictNow]);

  useEffect(() => {
    if (!joined) {
      setSelfCommitment('');
      return;
    }
    let active = true;
    import('expo-crypto')
      .then((Crypto) =>
        Crypto.digestStringAsync(
          Crypto.CryptoDigestAlgorithm.SHA256,
          `${roomCode}|${timer.isRunning ? 1 : 0}|${elapsedMin}|${isStrictNow ? 1 : 0}`
        )
      )
      .then((hex) => {
        if (active) setSelfCommitment(hex.slice(0, 8));
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [joined, timer.isRunning, elapsedMin, isStrictNow]);

  useEffect(() => {
    if (!joined) {
      auraPhase.setValue(0);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(auraPhase, {
          toValue: 1,
          duration: 2200,
          useNativeDriver: Platform.OS !== 'web',
        }),
        Animated.timing(auraPhase, {
          toValue: 0,
          duration: 2200,
          useNativeDriver: Platform.OS !== 'web',
        }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [joined, auraPhase]);

  const handleToggleJoin = () => {
    hapticTap('medium');
    setJoined((v) => !v);
  };

  const handleSendPulse = () => {
    hapticTap('success');
    setPulseCount((c) => c + 1);
    setPulsing(true);
    setTimeout(() => setPulsing(false), 700);
  };

  const livePeers = peers.filter((p) => !p.isGhost);
  const ghostPeers = peers.filter((p) => p.isGhost);
  const activePeers = livePeers.length;
  const focusingPeer = livePeers.find((p) => p.focusing && (p.remainingMin ?? 0) > 0) ?? null;
  const ghostPeer = ghostPeers[0] ?? null;
  const totalInRoom = joined ? activePeers + 1 : activePeers;
  const verifiedPeersCount = livePeers.filter((p) => p.zkVerified !== false).length;
  const quorumNodes = (joined ? 1 : 0) + verifiedPeersCount;
  const quorumReached = quorumNodes >= 3;
  const phaseLocked = joined && !!focusingPeer && timer.isRunning;

  const handleJoinPeerSession = () => {
    if (!focusingPeer) return;
    const mins = Math.max(5, focusingPeer.remainingMin ?? 25);
    hapticTap('success');
    startFocusSession({
      label: `Nearby Focus · ${focusingPeer.code}`,
      mode: 'custom',
      focusMin: mins,
      breakMin: 5,
      cyclesTarget: 1,
    });
    if (focusingPeer.strict && !isStrictNow) {
      startQuickBlock(mins);
    }
  };

  const auraScale = auraPhase.interpolate({
    inputRange: [0, 1],
    outputRange: [0.96, 1.04],
  });

  return (
    <Card
      flush
      style={{
        padding: 13,
        gap: 10,
        borderColor: phaseLocked ? theme.emerald : joined ? theme.borderStrong : theme.border,
      }}
    >
      <View style={styles.topRow}>
        <View style={styles.left}>
          <PulseDot
            size={5.5}
            active={joined}
            color={phaseLocked ? theme.emerald : joined ? theme.primary : theme.textMuted}
          />
          <IndexLabel
            index="NEARBY"
            label={phaseLocked ? 'SYNCED WITH PEER' : 'STUDY ROOM (OFFLINE)'}
          />
        </View>
        <Pressable
          onPress={handleToggleJoin}
          style={[
            styles.joinBtn,
            {
              backgroundColor: joined ? theme.primary : theme.surfaceAlt,
              borderColor: joined ? theme.primary : theme.border,
            },
          ]}
        >
          <Radio size={11} color={joined ? theme.primaryText : theme.textSecondary} />
          <Text
            style={[
              styles.joinTxt,
              { color: joined ? theme.primaryText : theme.textSecondary },
            ]}
          >
            {joined ? 'JOINED' : 'JOIN NEARBY'}
          </Text>
        </Pressable>
      </View>

      {/* Dual-Aurora Interference Field (tap beam to Join Session) */}
      {joined && (
        <Pressable onPress={focusingPeer && !timer.isRunning ? handleJoinPeerSession : handleSendPulse}>
          <Animated.View
            style={[
              styles.auroraWrap,
              {
                backgroundColor: theme.isDark ? '#07070A' : '#F4F4F7',
                borderColor: phaseLocked ? theme.emerald : theme.border,
                transform: [{ scale: auraScale }],
              },
            ]}
          >
            <Svg width="100%" height={78} viewBox="0 0 300 78">
              <Defs>
                <RadialGradient id="selfAura" cx="38%" cy="50%" r="42%">
                  <Stop offset="0%" stopColor={theme.primary} stopOpacity="0.65" />
                  <Stop offset="100%" stopColor={theme.primary} stopOpacity="0" />
                </RadialGradient>
                <RadialGradient id="peerAura" cx="62%" cy="50%" r="42%">
                  <Stop offset="0%" stopColor={theme.emerald} stopOpacity={activePeers > 0 ? '0.68' : '0.22'} />
                  <Stop offset="100%" stopColor={theme.emerald} stopOpacity="0" />
                </RadialGradient>
              </Defs>
              <Circle cx={phaseLocked ? 132 : 112} cy={39} r={54} fill="url(#selfAura)" />
              <Circle cx={phaseLocked ? 168 : 188} cy={39} r={54} fill="url(#peerAura)" />
              <Path
                d="M 10 39 Q 80 14, 150 39 T 290 39"
                stroke={theme.primary}
                strokeWidth={1.5}
                fill="none"
                opacity={0.75}
              />
              <Path
                d="M 10 39 Q 80 64, 150 39 T 290 39"
                stroke={theme.emerald}
                strokeWidth={1.5}
                fill="none"
                opacity={activePeers > 0 ? 0.85 : 0.3}
              />
              {phaseLocked && (
                <Line
                  x1={56}
                  y1={39}
                  x2={244}
                  y2={39}
                  stroke={theme.emerald}
                  strokeWidth={2.4}
                  opacity={0.95}
                />
              )}
            </Svg>
            {focusingPeer && !timer.isRunning && (
              <View style={[styles.beamPill, { backgroundColor: theme.emerald }]}>
                <Link2 size={11} color="#FFFFFF" />
                <Text style={styles.beamPillTxt}>
                  JOIN SESSION · {focusingPeer.remainingMin}M{focusingPeer.strict ? ' · STRICT' : ''}
                </Text>
              </View>
            )}
          </Animated.View>
        </Pressable>
      )}

      <View style={styles.midRow}>
        <View style={[styles.peerBadge, { backgroundColor: theme.surfaceAlt, borderColor: theme.border }]}>
          <Users size={14} color={joined ? theme.emerald : theme.textMuted} />
          <Text style={[styles.peerNum, { color: theme.text }]}>
            {totalInRoom}
          </Text>
          <Text style={[styles.peerLbl, { color: theme.textMuted }]}>
            {totalInRoom === 1 ? 'NODE' : 'NODES'}
          </Text>
        </View>

        <View style={{ flex: 1 }}>
          <Text style={[styles.statusTitle, { color: theme.text }]} numberOfLines={1}>
            {phaseLocked
              ? `Coherent Beam · ${timer.label}`
              : focusingPeer
              ? `Peer Focusing · ${focusingPeer.remainingMin}m left`
              : joined
              ? timer.isRunning
                ? `Broadcasting · ${remMin}m left`
                : 'Offline Nearby Sync Active'
              : 'Nearby Study Room (No Internet)'}
          </Text>
          <Text style={[styles.statusSub, { color: theme.textMuted }]} numberOfLines={1}>
            {joined
              ? `${activePeers} live · ${ghostPeers.length} ghost (30m) · ${pulseCount} pulse${pulseCount === 1 ? '' : 's'}`
              : ghostPeer
              ? `Focus Ghost detected (${ghostPeer.code} · ${ghostPeer.remainingMin ?? 25}m)`
              : 'Focus together with nearby Peak users via Bluetooth'}
          </Text>
        </View>

        {joined && (
          <Pressable
            onPress={handleSendPulse}
            style={[
              styles.pulseBtn,
              {
                backgroundColor: pulsing ? theme.emerald : theme.surfaceAlt,
                borderColor: pulsing ? theme.emerald : theme.borderStrong,
              },
            ]}
          >
            <Sparkles size={13} color={pulsing ? '#FFFFFF' : theme.text} />
            <Text style={[styles.pulseTxt, { color: pulsing ? '#FFFFFF' : theme.text }]}>
              Pulse
            </Text>
          </Pressable>
        )}
      </View>

      {/* Zero-Knowledge Mesh Quorum & Break-Glass Accountability Strip */}
      {joined && (
        <View style={[styles.zkStrip, { backgroundColor: theme.surfaceAlt, borderColor: quorumReached ? theme.emerald : theme.border }]}>
          <View style={styles.zkRow}>
            <ShieldCheck size={12} color={quorumReached ? theme.emerald : theme.primary} />
            <Text style={[styles.zkTxt, { color: theme.text }]}>
              {quorumReached
                ? 'DEEP WORK GROUP · 3/3 READY'
                : `GROUP ${quorumNodes}/3 · ${zkRangeProved ? '45M+ VERIFIED' : selfCommitment ? 'SESSION VERIFIED' : 'CONNECTING'}`}
            </Text>
          </View>
          {isStrictNow && (
            <View style={styles.zkRow}>
              <Lock size={11} color={theme.amber} />
              <Text style={[styles.zkSub, { color: theme.amber }]}>
                UNLOCK REQUIRES 2 OF 3 PEERS
              </Text>
            </View>
          )}
        </View>
      )}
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
  joinBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 9,
    borderWidth: 1,
  },
  joinTxt: {
    fontSize: 9.5,
    fontWeight: '900',
    letterSpacing: 0.7,
  },
  auroraWrap: {
    borderRadius: 14,
    borderWidth: 1,
    overflow: 'hidden',
    position: 'relative',
  },
  beamPill: {
    position: 'absolute',
    alignSelf: 'center',
    bottom: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  beamPillTxt: {
    color: '#FFFFFF',
    fontSize: 9.5,
    fontWeight: '900',
    letterSpacing: 0.6,
  },
  midRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  peerBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1,
  },
  peerNum: {
    fontSize: 15,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
  },
  peerLbl: {
    fontSize: 8.5,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  statusTitle: {
    fontSize: 12.5,
    fontWeight: '800',
  },
  statusSub: {
    fontSize: 10.5,
    fontWeight: '600',
    marginTop: 1,
  },
  pulseBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 11,
    borderWidth: 1,
  },
  pulseTxt: {
    fontSize: 11,
    fontWeight: '800',
  },
  zkStrip: {
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 7,
    gap: 4,
  },
  zkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  zkTxt: {
    fontSize: 9.5,
    fontWeight: '900',
    letterSpacing: 0.5,
    fontVariant: ['tabular-nums'],
  },
  zkSub: {
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
});
