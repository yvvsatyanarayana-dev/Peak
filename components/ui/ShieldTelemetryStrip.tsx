import React, { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Lock, Shield, ShieldCheck } from 'lucide-react-native';
import { usePeak } from '@/context/PeakContext';
import { PulseDot } from '@/components/ui/HudPrimitives';
import { formatRemainingMs, isTimeWithinWindow, todayKey } from '@/utils/time';

export const ShieldTelemetryStrip: React.FC = React.memo(function ShieldTelemetryStrip() {
  const { theme, db, timer, nowMs, startQuickBlock, stopQuickBlock, hapticTap } = usePeak();

  const isLockdown =
    db.settings.lockdownActive && !!db.settings.lockdownUntil && db.settings.lockdownUntil > nowMs;
  const isQuick =
    db.settings.quickBlockActive && !!db.settings.quickBlockUntil && db.settings.quickBlockUntil > nowMs;
  const nowMinBucket = Math.floor(nowMs / 60_000);
  const { isCurfew, morningCleared } = useMemo(() => {
    const dt = new Date(nowMinBucket * 60_000);
    const todayStr = todayKey(dt);
    const dow = dt.getDay();
    const nowMin = dt.getHours() * 60 + dt.getMinutes();
    const curfew =
      !!db.settings.nightCurfewEnabled &&
      isTimeWithinWindow(db.settings.nightCurfewStart ?? '23:00', db.settings.nightCurfewEnd ?? '07:00', dt);
    const cleared =
      db.sessions.some((s) => s.completed && todayKey(new Date(s.startTime)) === todayStr) ||
      db.timetableBlocks.some((b) => {
        if ((!b.autoBlock && !b.autoPomodoro) || b.day !== dow) return false;
        const [sh, sm] = b.startTime.split(':').map(Number);
        const [eh, em] = b.endTime.split(':').map(Number);
        const sMin = (sh || 0) * 60 + (sm || 0);
        const eMin = (eh || 0) * 60 + (em || 0);
        return sMin < eMin && eMin <= nowMin;
      });
    return { isCurfew: curfew, morningCleared: cleared };
  }, [
    nowMinBucket,
    db.settings.nightCurfewEnabled,
    db.settings.nightCurfewStart,
    db.settings.nightCurfewEnd,
    db.sessions,
    db.timetableBlocks,
  ]);
  const isMorningGate = !!db.settings.morningDopamineGateEnabled && !morningCleared;
  const isFocus = timer.isRunning && timer.phase === 'focus';

  const armed = isLockdown || isQuick || isCurfew || isMorningGate || isFocus;
  const enabledRules = useMemo(
    () => db.blockedItems.filter((i) => i.isEnabled && !i.isWhitelisted).length,
    [db.blockedItems]
  );

  const statusText = isLockdown
    ? `LOCKDOWN · ${formatRemainingMs(db.settings.lockdownUntil, nowMs)}`
    : isQuick
    ? `SHIELD · ${formatRemainingMs(db.settings.quickBlockUntil, nowMs)}`
    : isCurfew
    ? 'NIGHT CURFEW'
    : isMorningGate
    ? 'MORNING GATE'
    : isFocus
    ? 'FOCUS ACTIVE'
    : 'STANDBY';

  const canQuickToggle = !isLockdown && !isCurfew && !isMorningGate;

  return (
    <View
      style={[
        styles.bar,
        {
          backgroundColor: theme.surface,
          borderColor: isLockdown ? theme.danger : armed ? theme.borderStrong : theme.border,
        },
      ]}
    >
      <View style={styles.left}>
        <PulseDot
          size={6}
          active={armed}
          color={isLockdown ? theme.danger : armed ? theme.primary : theme.textMuted}
        />
        {isLockdown ? (
          <Lock size={11} color={theme.danger} />
        ) : armed ? (
          <ShieldCheck size={12} color={theme.accent} />
        ) : (
          <Shield size={12} color={theme.textMuted} />
        )}
        <Text
          numberOfLines={1}
          style={[
            styles.statusTxt,
            { color: isLockdown ? theme.danger : armed ? theme.text : theme.textSecondary },
          ]}
        >
          {statusText}
        </Text>
      </View>

      <View style={[styles.vDiv, { backgroundColor: theme.border }]} />

      <Text style={[styles.metaTxt, { color: theme.textMuted }]}>
        {enabledRules} RULES
      </Text>

      {canQuickToggle && (
        <Pressable
          onPress={() => {
            hapticTap('medium');
            if (isQuick) stopQuickBlock();
            else startQuickBlock(30);
          }}
          style={[
            styles.actionPill,
            {
              backgroundColor: isQuick ? theme.surfaceAlt : theme.primary,
              borderColor: isQuick ? theme.borderStrong : theme.primary,
            },
          ]}
        >
          <Text
            style={[
              styles.actionTxt,
              { color: isQuick ? theme.text : theme.primaryText },
            ]}
          >
            {isQuick ? 'STOP' : 'LOCK 30M'}
          </Text>
        </Pressable>
      )}
    </View>
  );
});

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 14,
    borderWidth: 1,
  },
  left: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  statusTxt: {
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.8,
  },
  vDiv: {
    width: 1,
    height: 14,
  },
  metaTxt: {
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  actionPill: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
  },
  actionTxt: {
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 0.7,
  },
});
