import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Flame, ShieldAlert, ShieldCheck, Swords, Zap } from 'lucide-react-native';
import { usePeak, usePeakTimer } from '@/context/PeakContext';
import { Card } from '@/components/ui/Card';
import { DotGridBackdrop, IndexLabel } from '@/components/ui/HudPrimitives';
import {
  AdversaryLure,
  applyReinforceStep,
  ArenaPolicyState,
  INITIAL_ARENA_POLICY,
  loadArenaPolicyFromSqlite,
  LureTriggerType,
  recordArenaExperience,
  synthesizeAdversaryLure,
} from '@/utils/adversarialArena';

const VECTOR_LABELS: Record<LureTriggerType, string> = {
  clickbait_research: 'Clickbait',
  social_fomo: 'FOMO',
  phantom_badge: 'Badge',
  switch_bait: 'Switch',
};

export const AdversarialArenaCard: React.FC = React.memo(function AdversarialArenaCard() {
  const timer = usePeakTimer();
  const { theme, db, hapticTap } = usePeak();
  const [policy, setPolicy] = useState<ArenaPolicyState>(INITIAL_ARENA_POLICY);
  const [activeLure, setActiveLure] = useState<AdversaryLure | null>(null);
  const [lastOutcome, setLastOutcome] = useState<{ resisted: boolean; reactionMs: number } | null>(null);
  const [autoSpar, setAutoSpar] = useState(false);

  // Hydrate Peak AI policy weights from SQLite replay buffer on mount
  useEffect(() => {
    let active = true;
    loadArenaPolicyFromSqlite().then((loaded) => {
      if (active) setPolicy(loaded);
    });
    return () => {
      active = false;
    };
  }, []);

  const spawnLure = () => {
    const lure = synthesizeAdversaryLure(
      policy,
      db.blockEvents,
      timer.label || 'Deep Focus',
      db.settings.semanticSubjectKeywords ?? []
    );
    setActiveLure(lure);
    setLastOutcome(null);
    hapticTap('medium');
  };

  // Auto-sparring interval during active focus session if toggled on
  useEffect(() => {
    if (!autoSpar || !timer.isRunning || timer.isPaused || activeLure) return;
    const id = setTimeout(() => {
      const lure = synthesizeAdversaryLure(
        policy,
        db.blockEvents,
        timer.label || 'Deep Focus',
        db.settings.semanticSubjectKeywords ?? []
      );
      setActiveLure(lure);
      setLastOutcome(null);
      hapticTap('medium');
    }, 18_000);
    return () => clearTimeout(id);
  }, [autoSpar, timer.isRunning, timer.isPaused, activeLure, policy, db.blockEvents, timer.label, db.settings.semanticSubjectKeywords, hapticTap]);

  const handleRespond = (resisted: boolean) => {
    if (!activeLure) return;
    const reactionMs = Math.max(120, Date.now() - activeLure.spawnedAtMs);
    const nextPolicy = applyReinforceStep(policy, activeLure, resisted, reactionMs);
    setPolicy(nextPolicy);
    setLastOutcome({ resisted, reactionMs });
    recordArenaExperience(activeLure, resisted, reactionMs);
    setActiveLure(null);
    hapticTap(resisted ? 'success' : 'error');
  };

  return (
    <Card flush style={{ padding: 14, gap: 10 }}>
      <DotGridBackdrop spacing={14} opacity={0.35} />
      <View style={styles.topRow}>
        <View style={styles.left}>
          <Swords size={13} color={theme.danger} />
          <IndexLabel index="AI" label="PEAK FOCUS TRAINER" />
        </View>
        <View style={[styles.lvlPill, { backgroundColor: theme.surfaceAlt, borderColor: theme.border }]}>
          <Flame size={11} color={theme.amber} />
          <Text style={[styles.lvlTxt, { color: theme.text }]}>
            LEVEL {policy.curriculumLevel} · {policy.antifragileScore}%
          </Text>
        </View>
      </View>

      {/* Peak AI Memory & Reflex Telemetry */}
      <Text style={[styles.memLine, { color: theme.textMuted }]}>
        SMART TRAINER · {policy.memoryEvents} ROUNDS · {policy.resistCount}W/{policy.succumbCount}L
        {policy.avgReactionMs > 0 ? ` · ${(policy.avgReactionMs / 1000).toFixed(1)}s AVG` : ''}
      </Text>

      {/* Live Policy Distribution */}
      <View style={styles.vecRow}>
        {(Object.keys(VECTOR_LABELS) as LureTriggerType[]).map((k) => {
          const pct = Math.round(policy.weights[k] * 100);
          return (
            <View
              key={k}
              style={[styles.vecChip, { backgroundColor: theme.surfaceAlt, borderColor: theme.border }]}
            >
              <Text style={[styles.vecLbl, { color: theme.textMuted }]}>{VECTOR_LABELS[k]}</Text>
              <Text style={[styles.vecVal, { color: theme.text }]}>{pct}%</Text>
            </View>
          );
        })}
      </View>

      {activeLure ? (
        <View
          style={[
            styles.lureBox,
            { backgroundColor: theme.dangerSoft, borderColor: theme.danger },
          ]}
        >
          <View style={styles.lureHead}>
            <ShieldAlert size={13} color={theme.danger} />
            <Text style={[styles.lureTag, { color: theme.danger }]}>
              PEAK AI LV {activeLure.difficulty} · {activeLure.targetApp.toUpperCase()}
            </Text>
          </View>
          <Text style={[styles.lureHeadline, { color: theme.text }]}>{activeLure.headline}</Text>
          <Text style={[styles.lureSub, { color: theme.textSecondary }]}>{activeLure.subtext}</Text>
          <View style={styles.lureBtns}>
            <Pressable
              onPress={() => handleRespond(true)}
              style={[styles.respBtn, { backgroundColor: theme.primary }]}
            >
              <ShieldCheck size={13} color={theme.primaryText} />
              <Text style={[styles.respTxt, { color: theme.primaryText }]}>RESIST (+1)</Text>
            </Pressable>
            <Pressable
              onPress={() => handleRespond(false)}
              style={[
                styles.respBtn,
                { backgroundColor: theme.surfaceAlt, borderWidth: 1, borderColor: theme.danger },
              ]}
            >
              <Text style={[styles.respTxt, { color: theme.danger }]}>GAVE IN (-1)</Text>
            </Pressable>
          </View>
        </View>
      ) : (
        <View style={styles.idleRow}>
          <Pressable
            onPress={spawnLure}
            style={[styles.spawnBtn, { backgroundColor: theme.primary }]}
          >
            <Zap size={13} color={theme.primaryText} />
            <Text style={[styles.spawnTxt, { color: theme.primaryText }]}>
              Test My Focus
            </Text>
          </Pressable>
          <Pressable
            onPress={() => {
              hapticTap('light');
              setAutoSpar((v) => !v);
            }}
            style={[
              styles.autoBtn,
              {
                backgroundColor: autoSpar ? theme.emeraldSoft : theme.surfaceAlt,
                borderColor: autoSpar ? theme.emerald : theme.border,
              },
            ]}
          >
            <Text style={[styles.autoTxt, { color: autoSpar ? theme.emerald : theme.textSecondary }]}>
              {autoSpar ? 'AUTO ON' : 'AUTO OFF'}
            </Text>
          </Pressable>
        </View>
      )}

      {lastOutcome && (
        <Text
          style={[
            styles.outcomeTxt,
            { color: lastOutcome.resisted ? theme.emerald : theme.danger },
          ]}
        >
          {lastOutcome.resisted
            ? `✓ Resisted in ${(lastOutcome.reactionMs / 1000).toFixed(1)}s · Trainer updated`
            : `✕ Distracted · Trainer learned this weak spot`}
        </Text>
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
  lvlPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    borderWidth: 1,
  },
  lvlTxt: {
    fontSize: 9.5,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
  },
  memLine: {
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.5,
    fontVariant: ['tabular-nums'],
  },
  vecRow: {
    flexDirection: 'row',
    gap: 6,
  },
  vecChip: {
    flex: 1,
    borderRadius: 8,
    borderWidth: 1,
    paddingVertical: 5,
    alignItems: 'center',
  },
  vecLbl: {
    fontSize: 8.5,
    fontWeight: '800',
  },
  vecVal: {
    fontSize: 11,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
    marginTop: 1,
  },
  lureBox: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 11,
    gap: 6,
  },
  lureHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  lureTag: {
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 0.7,
  },
  lureHeadline: {
    fontSize: 13,
    fontWeight: '900',
  },
  lureSub: {
    fontSize: 10.5,
    fontWeight: '600',
  },
  lureBtns: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 4,
  },
  respBtn: {
    flex: 1,
    height: 36,
    borderRadius: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  respTxt: {
    color: '#FFFFFF',
    fontSize: 10.5,
    fontWeight: '900',
    letterSpacing: 0.5,
  },
  idleRow: {
    flexDirection: 'row',
    gap: 8,
  },
  spawnBtn: {
    flex: 1.5,
    height: 38,
    borderRadius: 11,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  spawnTxt: {
    fontSize: 11.5,
    fontWeight: '900',
  },
  autoBtn: {
    flex: 0.8,
    height: 38,
    borderRadius: 11,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  autoTxt: {
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.5,
  },
  outcomeTxt: {
    fontSize: 10.5,
    fontWeight: '800',
  },
});
