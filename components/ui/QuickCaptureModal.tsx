import React, { useState } from 'react';
import {
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { X, Zap } from 'lucide-react-native';
import { usePeak } from '@/context/PeakContext';
import { Button } from '@/components/ui/Button';
import { IndexLabel } from '@/components/ui/HudPrimitives';
import { PlannerPriority } from '@/types/models';
import { Radius } from '@/constants/theme';
import { todayKey } from '@/utils/time';

interface QuickCaptureModalProps {
  visible: boolean;
  onClose: () => void;
}

export const QuickCaptureModal: React.FC<QuickCaptureModalProps> = React.memo(function QuickCaptureModal({
  visible,
  onClose,
}) {
  const { theme, addPlannerTask, addDistractionNote, hapticTap } = usePeak();
  const [kind, setKind] = useState<'task' | 'note'>('task');
  const [text, setText] = useState('');
  const [priority, setPriority] = useState<PlannerPriority>('medium');

  if (!visible) return null;

  const handleSave = () => {
    const clean = text.trim();
    if (!clean) return;
    if (kind === 'task') {
      addPlannerTask({
        title: clean,
        dueDate: todayKey(),
        priority,
        status: 'todo',
        area: 'classes',
        isTopThree: priority === 'high',
        recurring: 'none',
        estimatedMin: 25,
        subtasks: [],
      });
    } else {
      addDistractionNote(clean);
    }
    hapticTap('success');
    setText('');
    onClose();
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View
          style={[
            styles.sheet,
            { backgroundColor: theme.bgElevated, borderColor: theme.border },
          ]}
        >
          <View style={styles.head}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Zap size={16} color={theme.text} />
              <IndexLabel index="FAST" label="QUICK CAPTURE" />
            </View>
            <Pressable onPress={onClose} hitSlop={8}>
              <X size={20} color={theme.textSecondary} />
            </Pressable>
          </View>

          <View style={styles.switchRow}>
            {(['task', 'note'] as const).map((k) => {
              const active = kind === k;
              return (
                <Pressable
                  key={k}
                  onPress={() => {
                    hapticTap('light');
                    setKind(k);
                  }}
                  style={[
                    styles.chip,
                    {
                      flex: 1,
                      backgroundColor: active ? theme.primary : theme.surfaceAlt,
                      borderColor: active ? theme.primary : theme.border,
                    },
                  ]}
                >
                  <Text
                    style={{
                      fontSize: 11,
                      fontWeight: '800',
                      color: active ? theme.primaryText : theme.textSecondary,
                    }}
                  >
                    {k === 'task' ? 'STUDY TASK' : 'DISTRACTION NOTE'}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <TextInput
            value={text}
            onChangeText={setText}
            placeholder={
              kind === 'task'
                ? 'Dump a task without breaking focus...'
                : 'Park a random thought for later...'
            }
            placeholderTextColor={theme.textMuted}
            autoFocus
            multiline
            style={[
              styles.input,
              {
                backgroundColor: theme.surface,
                color: theme.text,
                borderColor: theme.border,
              },
            ]}
          />

          {kind === 'task' && (
            <View style={styles.switchRow}>
              {(['high', 'medium', 'low'] as PlannerPriority[]).map((p) => {
                const active = priority === p;
                return (
                  <Pressable
                    key={p}
                    onPress={() => setPriority(p)}
                    style={[
                      styles.chip,
                      {
                        flex: 1,
                        backgroundColor: active ? theme.primary : theme.surfaceAlt,
                        borderColor: active ? theme.primary : theme.border,
                      },
                    ]}
                  >
                    <Text
                      style={{
                        fontSize: 10,
                        fontWeight: '800',
                        color: active ? theme.primaryText : theme.textSecondary,
                      }}
                    >
                      {p.toUpperCase()}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          )}

          <Button
            title={kind === 'task' ? 'Save Task' : 'Park Thought'}
            fullWidth
            onPress={handleSave}
            style={{ marginTop: 12 }}
          />
        </View>
      </View>
    </Modal>
  );
});

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.65)',
    justifyContent: 'flex-end',
  },
  sheet: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderWidth: 1,
    padding: 18,
    paddingBottom: 28,
  },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  switchRow: { flexDirection: 'row', gap: 8, marginTop: 8 },
  chip: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 9,
    borderRadius: 10,
    borderWidth: 1,
  },
  input: {
    marginTop: 10,
    minHeight: 74,
    borderRadius: Radius.md,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    textAlignVertical: 'top',
  },
});
