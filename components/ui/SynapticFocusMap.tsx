import React, { useMemo, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Line, Text as SvgText } from 'react-native-svg';
import { GitBranch, ShieldBan, Timer, Zap } from 'lucide-react-native';
import { useNowMinBucket, usePeak, usePeakTimerStatus } from '@/context/PeakContext';
import { Card } from '@/components/ui/Card';
import { IndexLabel, PulseDot } from '@/components/ui/HudPrimitives';
import { hasMorningGateCleared, isTimeWithinWindow } from '@/utils/time';
import type { BlockedItem } from '@/types/models';

const W = 320;
const H = 196;
const CX = W / 2;
const CY = H / 2;

export const SynapticFocusMap: React.FC = React.memo(function SynapticFocusMap() {
  const nowMinBucket = useNowMinBucket();
  const nowMs = nowMinBucket * 60_000;
  const timer = usePeakTimerStatus();
  const { theme, db, updateBlockedItem, startQuickBlock, hapticTap } = usePeak();
  const [selectedCluster, setSelectedCluster] = useState<'short' | 'social' | 'all'>('short');

  const isLocked =
    db.settings.lockdownActive && !!db.settings.lockdownUntil && db.settings.lockdownUntil > nowMs;
  const isStrictProtected =
    isLocked ||
    (db.settings.quickBlockActive && !!db.settings.quickBlockUntil && db.settings.quickBlockUntil > nowMs) ||
    (timer.isRunning && timer.phase === 'focus') ||
    (!!db.settings.nightCurfewEnabled &&
      isTimeWithinWindow(db.settings.nightCurfewStart ?? '23:00', db.settings.nightCurfewEnd ?? '07:00', new Date(nowMs))) ||
    (!!db.settings.morningDopamineGateEnabled &&
      !hasMorningGateCleared(db.sessions, db.timetableBlocks, new Date(nowMs))) ||
    !!db.settings.earnedOnlyAccessEnabled;

  const { nodes, edges, clusterItems, clusterTitle, totalClusterMin, totalSwitches } = useMemo(() => {
    const apps = db.blockedItems
      .filter((i) => i.type === 'app' && !i.isWhitelisted)
      .sort((a, b) => b.usedTodaySec - a.usedTodaySec)
      .slice(0, 6);

    // Compute real context-switch transitions from blockEvents
    const switchCounts: Record<string, number> = {};
    for (let i = 1; i < db.blockEvents.length; i++) {
      const a = db.blockEvents[i - 1].itemName;
      const b = db.blockEvents[i].itemName;
      if (a !== b) {
        const key = [a, b].sort().join('→');
        switchCounts[key] = (switchCounts[key] ?? 0) + 1;
      }
    }

    const totalSw = Object.values(switchCounts).reduce((acc, v) => acc + v, 0);

    const nList = apps.map((item, idx) => {
      const angle = ((idx / Math.max(1, apps.length)) * Math.PI * 2) - Math.PI / 2;
      const usedMin = Math.round(item.usedTodaySec / 60);
      // Higher usage = stronger gravity pull toward center
      const dist = Math.max(54, 78 - Math.min(22, usedMin * 0.4));
      const x = Math.round(CX + Math.cos(angle) * dist);
      const y = Math.round(CY + Math.sin(angle) * (dist * 0.78));
      const r = Math.min(21, Math.max(13, 13 + Math.floor(usedMin / 15)));
      return { item, x, y, r, usedMin };
    });

    const eList: { x1: number; y1: number; x2: number; y2: number; weight: number }[] = [];
    for (let i = 0; i < nList.length; i++) {
      // Edge to Focus Core
      eList.push({
        x1: CX,
        y1: CY,
        x2: nList[i].x,
        y2: nList[i].y,
        weight: Math.max(1, Math.min(3, Math.ceil(nList[i].usedMin / 20))),
      });
      // Edge to adjacent cluster node
      if (nList.length > 1) {
        const next = nList[(i + 1) % nList.length];
        const key = [nList[i].item.name, next.item.name].sort().join('→');
        const sw = switchCounts[key] ?? 0;
        if (sw > 0 || i < 2) {
          eList.push({
            x1: nList[i].x,
            y1: nList[i].y,
            x2: next.x,
            y2: next.y,
            weight: Math.max(1, Math.min(3, sw || 1)),
          });
        }
      }
    }

    const filtered: BlockedItem[] = apps.filter((a) => {
      const cat = (a.category || '').toLowerCase();
      const id = a.identifier.toLowerCase();
      if (selectedCluster === 'short') {
        return a.blockReels || cat === 'video' || id.includes('youtube') || id.includes('tiktok') || id.includes('instagram');
      }
      if (selectedCluster === 'social') {
        return cat === 'social' || id.includes('instagram') || id.includes('twitter') || id.includes('reddit');
      }
      return true;
    });
    const finalCluster = filtered.length > 0 ? filtered : apps;
    const cMin = finalCluster.reduce((acc, a) => acc + Math.round(a.usedTodaySec / 60), 0);
    const cTitle =
      selectedCluster === 'short'
        ? 'Short Videos'
        : selectedCluster === 'social'
        ? 'Social Apps'
        : 'All Distracting Apps';

    return {
      nodes: nList,
      edges: eList,
      clusterItems: finalCluster,
      clusterTitle: cTitle,
      totalClusterMin: cMin,
      totalSwitches: totalSw,
    };
  }, [db.blockedItems, db.blockEvents, selectedCluster]);

  const handleSeverCluster = () => {
    hapticTap('warning');
    for (const it of clusterItems) {
      updateBlockedItem(it.id, { isEnabled: true, dailyLimitMin: 0 });
    }
    Alert.alert(
      'Apps Blocked',
      `${clusterItems.length} app${clusterItems.length === 1 ? '' : 's'} in "${clusterTitle}" set to Full Block.`
    );
  };

  const handleAllow15m = () => {
    if (isStrictProtected) {
      Alert.alert('Rule Protected', 'Cannot loosen limits while a shield, strict mode, or focus session is active.');
      return;
    }
    if (db.settings.delayedChangesEnabled) {
      Alert.alert('24h Delay Active', 'Disable 24h Rule Delay before loosening limits here.');
      return;
    }
    hapticTap('medium');
    for (const it of clusterItems) {
      updateBlockedItem(it.id, { isEnabled: true, dailyLimitMin: 15 });
    }
    Alert.alert('Daily Limit Set', `${clusterItems.length} app(s) set to 15m/day.`);
  };

  return (
    <Card flush style={{ padding: 14, gap: 10 }}>
      <View style={styles.topRow}>
        <View style={styles.left}>
          <PulseDot size={5.5} active={timer.isRunning} color={theme.primary} />
          <IndexLabel index="MAP" label="DISTRACTION MAP" />
        </View>
        <Text style={[styles.swTag, { color: theme.textMuted }]}>
          {totalSwitches} SWITCHES
        </Text>
      </View>

      {/* Cluster Filter Chips */}
      <View style={styles.chipRow}>
        {(
          [
            { id: 'short', label: 'Short Videos' },
            { id: 'social', label: 'Social' },
            { id: 'all', label: 'All Apps' },
          ] as const
        ).map((c) => {
          const active = selectedCluster === c.id;
          return (
            <Pressable
              key={c.id}
              onPress={() => {
                hapticTap('light');
                setSelectedCluster(c.id);
              }}
              style={[
                styles.chip,
                {
                  backgroundColor: active ? theme.primary : theme.surfaceAlt,
                  borderColor: active ? theme.primary : theme.border,
                },
              ]}
            >
              <Text style={[styles.chipTxt, { color: active ? theme.primaryText : theme.textSecondary }]}>
                {c.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {/* Neural Force Topology Canvas */}
      <View
        style={[
          styles.canvasWrap,
          {
            backgroundColor: theme.isDark ? '#07070A' : '#F4F4F8',
            borderColor: theme.border,
          },
        ]}
      >
        <Svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`}>
          {/* Gravity Well Rings */}
          <Circle cx={CX} cy={CY} r={54} stroke={theme.border} strokeDasharray="3 4" fill="none" />
          <Circle cx={CX} cy={CY} r={84} stroke={theme.border} strokeDasharray="2 5" fill="none" />

          {/* Synaptic Switch Edges */}
          {edges.map((e, idx) => (
            <Line
              key={idx}
              x1={e.x1}
              y1={e.y1}
              x2={e.x2}
              y2={e.y2}
              stroke={theme.primary}
              strokeWidth={e.weight}
              opacity={0.35}
            />
          ))}

          {/* Distraction Nodes */}
          {nodes.map((n) => {
            const blockedNow = n.item.isEnabled && n.item.dailyLimitMin === 0;
            const nodeCol = blockedNow ? theme.danger : theme.amber;
            return (
              <React.Fragment key={n.item.id}>
                <Circle
                  cx={n.x}
                  cy={n.y}
                  r={n.r}
                  fill={theme.surface}
                  stroke={nodeCol}
                  strokeWidth={1.8}
                />
                <SvgText
                  x={n.x}
                  y={n.y + 3}
                  fontSize="8.5"
                  fontWeight="900"
                  fill={theme.text}
                  textAnchor="middle"
                >
                  {n.item.name.slice(0, 4).toUpperCase()}
                </SvgText>
                <SvgText
                  x={n.x}
                  y={n.y + n.r + 10}
                  fontSize="8"
                  fontWeight="700"
                  fill={theme.textMuted}
                  textAnchor="middle"
                >
                  {n.usedMin}m
                </SvgText>
              </React.Fragment>
            );
          })}

          {/* Center Focus Core */}
          <Circle cx={CX} cy={CY} r={24} fill={theme.primary} opacity={0.18} />
          <Circle cx={CX} cy={CY} r={17} fill={theme.primary} />
          <SvgText
            x={CX}
            y={CY + 3}
            fontSize="8.5"
            fontWeight="900"
            fill={theme.primaryText}
            textAnchor="middle"
          >
            {timer.isRunning ? 'LIVE' : 'PEAK'}
          </SvgText>
        </Svg>
        {nodes.map((n) => (
          <Pressable
            key={`hit_${n.item.id}`}
            accessibilityLabel={`Inspect ${n.item.name}`}
            onPress={() => {
              hapticTap('light');
              setSelectedCluster(n.item.category?.toLowerCase() === 'social' ? 'social' : 'short');
            }}
            style={{
              position: 'absolute',
              left: `${((n.x - n.r - 4) / W) * 100}%`,
              top: n.y - n.r - 4,
              width: (n.r + 4) * 2,
              height: (n.r + 4) * 2,
              borderRadius: n.r + 4,
            }}
          />
        ))}
      </View>

      {/* Cluster Inspector & Surgical Actions */}
      <View style={[styles.clusterBox, { backgroundColor: theme.surfaceAlt, borderColor: theme.border }]}>
        <View style={styles.clusterHead}>
          <GitBranch size={12} color={theme.primary} />
          <Text style={[styles.clusterTitle, { color: theme.text }]} numberOfLines={1}>
            {clusterTitle.toUpperCase()}
          </Text>
          <Text style={[styles.clusterMeta, { color: theme.textMuted }]}>
            {clusterItems.length} APPS · {totalClusterMin}M TODAY
          </Text>
        </View>
        <View style={styles.clusterActions}>
          <Pressable
            onPress={handleSeverCluster}
            style={[styles.cBtnPrimary, { backgroundColor: theme.danger }]}
          >
            <ShieldBan size={12} color="#FFFFFF" />
            <Text style={[styles.cBtnTxt, { color: '#FFFFFF' }]}>Block All</Text>
          </Pressable>
          <Pressable
            onPress={handleAllow15m}
            style={[styles.cBtn, { backgroundColor: theme.surface, borderColor: theme.border }]}
          >
            <Timer size={12} color={theme.text} />
            <Text style={[styles.cBtnTxt, { color: theme.text }]}>Allow 15m</Text>
          </Pressable>
          <Pressable
            onPress={() => {
              hapticTap('medium');
              startQuickBlock(30);
            }}
            style={[styles.cBtn, { backgroundColor: theme.surface, borderColor: theme.border }]}
          >
            <Zap size={12} color={theme.primary} />
            <Text style={[styles.cBtnTxt, { color: theme.primary }]}>Lock 30m</Text>
          </Pressable>
        </View>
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
  swTag: {
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 0.7,
    fontVariant: ['tabular-nums'],
  },
  chipRow: {
    flexDirection: 'row',
    gap: 6,
  },
  chip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 9,
    borderWidth: 1,
  },
  chipTxt: {
    fontSize: 10.5,
    fontWeight: '800',
  },
  canvasWrap: {
    borderRadius: 16,
    borderWidth: 1,
    overflow: 'hidden',
  },
  clusterBox: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 10,
    gap: 8,
  },
  clusterHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  clusterTitle: {
    flex: 1,
    fontSize: 10.5,
    fontWeight: '900',
    letterSpacing: 0.6,
  },
  clusterMeta: {
    fontSize: 9.5,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  clusterActions: {
    flexDirection: 'row',
    gap: 6,
  },
  cBtnPrimary: {
    flex: 1.2,
    height: 33,
    borderRadius: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingHorizontal: 8,
  },
  cBtn: {
    flex: 1,
    height: 33,
    borderRadius: 10,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingHorizontal: 8,
  },
  cBtnTxt: {
    fontSize: 10.5,
    fontWeight: '800',
  },
});
