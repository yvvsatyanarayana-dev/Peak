import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  AppState,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import {
  ChevronLeft,
  Download,
  KeyRound,
  Lock,
  Plus,
  ShieldCheck,
  Trash2,
  Unlock,
} from 'lucide-react-native';
import { usePeak } from '@/context/PeakContext';
import { Card } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { CollapsibleSection } from '@/components/ui/ToggleRow';
import { shareTextFile } from '@/services/exportService';
import { EncryptedVaultCategory, EncryptedVaultItem } from '@/types/models';
import {
  computeChecksum,
  constantTimeEquals,
  decryptBackupString,
  encryptBackupString,
  hashPin,
} from '@/utils/crypto';
import { verifyPinWithGuard } from '@/services/authGuard';
import { Radius, Spacing } from '@/constants/theme';

function makeVaultId(): string {
  return `vault_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

interface DecryptedVaultEntry {
  id: string;
  category: EncryptedVaultCategory;
  title: string;
  body: string;
  createdAt: number;
  updatedAt: number;
  integrityOk: boolean;
}

const CATEGORIES: { id: 'all' | EncryptedVaultCategory; label: string }[] = [
  { id: 'all', label: 'ALL' },
  { id: 'note', label: 'NOTES' },
  { id: 'goal', label: 'GOALS' },
  { id: 'key', label: 'KEYS' },
  { id: 'journal', label: 'JOURNAL' },
];

export default function EncryptedVaultScreen() {
  const router = useRouter();
  const {
    theme,
    db,
    hapticTap,
    setVaultVerifierHash,
    upsertEncryptedVaultItem,
    deleteEncryptedVaultItem,
    resetEncryptedVault,
  } = usePeak();

  const hasVault = !!db.vaultVerifierHash;
  const encryptedItems = db.encryptedVaultItems ?? [];

  // In-memory only — NEVER persisted to disk
  const [sessionKey, setSessionKey] = useState<string | null>(null);
  const [entries, setEntries] = useState<DecryptedVaultEntry[]>([]);
  const [busy, setBusy] = useState(false);

  // Setup / Unlock form
  const [passInput, setPassInput] = useState('');
  const [confirmInput, setConfirmInput] = useState('');

  // Vault CRUD form
  const [filterCat, setFilterCat] = useState<'all' | EncryptedVaultCategory>('all');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState('');
  const [draftBody, setDraftBody] = useState('');
  const [draftCat, setDraftCat] = useState<EncryptedVaultCategory>('note');

  const lockVault = useCallback(() => {
    setSessionKey(null);
    setEntries([]);
    setPassInput('');
    setConfirmInput('');
    setEditingId(null);
    setDraftTitle('');
    setDraftBody('');
  }, []);

  // Auto-lock and wipe decrypted state whenever app leaves foreground or after 2m idle
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') {
        lockVault();
      }
    });
    return () => sub.remove();
  }, [lockVault]);

  useEffect(() => {
    if (!sessionKey) return;
    const idleTimer = setTimeout(() => {
      lockVault();
    }, 120_000);
    return () => clearTimeout(idleTimer);
  }, [sessionKey, entries, draftTitle, draftBody, lockVault]);

  const decryptAll = useCallback(
    async (items: EncryptedVaultItem[], key: string): Promise<DecryptedVaultEntry[]> => {
      const out: DecryptedVaultEntry[] = [];
      for (const item of items) {
        try {
          const plaintext = await decryptBackupString(item.ciphertext, key);
          const check = await computeChecksum(plaintext);
          const integrityOk = constantTimeEquals(check, item.checksum);
          const parsed = JSON.parse(plaintext) as { title?: string; body?: string };
          out.push({
            id: item.id,
            category: item.category,
            title: parsed.title || 'Untitled',
            body: parsed.body || '',
            createdAt: item.createdAt,
            updatedAt: item.updatedAt,
            integrityOk,
          });
        } catch {
          out.push({
            id: item.id,
            category: item.category,
            title: 'Locked / Unreadable Entry',
            body: 'Could not verify or decrypt this item.',
            createdAt: item.createdAt,
            updatedAt: item.updatedAt,
            integrityOk: false,
          });
        }
      }
      return out.sort((a, b) => b.updatedAt - a.updatedAt);
    },
    []
  );

  const handleSetupVault = async () => {
    const clean = passInput.trim();
    if (clean.length < 4) {
      Alert.alert('Passphrase Too Short', 'Use at least 4 characters for your Vault passphrase.');
      return;
    }
    if (clean !== confirmInput.trim()) {
      Alert.alert('Mismatch', 'Both passphrases must match.');
      return;
    }
    setBusy(true);
    try {
      const verifier = await hashPin(clean);
      setVaultVerifierHash(verifier);
      setSessionKey(clean);
      setEntries([]);
      setPassInput('');
      setConfirmInput('');
      hapticTap('success');
    } finally {
      setBusy(false);
    }
  };

  const handleUnlockVault = async () => {
    const clean = passInput.trim();
    if (!clean || !db.vaultVerifierHash) return;
    setBusy(true);
    try {
      const res = await verifyPinWithGuard(clean, db.vaultVerifierHash, 'vault');
      if (!res.ok) {
        hapticTap('warning');
        Alert.alert('Vault Locked', res.reason ?? 'That passphrase does not match this vault.');
        return;
      }
      const decrypted = await decryptAll(encryptedItems, clean);
      setSessionKey(clean);
      setEntries(decrypted);
      setPassInput('');
      hapticTap('success');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveEntry = async () => {
    if (!sessionKey) return;
    const title = draftTitle.trim();
    const body = draftBody.trim();
    if (!title && !body) {
      Alert.alert('Empty Entry', 'Write a title or secret note to encrypt.');
      return;
    }
    setBusy(true);
    try {
      const now = Date.now();
      const id = editingId || makeVaultId();
      const existing = entries.find((e) => e.id === id);
      const plaintext = JSON.stringify({ title: title || 'Untitled', body });
      const [ciphertext, checksum] = await Promise.all([
        encryptBackupString(plaintext, sessionKey),
        computeChecksum(plaintext),
      ]);
      const record: EncryptedVaultItem = {
        id,
        category: draftCat,
        ciphertext,
        checksum,
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
      };
      upsertEncryptedVaultItem(record);
      const dec: DecryptedVaultEntry = {
        id,
        category: draftCat,
        title: title || 'Untitled',
        body,
        createdAt: record.createdAt,
        updatedAt: now,
        integrityOk: true,
      };
      setEntries((prev) =>
        [dec, ...prev.filter((e) => e.id !== id)].sort((a, b) => b.updatedAt - a.updatedAt)
      );
      setEditingId(null);
      setDraftTitle('');
      setDraftBody('');
      hapticTap('success');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteEntry = (id: string) => {
    Alert.alert('Delete Encrypted Item?', 'This cannot be undone.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          deleteEncryptedVaultItem(id);
          setEntries((prev) => prev.filter((e) => e.id !== id));
          if (editingId === id) {
            setEditingId(null);
            setDraftTitle('');
            setDraftBody('');
          }
          hapticTap('light');
        },
      },
    ]);
  };

  const handleExportEncrypted = async () => {
    const payload = JSON.stringify(
      {
        type: 'peak-zero-knowledge-vault',
        version: 1,
        exportedAt: Date.now(),
        verifierHash: db.vaultVerifierHash,
        items: encryptedItems,
      },
      null,
      2
    );
    await shareTextFile('peak-encrypted-vault.json', payload, 'application/json');
  };

  const handleResetVault = () => {
    Alert.alert(
      'Reset Encrypted Vault?',
      'This permanently deletes all encrypted items and your passphrase verifier.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Wipe Vault',
          style: 'destructive',
          onPress: () => {
            resetEncryptedVault();
            lockVault();
            hapticTap('warning');
          },
        },
      ]
    );
  };

  const visibleEntries = useMemo(
    () =>
      filterCat === 'all' ? entries : entries.filter((e) => e.category === filterCat),
    [entries, filterCat]
  );

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.bg }]} edges={['top', 'bottom']}>
      <View style={styles.header}>
        <Pressable
          onPress={() => {
            lockVault();
            router.back();
          }}
          style={[styles.iconBtn, { backgroundColor: theme.surface, borderColor: theme.border }]}
        >
          <ChevronLeft size={20} color={theme.text} />
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={[styles.title, { color: theme.text }]}>PRIVATE VAULT</Text>
          <Text style={[styles.subtitle, { color: theme.textMuted }]}>
            {sessionKey ? 'UNLOCKED IN MEMORY' : 'ZERO-KNOWLEDGE ENCRYPTED'}
          </Text>
        </View>
        {sessionKey && (
          <Pressable
            onPress={() => {
              lockVault();
              hapticTap('light');
            }}
            style={[styles.iconBtn, { backgroundColor: theme.surface, borderColor: theme.border }]}
          >
            <Lock size={17} color={theme.text} />
          </Pressable>
        )}
      </View>

      <ScrollView
        contentContainerStyle={styles.scroll}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        removeClippedSubviews={Platform.OS === 'android'}
      >
        {!hasVault ? (
          <Card>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 10 }}>
              <ShieldCheck size={20} color={theme.text} />
              <Text style={[styles.cardTitle, { color: theme.text }]}>Create Vault Passphrase</Text>
            </View>
            <Text style={[styles.bodyText, { color: theme.textMuted }]}>
              Your passphrase is never stored. Entries are encrypted offline using v3 Encrypt-then-MAC before saving to your phone.
            </Text>
            <TextInput
              value={passInput}
              onChangeText={setPassInput}
              secureTextEntry
              placeholder="New passphrase (min 4 characters)"
              placeholderTextColor={theme.textMuted}
              style={[
                styles.input,
                { backgroundColor: theme.surfaceAlt, color: theme.text, borderColor: theme.border, marginTop: 12 },
              ]}
            />
            <TextInput
              value={confirmInput}
              onChangeText={setConfirmInput}
              secureTextEntry
              placeholder="Confirm passphrase"
              placeholderTextColor={theme.textMuted}
              style={[
                styles.input,
                { backgroundColor: theme.surfaceAlt, color: theme.text, borderColor: theme.border, marginTop: 8 },
              ]}
            />
            <Button
              title={busy ? 'Encrypting...' : 'Create Encrypted Vault'}
              onPress={handleSetupVault}
              disabled={busy}
              style={{ marginTop: 12 }}
            />
          </Card>
        ) : !sessionKey ? (
          <Card>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 10 }}>
              <KeyRound size={20} color={theme.text} />
              <Text style={[styles.cardTitle, { color: theme.text }]}>Unlock Vault</Text>
            </View>
            <Text style={[styles.bodyText, { color: theme.textMuted }]}>
              {encryptedItems.length} encrypted {encryptedItems.length === 1 ? 'item' : 'items'} stored offline. Auto-locks whenever you leave Peak.
            </Text>
            <TextInput
              value={passInput}
              onChangeText={setPassInput}
              secureTextEntry
              placeholder="Enter vault passphrase"
              placeholderTextColor={theme.textMuted}
              onSubmitEditing={handleUnlockVault}
              style={[
                styles.input,
                { backgroundColor: theme.surfaceAlt, color: theme.text, borderColor: theme.border, marginTop: 12 },
              ]}
            />
            <Button
              title={busy ? 'Decrypting...' : 'Unlock Vault'}
              icon={<Unlock size={15} color={theme.primaryText} />}
              onPress={handleUnlockVault}
              disabled={busy}
              style={{ marginTop: 12 }}
            />
            <View style={[styles.inlineRow, { marginTop: 10 }]}>
              <Button
                title="Export Backup"
                variant="secondary"
                compact
                icon={<Download size={13} color={theme.text} />}
                onPress={handleExportEncrypted}
                style={{ flex: 1 }}
              />
              <Button
                title="Reset Vault"
                variant="danger"
                compact
                onPress={handleResetVault}
                style={{ flex: 1 }}
              />
            </View>
          </Card>
        ) : (
          <>
            {/* Add / Edit Encrypted Item */}
            <CollapsibleSection title={editingId ? 'Edit Encrypted Item' : 'Add Encrypted Item'}>
            <Card>
              <View style={styles.chipRow}>
                {(['note', 'goal', 'key', 'journal'] as EncryptedVaultCategory[]).map((cat) => {
                  const active = draftCat === cat;
                  return (
                    <Pressable
                      key={cat}
                      onPress={() => setDraftCat(cat)}
                      style={[
                        styles.chip,
                        {
                          backgroundColor: active ? theme.text : theme.surfaceAlt,
                          borderColor: active ? theme.text : theme.border,
                        },
                      ]}
                    >
                      <Text
                        style={{
                          fontSize: 10,
                          fontWeight: '800',
                          color: active ? theme.bg : theme.textSecondary,
                        }}
                      >
                        {cat.toUpperCase()}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
              <TextInput
                value={draftTitle}
                onChangeText={setDraftTitle}
                placeholder="Title (encrypted)"
                placeholderTextColor={theme.textMuted}
                style={[
                  styles.input,
                  { backgroundColor: theme.surfaceAlt, color: theme.text, borderColor: theme.border, marginTop: 10 },
                ]}
              />
              <TextInput
                value={draftBody}
                onChangeText={setDraftBody}
                placeholder="Secret note, recovery key, or private study goal..."
                placeholderTextColor={theme.textMuted}
                multiline
                textAlignVertical="top"
                style={[
                  styles.input,
                  styles.multiline,
                  { backgroundColor: theme.surfaceAlt, color: theme.text, borderColor: theme.border, marginTop: 8 },
                ]}
              />
              <View style={[styles.inlineRow, { marginTop: 10 }]}>
                <Button
                  title={busy ? 'Encrypting...' : editingId ? 'Save Changes' : 'Encrypt & Save'}
                  icon={<Plus size={14} color={theme.primaryText} />}
                  compact
                  disabled={busy}
                  onPress={handleSaveEntry}
                  style={{ flex: 1 }}
                />
                {editingId && (
                  <Button
                    title="Cancel"
                    variant="secondary"
                    compact
                    onPress={() => {
                      setEditingId(null);
                      setDraftTitle('');
                      setDraftBody('');
                    }}
                  />
                )}
              </View>
            </Card>
            </CollapsibleSection>

            {/* Filter & Items */}
            <CollapsibleSection title={`Encrypted Items (${visibleEntries.length})`}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 10 }}>
              <View style={{ flexDirection: 'row', gap: 6 }}>
                {CATEGORIES.map((c) => {
                  const active = filterCat === c.id;
                  return (
                    <Pressable
                      key={c.id}
                      onPress={() => setFilterCat(c.id)}
                      style={[
                        styles.chip,
                        {
                          backgroundColor: active ? theme.text : theme.surface,
                          borderColor: active ? theme.text : theme.border,
                        },
                      ]}
                    >
                      <Text
                        style={{
                          fontSize: 10,
                          fontWeight: '800',
                          color: active ? theme.bg : theme.textMuted,
                        }}
                      >
                        {c.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </ScrollView>

            {visibleEntries.length === 0 ? (
              <Card>
                <Text style={[styles.bodyText, { color: theme.textMuted }]}>
                  No encrypted items in this category yet.
                </Text>
              </Card>
            ) : (
              visibleEntries.map((item) => (
                <Card key={item.id} style={{ marginBottom: 8 }}>
                  <View style={styles.rowBetween}>
                    <Pressable
                      style={{ flex: 1, paddingRight: 8 }}
                      onPress={() => {
                        setEditingId(item.id);
                        setDraftTitle(item.title);
                        setDraftBody(item.body);
                        setDraftCat(item.category);
                        hapticTap('light');
                      }}
                    >
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                        <Text style={{ color: theme.text, fontWeight: '800', fontSize: 14 }}>
                          {item.title}
                        </Text>
                        <Badge
                          label={item.integrityOk ? item.category.toUpperCase() : 'CORRUPT'}
                          tone={item.integrityOk ? 'muted' : 'danger'}
                        />
                      </View>
                      {!!item.body && (
                        <Text
                          numberOfLines={3}
                          style={{ color: theme.textSecondary, fontSize: 12, marginTop: 4, lineHeight: 17 }}
                        >
                          {item.body}
                        </Text>
                      )}
                    </Pressable>
                    <Pressable onPress={() => handleDeleteEntry(item.id)} hitSlop={8}>
                      <Trash2 size={15} color={theme.textMuted} />
                    </Pressable>
                  </View>
                </Card>
              ))
            )}

            <View style={[styles.inlineRow, { marginTop: 8, marginBottom: 24 }]}>
              <Button
                title="Export Encrypted JSON"
                variant="secondary"
                compact
                icon={<Download size={13} color={theme.text} />}
                onPress={handleExportEncrypted}
                style={{ flex: 1 }}
              />
              <Button
                title="Lock Vault"
                compact
                icon={<Lock size={13} color={theme.primaryText} />}
                onPress={lockVault}
                style={{ flex: 1 }}
              />
            </View>
            </CollapsibleSection>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
  },
  iconBtn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { fontSize: 18, fontWeight: '900', letterSpacing: 1.6 },
  subtitle: { fontSize: 10, fontWeight: '700', letterSpacing: 0.9, marginTop: 2 },
  scroll: { paddingHorizontal: Spacing.md, paddingTop: Spacing.xs, paddingBottom: 40 },
  cardTitle: { fontSize: 16, fontWeight: '800' },
  bodyText: { fontSize: 12.5, lineHeight: 18 },
  input: {
    height: 44,
    borderRadius: Radius.md,
    borderWidth: 1,
    paddingHorizontal: 12,
    fontSize: 14,
  },
  multiline: {
    height: 110,
    paddingTop: 10,
  },
  inlineRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  rowBetween: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between' },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: Radius.pill,
    borderWidth: 1,
  },
});
