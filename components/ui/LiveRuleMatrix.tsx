import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useFocusLock } from '@/context/FocusLockContext';
import { MotionView } from '@/components/ui/MotionView';
import { IndexLabel } from '@/components/ui/HudPrimitives';
import { Radius } from '@/constants/theme';

/**
 * 2x2 ruled hardware Bento switchboard wired directly to SQLite settings & native rule engine.
 * Single architectural housing divided by internal 1px crosshair hairlines.
 */
export const LiveRuleMatrix: React.FC = React.memo(function LiveRuleMatrix() {
  const { theme, db, updateSettings, hapticTap } = useFocusLock();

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
