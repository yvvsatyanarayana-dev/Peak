import React, { useMemo } from 'react';
import { Alert, Platform, StyleSheet, Text, View } from 'react-native';
import { Printer } from 'lucide-react-native';
import { useNowMinBucket, usePeakTheme } from '@/context/PeakContext';
import { Button } from '@/components/ui/Button';
import { buildQrSvgString, QrMatrix } from '@/components/ui/QrMatrix';
import { printHtmlOnWeb } from '@/services/pdfReportService';
import { todayKey } from '@/utils/time';

interface FocusReceiptCardProps {
  todayFocusMin: number;
  dailyGoalMin: number;
  deflected: number;
  unlocked: number;
  streakDays: number;
  scrollAltitudeM: number;
  grade: string;
  score: number;
}

/**
 * Minimalist monochrome thermal-receipt-style daily summary card
 * with a real scannable QR code of today's live metrics and PDF poster export.
 */
export const FocusReceiptCard: React.FC<FocusReceiptCardProps> = React.memo(function FocusReceiptCard({
  todayFocusMin,
  dailyGoalMin,
  deflected,
  unlocked,
  streakDays,
  scrollAltitudeM,
  grade,
  score,
}) {
  const { theme } = usePeakTheme();
  const nowMinBucket = useNowMinBucket();
  const date = todayKey(new Date(nowMinBucket * 60_000));

  const receiptCode = useMemo(
    () =>
      `PEAKR|${date}|${todayFocusMin}/${dailyGoalMin}|${deflected}|${unlocked}|${streakDays}|${grade}|${score}`,
    [date, todayFocusMin, dailyGoalMin, deflected, unlocked, streakDays, grade, score]
  );

  const handleShareReceipt = async () => {
    try {
      const qrSvg = buildQrSvgString(receiptCode, 108);
      const html = `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<style>
  body { background: #F4F4F5; font-family: "Courier New", Courier, monospace; display: flex; justify-content: center; padding: 36px; color: #09090B; }
  .ticket { width: 320px; background: #FFFFFF; border: 1.5px solid #09090B; padding: 26px 22px; }
  .center { text-align: center; }
  .brand { font-size: 26px; font-weight: 900; letter-spacing: 6px; }
  .sub { font-size: 10px; letter-spacing: 2px; color: #52525B; margin-top: 4px; }
  .rule { border-top: 1px dashed #71717A; margin: 14px 0; }
  .row { display: flex; justify-content: space-between; font-size: 12px; padding: 4px 0; }
  .bold { font-weight: 900; }
  .grade { font-size: 38px; font-weight: 900; letter-spacing: 2px; margin: 6px 0; }
  .qr { display: flex; justify-content: center; margin-top: 12px; }
  .code { font-size: 8px; letter-spacing: 0.6px; color: #52525B; margin-top: 4px; word-break: break-all; }
  .foot { font-size: 9px; letter-spacing: 1.5px; color: #71717A; margin-top: 10px; }
</style>
</head>
<body>
  <div class="ticket">
    <div class="center">
      <div class="brand">PEAK</div>
      <div class="sub">DAILY FOCUS RECEIPT · ${date}</div>
    </div>
    <div class="rule"></div>
    <div class="row"><span>FOCUS TIME</span><span class="bold">${todayFocusMin} / ${dailyGoalMin} MIN</span></div>
    <div class="row"><span>APPS BLOCKED</span><span class="bold">${deflected}</span></div>
    <div class="row"><span>TEMP UNLOCKS</span><span class="bold">${unlocked}</span></div>
    <div class="row"><span>SCROLL ALTITUDE</span><span class="bold">${scrollAltitudeM} M</span></div>
    <div class="row"><span>STREAK</span><span class="bold">${streakDays} DAYS</span></div>
    <div class="rule"></div>
    <div class="center">
      <div class="sub">CLEAN PHONE GRADE</div>
      <div class="grade">${grade}</div>
      <div class="sub">${score} / 100</div>
    </div>
    <div class="qr">${qrSvg}</div>
    <div class="center code">${receiptCode}</div>
    <div class="center foot">100% OFFLINE · VERIFIED RECEIPT</div>
  </div>
</body>
</html>`;
      if (Platform.OS === 'web') {
        if (!printHtmlOnWeb(html)) {
          const Print = await import('expo-print');
          await Print.printAsync({ html });
        }
        return;
      }
      const Print = await import('expo-print');
      const Sharing = await import('expo-sharing');
      const { uri } = await Print.printToFileAsync({ html });
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(uri, {
          mimeType: 'application/pdf',
          dialogTitle: `Peak Focus Receipt (${date})`,
          UTI: 'com.adobe.pdf',
        });
      }
    } catch {
      Alert.alert('Receipt Error', 'Could not share focus receipt on this device.');
    }
  };

  return (
    <View
      style={[
        styles.receipt,
        {
          backgroundColor: theme.isDark ? '#0B0B0E' : '#FFFFFF',
          borderColor: theme.borderStrong,
        },
      ]}
    >
      <View style={styles.center}>
        <Text style={[styles.brand, { color: theme.text }]}>PEAK</Text>
        <Text style={[styles.sub, { color: theme.textMuted }]}>FOCUS RECEIPT · {date}</Text>
      </View>

      <View style={[styles.dashed, { borderColor: theme.borderStrong }]} />

      {[
        ['FOCUS TIME', `${todayFocusMin} / ${dailyGoalMin} MIN`],
        ['APPS BLOCKED', String(deflected)],
        ['TEMP UNLOCKS', String(unlocked)],
        ['SCROLL ALTITUDE', `${scrollAltitudeM} M`],
        ['STREAK', `${streakDays} DAYS`],
      ].map(([k, v]) => (
        <View key={k} style={styles.row}>
          <Text style={[styles.key, { color: theme.textSecondary }]}>{k}</Text>
          <Text style={[styles.val, { color: theme.text }]}>{v}</Text>
        </View>
      ))}

      <View style={[styles.dashed, { borderColor: theme.borderStrong }]} />

      <View style={styles.row}>
        <Text style={[styles.key, { color: theme.textMuted }]}>CLEAN PHONE GRADE</Text>
        <Text style={[styles.gradeVal, { color: theme.text }]}>
          {grade} · {score}/100
        </Text>
      </View>

      <View style={styles.qrBlock}>
        <QrMatrix value={receiptCode} size={92} />
        <Text style={[styles.codeText, { color: theme.textMuted }]} numberOfLines={1}>
          {receiptCode}
        </Text>
      </View>

      <Button
        title="Share Receipt"
        compact
        fullWidth
        variant="secondary"
        icon={<Printer size={14} color={theme.text} />}
        onPress={handleShareReceipt}
        style={{ marginTop: 12 }}
      />
    </View>
  );
});

const styles = StyleSheet.create({
  receipt: {
    borderWidth: 1,
    borderRadius: 14,
    padding: 18,
  },
  center: { alignItems: 'center' },
  brand: { fontSize: 20, fontWeight: '900', letterSpacing: 6 },
  sub: { fontSize: 9, fontWeight: '800', letterSpacing: 1.4, marginTop: 3 },
  dashed: { borderTopWidth: 1, borderStyle: 'dashed', marginVertical: 12 },
  row: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 3 },
  key: { fontSize: 10.5, fontWeight: '700', letterSpacing: 0.8 },
  val: { fontSize: 11, fontWeight: '900', fontVariant: ['tabular-nums'] },
  gradeVal: { fontSize: 13, fontWeight: '900', fontVariant: ['tabular-nums'] },
  qrBlock: {
    alignItems: 'center',
    gap: 6,
    marginTop: 12,
  },
  codeText: {
    fontSize: 8.5,
    fontWeight: '700',
    letterSpacing: 0.5,
    fontVariant: ['tabular-nums'],
  },
});
