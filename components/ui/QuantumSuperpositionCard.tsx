import React from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { Atom, Link2 } from 'lucide-react-native';
import { useNowMinBucket, usePeak, usePeakTimerStatus } from '@/context/PeakContext';
import { Card } from '@/components/ui/Card';
import { IndexLabel, PulseDot } from '@/components/ui/HudPrimitives';

export const QuantumSuperpositionCard: React.FC = React.memo(function QuantumSuperpositionCard() {
  const nowMinBucket = useNowMinBucket();
  const nowMs = nowMinBucket * 60_000;
  const timer = usePeakTimerStatus();
  const { theme, db, updateSettings, updateProfile, hapticTap } = usePeak();

  const isLocked =
    db.settings.lockdownActive && !!db.settings.lockdownUntil && db.settings.lockdownUntil > nowMs;
  const isQuick =
    db.settings.quickBlockActive && !!db.settings.quickBlockUntil && db.settings.quickBlockUntil > nowMs;
  const isProtected = isLocked || isQuick || (timer.isRunning && timer.phase === 'focus');

  const activeId = db.settings.activeProfileId;
  const activeProf = db.profiles.find((p) => p.id === activeId) ?? null;
  const entangledId = activeProf?.entangledProfileIds?.[0] ?? null;
  const entangledProf = entangledId ? db.profiles.find((p) => p.id === entangledId) ?? null : null;

  const collapseMode = (id: string) => {
    if (isProtected) {
      Alert.alert('Mode Locked', 'Cannot switch or turn off focus modes while Lockdown, Quick Block, or a focus session is running.');
      return;
    }
    hapticTap('success');
    updateSettings({ activeProfileId: activeId === id ? null : id });
  };

  const toggleEntangleNext = () => {
    if (!activeProf || db.profiles.length < 2) return;
    const idx = db.profiles.findIndex((p) => p.id === activeProf.id);
    const partner = db.profiles[(idx + 1) % db.profiles.length];
    hapticTap('medium');
    updateProfile(activeProf.id, {
      entangledProfileIds: entangledId === partner.id ? [] : [partner.id],
    });
  };

  return (
    <Card flush style={{ padding: 14, gap: 10 }}>
      <View style={styles.topRow}>
        <View style={styles.left}>
          <PulseDot size={5.5} active={!!activeProf} color={theme.primary} />
          <IndexLabel
            index="MODE"
            label={activeProf ? `ACTIVE · ${activeProf.name.toUpperCase()}` : 'READY TO PICK'}
          />
        </View>
        {activeProf && (
          <Pressable
            onPress={toggleEntangleNext}
            style={[
              styles.entBtn,
              {
                backgroundColor: entangledProf ? theme.primarySoft : theme.surfaceAlt,
                borderColor: entangledProf ? theme.primary : theme.border,
              },
            ]}
          >
            <Link2 size={11} color={entangledProf ? theme.primary : theme.textSecondary} />
            <Text style={[styles.entTxt, { color: entangledProf ? theme.primary : theme.textSecondary }]}>
              {entangledProf ? `⇄ ${entangledProf.name}` : 'Link Mode'}
            </Text>
          </Pressable>
        )}
      </View>

      {/* Overlapping Superposition Waveforms */}
      <View
        style={[
          styles.waveWrap,
          { backgroundColor: theme.isDark ? '#07070A' : '#F4F4F8', borderColor: theme.border },
        ]}
      >
        <Svg width="100%" height={66} viewBox="0 0 300 66">
          {db.profiles.slice(0, 5).map((p, idx) => {
            const isSel = p.id === activeId;
            const amp = isSel ? 20 : 10 + idx * 2;
            const phase = idx * 28;
            return (
              <Path
                key={p.id}
                d={`M 0 33 Q ${75 + phase} ${33 - amp}, 150 33 T 300 33`}
                stroke={isSel ? theme.primary : theme.textMuted}
                strokeWidth={isSel ? 2.2 : 1}
                fill="none"
                opacity={isSel ? 0.95 : activeId ? 0.22 : 0.55}
              />
            );
          })}
          <Circle cx={150} cy={33} r={activeProf ? 7 : 4} fill={theme.primary} />
        </Svg>
      </View>

      {/* Tap to Collapse Into Mode */}
      <View style={styles.modesRow}>
        {db.profiles.map((p) => {
          const isSel = p.id === activeId;
          return (
            <Pressable
              key={p.id}
              onPress={() => collapseMode(p.id)}
              style={[
                styles.modeChip,
                {
                  backgroundColor: isSel ? theme.primary : theme.surfaceAlt,
                  borderColor: isSel ? theme.primary : theme.border,
                },
              ]}
            >
              <Atom size={11} color={isSel ? theme.primaryText : theme.textMuted} />
              <Text
                style={[
                  styles.modeTxt,
                  { color: isSel ? theme.primaryText : theme.text },
                ]}
              >
                {p.name}
              </Text>
            </Pressable>
          );
        })}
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
  entBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 9,
    borderWidth: 1,
  },
  entTxt: {
    fontSize: 9.5,
    fontWeight: '800',
  },
  waveWrap: {
    borderRadius: 14,
    borderWidth: 1,
    overflow: 'hidden',
  },
  modesRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  modeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 10,
    borderWidth: 1,
  },
  modeTxt: {
    fontSize: 11,
    fontWeight: '800',
  },
});
