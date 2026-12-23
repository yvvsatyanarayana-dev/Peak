import React, { useMemo, useState } from 'react';
import {
  Modal,
  Pressable,
  Share,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ChevronLeft, ChevronRight, Share2, X } from 'lucide-react-native';
import { usePeak } from '@/context/PeakContext';
import { formatHourShort } from '@/utils/urgeForecast';

interface PeakWrappedModalProps {
  visible: boolean;
  onClose: () => void;
}

/**
 * "Peak Wrapped" 5-Card Story Deck (#9):
 * Generated 100% offline from your real focus history — tap left/right to browse & share.
 */
export const PeakWrappedModal: React.FC<PeakWrappedModalProps> = React.memo(
  function PeakWrappedModal({ visible, onClose }) {
    const { db, hapticTap } = usePeak();
    const [slide, setSlide] = useState(0);

    const summary = useMemo(() => {
      const totalSec = db.sessions.reduce((acc, s) => acc + s.elapsedSec, 0);
      const totalHours = (totalSec / 3600).toFixed(1);
      const completedCount = db.sessions.filter((s) => s.completed).length;

      const hourBins = new Array<number>(24).fill(0);
      for (const s of db.sessions) {
        hourBins[new Date(s.startTime).getHours()] += s.elapsedSec;
      }
      let bestHour = 9;
      let bestVal = 0;
      for (let h = 0; h < 24; h++) {
        if (hourBins[h] > bestVal) {
          bestVal = hourBins[h];
          bestHour = h;
        }
      }

      const apps = db.blockedItems
        .filter((i) => i.type === 'app' && i.usedTodaySec > 0)
        .sort((a, b) => b.usedTodaySec - a.usedTodaySec);
      const topApp = apps[0] ?? null;

      const blockedTotal = db.blockEvents.filter((e) => !e.unlocked).length;
      const hrsNum = totalSec / 3600;
      const rank =
        hrsNum >= 50
          ? 'GRANDMASTER'
          : hrsNum >= 20
          ? 'DEEP WORKER'
          : hrsNum >= 5
          ? 'BUILDER'
          : 'RISING';

      return {
        totalHours,
        completedCount,
        bestStreak: db.streak.best,
        curStreak: db.streak.current,
        bestHourLabel: bestVal > 0 ? formatHourShort(bestHour) : 'No sessions yet',
        topAppName: topApp ? topApp.name : 'Clean Slate',
        topAppMin: topApp ? Math.round(topApp.usedTodaySec / 60) : 0,
        blockedTotal,
        rank,
      };
    }, [db.sessions, db.blockedItems, db.blockEvents, db.streak]);

    const cards = [
      {
        tag: '01 / TIME RECLAIMED',
        big: `${summary.totalHours}h`,
        sub: `Across ${summary.completedCount} completed focus sessions`,
        inv: false,
      },
      {
        tag: '02 / BEST STREAK',
        big: `${summary.bestStreak} DAYS`,
        sub: `Current streak: ${summary.curStreak} day${summary.curStreak === 1 ? '' : 's'}`,
        inv: true,
      },
      {
        tag: '03 / BIGGEST DRAIN',
        big: summary.topAppName,
        sub:
          summary.topAppMin > 0
            ? `${summary.topAppMin}m used today · ${summary.blockedTotal} total blocks`
            : `${summary.blockedTotal} distractions blocked total`,
        inv: false,
      },
      {
        tag: '04 / POWER HOUR',
        big: summary.bestHourLabel,
        sub: 'The exact hour your brain hits deepest flow',
        inv: true,
      },
      {
        tag: '05 / YOUR RANK',
        big: summary.rank,
        sub: `${summary.totalHours}h focused · ${summary.bestStreak}d best · ${summary.blockedTotal} blocked`,
        inv: false,
      },
    ];

    const cur = cards[slide];

    const handleShare = async () => {
      hapticTap('medium');
      try {
        await Share.share({
          message: `MY PEAK WRAPPED\nRank: ${summary.rank}\nFocus Reclaimed: ${summary.totalHours}h (${summary.completedCount} sessions)\nBest Streak: ${summary.bestStreak} days\nPower Hour: ${summary.bestHourLabel}\nDistractions Blocked: ${summary.blockedTotal}\n\nBuilt offline with Peak.`,
        });
      } catch {
        // cancelled
      }
    };

    const next = () => {
      hapticTap('light');
      setSlide((s) => (s + 1) % cards.length);
    };
    const prev = () => {
      hapticTap('light');
      setSlide((s) => (s - 1 + cards.length) % cards.length);
    };

    if (!visible) return null;

    return (
      <Modal visible={visible} animationType="fade" presentationStyle="fullScreen" onRequestClose={onClose}>
        <SafeAreaView
          style={[
            styles.safe,
            { backgroundColor: cur.inv ? '#FFFFFF' : '#000000' },
          ]}
        >
          {/* Progress Story Bars */}
          <View style={styles.bars}>
            {cards.map((_, i) => (
              <View
                key={i}
                style={[
                  styles.bar,
                  {
                    backgroundColor: cur.inv
                      ? i <= slide
                        ? '#000000'
                        : 'rgba(0,0,0,0.16)'
                      : i <= slide
                      ? '#FFFFFF'
                      : 'rgba(255,255,255,0.2)',
                  },
                ]}
              />
            ))}
          </View>

          <View style={styles.topRow}>
            <Text style={[styles.brand, { color: cur.inv ? '#000000' : '#FFFFFF' }]}>
              PEAK WRAPPED
            </Text>
            <Pressable onPress={onClose} hitSlop={10}>
              <X size={22} color={cur.inv ? '#000000' : '#FFFFFF'} />
            </Pressable>
          </View>

          <View style={styles.center}>
            <Text style={[styles.tag, { color: cur.inv ? '#52525B' : '#8E8E98' }]}>
              {cur.tag}
            </Text>
            <Text
              adjustsFontSizeToFit
              numberOfLines={2}
              style={[styles.big, { color: cur.inv ? '#000000' : '#FFFFFF' }]}
            >
              {cur.big}
            </Text>
            <Text style={[styles.sub, { color: cur.inv ? '#3F3F46' : '#A1A1AA' }]}>
              {cur.sub}
            </Text>
          </View>

          <View style={styles.bottomRow}>
            <Pressable
              onPress={prev}
              style={[
                styles.navBtn,
                { borderColor: cur.inv ? 'rgba(0,0,0,0.2)' : 'rgba(255,255,255,0.2)' },
              ]}
            >
              <ChevronLeft size={20} color={cur.inv ? '#000000' : '#FFFFFF'} />
            </Pressable>

            <Pressable
              onPress={handleShare}
              style={[
                styles.shareBtn,
                { backgroundColor: cur.inv ? '#000000' : '#FFFFFF' },
              ]}
            >
              <Share2 size={14} color={cur.inv ? '#FFFFFF' : '#000000'} />
              <Text style={{ fontSize: 12, fontWeight: '900', color: cur.inv ? '#FFFFFF' : '#000000' }}>
                SHARE
              </Text>
            </Pressable>

            <Pressable
              onPress={next}
              style={[
                styles.navBtn,
                { borderColor: cur.inv ? 'rgba(0,0,0,0.2)' : 'rgba(255,255,255,0.2)' },
              ]}
            >
              <ChevronRight size={20} color={cur.inv ? '#000000' : '#FFFFFF'} />
            </Pressable>
          </View>
        </SafeAreaView>
      </Modal>
    );
  }
);

const styles = StyleSheet.create({
  safe: { flex: 1, paddingHorizontal: 22, paddingVertical: 16, justifyContent: 'space-between' },
  bars: { flexDirection: 'row', gap: 5 },
  bar: { flex: 1, height: 3, borderRadius: 2 },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 14 },
  brand: { fontSize: 11, fontWeight: '900', letterSpacing: 2.2 },
  center: { flex: 1, justifyContent: 'center', gap: 14 },
  tag: { fontSize: 11, fontWeight: '800', letterSpacing: 1.8 },
  big: { fontSize: 56, fontWeight: '900', letterSpacing: -2.2, lineHeight: 60 },
  sub: { fontSize: 15, fontWeight: '600', lineHeight: 22 },
  bottomRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  navBtn: {
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  shareBtn: {
    flex: 1,
    height: 48,
    borderRadius: 24,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
});
