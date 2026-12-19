import React, { useMemo, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { CheckCircle2, Cpu, Play } from 'lucide-react-native';
import { useFocusLock } from '@/context/FocusLockContext';
import { Card } from '@/components/ui/Card';
import { IndexLabel } from '@/components/ui/HudPrimitives';
import { compileNaturalFocusRule } from '@/utils/focusCompiler';

const PRESET_SPECS = [
  'Block all social media after 10 PM unless focusing',
  'Reduce YouTube by 5% weekly until 15m',
  'Block Instagram and TikTok from 09:00 to 12:00',
];

export const FocusCompilerCard: React.FC = React.memo(function FocusCompilerCard() {
  const {
    theme,
    db,
    addBlockedItem,
    updateBlockedItem,
    addSchedule,
    hapticTap,
  } = useFocusLock();
  const [spec, setSpec] = useState(PRESET_SPECS[0]);

  const compiled = useMemo(() => compileNaturalFocusRule(spec), [spec]);

  const handleCompileAndDeploy = () => {
    if (!compiled.ok) {
      Alert.alert('Compiler Error', compiled.contradictionReport);
      return;
    }
    hapticTap('success');
    let applied = 0;
    for (const act of compiled.actions) {
      if ((act.kind === 'app_limit' || act.kind === 'app_taper') && act.targetPkg && act.targetName) {
        const existing = db.blockedItems.find(
          (b) => b.identifier.toLowerCase() === act.targetPkg!.toLowerCase()
        );
        if (existing) {
          updateBlockedItem(existing.id, {
            isEnabled: true,
            dailyLimitMin: act.dailyLimitMin ?? existing.dailyLimitMin,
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
          name: `DSL · ${act.startTime}–${act.endTime}`,
          profileId: defProf,
          days: [0, 1, 2, 3, 4, 5, 6],
          startTime: act.startTime,
          endTime: act.endTime,
          strict: !act.unlessFocusing,
          enabled: true,
          reminderMinutesBefore: 5,
        });
        applied += 1;
      }
    }
    Alert.alert(
      'Rules Hot-Reloaded',
      `Compiled & deployed ${applied} rule${applied === 1 ? '' : 's'} to native FocusLockRuleEngine:\n\n${compiled.symbolicAst}`
    );
  };

  return (
    <Card flush style={{ padding: 14, gap: 10 }}>
      <View style={styles.topRow}>
        <View style={styles.left}>
          <Cpu size={13} color={theme.primary} />
          <IndexLabel index="DSL" label="NEURAL-SYMBOLIC COMPILER" />
        </View>
        <View style={styles.okPill}>
          <CheckCircle2 size={11} color={compiled.ok ? theme.emerald : theme.danger} />
          <Text
            style={[
              styles.okTxt,
              { color: compiled.ok ? theme.emerald : theme.danger },
            ]}
          >
            {compiled.ok ? 'VERIFIED' : 'CONFLICT'}
          </Text>
        </View>
      </View>

      <TextInput
        value={spec}
        onChangeText={setSpec}
        multiline
        placeholder="Describe a rule in plain English..."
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
        {PRESET_SPECS.map((p, idx) => (
          <Pressable
            key={p}
            onPress={() => {
              hapticTap('light');
              setSpec(p);
            }}
            style={[
              styles.presetChip,
              { backgroundColor: theme.surfaceAlt, borderColor: theme.border },
            ]}
          >
            <Text style={[styles.presetTxt, { color: theme.textSecondary }]}>
              Example {idx + 1}
            </Text>
          </Pressable>
        ))}
      </View>

      {/* Compiled Symbolic AST Output */}
      <View
        style={[
          styles.astBox,
          { backgroundColor: theme.isDark ? '#07070A' : '#F4F4F8', borderColor: theme.border },
        ]}
      >
        <Text style={[styles.astLbl, { color: theme.textMuted }]}>COMPILED SYMBOLIC AST</Text>
        <Text style={[styles.astVal, { color: theme.primary }]} selectable>
          {compiled.symbolicAst}
        </Text>
        <Text style={[styles.astSub, { color: theme.textSecondary }]}>
          {compiled.contradictionReport}
        </Text>
      </View>

      <Pressable
        onPress={handleCompileAndDeploy}
        style={[styles.deployBtn, { backgroundColor: theme.primary }]}
      >
        <Play size={13} color={theme.primaryText} fill={theme.primaryText} />
        <Text style={[styles.deployTxt, { color: theme.primaryText }]}>
          Compile & Hot-Reload Rules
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
  },
  okTxt: {
    fontSize: 9.5,
    fontWeight: '900',
    letterSpacing: 0.7,
  },
  input: {
    minHeight: 60,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 12.5,
    fontWeight: '600',
    textAlignVertical: 'top',
  },
  presetRow: {
    flexDirection: 'row',
    gap: 6,
  },
  presetChip: {
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1,
  },
  presetTxt: {
    fontSize: 10,
    fontWeight: '800',
  },
  astBox: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 10,
    gap: 4,
  },
  astLbl: {
    fontSize: 8.5,
    fontWeight: '800',
    letterSpacing: 1,
  },
  astVal: {
    fontSize: 11.5,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  astSub: {
    fontSize: 10,
    fontWeight: '600',
  },
  deployBtn: {
    height: 38,
    borderRadius: 11,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  deployTxt: {
    fontSize: 12,
    fontWeight: '800',
  },
});
