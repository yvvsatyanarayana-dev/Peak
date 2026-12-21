import React, { useEffect, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { usePeak } from '@/context/PeakContext';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { IndexLabel } from '@/components/ui/HudPrimitives';
import { isTimeWithinWindow } from '@/utils/time';

interface NightCurfewCardProps {
  showToggle?: boolean;
  index?: string;
}

export const NightCurfewCard: React.FC<NightCurfewCardProps> = React.memo(function NightCurfewCard({
  showToggle = false,
  index = '04',
}) {
  const { theme, db, nowMs, updateSettings, queueDelayedChange, hapticTap } = usePeak();
  const savedStart = db.settings.nightCurfewStart ?? '23:00';
  const savedEnd = db.settings.nightCurfewEnd ?? '07:00';
  const [startInput, setStartInput] = useState(savedStart);
  const [endInput, setEndInput] = useState(savedEnd);

  useEffect(() => {
    setStartInput(savedStart);
  }, [savedStart]);

  useEffect(() => {
    setEndInput(savedEnd);
  }, [savedEnd]);

  const activeShieldReason = (() => {
    if (db.settings.lockdownActive && db.settings.lockdownUntil && db.settings.lockdownUntil > nowMs) {
      return 'Lockdown is active';
    }
    if (db.settings.quickBlockActive && db.settings.quickBlockUntil && db.settings.quickBlockUntil > nowMs) {
      return 'Quick Block is active';
    }
    if (db.settings.nightCurfewEnabled && isTimeWithinWindow(savedStart, savedEnd, new Date(nowMs))) {
      return 'Strict Night Curfew is active';
    }
    return null;
  })();

  const applyRange = (s: string, e: string) => {
    if (activeShieldReason) {
      Alert.alert('Rule Protected', `${activeShieldReason}. Curfew hours cannot be changed right now.`);
      return;
    }
    if (db.settings.delayedChangesEnabled) {
      queueDelayedChange({
        description: `Change Night Curfew to ${s}–${e}`,
        actionType: 'update_settings',
        payloadJson: JSON.stringify({ patch: { nightCurfewStart: s, nightCurfewEnd: e } }),
        delayHours: 24,
      });
      Alert.alert('24h Delay Queued', `Night Curfew hours will update to ${s}–${e} after 24 hours.`);
      return;
    }
    hapticTap('success');
    updateSettings({ nightCurfewEnabled: true, nightCurfewStart: s, nightCurfewEnd: e });
    Alert.alert('Curfew Updated', `Night Curfew set to ${s}–${e}.`);
  };

  return (
    <Card style={{ marginTop: 10, gap: 10 }}>
      <View style={styles.rowBetween}>
        <View style={{ flex: 1 }}>
          <IndexLabel index={index} label="NIGHT CURFEW HOURS" />
          <Text style={{ fontSize: 11, color: theme.textMuted, marginTop: 3 }}>
            {db.settings.nightCurfewEnabled
              ? `Active ${savedStart}–${savedEnd} daily (24h blackout)`
              : `Off · Default ${savedStart}–${savedEnd} blackout`}
          </Text>
        </View>
        {showToggle && (
          <Pressable
            onPress={() => {
              if (db.settings.nightCurfewEnabled && activeShieldReason) {
                Alert.alert('Rule Protected', `${activeShieldReason}. Night Curfew cannot be turned off until it ends.`);
                return;
              }
              if (db.settings.nightCurfewEnabled && db.settings.delayedChangesEnabled) {
                queueDelayedChange({
                  description: 'Turn off Night Curfew',
                  actionType: 'update_settings',
                  payloadJson: JSON.stringify({ patch: { nightCurfewEnabled: false } }),
                  delayHours: 24,
                });
                Alert.alert('24h Delay Queued', 'Turning off Night Curfew will take effect after 24 hours.');
                return;
              }
              hapticTap('light');
              updateSettings({ nightCurfewEnabled: !db.settings.nightCurfewEnabled });
            }}
            style={[
              styles.togglePill,
              {
                backgroundColor: db.settings.nightCurfewEnabled ? theme.primary : theme.surfaceAlt,
                borderColor: db.settings.nightCurfewEnabled ? theme.primary : theme.border,
              },
            ]}
          >
            <Text
              style={{
                fontSize: 10,
                fontWeight: '900',
                color: db.settings.nightCurfewEnabled ? theme.primaryText : theme.textSecondary,
              }}
            >
              {db.settings.nightCurfewEnabled ? 'ON' : 'OFF'}
            </Text>
          </Pressable>
        )}
      </View>

      <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
        {[
          { s: '22:00', e: '06:00' },
          { s: '23:00', e: '07:00' },
          { s: '00:00', e: '07:00' },
          { s: '21:30', e: '05:30' },
        ].map((preset) => {
          const isSel = savedStart === preset.s && savedEnd === preset.e;
          return (
            <Pressable
              key={`${preset.s}-${preset.e}`}
              onPress={() => {
                setStartInput(preset.s);
                setEndInput(preset.e);
                applyRange(preset.s, preset.e);
              }}
              style={[
                styles.presetChip,
                {
                  borderColor: isSel ? theme.primary : theme.border,
                  backgroundColor: isSel ? theme.primary : theme.surfaceAlt,
                },
              ]}
            >
              <Text style={{ fontSize: 10, fontWeight: '800', color: isSel ? theme.primaryText : theme.textSecondary }}>
                {preset.s}–{preset.e}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <TextInput
          value={startInput}
          onChangeText={setStartInput}
          placeholder="23:00"
          placeholderTextColor={theme.textMuted}
          maxLength={5}
          style={[
            styles.timeInput,
            { backgroundColor: theme.surfaceAlt, color: theme.text, borderColor: theme.border },
          ]}
        />
        <Text style={{ color: theme.textMuted, fontWeight: '800' }}>→</Text>
        <TextInput
          value={endInput}
          onChangeText={setEndInput}
          placeholder="07:00"
          placeholderTextColor={theme.textMuted}
          maxLength={5}
          style={[
            styles.timeInput,
            { backgroundColor: theme.surfaceAlt, color: theme.text, borderColor: theme.border },
          ]}
        />
        <Button
          title="Save"
          compact
          onPress={() => {
            const s = startInput.trim();
            const e = endInput.trim();
            const hhmmRe = /^([01]\d|2[0-3]):([0-5]\d)$/;
            if (!hhmmRe.test(s) || !hhmmRe.test(e)) {
              Alert.alert('Invalid Time', 'Use 24-hour HH:MM format (e.g. 23:00 and 07:00).');
              return;
            }
            if (s === e) {
              Alert.alert('Invalid Range', 'Start and end time must be different.');
              return;
            }
            applyRange(s, e);
          }}
        />
      </View>
    </Card>
  );
});

const styles = StyleSheet.create({
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  togglePill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
  presetChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
  timeInput: {
    flex: 1,
    height: 38,
    borderRadius: 12,
    borderWidth: 1,
    textAlign: 'center',
    fontWeight: '800',
    fontSize: 13,
  },
});
