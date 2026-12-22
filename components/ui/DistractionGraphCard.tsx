import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Line, Text as SvgText } from 'react-native-svg';
import { usePeak } from '@/context/PeakContext';
import { Card } from '@/components/ui/Card';
import { IndexLabel } from '@/components/ui/HudPrimitives';
import { buildDistractionGraph } from '@/utils/distractionGraph';

const SIZE = 248;
const CX = SIZE / 2;
const CY = SIZE / 2;
const ORBIT_R = 84;

export const DistractionGraphCard: React.FC = React.memo(function DistractionGraphCard() {
  const { theme, db, hapticTap } = usePeak();
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);

  const graph = useMemo(
    () => buildDistractionGraph(db.blockEvents),
    [db.blockEvents]
  );

  const positioned = useMemo(() => {
    const count = graph.nodes.length;
    if (count === 0) return [];
    const maxTotal = Math.max(1, ...graph.nodes.map((n) => n.total));
    return graph.nodes.map((node, idx) => {
      if (count === 1) {
        return { ...node, x: CX, y: CY, r: 28 };
      }
      const angle = (idx / count) * Math.PI * 2 - Math.PI / 2;
      const r = 16 + Math.round((node.total / maxTotal) * 12);
      return {
        ...node,
        x: CX + Math.cos(angle) * ORBIT_R,
        y: CY + Math.sin(angle) * ORBIT_R,
        r,
      };
    });
  }, [graph.nodes]);

  const posByName = useMemo(() => {
    const m = new Map<string, (typeof positioned)[number]>();
    for (const p of positioned) m.set(p.id, p);
    return m;
  }, [positioned]);

  return (
    <Card>
      <View style={styles.topRow}>
        <IndexLabel index="GRAPH" label="ON-DEVICE DISTRACTION MAP" />
        <Text style={[styles.statPill, { color: theme.textMuted }]}>
          {graph.totalEvents} EVENTS
        </Text>
      </View>

      {graph.nodes.length === 0 ? (
        <Text style={[styles.empty, { color: theme.textMuted }]}>
          No distraction events yet. As Peak blocks apps or sites, your real habit loops will appear here 100% offline.
        </Text>
      ) : (
        <>
          <View style={styles.canvasWrap}>
            <Svg width={SIZE} height={SIZE}>
              {/* Subtle orbital ring */}
              {positioned.length > 1 && (
                <Circle
                  cx={CX}
                  cy={CY}
                  r={ORBIT_R}
                  fill="none"
                  stroke={theme.border}
                  strokeWidth={1}
                  strokeDasharray="3 5"
                />
              )}

              {/* Habit loop edges */}
              {graph.edges.map((edge, idx) => {
                const a = posByName.get(edge.from.toLowerCase());
                const b = posByName.get(edge.to.toLowerCase());
                if (!a || !b) return null;
                return (
                  <Line
                    key={`${edge.from}-${edge.to}-${idx}`}
                    x1={a.x}
                    y1={a.y}
                    x2={b.x}
                    y2={b.y}
                    stroke={theme.textSecondary}
                    strokeOpacity={Math.min(0.85, 0.25 + edge.count * 0.15)}
                    strokeWidth={Math.min(4, 1.2 + edge.count * 0.7)}
                  />
                );
              })}

              {/* Center metric */}
              {positioned.length > 1 && (
                <>
                  <SvgText
                    x={CX}
                    y={CY - 2}
                    textAnchor="middle"
                    fontSize={20}
                    fontWeight="900"
                    fill={theme.text}
                  >
                    {`${graph.deflectionRatePct}%`}
                  </SvgText>
                  <SvgText
                    x={CX}
                    y={CY + 13}
                    textAnchor="middle"
                    fontSize={8.5}
                    fontWeight="700"
                    fill={theme.textMuted}
                  >
                    BLOCKED
                  </SvgText>
                </>
              )}

              {/* Nodes */}
              {positioned.map((node) => {
                const shortLabel =
                  node.label.length > 10 ? `${node.label.slice(0, 9)}…` : node.label;
                const isSel = selectedNodeId === node.id;
                return (
                  <React.Fragment key={node.id}>
                    <Circle
                      cx={node.x}
                      cy={node.y}
                      r={node.r}
                      fill={isSel ? theme.primary : theme.surfaceAlt}
                      stroke={isSel ? theme.primary : theme.text}
                      strokeWidth={isSel ? 2 : 1.2}
                    />
                    <SvgText
                      x={node.x}
                      y={node.y + 4}
                      textAnchor="middle"
                      fontSize={10}
                      fontWeight="900"
                      fill={isSel ? theme.primaryText : theme.text}
                    >
                      {node.total}
                    </SvgText>
                    <SvgText
                      x={node.x}
                      y={node.y + node.r + 12}
                      textAnchor="middle"
                      fontSize={9}
                      fontWeight="700"
                      fill={theme.textSecondary}
                    >
                      {shortLabel}
                    </SvgText>
                  </React.Fragment>
                );
              })}
            </Svg>
            {positioned.map((node) => (
              <Pressable
                key={`hit_${node.id}`}
                accessibilityLabel={`Select ${node.label}`}
                onPress={() => {
                  hapticTap('light');
                  setSelectedNodeId((prev) => (prev === node.id ? null : node.id));
                }}
                style={{
                  position: 'absolute',
                  left: node.x - node.r - 4,
                  top: node.y - node.r - 4,
                  width: (node.r + 4) * 2,
                  height: (node.r + 4) * 2,
                  borderRadius: node.r + 4,
                }}
              />
            ))}
          </View>

          {selectedNodeId && (() => {
            const node = graph.nodes.find((n) => n.id === selectedNodeId);
            if (!node) return null;
            return (
              <View
                style={{
                  flexDirection: 'row',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  paddingHorizontal: 10,
                  paddingVertical: 7,
                  borderRadius: 10,
                  backgroundColor: theme.surfaceAlt,
                  borderWidth: 1,
                  borderColor: theme.borderStrong,
                  marginBottom: 8,
                }}
              >
                <Text style={{ fontSize: 11, fontWeight: '800', color: theme.text }}>
                  {node.label}
                </Text>
                <Text style={{ fontSize: 11, fontWeight: '700', color: theme.textSecondary }}>
                  {node.blocked} blocked · {node.unlocked} unlocked ({node.deflectionPct}%)
                </Text>
              </View>
            );
          })()}

          <View style={[styles.metaRow, { borderTopColor: theme.border }]}>
            <Text style={[styles.metaText, { color: theme.textMuted }]}>
              PEAK HOUR: <Text style={{ color: theme.text, fontWeight: '800' }}>{graph.peakHourLabel ?? '—'}</Text>
            </Text>
            <Text style={[styles.metaText, { color: theme.textMuted }]}>
              LOOPS: <Text style={{ color: theme.text, fontWeight: '800' }}>{graph.edges.length}</Text>
            </Text>
          </View>

          {graph.edges.length > 0 && (
            <View style={{ marginTop: 8, gap: 4 }}>
              {graph.edges.slice(0, 3).map((e, i) => (
                <Text
                  key={`${e.from}-${e.to}-lbl-${i}`}
                  style={{ fontSize: 11, fontWeight: '600', color: theme.textSecondary }}
                >
                  {e.from} → {e.to} · {e.count}×
                </Text>
              ))}
            </View>
          )}
        </>
      )}
    </Card>
  );
});

const styles = StyleSheet.create({
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  statPill: { fontSize: 10, fontWeight: '800', letterSpacing: 0.9 },
  empty: { fontSize: 12, lineHeight: 18, marginTop: 10 },
  canvasWrap: { alignItems: 'center', marginVertical: 4 },
  metaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  metaText: { fontSize: 10, fontWeight: '700', letterSpacing: 0.6 },
});
