import React, { useRef, useState } from 'react';
import {
  Modal,
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { PenTool, RotateCcw, X } from 'lucide-react-native';
import { usePeakTheme } from '@/context/PeakContext';
import { Button } from '@/components/ui/Button';
import { Radius } from '@/constants/theme';

interface SignaturePadModalProps {
  visible: boolean;
  onClose: () => void;
  onSave: (svgPath: string) => void;
}

/**
 * Pure React Native finger-drawn Digital Signature Contract (#5).
 * Saves an offline SVG path string — zero extra native dependencies.
 */
export const SignaturePadModal: React.FC<SignaturePadModalProps> = React.memo(
  function SignaturePadModal({ visible, onClose, onSave }) {
    const { theme, hapticTap } = usePeakTheme();
    const [pathData, setPathData] = useState('');
    const currentPathRef = useRef('');

    const panResponder = useRef(
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: (evt) => {
          const { locationX, locationY } = evt.nativeEvent;
          const cmd = `M${locationX.toFixed(1)},${locationY.toFixed(1)}`;
          currentPathRef.current = currentPathRef.current
            ? `${currentPathRef.current} ${cmd}`
            : cmd;
          setPathData(currentPathRef.current);
        },
        onPanResponderMove: (evt) => {
          const { locationX, locationY } = evt.nativeEvent;
          currentPathRef.current += ` L${locationX.toFixed(1)},${locationY.toFixed(1)}`;
          setPathData(currentPathRef.current);
        },
      })
    ).current;

    const handleClear = () => {
      currentPathRef.current = '';
      setPathData('');
      hapticTap('light');
    };

    const handleConfirm = () => {
      if (currentPathRef.current.length < 18) return;
      hapticTap('success');
      onSave(currentPathRef.current);
      currentPathRef.current = '';
      setPathData('');
      onClose();
    };

    const handleClose = () => {
      currentPathRef.current = '';
      setPathData('');
      onClose();
    };

    if (!visible) return null;

    return (
      <Modal visible={visible} animationType="fade" transparent onRequestClose={handleClose}>
        <View style={styles.backdrop}>
          <SafeAreaView style={styles.wrap}>
            <View
              style={[
                styles.card,
                { backgroundColor: theme.surface, borderColor: theme.borderStrong },
              ]}
            >
              <View style={styles.header}>
                <View style={styles.titleRow}>
                  <PenTool size={16} color={theme.text} />
                  <Text style={[styles.title, { color: theme.text }]}>Sign Your Commitment</Text>
                </View>
                <Pressable onPress={handleClose} hitSlop={8}>
                  <X size={18} color={theme.textMuted} />
                </Pressable>
              </View>

              <Text style={[styles.sub, { color: theme.textMuted }]}>
                I commit to staying focused during my locked hours. My signature will appear on the block screen before I try to quit early.
              </Text>

              <View
                {...panResponder.panHandlers}
                style={[
                  styles.canvas,
                  {
                    backgroundColor: theme.isDark ? '#050506' : '#FAFAFA',
                    borderColor: theme.borderStrong,
                  },
                ]}
              >
                <Svg width="100%" height="100%">
                  {pathData ? (
                    <Path
                      d={pathData}
                      fill="none"
                      stroke={theme.text}
                      strokeWidth={3}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  ) : null}
                </Svg>
                {!pathData && (
                  <Text pointerEvents="none" style={[styles.placeholder, { color: theme.textMuted }]}>
                    Sign here with your finger
                  </Text>
                )}
              </View>

              <View style={styles.actions}>
                <Button
                  title="Clear"
                  variant="secondary"
                  icon={<RotateCcw size={14} color={theme.text} />}
                  onPress={handleClear}
                  style={{ flex: 0.7 }}
                />
                <Button
                  title="Save Contract"
                  onPress={handleConfirm}
                  disabled={pathData.length < 18}
                  style={{ flex: 1.3 }}
                />
              </View>
            </View>
          </SafeAreaView>
        </View>
      </Modal>
    );
  }
);

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.85)',
    justifyContent: 'center',
    paddingHorizontal: 18,
  },
  wrap: { width: '100%' },
  card: {
    borderRadius: 24,
    borderWidth: 1,
    padding: 18,
    gap: 14,
  },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { fontSize: 16, fontWeight: '900', letterSpacing: -0.2 },
  sub: { fontSize: 12, lineHeight: 17 },
  canvas: {
    height: 170,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderStyle: 'dashed',
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  placeholder: {
    position: 'absolute',
    fontSize: 12,
    fontWeight: '600',
    opacity: 0.55,
  },
  actions: { flexDirection: 'row', gap: 10 },
});
