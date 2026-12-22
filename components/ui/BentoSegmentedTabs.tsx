import React, { useEffect, useRef, useState } from 'react';
import { Animated, LayoutChangeEvent, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { usePeak } from '@/context/PeakContext';

export interface SegmentedTabItem<T extends string> {
  id: T;
  label: string;
}

interface BentoSegmentedTabsProps<T extends string> {
  items: readonly SegmentedTabItem<T>[];
  value: T;
  onChange: (next: T) => void;
}

export function BentoSegmentedTabs<T extends string>({
  items,
  value,
  onChange,
}: BentoSegmentedTabsProps<T>) {
  const { theme, db, hapticTap } = usePeak();
  const density = db.settings.cardDensity ?? 'standard';
  const wrapRadius = density === 'compact' ? 12 : density === 'spacious' ? 18 : 16;
  const pillRadius = wrapRadius - 4;
  const [containerW, setContainerW] = useState(0);
  const [slideX] = useState(() => new Animated.Value(0));
  const hasMeasuredRef = useRef(false);

  const activeIndex = Math.max(0, items.findIndex((i) => i.id === value));
  const pad = 4;
  const tabW = containerW > pad * 2 ? (containerW - pad * 2) / Math.max(1, items.length) : 0;

  useEffect(() => {
    if (tabW <= 0) return;
    if (!hasMeasuredRef.current) {
      hasMeasuredRef.current = true;
      slideX.setValue(activeIndex * tabW);
      return;
    }
    Animated.spring(slideX, {
      toValue: activeIndex * tabW,
      useNativeDriver: Platform.OS !== 'web',
      bounciness: 4,
      speed: 22,
    }).start();
  }, [activeIndex, tabW, slideX]);

  const handleLayout = (e: LayoutChangeEvent) => {
    const w = e.nativeEvent.layout.width;
    if (Math.abs(w - containerW) > 0.5) {
      setContainerW(w);
    }
  };

  return (
    <View
      onLayout={handleLayout}
      style={[
        styles.wrap,
        {
          borderRadius: wrapRadius,
          backgroundColor: theme.isDark ? '#0B0B0E' : '#EAEAEF',
          borderColor: theme.borderStrong,
        },
      ]}
    >
      {tabW > 0 && (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.indicator,
            {
              width: tabW,
              borderRadius: pillRadius,
              backgroundColor: theme.primary,
              transform: [{ translateX: slideX }],
              shadowColor: theme.shadowColor,
              shadowOpacity: theme.isDark ? 0.35 : 0.14,
              shadowRadius: 6,
              shadowOffset: { width: 0, height: 2 },
              elevation: 2,
            },
          ]}
        />
      )}
      {items.map((item) => {
        const active = item.id === value;
        return (
          <Pressable
            key={item.id}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            onPress={() => {
              if (item.id === value) return;
              hapticTap('light');
              onChange(item.id);
            }}
            style={styles.tabBtn}
          >
            <Text
              numberOfLines={1}
              style={[
                styles.tabTxt,
                { color: active ? theme.primaryText : theme.textSecondary },
              ]}
            >
              {item.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flexDirection: 'row',
    position: 'relative',
    padding: 4,
    borderRadius: 14,
    borderWidth: 1,
    marginBottom: 12,
  },
  indicator: {
    position: 'absolute',
    top: 4,
    bottom: 4,
    left: 4,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
  },
  tabBtn: {
    flex: 1,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 1,
  },
  tabTxt: {
    fontSize: 10.5,
    fontWeight: '900',
    letterSpacing: 0.9,
  },
});
