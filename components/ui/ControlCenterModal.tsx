import React from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  BellOff,
  BookOpen,
  LayoutGrid,
  Moon,
  Settings,
  Smartphone,
  Sun,
} from 'lucide-react-native';
import { usePeak } from '@/context/PeakContext';
import { Card } from '@/components/ui/Card';
import { IndexLabel, PulseDot } from '@/components/ui/HudPrimitives';
import { AccentSwatchBar } from '@/components/ui/AccentSwatchBar';
import { SwipeSheet } from '@/components/ui/SwipeSheet';

interface ControlCenterModalProps {
  onClose: () => void;
  activeHero: boolean;
  isLockdown: boolean;
  isMinimalHome: boolean;
  pendingVaultCount: number;
  onOpenVault: () => void;
  onOpenGuide: () => void;
  onOpenSettings: () => void;
}

const THEME_OPTIONS = [
  { id: 'system', label: 'System', Icon: Smartphone },
  { id: 'dark', label: 'Dark', Icon: Moon },
  { id: 'light', label: 'Light', Icon: Sun },
] as const;

export const ControlCenterModal: React.FC<ControlCenterModalProps> = React.memo(
  function ControlCenterModal({
    onClose,
    activeHero,
    isLockdown,
    isMinimalHome,
    pendingVaultCount,
    onOpenVault,
    onOpenGuide,
    onOpenSettings,
  }) {
    const { theme, db, updateSettings, hapticTap } = usePeak();
    const insets = useSafeAreaInsets();
    const currentTheme = db.settings.theme ?? 'system';
    const currentAccent = db.settings.accentPreset ?? 'white';
    const currentDensity = db.settings.cardDensity ?? 'standard';

    return (
      <Modal
        visible
        transparent
        hardwareAccelerated
        animationType="fade"
        statusBarTranslucent
        onRequestClose={onClose}
      >
        <View style={[styles.backdrop, { paddingBottom: Math.max(20, insets.bottom + 12) }]}>
          <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
          <SwipeSheet onClose={onClose} showHandle={false}>
            <View
              style={[
                styles.sheet,
                {
                  borderColor: theme.borderStrong,
                  backgroundColor: theme.bg,
                },
              ]}
            >
              <View style={styles.handleWrap}>
                <View style={[styles.handle, { backgroundColor: theme.borderStrong }]} />
              </View>
              <View style={styles.header}>
                <View style={styles.headerLeft}>
                  <PulseDot
                    size={6}
                    active={activeHero || isLockdown}
                    color={isLockdown ? theme.danger : theme.text}
                  />
                  <Text style={[styles.headerTitle, { color: theme.text }]}>
                    CONTROL CENTER
                  </Text>
                </View>
              </View>

              <Card flush style={{ padding: 12, gap: 12 }}>
                <View>
                  <View style={styles.rowBetween}>
                    <IndexLabel index="01" label="APPEARANCE" />
                    <Text style={[styles.modeTag, { color: theme.textMuted }]}>
                      {currentTheme.toUpperCase()}
                    </Text>
                  </View>
                  <View style={styles.themeRow}>
                    {THEME_OPTIONS.map(({ id, label, Icon }) => {
                      const active = currentTheme === id;
                      return (
                        <Pressable
                          key={id}
                          onPress={() => {
                            hapticTap('light');
                            updateSettings({ theme: id });
                          }}
                          style={[
                            styles.themeBtn,
                            {
                              backgroundColor: active ? theme.primary : theme.surfaceAlt,
                              borderColor: active ? theme.primary : theme.border,
                            },
                          ]}
                        >
                          <Icon size={12.5} color={active ? theme.primaryText : theme.textMuted} />
                          <Text
                            style={[
                              styles.themeTxt,
                              { color: active ? theme.primaryText : theme.textSecondary },
                            ]}
                          >
                            {label}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>

                <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: theme.border }} />

                <View style={{ gap: 8 }}>
                  <IndexLabel index="02" label="ACCENT TINT" />
                  <AccentSwatchBar
                    value={currentAccent}
                    onChange={(id) => updateSettings({ accentPreset: id })}
                  />
                </View>
              </Card>

              <View style={styles.pairRow}>
                <Pressable
                  onPress={() => {
                    hapticTap('light');
                    updateSettings({ minimalHomeMode: !isMinimalHome });
                  }}
                  style={[
                    styles.pairCard,
                    {
                      backgroundColor: isMinimalHome ? theme.primary : theme.surface,
                      borderColor: isMinimalHome ? theme.primary : theme.border,
                    },
                  ]}
                >
                  <View style={styles.rowBetween}>
                    <IndexLabel index="03" label="LAYOUT" inverted={isMinimalHome} />
                    <LayoutGrid size={13} color={isMinimalHome ? theme.primaryText : theme.textMuted} />
                  </View>
                  <Text
                    style={[
                      styles.pairTitle,
                      { color: isMinimalHome ? theme.primaryText : theme.text },
                    ]}
                  >
                    {isMinimalHome ? 'Minimal Home' : 'Full Bento'}
                  </Text>
                </Pressable>

                <Pressable
                  onPress={onOpenVault}
                  style={[
                    styles.pairCard,
                    {
                      backgroundColor: theme.surface,
                      borderColor: pendingVaultCount > 0 ? theme.borderStrong : theme.border,
                    },
                  ]}
                >
                  <View style={styles.rowBetween}>
                    <IndexLabel index="04" label="VAULT" />
                    <BellOff size={13} color={pendingVaultCount > 0 ? theme.text : theme.textMuted} />
                  </View>
                  <Text style={[styles.pairTitle, { color: theme.text }]}>
                    {pendingVaultCount > 0 ? `${pendingVaultCount} Held` : 'All Clear'}
                  </Text>
                </Pressable>
              </View>

              <Card flush style={{ padding: 12, gap: 8 }}>
                <View style={styles.rowBetween}>
                  <IndexLabel index="05" label="CARD DENSITY" />
                  <Text style={[styles.modeTag, { color: theme.textMuted }]}>
                    {currentDensity.toUpperCase()}
                  </Text>
                </View>
                <View style={styles.themeRow}>
                  {(
                    [
                      { id: 'compact', label: 'Compact', spec: '12p · 7g' },
                      { id: 'standard', label: 'Standard', spec: '18p · 11g' },
                      { id: 'spacious', label: 'Spacious', spec: '22p · 15g' },
                    ] as const
                  ).map((d) => {
                    const active = currentDensity === d.id;
                    return (
                      <Pressable
                        key={d.id}
                        onPress={() => {
                          hapticTap('light');
                          updateSettings({ cardDensity: d.id });
                        }}
                        style={[
                          styles.themeBtn,
                          {
                            flexDirection: 'column',
                            gap: 1,
                            paddingVertical: 8,
                            backgroundColor: active ? theme.primary : theme.surfaceAlt,
                            borderColor: active ? theme.primary : theme.border,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.themeTxt,
                            { color: active ? theme.primaryText : theme.textSecondary },
                          ]}
                        >
                          {d.label}
                        </Text>
                        <Text
                          style={{
                            fontSize: 8.5,
                            fontWeight: '700',
                            fontVariant: ['tabular-nums'],
                            color: active
                              ? theme.isDark
                                ? 'rgba(0,0,0,0.62)'
                                : 'rgba(255,255,255,0.68)'
                              : theme.textMuted,
                          }}
                        >
                          {d.spec}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </Card>

              <View style={styles.pairRow}>
                <Pressable
                  onPress={onOpenGuide}
                  style={[
                    styles.footerBtn,
                    {
                      borderWidth: 1,
                      borderColor: theme.border,
                      backgroundColor: theme.surface,
                    },
                  ]}
                >
                  <BookOpen size={14} color={theme.text} />
                  <Text style={[styles.footerTxt, { color: theme.text }]}>App Guide</Text>
                </Pressable>

                <Pressable
                  onPress={onOpenSettings}
                  style={[styles.footerBtn, { backgroundColor: theme.primary }]}
                >
                  <Settings size={14} color={theme.primaryText} />
                  <Text style={[styles.footerTxt, { color: theme.primaryText }]}>All Settings</Text>
                </Pressable>
              </View>
            </View>
          </SwipeSheet>
        </View>
      </Modal>
    );
  }
);

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.72)',
    justifyContent: 'flex-end',
    paddingHorizontal: 12,
    paddingBottom: 16,
  },
  sheet: {
    borderRadius: 24,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingBottom: 14,
    paddingTop: 8,
    gap: 10,
  },
  handleWrap: { alignItems: 'center', paddingBottom: 2 },
  handle: { width: 36, height: 4, borderRadius: 2 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 2,
  },
  headerLeft: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  headerTitle: { fontSize: 12, fontWeight: '900', letterSpacing: 1.4 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  modeTag: { fontSize: 9.5, fontWeight: '800', letterSpacing: 0.6 },
  themeRow: { flexDirection: 'row', gap: 6, marginTop: 8 },
  themeBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 9,
    borderRadius: 11,
    borderWidth: 1,
  },
  themeTxt: { fontSize: 11, fontWeight: '800' },
  pairRow: { flexDirection: 'row', gap: 8 },
  pairCard: {
    flex: 1,
    minHeight: 74,
    borderRadius: 16,
    borderWidth: 1,
    padding: 12,
    justifyContent: 'space-between',
  },
  pairTitle: { fontSize: 14, fontWeight: '900', marginTop: 8 },
  footerBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 44,
    borderRadius: 13,
  },
  footerTxt: { fontSize: 12, fontWeight: '800' },
});
