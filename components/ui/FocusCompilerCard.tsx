import React, { useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { CheckCircle2, Cpu, Play, ShieldCheck, XCircle } from 'lucide-react-native';
import { useNowMinBucket, usePeak, usePeakTimerStatus } from '@/context/PeakContext';
import { Card } from '@/components/ui/Card';
import { IndexLabel } from '@/components/ui/HudPrimitives';
import { compileNaturalFocusRule } from '@/utils/focusCompiler';
import { hasMorningGateCleared, isTimeWithinWindow } from '@/utils/time';

const PRESET_SPECS = [
  {
    label: 'Full Policy',
    text: "Block all social media 9-11am and 2-4pm weekdays, but allow YouTube if the title contains 'lecture' or 'tutorial'. If I switch apps >5 times in 10min, trigger 30s breathing exercise and lock for 15min. On weekends, only block after 10pm. Sync with my Google Calendar 'Deep Work' events.",
  },
  {
    label: 'Weekly Cutback',
    text: 'Reduce YouTube by 5% weekly until 15m unless focusing',
  },
  {
    label: 'Night Guard',
    text: 'Block Instagram and TikTok after 10 PM weekdays',
  },
];

type InspectorTab = 'rules' | 'safety' | 'preview';

const KIND_META: Record<string, { badge: string }> = {
  schedule: { badge: 'SCHEDULE' },
  app_limit: { badge: 'APP RULE' },
  app_taper: { badge: 'REDUCE' },
  semantic_allow: { badge: 'STUDY FILTER' },
  switch_loop_guard: { badge: 'SWITCH GUARD' },
  calendar_sync: { badge: 'CALENDAR' },
};

export const FocusCompilerCard: React.FC = React.memo(function FocusCompilerCard() {
  const {
    theme,
    db,
    addBlockedItem,
    updateBlockedItem,
    addSchedule,
    updateSettings,
    queueDelayedChange,
    hapticTap,
  } = usePeak();
  const timer = usePeakTimerStatus();
  const nowMinBucket = useNowMinBucket();
  const nowMs = nowMinBucket * 60_000;
  const isStrictProtected =
    (db.settings.lockdownActive && !!db.settings.lockdownUntil && db.settings.lockdownUntil > nowMs) ||
    (db.settings.quickBlockActive && !!db.settings.quickBlockUntil && db.settings.quickBlockUntil > nowMs) ||
    (timer.isRunning && timer.phase === 'focus') ||
    (!!db.settings.nightCurfewEnabled &&
      isTimeWithinWindow(db.settings.nightCurfewStart ?? '23:00', db.settings.nightCurfewEnd ?? '07:00', new Date(nowMs))) ||
    (!!db.settings.morningDopamineGateEnabled &&
      !hasMorningGateCleared(db.sessions, db.timetableBlocks, new Date(nowMs)));
  const [spec, setSpec] = useState(PRESET_SPECS[0].text);
  const [tab, setTab] = useState<InspectorTab>('rules');
  const [showTechDetails, setShowTechDetails] = useState(false);

  const compiled = useMemo(() => compileNaturalFocusRule(spec), [spec]);

  const handleCompileAndDeploy = () => {
    if (!compiled.ok) {
      Alert.alert('Verification Failed', compiled.contradictionReport);
      return;
    }
    hapticTap('success');
    let applied = 0;
    const semanticKeywordsToAdd: string[] = [];
    let enableSwitchLoopBreaker = false;
    let enableCalendarSync = false;

    for (const act of compiled.actions) {
      if ((act.kind === 'app_limit' || act.kind === 'app_taper') && act.targetPkg && act.targetName) {
        const existing = db.blockedItems.find(
          (b) => b.identifier.toLowerCase() === act.targetPkg!.toLowerCase()
        );
        if (existing) {
          const nextDaily = act.dailyLimitMin ?? existing.dailyLimitMin;
          const isLoosening =
            existing.isEnabled &&
            nextDaily > existing.dailyLimitMin &&
            (existing.dailyLimitMin === 0 || nextDaily > 0);
          const quotaExhausted =
            existing.isEnabled &&
            !existing.isWhitelisted &&
            ((existing.dailyLimitMin > 0 && (existing.usedTodaySec || 0) >= existing.dailyLimitMin * 60) ||
              (existing.launchLimit > 0 && (existing.launchesToday || 0) >= existing.launchLimit));
          if (isLoosening && (isStrictProtected || quotaExhausted)) {
            Alert.alert('Rule Protected', `Cannot loosen ${existing.name} while a shield, focus session, or daily limit is active.`);
            continue;
          }
          if (isLoosening && db.settings.delayedChangesEnabled) {
            queueDelayedChange({
              description: `Raise daily limit for "${existing.name}" to ${nextDaily}m`,
              actionType: 'update_limit',
              payloadJson: JSON.stringify({ itemId: existing.id, dailyLimitMin: nextDaily }),
              delayHours: 24,
            });
            Alert.alert('24h Delay Queued', `Loosening ${existing.name} will take effect in 24 hours.`);
            continue;
          }
          updateBlockedItem(existing.id, {
            isEnabled: true,
            dailyLimitMin: nextDaily,
            taperPercent: act.taperPercent ?? existing.taperPercent,
          });
        } else {
          addBlockedItem({
            type: 'app',
            name: act.targetName,
            identifier: act.targetPkg,
            category: act.targetName === 'YouTube' || act.targetName === 'TikTok' ? 'Video' : 'Social',
            dailyLimitMin: act.dailyLimitMin ?? 0,
          });
        }
        applied += 1;
      } else if (act.kind === 'schedule' && act.startTime && act.endTime) {
        const defProf = db.profiles[0]?.id ?? 'prof_study';
        addSchedule({
          name: `Auto · ${act.dayScope === 'weekdays' ? 'WD' : act.dayScope === 'weekends' ? 'WE' : 'ALL'} ${act.startTime}–${act.endTime}`,
          profileId: defProf,
          days: act.days ?? [0, 1, 2, 3, 4, 5, 6],
          startTime: act.startTime,
          endTime: act.endTime,
          strict: !act.unlessFocusing,
          enabled: true,
          reminderMinutesBefore: 5,
        });
        applied += 1;
      } else if (act.kind === 'semantic_allow' && act.keywords?.length) {
        semanticKeywordsToAdd.push(...act.keywords);
        applied += 1;
      } else if (act.kind === 'switch_loop_guard') {
        enableSwitchLoopBreaker = true;
        applied += 1;
      } else if (act.kind === 'calendar_sync') {
        enableCalendarSync = true;
        applied += 1;
      }
    }

    if (semanticKeywordsToAdd.length > 0 || enableSwitchLoopBreaker || enableCalendarSync) {
      const mergedKeywords = Array.from(
        new Set([...(db.settings.semanticSubjectKeywords ?? []), ...semanticKeywordsToAdd])
      );
      updateSettings({
        ...(semanticKeywordsToAdd.length > 0
          ? { semanticFirewallEnabled: true, semanticSubjectKeywords: mergedKeywords }
          : {}),
        ...(enableSwitchLoopBreaker ? { appSwitchLoopBreakerEnabled: true } : {}),
        ...(enableCalendarSync ? { calendarBlockingEnabled: true } : {}),
      });
    }

    Alert.alert(
      'Rules Applied',
      `Activated ${applied} rule${applied === 1 ? '' : 's'} in Peak:\n\n${compiled.actions.map((a) => `• ${a.summary}`).join('\n')}`
    );
  };

  const scheduleCount = compiled.actions.filter((a) => a.kind === 'schedule').length;
  const appCount = compiled.actions.filter((a) => a.kind === 'app_limit' || a.kind === 'app_taper').length;
  const allChecksPassed = compiled.proofs.every((p) => p.proved);

  return (
    <Card flush style={{ padding: 14, gap: 10 }}>
      <View style={styles.topRow}>
        <View style={styles.left}>
          <Cpu size={13} color={theme.primary} />
          <IndexLabel index="SMART" label="PLAIN-ENGLISH RULE BUILDER" />
        </View>
        <View
          style={[
            styles.okPill,
            {
              backgroundColor: compiled.ok ? theme.emeraldSoft : theme.dangerSoft,
              borderColor: compiled.ok ? theme.emerald : theme.danger,
            },
          ]}
        >
          {compiled.ok ? (
            <CheckCircle2 size={11} color={theme.emerald} />
          ) : (
            <XCircle size={11} color={theme.danger} />
          )}
          <Text
            style={[
              styles.okTxt,
              { color: compiled.ok ? theme.emerald : theme.danger },
            ]}
          >
            {compiled.ok ? 'READY' : 'CONFLICT'}
          </Text>
        </View>
      </View>

      <TextInput
        value={spec}
        onChangeText={setSpec}
        multiline
        placeholder="Type what you want in plain English (e.g. Block Instagram 9am–5pm weekdays)..."
        placeholderTextColor={theme.textMuted}
        style={[
          styles.input,
          {
            backgroundColor: theme.surfaceAlt,
            color: theme.text,
            borderColor: theme.border,
          },
        ]}
      />

      <View style={styles.presetRow}>
        {PRESET_SPECS.map((p) => (
          <Pressable
            key={p.label}
            onPress={() => {
              hapticTap('light');
              setSpec(p.text);
            }}
            style={[
              styles.presetChip,
              {
                backgroundColor: spec === p.text ? theme.primarySoft : theme.surfaceAlt,
                borderColor: spec === p.text ? theme.primary : theme.border,
              },
            ]}
          >
            <Text
              style={[
                styles.presetTxt,
                { color: spec === p.text ? theme.primary : theme.textSecondary },
              ]}
            >
              {p.label}
            </Text>
          </Pressable>
        ))}
      </View>

      {/* Human-Readable Status Strip */}
      <View style={styles.stageRow}>
        {[
          { label: 'RULES', sub: `${compiled.actions.length} detected`, ok: compiled.actions.length > 0 },
          { label: 'SCHEDULES', sub: `${scheduleCount} windows`, ok: true },
          { label: 'APPS', sub: `${appCount} targeted`, ok: true },
          { label: 'SAFETY', sub: allChecksPassed ? 'Verified' : 'Check', ok: allChecksPassed },
        ].map((st) => (
          <View
            key={st.label}
            style={[
              styles.stagePill,
              {
                backgroundColor: st.ok ? theme.surfaceAlt : theme.dangerSoft,
                borderColor: st.ok ? theme.borderStrong : theme.danger,
              },
            ]}
          >
            <Text
              style={[
                styles.stageLabel,
                { color: st.ok ? theme.emerald : theme.danger },
              ]}
            >
              {st.label}
            </Text>
            <Text style={[styles.stageSub, { color: theme.textMuted }]} numberOfLines={1}>
              {st.sub}
            </Text>
          </View>
        ))}
      </View>

      {/* Inspector Tabs */}
      <View style={[styles.tabRow, { backgroundColor: theme.surfaceAlt, borderColor: theme.border }]}>
        {(
          [
            { id: 'rules', label: 'RULES' },
            { id: 'safety', label: 'SAFETY CHECKS' },
            { id: 'preview', label: 'SUMMARY' },
          ] as const
        ).map((t) => {
          const active = tab === t.id;
          return (
            <Pressable
              key={t.id}
              onPress={() => {
                hapticTap('light');
                setTab(t.id);
              }}
              style={[
                styles.tabBtn,
                active ? { backgroundColor: theme.primary } : null,
              ]}
            >
              <Text
                style={[
                  styles.tabTxt,
                  { color: active ? theme.primaryText : theme.textSecondary },
                ]}
              >
                {t.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {/* Tab Content */}
      <View
        style={[
          styles.astBox,
          { backgroundColor: theme.isDark ? '#07070A' : '#F4F4F8', borderColor: theme.border },
        ]}
      >
        {tab === 'rules' && (
          <View style={{ gap: 7 }}>
            <Text style={[styles.astLbl, { color: theme.textMuted }]}>
              WHAT WILL BE APPLIED ({compiled.actions.length} RULE{compiled.actions.length === 1 ? '' : 'S'})
            </Text>
            {compiled.actions.length === 0 ? (
              <Text style={[styles.actionLine, { color: theme.textMuted }]}>
                Type a rule above, like &ldquo;Block Instagram and TikTok after 10 PM&rdquo;.
              </Text>
            ) : (
              compiled.actions.map((a, idx) => {
                const meta = KIND_META[a.kind] ?? { badge: 'RULE' };
                return (
                  <View
                    key={idx}
                    style={[
                      styles.actionCard,
                      { backgroundColor: theme.surfaceAlt, borderColor: theme.border },
                    ]}
                  >
                    <View style={[styles.actionBadge, { backgroundColor: theme.primarySoft }]}>
                      <Text style={[styles.actionBadgeTxt, { color: theme.primary }]}>
                        {meta.badge}
                      </Text>
                    </View>
                    <Text style={[styles.actionLine, { color: theme.text, flex: 1 }]}>
                      {a.summary}
                    </Text>
                  </View>
                );
              })
            )}
          </View>
        )}

        {tab === 'safety' && (
          <View style={{ gap: 7 }}>
            <Text style={[styles.astLbl, { color: theme.textMuted }]}>
              AUTOMATIC SAFETY CHECKS
            </Text>
            {compiled.proofs.map((p) => (
              <View key={p.name} style={styles.proofRow}>
                <ShieldCheck
                  size={13}
                  color={p.proved ? theme.emerald : theme.danger}
                />
                <View style={{ flex: 1 }}>
                  <Text style={[styles.proofName, { color: theme.text }]}>
                    {p.name} · {p.proved ? 'OK' : 'NEEDS FIX'}
                  </Text>
                  <Text style={[styles.proofFormula, { color: theme.textMuted }]}>
                    {p.detail}
                  </Text>
                </View>
              </View>
            ))}
          </View>
        )}

        {tab === 'preview' && (
          <View style={{ gap: 8 }}>
            <Text style={[styles.astLbl, { color: theme.textMuted }]}>
              POLICY OVERVIEW
            </Text>
            <Text style={[styles.actionLine, { color: theme.textSecondary }]}>
              {compiled.contradictionReport}
            </Text>
            <Pressable
              onPress={() => setShowTechDetails((v) => !v)}
              style={{ alignSelf: 'flex-start', paddingVertical: 2 }}
            >
              <Text style={{ fontSize: 10, fontWeight: '800', color: theme.primary }}>
                {showTechDetails ? 'Hide Technical Spec ▲' : 'Show Technical Spec ▼'}
              </Text>
            </Pressable>
            {showTechDetails && (
              <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                <Text style={[styles.codeVal, { color: theme.textMuted }]} selectable>
                  {compiled.symbolicAst}
                </Text>
              </ScrollView>
            )}
          </View>
        )}
      </View>

      <Pressable
        onPress={handleCompileAndDeploy}
        style={[styles.deployBtn, { backgroundColor: theme.primary }]}
      >
        <Play size={13} color={theme.primaryText} fill={theme.primaryText} />
        <Text style={[styles.deployTxt, { color: theme.primaryText }]}>
          Apply {compiled.actions.length} Rule{compiled.actions.length === 1 ? '' : 's'} Now
        </Text>
      </Pressable>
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
  okPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 7,
    borderWidth: 1,
  },
  okTxt: {
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 0.7,
  },
  input: {
    minHeight: 74,
    borderRadius: 12,
    borderWidth: 1,
    padding: 10,
    fontSize: 12,
    fontWeight: '600',
    textAlignVertical: 'top',
  },
  presetRow: {
    flexDirection: 'row',
    gap: 6,
  },
  presetChip: {
    flex: 1,
    borderRadius: 8,
    borderWidth: 1,
    paddingVertical: 6,
    alignItems: 'center',
  },
  presetTxt: {
    fontSize: 10,
    fontWeight: '800',
  },
  stageRow: {
    flexDirection: 'row',
    gap: 4,
  },
  stagePill: {
    flex: 1,
    borderRadius: 8,
    borderWidth: 1,
    paddingVertical: 5,
    paddingHorizontal: 4,
    alignItems: 'center',
  },
  stageLabel: {
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 0.5,
  },
  stageSub: {
    fontSize: 8,
    fontWeight: '700',
    marginTop: 1,
  },
  tabRow: {
    flexDirection: 'row',
    borderRadius: 10,
    borderWidth: 1,
    padding: 3,
    gap: 3,
  },
  tabBtn: {
    flex: 1,
    height: 28,
    borderRadius: 7,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabTxt: {
    fontSize: 9.5,
    fontWeight: '900',
    letterSpacing: 0.6,
  },
  astBox: {
    borderRadius: 10,
    borderWidth: 1,
    padding: 10,
    gap: 4,
  },
  astLbl: {
    fontSize: 8.5,
    fontWeight: '900',
    letterSpacing: 0.9,
  },
  astVal: {
    fontSize: 11,
    fontWeight: '800',
    fontFamily: 'monospace',
  },
  actionLine: {
    fontSize: 11,
    fontWeight: '600',
    lineHeight: 16,
  },
  actionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 9,
    paddingVertical: 7,
    borderRadius: 9,
    borderWidth: 1,
  },
  actionBadge: {
    paddingHorizontal: 6,
    paddingVertical: 3,
    borderRadius: 6,
  },
  actionBadgeTxt: {
    fontSize: 8,
    fontWeight: '900',
    letterSpacing: 0.6,
  },
  proofRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
  },
  proofName: {
    fontSize: 10.5,
    fontWeight: '800',
  },
  proofFormula: {
    fontSize: 9.5,
    fontFamily: 'monospace',
    marginTop: 1,
  },
  codeVal: {
    fontSize: 10,
    fontFamily: 'monospace',
    lineHeight: 15,
  },
  deployBtn: {
    height: 40,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
  },
  deployTxt: {
    fontSize: 12,
    fontWeight: '900',
  },
});
