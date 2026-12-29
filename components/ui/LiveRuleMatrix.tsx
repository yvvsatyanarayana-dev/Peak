import React from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { useNowMinBucket, usePeak, usePeakTimerStatus } from '@/context/PeakContext';
import { hasMorningGateCleared, isTimeWithinWindow } from '@/utils/time';
import { MotionView } from '@/components/ui/MotionView';
import { IndexLabel } from '@/components/ui/HudPrimitives';
import { Radius } from '@/constants/theme';

/**
 * 2x2 ruled hardware Bento switchboard wired directly to SQLite settings & native rule engine.
 * Single architectural housing divided by internal 1px crosshair hairlines.
 */
export const LiveRuleMatrix: React.FC = React.memo(function LiveRuleMatrix() {
  const { theme, db, updateSettings, queueDelayedChange, hapticTap } = usePeak();
  const timer = usePeakTimerStatus();
  const nowMinBucket = useNowMinBucket();
  const nowMs = nowMinBucket * 60_000;
  const isStrictShield =
    (db.settings.lockdownActive && !!db.settings.lockdownUntil && db.settings.lockdownUntil > nowMs) ||
    (db.settings.quickBlockActive && !!db.settings.quickBlockUntil && db.settings.quickBlockUntil > nowMs) ||
    (timer.isRunning && timer.phase === 'focus') ||
    (!!db.settings.nightCurfewEnabled &&
      isTimeWithinWindow(db.settings.nightCurfewStart ?? '23:00', db.settings.nightCurfewEnd ?? '07:00', new Date(nowMs))) ||
    (!!db.settings.morningDopamineGateEnabled &&
      !hasMorningGateCleared(db.sessions, db.timetableBlocks, new Date(nowMs)));
  const needsRulesGate =
    db.settings.biometricLockEnabled || (db.settings.parentModeEnabled && !!db.settings.pinHash);

  const switches = [
    {
      key: 'allowOnlyMode' as const,
      idx: 'A1',
      label: 'ALLOW-ONLY',
      sub: 'Whitelist only',
      value: db.settings.allowOnlyMode,
    },
    {
      key: 'chargerLockEnabled' as const,
      idx: 'A2',
      label: 'CHARGER LOCK',
      sub: 'Night guard',
      value: db.settings.chargerLockEnabled,
    },
    {
      key: 'risingFrictionEnabled' as const,
      idx: 'A3',
      label: 'FRICTION',
      sub: 'Escalating wait',
      value: db.settings.risingFrictionEnabled,
    },
    {
      key: 'delayedChangesEnabled' as const,
      idx: 'A4',
      label: '24H DELAY',
      sub: 'Rule cooldown',
      value: db.settings.delayedChangesEnabled,
    },
  ];

  const renderCell = (sw: (typeof switches)[number]) => (
    <Pressable
      key={sw.key}
      onPress={() => {
        if (sw.value) {
          if (needsRulesGate) {
            hapticTap('warning');
            Alert.alert('Rules Locked', 'Open Rules or Settings and authenticate to disable protection rules.');
            return;
          }
          if (isStrictShield) {
            hapticTap('warning');
            Alert.alert('Rule Protected', `${sw.label} cannot be disabled while a shield or focus session is active.`);
            return;
          }
          if (db.settings.delayedChangesEnabled) {
            hapticTap('warning');
            queueDelayedChange({
              description: `Disable ${sw.label}`,
              actionType: 'update_settings',
              payloadJson: JSON.stringify({ patch: { [sw.key]: false } }),
              delayHours: 24,
            });
            Alert.alert('24h Delay Queued', `Disabling ${sw.label} will take effect in 24 hours.`);
            return;
          }
        }
        hapticTap('light');
        updateSettings({ [sw.key]: !sw.value });
      }}
      style={({ pressed }) => [
        styles.cell,
        {
          backgroundColor: sw.value ? theme.primary : theme.surface,
          borderTopWidth: sw.value ? 0 : StyleSheet.hairlineWidth,
          borderTopColor: theme.isDark ? '#32323A' : '#E4E4E7',
          opacity: pressed ? 0.88 : 1,
        },
      ]}
    >
      <View style={styles.top}>
        <IndexLabel index={sw.idx} label={sw.value ? 'ON' : 'OFF'} inverted={sw.value} />
        <View
          style={[
            styles.led,
            {
              backgroundColor: sw.value ? theme.primaryText : theme.borderStrong,
            },
          ]}
        />
      </View>
      <View>
        <Text style={[styles.label, { color: sw.value ? theme.primaryText : theme.text }]}>
          {sw.label}
        </Text>
        <Text
          style={[
            styles.sub,
            {
              color: sw.value ? theme.primaryText : theme.textMuted,
              opacity: sw.value ? 0.65 : 1,
            },
          ]}
        >
          {sw.sub}
        </Text>
      </View>
    </Pressable>
  );

  return (
    <MotionView delay={90} distance={8}>
      <View style={[styles.housing, { borderColor: theme.border, backgroundColor: theme.border }]}>
        <View style={styles.row}>
          {renderCell(switches[0])}
          {renderCell(switches[1])}
        </View>
        <View style={styles.row}>
          {renderCell(switches[2])}
          {renderCell(switches[3])}
        </View>
      </View>
    </MotionView>
  );
});

const styles = StyleSheet.create({
  housing: {
    borderRadius: Radius.lg,
    borderWidth: 1,
    overflow: 'hidden',
    marginTop: 8,
    gap: 1,
  },
  row: {
    flexDirection: 'row',
    gap: 1,
  },
  cell: {
    flex: 1,
    paddingHorizontal: 14,
    paddingVertical: 14,
    gap: 10,
  },
  top: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  led: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  label: {
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 1.0,
  },
  sub: {
    fontSize: 10,
    fontWeight: '600',
    marginTop: 2,
  },
});
