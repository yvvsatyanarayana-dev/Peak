import React, { useMemo, useState } from 'react';
import {
  Alert,
  Modal,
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
  AlertTriangle,
  Bell,
  BookOpen,
  Briefcase,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Circle,
  Clock,
  FileUp,
  GraduationCap,
  Play,
  Plus,
  RefreshCw,
  Shield,
  Trash2,
  X,
} from 'lucide-react-native';
import { useFocusStats, useNowMinBucket, usePeak } from '@/context/PeakContext';
import { BentoPageHero } from '@/components/ui/BentoPageHero';
import { BentoCell, BentoHousing, Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { QuickCaptureModal } from '@/components/ui/QuickCaptureModal';
import { SwipeableRow } from '@/components/ui/SwipeableRow';
import { WeekTimetableGrid } from '@/components/ui/WeekTimetableGrid';
import { CircadianChronosphere } from '@/components/ui/CircadianChronosphere';
import { CollapsibleSection, SectionHeader } from '@/components/ui/ToggleRow';
import { IndexLabel, SegmentedMeter } from '@/components/ui/HudPrimitives';
import { NightCurfewCard } from '@/components/ui/NightCurfewCard';
import { BentoSwimlaneRibbon } from '@/components/ui/BentoSwimlaneRibbon';
import {
  AutomationSoundPreset,
  PlannerArea,
  PlannerBlockCategory,
  PlannerPriority,
  PlannerTask,
  PlannerTaskStatus,
  TimetableBlock,
} from '@/types/models';
import { Radius, Spacing } from '@/constants/theme';
import { pickTimetableFile } from '@/services/exportService';
import { computeRoutineAdherence } from '@/utils/timetableAnalytics';
import { parseTimetableInput, TimetableParseResult } from '@/utils/timetableParser';
import { addDaysKey, daysUntilDate, doTimeRangesOverlap, format12h, isTimeWithinWindow, parseHHMM, todayKey } from '@/utils/time';

type PlannerTab = 'today' | 'timetable' | 'tasks' | 'research' | 'progress';

const DAYS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
const CATEGORIES: PlannerBlockCategory[] = ['class', 'lab', 'study', 'work', 'personal'];
const STATUS_ORDER: PlannerTaskStatus[] = ['todo', 'doing', 'waiting', 'done'];
const STATUS_LABELS: Record<PlannerTaskStatus, string> = {
  todo: 'TO DO',
  doing: 'DOING',
  waiting: 'WAITING',
  done: 'DONE',
};

function fmt12h(hhmm: string): string {
  return format12h(hhmm);
}

function overlaps(a: TimetableBlock, b: TimetableBlock): boolean {
  if (a.day !== b.day || a.id === b.id) return false;
  const aS = parseHHMM(a.startTime);
  const aE = parseHHMM(a.endTime);
  const bS = parseHHMM(b.startTime);
  const bE = parseHHMM(b.endTime);
  return aS < bE && bS < aE;
}

export default function PlannerScreen() {
  const router = useRouter();
  const nowMinBucket = useNowMinBucket();
  const nowMs = nowMinBucket * 60_000;
  const {
    theme,
    db,
    startFocusSession,
    addTimetableBlock,
    importTimetableBlocks,
    toggleTimetableBlockDone,
    shiftTodayTimetable,
    saveTimetablePreset,
    applyTimetablePreset,
    deleteTimetablePreset,
    updateTimetableBlock,
    deleteTimetableBlock,
    deleteTimeBlock,
    autoScheduleTimeBlocks,
    updateSemesterConfig,
    addPlannerTask,
    updatePlannerTask,
    deletePlannerTask,
    togglePlannerSubtask,
    rescueMissedPlannerTasks,
    addThesisChapter,
    updateThesisChapter,
    deleteThesisChapter,
    addMeetingNote,
    convertMeetingActionToTask,
    deleteMeetingNote,
    addReadingItem,
    updateReadingItem,
    deleteReadingItem,
    addApplicationEntry,
    updateApplicationEntry,
    deleteApplicationEntry,
    addSkillEntry,
    logSkillMinutes,
    deleteSkillEntry,
    hapticTap,
  } = usePeak();
  const stats = useFocusStats();

  const [tab, setTab] = useState<PlannerTab>('today');
  const [captureOpen, setCaptureOpen] = useState(false);
  const today = todayKey();
  const { todayDay, nowMin } = useMemo(() => {
    const dt = new Date(nowMinBucket * 60_000);
    return { todayDay: dt.getDay(), nowMin: dt.getHours() * 60 + dt.getMinutes() };
  }, [nowMinBucket]);

  // Timetable state
  const [selectedDay, setSelectedDay] = useState<number>(todayDay);
  const [ttTitle, setTtTitle] = useState('');
  const [ttStart, setTtStart] = useState('09:00');
  const [ttEnd, setTtEnd] = useState('10:00');
  const [ttCategory, setTtCategory] = useState<PlannerBlockCategory>('class');
  const [ttAutoBlock, setTtAutoBlock] = useState(true);
  const [ttImportOpen, setTtImportOpen] = useState(false);
  const [ttPasteText, setTtPasteText] = useState('');
  const [ttParsed, setTtParsed] = useState<TimetableParseResult | null>(null);
  const [ttApplyMode, setTtApplyMode] = useState<'all' | 'today' | 'count' | 'custom'>('all');
  const [ttDayCount, setTtDayCount] = useState<number>(3);
  const [ttCustomDays, setTtCustomDays] = useState<number[]>([todayDay]);
  const [ttReplaceExisting, setTtReplaceExisting] = useState(false);
  const [ttView, setTtView] = useState<'list' | 'grid'>('list');
  const [ttPrepMin, setTtPrepMin] = useState<number>(0);
  const [ttPresetName, setTtPresetName] = useState('');
  const [ttProfileId, setTtProfileId] = useState<string | null>(null);
  const [ttDnd, setTtDnd] = useState(false);
  const [ttSound, setTtSound] = useState<AutomationSoundPreset | null>(null);
  const [expandedBlockId, setExpandedBlockId] = useState<string | null>(null);
  const [editingGridBlockId, setEditingGridBlockId] = useState<string | null>(null);
  const [gridEditTitle, setGridEditTitle] = useState('');
  const [gridEditStart, setGridEditStart] = useState('');
  const [gridEditEnd, setGridEditEnd] = useState('');
  const [semName, setSemName] = useState(db.semesterConfig.name);
  const [semExams, setSemExams] = useState(db.semesterConfig.examWeeksLabel);
  const [semHolidays, setSemHolidays] = useState(db.semesterConfig.holidaysLabel);

  // Task state
  const [taskView, setTaskView] = useState<'list' | 'board'>('list');
  const [taskFilter, setTaskFilter] = useState<'all' | 'top3' | 'today' | 'late' | 'done'>('all');
  const [taskSearch, setTaskSearch] = useState('');
  const [taskTitle, setTaskTitle] = useState('');
  const [taskDue, setTaskDue] = useState(today);
  const [taskPriority, setTaskPriority] = useState<PlannerPriority>('medium');
  const [taskArea, setTaskArea] = useState<PlannerArea>('classes');
  const [taskRecurring, setTaskRecurring] = useState<'none' | 'daily' | 'weekly'>('none');
  const [taskTopThree, setTaskTopThree] = useState(false);
  const [subtaskDraft, setSubtaskDraft] = useState<Record<string, string>>({});

  // Research / Career state
  const [chapTitle, setChapTitle] = useState('');
  const [chapDate] = useState(addDaysKey(today, 30));
  const [meetTitle, setMeetTitle] = useState('');
  const [meetSummary, setMeetSummary] = useState('');
  const [meetAction, setMeetAction] = useState('');
  const [readTitle, setReadTitle] = useState('');
  const [readAuthor, setReadAuthor] = useState('');
  const [readKind, setReadKind] = useState<'paper' | 'book'>('paper');
  const [appOrg, setAppOrg] = useState('');
  const [appRole, setAppRole] = useState('');
  const [appKind, setAppKind] = useState<'job' | 'internship' | 'higher_studies'>('internship');
  const [skillName, setSkillName] = useState('');

  // Computed: Today's Now & Next + Clashes + Free Slots
  const todayBlocks = useMemo(
    () =>
      db.timetableBlocks
        .filter((b) => b.day === todayDay)
        .sort((a, b) => parseHHMM(a.startTime) - parseHHMM(b.startTime)),
    [db.timetableBlocks, todayDay]
  );

  const dayBlocks = useMemo(
    () =>
      db.timetableBlocks
        .filter((b) => b.day === selectedDay)
        .sort((a, b) => parseHHMM(a.startTime) - parseHHMM(b.startTime)),
    [db.timetableBlocks, selectedDay]
  );

  const timetableStats = useMemo(() => {
    let totalMin = 0;
    let autoBlockedCount = 0;
    for (const b of db.timetableBlocks) {
      totalMin += Math.max(0, parseHHMM(b.endTime) - parseHHMM(b.startTime));
      if (b.autoBlock) autoBlockedCount += 1;
    }
    return {
      weeklyHoursLabel: (totalMin / 60).toFixed(1),
      autoBlockedCount,
    };
  }, [db.timetableBlocks]);

  const collidingPlanner = useMemo(() => {
    const todayPlanner = db.timeBlocks.filter((b) => b.date === today && !b.done);
    if (todayBlocks.length === 0 || todayPlanner.length === 0) return [];
    return todayPlanner.filter((pb) =>
      todayBlocks.some((tb) => doTimeRangesOverlap(pb.startTime, pb.endTime, tb.startTime, tb.endTime))
    );
  }, [db.timeBlocks, todayBlocks, today]);

  const adherence = useMemo(
    () => computeRoutineAdherence(db.timetableBlocks, new Date(nowMinBucket * 60_000)),
    [db.timetableBlocks, nowMinBucket]
  );

  const profileNameMap = useMemo(
    () => new Map(db.profiles.map((p) => [p.id, p.name])),
    [db.profiles]
  );

  const clashes = useMemo(() => {
    const found: [TimetableBlock, TimetableBlock][] = [];
    const parsed = dayBlocks.map((b) => ({
      s: parseHHMM(b.startTime),
      e: parseHHMM(b.endTime),
    }));
    for (let i = 0; i < dayBlocks.length; i += 1) {
      const a = parsed[i];
      for (let j = i + 1; j < dayBlocks.length; j += 1) {
        const b = parsed[j];
        if (a.e <= b.s) break;
        if (overlaps(dayBlocks[i], dayBlocks[j])) {
          found.push([dayBlocks[i], dayBlocks[j]]);
        }
      }
    }
    return found;
  }, [dayBlocks]);

  const freeSlots = useMemo(() => {
    const slots: { start: string; end: string; minutes: number }[] = [];
    let cursor = 8 * 60; // 8:00 AM
    const endOfDay = 22 * 60; // 10:00 PM
    for (const b of dayBlocks) {
      const s = parseHHMM(b.startTime);
      const e = parseHHMM(b.endTime);
      if (s - cursor >= 30) {
        slots.push({
          start: `${String(Math.floor(cursor / 60)).padStart(2, '0')}:${String(cursor % 60).padStart(2, '0')}`,
          end: `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`,
          minutes: s - cursor,
        });
      }
      cursor = Math.max(cursor, e);
    }
    if (endOfDay - cursor >= 30) {
      slots.push({
        start: `${String(Math.floor(cursor / 60)).padStart(2, '0')}:${String(cursor % 60).padStart(2, '0')}`,
        end: '22:00',
        minutes: endOfDay - cursor,
      });
    }
    return slots.slice(0, 4);
  }, [dayBlocks]);

  const currentBlock = useMemo(
    () => todayBlocks.find((b) => isTimeWithinWindow(b.startTime, b.endTime, new Date(nowMinBucket * 60_000))) ?? null,
    [todayBlocks, nowMinBucket]
  );
  const nextBlock = useMemo(
    () => todayBlocks.find((b) => parseHHMM(b.startTime) > nowMin) ?? null,
    [todayBlocks, nowMin]
  );

  const topThreeTasks = useMemo(
    () => db.plannerTasks.filter((t) => t.isTopThree && t.status !== 'done').slice(0, 3),
    [db.plannerTasks]
  );

  const missedTasks = useMemo(
    () => db.plannerTasks.filter((t) => t.status !== 'done' && t.dueDate < today),
    [db.plannerTasks, today]
  );

  const upcomingDeadlines = useMemo(
    () =>
      [...db.plannerTasks]
        .filter((t) => t.status !== 'done')
        .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
        .slice(0, 6),
    [db.plannerTasks]
  );

  const tasksByStatus = useMemo(() => {
    const grouped: Record<PlannerTaskStatus, PlannerTask[]> = {
      todo: [],
      doing: [],
      waiting: [],
      done: [],
    };
    for (const t of db.plannerTasks) grouped[t.status].push(t);
    return grouped;
  }, [db.plannerTasks]);

  const filteredTasks = useMemo(() => {
    const q = taskSearch.trim().toLowerCase();
    return db.plannerTasks.filter((t) => {
      if (q && !t.title.toLowerCase().includes(q) && !t.area.toLowerCase().includes(q)) return false;
      if (taskFilter === 'top3') return t.isTopThree;
      if (taskFilter === 'today') return t.dueDate === today && t.status !== 'done';
      if (taskFilter === 'late') return t.dueDate < today && t.status !== 'done';
      if (taskFilter === 'done') return t.status === 'done';
      return true;
    });
  }, [db.plannerTasks, taskSearch, taskFilter, today]);

  // Progress calculations
  const progressStats = useMemo(() => {
    const plannedTodayMin = todayBlocks.reduce(
      (acc, b) => acc + Math.max(0, parseHHMM(b.endTime) - parseHHMM(b.startTime)),
      0
    );
    const doneTasks = db.plannerTasks.filter((t) => t.status === 'done').length;
    const pendingTasks = db.plannerTasks.filter((t) => t.status !== 'done').length;
    const byArea: Record<PlannerArea, number> = { classes: 0, research: 0, career: 0, personal: 0 };
    for (const b of db.timetableBlocks) {
      const mins = Math.max(0, parseHHMM(b.endTime) - parseHHMM(b.startTime));
      if (b.category === 'class' || b.category === 'lab' || b.category === 'study') byArea.classes += mins;
      else if (b.category === 'work') byArea.career += mins;
      else byArea.personal += mins;
    }
    for (const s of db.skills) byArea.career += s.minutesLogged;
    for (const t of db.plannerTasks) byArea[t.area] += Math.round(t.focusSecondsSpent / 60);
    return { plannedTodayMin, doneTasks, pendingTasks, byArea };
  }, [todayBlocks, db.plannerTasks, db.timetableBlocks, db.skills]);

  const handleOneTapStart = (label: string, minutes = 25) => {
    hapticTap('success');
    startFocusSession({ label, mode: 'custom', focusMin: minutes, source: 'planner' });
    router.push('/(tabs)/focus');
  };

  const isLiveProtectedBlock = (b: TimetableBlock) => {
    const lockdown =
      db.settings.lockdownActive && !!db.settings.lockdownUntil && db.settings.lockdownUntil > nowMs;
    if (lockdown && b.autoBlock) return true;
    const isNow =
      b.day === todayDay && isTimeWithinWindow(b.startTime, b.endTime, new Date(nowMinBucket * 60_000));
    return isNow && b.autoBlock;
  };

  const guardTimetableBlockDelete = (b: TimetableBlock) => {
    if (isLiveProtectedBlock(b)) {
      Alert.alert(
        'Live Block Protected',
        `"${b.title}" has active Shield protection right now and cannot be deleted until it ends.`
      );
      return;
    }
    deleteTimetableBlock(b.id);
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.bg }]} edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        showsVerticalScrollIndicator={false}
        removeClippedSubviews={Platform.OS === 'android'}
      >
        <View style={styles.header}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <View style={[styles.headerIcon, { backgroundColor: theme.surface, borderColor: theme.border }]}>
              <GraduationCap size={18} color={theme.text} />
            </View>
            <View>
              <IndexLabel index="PLAN" label="GRADUATE PLANNER" />
              <Text style={[styles.title, { color: theme.text, marginTop: 2 }]}>STUDY HUB</Text>
            </View>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Pressable
              onPress={() => {
                hapticTap('light');
                setCaptureOpen(true);
              }}
              style={{
                paddingHorizontal: 10,
                height: 38,
                borderRadius: 12,
                backgroundColor: theme.primary,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Text style={{ fontSize: 10, fontWeight: '900', color: theme.primaryText, letterSpacing: 0.6 }}>
                + CAPTURE
              </Text>
            </Pressable>
            <Pressable
              onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)'))}
              style={[styles.closeBtn, { backgroundColor: theme.surface, borderColor: theme.border }]}
            >
              <X size={18} color={theme.text} />
            </Pressable>
          </View>
        </View>

        <BentoPageHero
          index="NOW"
          eyebrow={currentBlock ? 'IN SESSION' : 'WHAT SHOULD I DO NOW'}
          pillText={currentBlock?.autoBlock ? 'AUTO-BLOCK' : 'OFFLINE'}
          headline={currentBlock ? currentBlock.title : topThreeTasks[0]?.title ?? 'CLEAR'}
          subtitle={
            currentBlock
              ? `${fmt12h(currentBlock.startTime)} – ${fmt12h(currentBlock.endTime)}`
              : nextBlock
                ? `Next: ${nextBlock.title} at ${fmt12h(nextBlock.startTime)}`
                : 'Add classes or pick a Top 3 task below'
          }
          inverted={!!currentBlock}
          stats={[
            { label: 'CLASSES', value: String(todayBlocks.length) },
            { label: 'TOP 3', value: String(topThreeTasks.length) },
            { label: 'MISSED', value: String(missedTasks.length) },
            { label: 'DONE', value: String(progressStats.doneTasks) },
          ]}
        />

        {/* Tabs */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabsRow}>
          {(
            [
              { id: 'today', label: 'TODAY' },
              { id: 'timetable', label: 'TIMETABLE' },
              { id: 'tasks', label: 'TASKS' },
              { id: 'research', label: 'RESEARCH' },
              { id: 'progress', label: 'PROGRESS' },
            ] as { id: PlannerTab; label: string }[]
          ).map((t) => {
            const active = tab === t.id;
            return (
              <Pressable
                key={t.id}
                onPress={() => {
                  hapticTap('light');
                  setTab(t.id);
                }}
                style={[
                  styles.tabChip,
                  {
                    backgroundColor: active ? theme.primary : theme.surface,
                    borderColor: active ? theme.primary : theme.border,
                  },
                ]}
              >
                <Text style={[styles.tabLabel, { color: active ? theme.primaryText : theme.textSecondary }]}>
                  {t.label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {/* ========== TODAY ========== */}
        {tab === 'today' && (
          <View style={{ gap: 10 }}>
            <SectionHeader title="Now & Next" />
            <View style={styles.pairRow}>
              <Card style={{ flex: 1 }} inverted={!!currentBlock}>
                <IndexLabel index="01" label="NOW" inverted={!!currentBlock} />
                <Text style={[styles.bentoVal, { color: currentBlock ? theme.primaryText : theme.text }]}>
                  {currentBlock ? currentBlock.title : 'Free Time'}
                </Text>
                <Text style={[styles.metaTxt, { color: currentBlock ? theme.primaryText : theme.textMuted }]}>
                  {currentBlock
                    ? `${fmt12h(currentBlock.startTime)} – ${fmt12h(currentBlock.endTime)} · ${Math.max(
                        1,
                        parseHHMM(currentBlock.endTime) - nowMin
                      )}m left`
                    : 'No active block'}
                </Text>
                {currentBlock && (
                  <SegmentedMeter
                    segments={12}
                    height={4}
                    inverted
                    value={Math.max(
                      0,
                      Math.min(
                        1,
                        (nowMin - parseHHMM(currentBlock.startTime)) /
                          Math.max(1, parseHHMM(currentBlock.endTime) - parseHHMM(currentBlock.startTime))
                      )
                    )}
                    style={{ marginTop: 8 }}
                  />
                )}
              </Card>
              <Card style={{ flex: 1 }}>
                <IndexLabel index="02" label="NEXT" />
                <Text style={[styles.bentoVal, { color: theme.text }]}>
                  {nextBlock ? nextBlock.title : 'All Done'}
                </Text>
                <Text style={[styles.metaTxt, { color: theme.textMuted }]}>
                  {nextBlock ? fmt12h(nextBlock.startTime) : 'No more classes today'}
                </Text>
              </Card>
            </View>

            <SectionHeader title="Top Three Today" />
            {topThreeTasks.length === 0 ? (
              <Card>
                <Text style={[styles.metaTxt, { color: theme.textSecondary }]}>
                  Star up to 3 tasks in the Tasks tab to keep your day razor-focused.
                </Text>
              </Card>
            ) : (
              topThreeTasks.map((t) => (
                <Card key={t.id} style={styles.rowBetween}>
                  <Pressable
                    onPress={() => updatePlannerTask(t.id, { status: 'done' })}
                    style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}
                  >
                    <Circle size={18} color={theme.textSecondary} />
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.itemTitle, { color: theme.text }]}>{t.title}</Text>
                      <Text style={[styles.metaTxt, { color: theme.textMuted }]}>
                        Due {t.dueDate} · {t.priority.toUpperCase()}
                      </Text>
                    </View>
                  </Pressable>
                  <Button
                    title="Start"
                    compact
                    icon={<Play size={12} color={theme.primaryText} />}
                    onPress={() => handleOneTapStart(t.title, t.estimatedMin || 25)}
                  />
                </Card>
              ))
            )}

            {missedTasks.length > 0 && (
              <Card style={{ borderColor: theme.danger }}>
                <View style={styles.rowBetween}>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.itemTitle, { color: theme.text }]}>
                      {missedTasks.length} Missed Task{missedTasks.length > 1 ? 's' : ''}
                    </Text>
                    <Text style={[styles.metaTxt, { color: theme.textMuted }]}>
                      Move unfinished tasks to tomorrow in one tap.
                    </Text>
                  </View>
                  <Button
                    title="Rescue"
                    compact
                    icon={<RefreshCw size={12} color={theme.primaryText} />}
                    onPress={() => {
                      const count = rescueMissedPlannerTasks();
                      Alert.alert('Rescued', `${count} missed task(s) moved to tomorrow.`);
                    }}
                  />
                </View>
              </Card>
            )}
          </View>
        )}

        {/* ========== TIMETABLE ========== */}
        {tab === 'timetable' && (
          <View style={{ gap: 10 }}>
            <Card flush>
              <View style={{ flexDirection: 'row', alignItems: 'stretch' }}>
                <View style={{ flex: 1, alignItems: 'center', paddingVertical: 11 }}>
                  <Text style={{ fontSize: 8, fontWeight: '800', letterSpacing: 1.1, color: theme.textMuted }}>
                    WEEKLY HRS
                  </Text>
                  <Text style={{ fontSize: 15, fontWeight: '900', color: theme.text, marginTop: 2, fontVariant: ['tabular-nums'] }}>
                    {timetableStats.weeklyHoursLabel}h
                  </Text>
                </View>
                <View style={{ width: 1, backgroundColor: theme.border }} />
                <View style={{ flex: 1, alignItems: 'center', paddingVertical: 11 }}>
                  <Text style={{ fontSize: 8, fontWeight: '800', letterSpacing: 1.1, color: theme.textMuted }}>
                    AUTO-BLOCKED
                  </Text>
                  <Text style={{ fontSize: 15, fontWeight: '900', color: theme.text, marginTop: 2, fontVariant: ['tabular-nums'] }}>
                    {timetableStats.autoBlockedCount}
                  </Text>
                </View>
                <View style={{ width: 1, backgroundColor: theme.border }} />
                <View style={{ flex: 1, alignItems: 'center', paddingVertical: 11 }}>
                  <Text style={{ fontSize: 8, fontWeight: '800', letterSpacing: 1.1, color: theme.textMuted }}>
                    TODAY
                  </Text>
                  <Text style={{ fontSize: 15, fontWeight: '900', color: theme.text, marginTop: 2, fontVariant: ['tabular-nums'] }}>
                    {todayBlocks.length}
                  </Text>
                </View>
              </View>
            </Card>

            {/* Feature #3: Weekly Routine Adherence Score & Streak */}
            {db.timetableBlocks.length > 0 && (
              <Card>
                <View style={styles.rowBetween}>
                  <IndexLabel index="SCORE" label="WEEKLY ROUTINE SCORE" />
                  <Text style={{ fontSize: 13, fontWeight: '900', color: theme.text, fontVariant: ['tabular-nums'] }}>
                    {adherence.weeklyRatePct}% · {adherence.streakDays}D STREAK
                  </Text>
                </View>
                <View style={{ flexDirection: 'row', gap: 6, marginTop: 10, alignItems: 'flex-end' }}>
                  {adherence.dailyBars.map((bar) => (
                    <View key={bar.dateKey} style={{ flex: 1, alignItems: 'center', gap: 4 }}>
                      <View
                        style={{
                          width: '100%',
                          height: 28,
                          borderRadius: 6,
                          backgroundColor: theme.surfaceAlt,
                          justifyContent: 'flex-end',
                          overflow: 'hidden',
                        }}
                      >
                        <View
                          style={{
                            width: '100%',
                            height: `${Math.max(bar.pct > 0 ? 12 : 0, bar.pct)}%`,
                            backgroundColor: bar.pct >= 75 ? theme.emerald : theme.primary,
                          }}
                        />
                      </View>
                      <Text style={{ fontSize: 9, fontWeight: '800', color: theme.textMuted }}>
                        {bar.dayLabel}
                      </Text>
                    </View>
                  ))}
                </View>
                {adherence.mostSkippedTitle && (
                  <Text style={{ fontSize: 11, color: theme.textMuted, marginTop: 8 }}>
                    Most skipped: <Text style={{ color: theme.textSecondary, fontWeight: '700' }}>{adherence.mostSkippedTitle}</Text> ({adherence.mostSkippedCount}×)
                  </Text>
                )}
              </Card>
            )}

            {collidingPlanner.length > 0 && (() => {
              const dueTasksToday = db.plannerTasks.filter((t) => t.status !== 'done' && t.dueDate === today).length + db.tasks.filter((t) => !t.done).length;
              return (
                <Card style={{ borderColor: theme.danger }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                    <View style={{ flex: 1 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                        <AlertTriangle size={14} color={theme.danger} />
                        <Text style={{ color: theme.danger, fontWeight: '800', fontSize: 11.5 }}>
                          CONFLICT DETECTED ({collidingPlanner.length} PLANNER vs TIMETABLE)
                        </Text>
                      </View>
                      <Text style={{ color: theme.textSecondary, fontSize: 11, marginTop: 3 }}>
                        &ldquo;{collidingPlanner[0].title}&rdquo; overlaps your Timetable{dueTasksToday > 0 ? ` (${dueTasksToday} open tasks today)` : ''}.
                      </Text>
                    </View>
                    <Button
                      title="Resolve"
                      compact
                      variant="secondary"
                      onPress={() => {
                        collidingPlanner.forEach((c) => deleteTimeBlock(c.id));
                        const moved = autoScheduleTimeBlocks();
                        hapticTap('success');
                        Alert.alert(
                          'Conflicts Resolved',
                          moved > 0
                            ? `Moved ${moved} task block(s) into free non-overlapping slots around your Timetable.`
                            : 'Removed overlapping planner blocks so your Timetable stays clean.'
                        );
                      }}
                    />
                  </View>
                </Card>
              );
            })()}

            {/* 24-Hour Bento Day Swimlane */}
            <BentoSwimlaneRibbon />

            {/* Student Night Curfew Schedule */}
            <NightCurfewCard showToggle index="SLEEP" />

            {/* Feature #7: 1-Tap Routine Presets (Normal vs Exam Week) */}
            <Card>
              <View style={styles.rowBetween}>
                <IndexLabel index="PRESETS" label="ROUTINE TEMPLATES" />
                <Text style={{ fontSize: 10, fontWeight: '800', color: theme.textMuted }}>
                  {(db.timetablePresets ?? []).length} SAVED
                </Text>
              </View>
              <View style={[styles.inlineRow, { marginTop: 8 }]}>
                <TextInput
                  value={ttPresetName}
                  onChangeText={setTtPresetName}
                  placeholder="Preset name (e.g. Normal Week / Exam Week)"
                  placeholderTextColor={theme.textMuted}
                  style={[styles.input, { flex: 1, backgroundColor: theme.surfaceAlt, color: theme.text, borderColor: theme.border }]}
                />
                <Button
                  title="Save"
                  compact
                  onPress={() => {
                    if (db.timetableBlocks.length === 0) {
                      Alert.alert('Empty Timetable', 'Add or import blocks before saving a preset.');
                      return;
                    }
                    const name = ttPresetName.trim() || 'Normal Week';
                    saveTimetablePreset(name);
                    setTtPresetName('');
                    Alert.alert('Preset Saved', `Saved ${db.timetableBlocks.length} blocks as "${name}".`);
                  }}
                />
              </View>
              {(db.timetablePresets ?? []).length > 0 && (
                <View style={[styles.chipWrap, { marginTop: 8 }]}>
                  {(db.timetablePresets ?? []).map((p) => (
                    <View key={p.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                      <Pressable
                        onPress={() => {
                          const count = applyTimetablePreset(p.id);
                          Alert.alert('Preset Loaded', `Switched to "${p.name}" (${count} blocks).`);
                        }}
                        style={[styles.miniChip, { backgroundColor: theme.surfaceAlt, borderColor: theme.border }]}
                      >
                        <Text style={{ fontSize: 10, fontWeight: '800', color: theme.text }}>
                          {p.name} ({p.blocks.length})
                        </Text>
                      </Pressable>
                      <Pressable onPress={() => deleteTimetablePreset(p.id)} hitSlop={6}>
                        <X size={12} color={theme.textMuted} />
                      </Pressable>
                    </View>
                  ))}
                </View>
              )}
            </Card>

            {/* Feature #1 Toggle: Day List vs 7-Day Timeline Grid */}
            <View style={styles.rowBetween}>
              <View style={{ flexDirection: 'row', gap: 6 }}>
                {(['list', 'grid'] as const).map((mode) => {
                  const active = ttView === mode;
                  return (
                    <Pressable
                      key={mode}
                      onPress={() => setTtView(mode)}
                      style={[
                        styles.miniChip,
                        {
                          backgroundColor: active ? theme.primary : theme.surface,
                          borderColor: active ? theme.primary : theme.border,
                        },
                      ]}
                    >
                      <Text style={{ fontSize: 10, fontWeight: '800', color: active ? theme.primaryText : theme.textSecondary }}>
                        {mode === 'list' ? 'DAY LIST' : '7D GRID'}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              {/* Feature #4: Shift Remaining Day */}
              {selectedDay === todayDay && dayBlocks.length > 0 && (
                <View style={{ flexDirection: 'row', gap: 4 }}>
                  {[15, 30, 45].map((m) => (
                    <Pressable
                      key={m}
                      onPress={() => {
                        const count = shiftTodayTimetable(m);
                        if (count === 0) {
                          Alert.alert('Nothing to Shift', 'No upcoming uncompleted blocks left today.');
                        } else {
                          Alert.alert('Schedule Shifted', `Moved ${count} remaining block${count === 1 ? '' : 's'} forward by +${m}m.`);
                        }
                      }}
                      style={[styles.miniChip, { backgroundColor: theme.surfaceAlt, borderColor: theme.border }]}
                    >
                      <Text style={{ fontSize: 9.5, fontWeight: '800', color: theme.textSecondary }}>
                        +{m}M
                      </Text>
                    </Pressable>
                  ))}
                </View>
              )}
            </View>

            <CircadianChronosphere
              blocks={db.timetableBlocks}
              selectedDay={selectedDay}
              nowMin={nowMin}
              onSelectBlock={(b) => {
                hapticTap('light');
                setEditingGridBlockId(b.id);
                setGridEditTitle(b.title);
                setGridEditStart(b.startTime);
                setGridEditEnd(b.endTime);
              }}
              onOptimizeBlock={(blk, targetStartHour) => {
                if (isLiveProtectedBlock(blk)) {
                  Alert.alert('Live Block Protected', 'Wait until the active block finishes before moving it.');
                  return;
                }
                const sM = parseHHMM(blk.startTime);
                const eM = parseHHMM(blk.endTime);
                const dur = Math.max(15, eM > sM ? eM - sM : 60);
                const newStartM = targetStartHour * 60;
                const newEndM = Math.min(23 * 60 + 55, newStartM + dur);
                const fmt = (m: number) =>
                  `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
                updateTimetableBlock(blk.id, {
                  startTime: fmt(newStartM),
                  endTime: fmt(newEndM),
                });
                Alert.alert(
                  'Prime-Time Optimized',
                  `Moved "${blk.title}" to ${fmt(newStartM)}–${fmt(newEndM)} during your peak flow window.`
                );
              }}
            />

            {ttView === 'grid' && (
              <Card>
                <IndexLabel index="WEEK" label="7-DAY TIMELINE · LIVE NOW LINE" />
                <View style={{ marginTop: 10 }}>
                  <WeekTimetableGrid
                    blocks={db.timetableBlocks}
                    selectedDay={selectedDay}
                    todayDay={todayDay}
                    nowMin={nowMin}
                    onSelectDay={(d) => {
                      setSelectedDay(d);
                      setTtView('list');
                    }}
                    onSelectBlock={(b) => {
                      hapticTap('light');
                      setEditingGridBlockId(b.id);
                      setGridEditTitle(b.title);
                      setGridEditStart(b.startTime);
                      setGridEditEnd(b.endTime);
                    }}
                  />
                </View>
              </Card>
            )}

            {/* Import Timetable (.md / .pdf / .ics or Paste) */}
            <Card>
              <View style={styles.rowBetween}>
                <View style={{ flex: 1 }}>
                  <IndexLabel index="IMPORT" label="MD · PDF · ICS TIMETABLE" />
                </View>
                <Pressable
                  onPress={() => setTtImportOpen((v) => !v)}
                  style={[styles.miniChip, { backgroundColor: theme.surfaceAlt, borderColor: theme.border }]}
                >
                  <Text style={{ fontSize: 10, fontWeight: '800', color: theme.text }}>
                    {ttImportOpen ? 'HIDE' : 'OPEN'}
                  </Text>
                </Pressable>
              </View>

              <View style={[styles.inlineRow, { marginTop: 10 }]}>
                <Button
                  title="Import File (.md / .pdf / .ics)"
                  variant="secondary"
                  compact
                  icon={<FileUp size={13} color={theme.text} />}
                  style={{ flex: 1 }}
                  onPress={async () => {
                    try {
                      const picked = await pickTimetableFile();
                      if (!picked) return;
                      const res = parseTimetableInput(picked.name, picked.content);
                      setTtParsed(res);
                      setTtImportOpen(true);
                      if (res.blocks.length === 0 && res.warnings.length > 0) {
                        Alert.alert('Could Not Read Rows', res.warnings[0]);
                      } else {
                        hapticTap('success');
                      }
                    } catch (err) {
                      Alert.alert(
                        'Import Error',
                        err instanceof Error ? err.message : 'Unable to read timetable file.'
                      );
                    }
                  }}
                />
              </View>

              {ttImportOpen && (
                <View style={{ marginTop: 10 }}>
                  <TextInput
                    value={ttPasteText}
                    onChangeText={(txt) => {
                      setTtPasteText(txt);
                      if (txt.trim().length > 8) {
                        setTtParsed(parseTimetableInput('pasted.md', txt));
                      } else {
                        setTtParsed(null);
                      }
                    }}
                    placeholder="Or paste your Markdown table / schedule text here..."
                    placeholderTextColor={theme.textMuted}
                    multiline
                    textAlignVertical="top"
                    style={[
                      styles.input,
                      {
                        height: 100,
                        paddingTop: 10,
                        backgroundColor: theme.surfaceAlt,
                        color: theme.text,
                        borderColor: theme.border,
                      },
                    ]}
                  />

                  {ttParsed && (
                    <View style={{ marginTop: 10 }}>
                      {ttParsed.warnings.length > 0 && (
                        <Text style={{ fontSize: 11, color: theme.danger, fontWeight: '700', marginBottom: 6 }}>
                          {ttParsed.warnings[0]}
                        </Text>
                      )}
                      {ttParsed.blocks.length > 0 && (
                        <>
                          <Text style={{ fontSize: 11.5, fontWeight: '800', color: theme.emerald }}>
                            Parsed {ttParsed.blocks.length} blocks ({ttParsed.blocks.filter((b) => b.autoBlock).length} Auto-Block · {ttParsed.blocks.filter((b) => b.autoPomodoro).length} Auto-Pomodoro)
                          </Text>
                          <View style={[styles.chipWrap, { marginTop: 8 }]}>
                            {(
                              [
                                { id: 'all', label: 'ALL 7 DAYS' },
                                { id: 'today', label: `ONLY ${DAYS[selectedDay]}` },
                                { id: 'count', label: `${ttDayCount} DAYS` },
                                { id: 'custom', label: 'PICK DAYS' },
                              ] as const
                            ).map((opt) => {
                              const active = ttApplyMode === opt.id;
                              return (
                                <Pressable
                                  key={opt.id}
                                  onPress={() => {
                                    hapticTap('light');
                                    setTtApplyMode(opt.id);
                                  }}
                                  style={[
                                    styles.miniChip,
                                    {
                                      backgroundColor: active ? theme.primary : theme.surfaceAlt,
                                      borderColor: active ? theme.primary : theme.border,
                                    },
                                  ]}
                                >
                                  <Text style={{ fontSize: 10, fontWeight: '800', color: active ? theme.primaryText : theme.textSecondary }}>
                                    {opt.label}
                                  </Text>
                                </Pressable>
                              );
                            })}
                            <Pressable
                              onPress={() => {
                                hapticTap('light');
                                setTtReplaceExisting((v) => !v);
                              }}
                              style={[
                                styles.miniChip,
                                {
                                  backgroundColor: ttReplaceExisting ? theme.dangerSoft : theme.surfaceAlt,
                                  borderColor: ttReplaceExisting ? theme.danger : theme.border,
                                },
                              ]}
                            >
                              <Text style={{ fontSize: 10, fontWeight: '800', color: ttReplaceExisting ? theme.danger : theme.textSecondary }}>
                                {ttReplaceExisting ? 'REPLACE OLD' : 'APPEND'}
                              </Text>
                            </Pressable>
                          </View>

                          {ttApplyMode === 'count' && (
                            <View style={{ marginTop: 8, gap: 6 }}>
                              <View style={[styles.chipWrap, { alignItems: 'center' }]}>
                                {[2, 3, 4, 5, 6].map((n) => {
                                  const active = ttDayCount === n;
                                  return (
                                    <Pressable
                                      key={n}
                                      onPress={() => {
                                        hapticTap('light');
                                        setTtDayCount(n);
                                      }}
                                      style={[
                                        styles.miniChip,
                                        {
                                          backgroundColor: active ? theme.primary : theme.surfaceAlt,
                                          borderColor: active ? theme.primary : theme.border,
                                        },
                                      ]}
                                    >
                                      <Text style={{ fontSize: 10, fontWeight: '800', color: active ? theme.primaryText : theme.textSecondary }}>
                                        {n}D
                                      </Text>
                                    </Pressable>
                                  );
                                })}
                                <Pressable
                                  onPress={() => {
                                    hapticTap('light');
                                    setTtDayCount((c) => Math.max(1, c - 1));
                                  }}
                                  style={[styles.miniChip, { backgroundColor: theme.surfaceAlt, borderColor: theme.border }]}
                                >
                                  <Text style={{ fontSize: 11, fontWeight: '900', color: theme.text }}>-</Text>
                                </Pressable>
                                <Pressable
                                  onPress={() => {
                                    hapticTap('light');
                                    setTtDayCount((c) => Math.min(7, c + 1));
                                  }}
                                  style={[styles.miniChip, { backgroundColor: theme.surfaceAlt, borderColor: theme.border }]}
                                >
                                  <Text style={{ fontSize: 11, fontWeight: '900', color: theme.text }}>+</Text>
                                </Pressable>
                              </View>
                              <Text style={{ fontSize: 10.5, fontWeight: '700', color: theme.textMuted }}>
                                Active days ({ttDayCount}): {Array.from({ length: ttDayCount }, (_, i) => DAYS[(selectedDay + i) % 7]).join(' · ')}
                              </Text>
                            </View>
                          )}

                          {ttApplyMode === 'custom' && (
                            <View style={[styles.chipWrap, { marginTop: 8 }]}>
                              {DAYS.map((d, idx) => {
                                const selected = ttCustomDays.includes(idx);
                                return (
                                  <Pressable
                                    key={d}
                                    onPress={() => {
                                      hapticTap('light');
                                      setTtCustomDays((prev) =>
                                        prev.includes(idx)
                                          ? prev.length > 1
                                            ? prev.filter((x) => x !== idx)
                                            : prev
                                          : [...prev, idx].sort((a, b) => a - b)
                                      );
                                    }}
                                    style={[
                                      styles.miniChip,
                                      {
                                        backgroundColor: selected ? theme.primary : theme.surfaceAlt,
                                        borderColor: selected ? theme.primary : theme.border,
                                      },
                                    ]}
                                  >
                                    <Text style={{ fontSize: 10, fontWeight: '800', color: selected ? theme.primaryText : theme.textSecondary }}>
                                      {d}
                                    </Text>
                                  </Pressable>
                                );
                              })}
                            </View>
                          )}

                          <Button
                            title={`Apply ${ttParsed.blocks.length} Blocks Now`}
                            compact
                            fullWidth
                            style={{ marginTop: 10 }}
                            onPress={() => {
                              const targetDays =
                                ttApplyMode === 'all'
                                  ? [0, 1, 2, 3, 4, 5, 6]
                                  : ttApplyMode === 'today'
                                    ? [selectedDay]
                                    : ttApplyMode === 'count'
                                      ? Array.from({ length: Math.max(1, Math.min(7, ttDayCount)) }, (_, i) => (selectedDay + i) % 7)
                                      : ttCustomDays.length > 0
                                        ? ttCustomDays
                                        : [selectedDay];
                              const expanded = ttParsed.blocks.flatMap((pb) => {
                                const daysForBlock =
                                  ttApplyMode === 'all' && pb.days && pb.days.length > 0
                                    ? pb.days
                                    : targetDays;
                                return daysForBlock.map((d) => ({
                                  title: pb.title,
                                  day: d,
                                  startTime: pb.startTime,
                                  endTime: pb.endTime,
                                  category: pb.category,
                                  location: pb.location,
                                  autoBlock: pb.autoBlock,
                                  autoPomodoro: pb.autoPomodoro,
                                  notifyStart: pb.notifyStart,
                                }));
                              });
                              const added = importTimetableBlocks(expanded, {
                                replaceExisting: ttReplaceExisting,
                              });
                              setTtParsed(null);
                              setTtPasteText('');
                              setTtImportOpen(false);
                              Alert.alert(
                                'Timetable Imported',
                                `Applied ${added} blocks across ${targetDays.length} day${targetDays.length === 1 ? '' : 's'} (${targetDays.map((d) => DAYS[d]).join(', ')}) with live notifications, app blocking & Pomodoro triggers.`
                              );
                            }}
                          />
                        </>
                      )}
                    </View>
                  )}
                </View>
              )}
            </Card>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
              {DAYS.map((d, idx) => {
                const active = selectedDay === idx;
                return (
                  <Pressable
                    key={d}
                    onPress={() => setSelectedDay(idx)}
                    style={[
                      styles.dayChip,
                      {
                        backgroundColor: active ? theme.primary : theme.surface,
                        borderColor: active ? theme.primary : theme.border,
                      },
                    ]}
                  >
                    <Text style={{ fontSize: 11, fontWeight: '800', color: active ? theme.primaryText : theme.textSecondary }}>
                      {d}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            {clashes.length > 0 && (
              <Card style={{ borderColor: theme.danger }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <AlertTriangle size={16} color={theme.danger} />
                  <Text style={{ color: theme.danger, fontWeight: '800', fontSize: 12 }}>
                    Clash Warning: {clashes[0][0].title} overlaps {clashes[0][1].title}
                  </Text>
                </View>
              </Card>
            )}

            <Card>
              <IndexLabel index="ADD" label={`NEW ${DAYS[selectedDay]} BLOCK`} />
              <TextInput
                value={ttTitle}
                onChangeText={setTtTitle}
                placeholder="Class, lab, or study block title"
                placeholderTextColor={theme.textMuted}
                style={[styles.input, { backgroundColor: theme.surfaceAlt, color: theme.text, borderColor: theme.border, marginTop: 8 }]}
              />
              <View style={styles.inlineRow}>
                <TextInput
                  value={ttStart}
                  onChangeText={setTtStart}
                  placeholder="09:00"
                  placeholderTextColor={theme.textMuted}
                  style={[styles.input, { flex: 1, backgroundColor: theme.surfaceAlt, color: theme.text, borderColor: theme.border }]}
                />
                <Text style={{ color: theme.textMuted, fontWeight: '700' }}>to</Text>
                <TextInput
                  value={ttEnd}
                  onChangeText={setTtEnd}
                  placeholder="10:00"
                  placeholderTextColor={theme.textMuted}
                  style={[styles.input, { flex: 1, backgroundColor: theme.surfaceAlt, color: theme.text, borderColor: theme.border }]}
                />
              </View>
              <View style={styles.chipWrap}>
                {CATEGORIES.map((c) => (
                  <Pressable
                    key={c}
                    onPress={() => setTtCategory(c)}
                    style={[
                      styles.miniChip,
                      {
                        backgroundColor: ttCategory === c ? theme.primary : theme.surfaceAlt,
                        borderColor: ttCategory === c ? theme.primary : theme.border,
                      },
                    ]}
                  >
                    <Text style={{ fontSize: 10, fontWeight: '800', color: ttCategory === c ? theme.primaryText : theme.textSecondary }}>
                      {c.toUpperCase()}
                    </Text>
                  </Pressable>
                ))}
                <Pressable
                  onPress={() => setTtAutoBlock(!ttAutoBlock)}
                  style={[
                    styles.miniChip,
                    {
                      backgroundColor: ttAutoBlock ? theme.primary : theme.surfaceAlt,
                      borderColor: ttAutoBlock ? theme.primary : theme.border,
                    },
                  ]}
                >
                  <Shield size={10} color={ttAutoBlock ? theme.primaryText : theme.textMuted} />
                  <Text style={{ fontSize: 10, fontWeight: '800', color: ttAutoBlock ? theme.primaryText : theme.textSecondary }}>
                    AUTO-BLOCK
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => {
                    const cycle = [0, 5, 10, 15];
                    setTtPrepMin(cycle[(cycle.indexOf(ttPrepMin) + 1) % cycle.length]);
                  }}
                  style={[
                    styles.miniChip,
                    {
                      backgroundColor: ttPrepMin > 0 ? theme.primary : theme.surfaceAlt,
                      borderColor: ttPrepMin > 0 ? theme.primary : theme.border,
                    },
                  ]}
                >
                  <Text style={{ fontSize: 10, fontWeight: '800', color: ttPrepMin > 0 ? theme.primaryText : theme.textSecondary }}>
                    {ttPrepMin > 0 ? `PREP -${ttPrepMin}M` : 'PREP OFF'}
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => setTtDnd((v) => !v)}
                  style={[
                    styles.miniChip,
                    {
                      backgroundColor: ttDnd ? theme.primary : theme.surfaceAlt,
                      borderColor: ttDnd ? theme.primary : theme.border,
                    },
                  ]}
                >
                  <Text style={{ fontSize: 10, fontWeight: '800', color: ttDnd ? theme.primaryText : theme.textSecondary }}>
                    {ttDnd ? 'DND ON' : 'DND'}
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => {
                    const cycle: (AutomationSoundPreset | null)[] = [null, 'lofi', 'piano', 'pad', 'acoustic', 'ambient'];
                    setTtSound(cycle[(cycle.indexOf(ttSound) + 1) % cycle.length]);
                  }}
                  style={[
                    styles.miniChip,
                    {
                      backgroundColor: ttSound ? theme.primary : theme.surfaceAlt,
                      borderColor: ttSound ? theme.primary : theme.border,
                    },
                  ]}
                >
                  <Text style={{ fontSize: 10, fontWeight: '800', color: ttSound ? theme.primaryText : theme.textSecondary }}>
                    {ttSound ? ttSound.toUpperCase() : 'LO-FI'}
                  </Text>
                </Pressable>
                {db.profiles.length > 0 && (
                  <Pressable
                    onPress={() => {
                      const ids: (string | null)[] = [null, ...db.profiles.map((p) => p.id)];
                      setTtProfileId(ids[(ids.indexOf(ttProfileId) + 1) % ids.length]);
                    }}
                    style={[
                      styles.miniChip,
                      {
                        backgroundColor: ttProfileId ? theme.primary : theme.surfaceAlt,
                        borderColor: ttProfileId ? theme.primary : theme.border,
                      },
                    ]}
                  >
                    <Text style={{ fontSize: 10, fontWeight: '800', color: ttProfileId ? theme.primaryText : theme.textSecondary }}>
                      {ttProfileId ? (profileNameMap.get(ttProfileId) ?? 'PROFILE').toUpperCase() : 'PROFILE'}
                    </Text>
                  </Pressable>
                )}
              </View>
              <Button
                title="Add Block"
                compact
                fullWidth
                icon={<Plus size={14} color={theme.primaryText} />}
                onPress={() => {
                  if (!ttTitle.trim()) return;
                  const sTime = ttStart.trim() || '09:00';
                  const eTime = ttEnd.trim() || '10:00';
                  const payload = {
                    title: ttTitle.trim(),
                    day: selectedDay,
                    startTime: sTime,
                    endTime: eTime,
                    category: ttCategory,
                    autoBlock: ttAutoBlock,
                    prepMinutes: ttPrepMin > 0 ? ttPrepMin : null,
                    profileId: ttProfileId,
                    enableDnd: ttDnd,
                    soundPreset: ttSound,
                  };
                  const ttConflicts = db.timetableBlocks.filter(
                    (b) => b.day === selectedDay && doTimeRangesOverlap(sTime, eTime, b.startTime, b.endTime)
                  );
                  const isTodaySelected = selectedDay === new Date(nowMs).getDay();
                  const plannerConflicts = isTodaySelected
                    ? db.timeBlocks.filter(
                        (b) => b.date === todayKey() && !b.done && doTimeRangesOverlap(sTime, eTime, b.startTime, b.endTime)
                      )
                    : [];
                  if (ttConflicts.length > 0 || plannerConflicts.length > 0) {
                    const first = ttConflicts[0] ?? plannerConflicts[0];
                    const buttons: { text: string; style?: 'cancel' | 'destructive' | 'default'; onPress?: () => void }[] = [
                      { text: 'Cancel', style: 'cancel' },
                      {
                        text: 'Keep Both',
                        onPress: () => {
                          addTimetableBlock(payload);
                          setTtTitle('');
                        },
                      },
                    ];
                    if (ttConflicts.length > 0) {
                      buttons.push({
                        text: 'Replace Existing',
                        style: 'destructive',
                        onPress: () => {
                          ttConflicts.forEach((c) => deleteTimetableBlock(c.id));
                          addTimetableBlock(payload);
                          setTtTitle('');
                        },
                      });
                    }
                    Alert.alert(
                      'Time Overlap Detected',
                      `"${payload.title}" (${sTime}–${eTime}) overlaps with "${first.title}" (${first.startTime}–${first.endTime}).`,
                      buttons
                    );
                    return;
                  }
                  addTimetableBlock(payload);
                  setTtTitle('');
                }}
                style={{ marginTop: 10 }}
              />
            </Card>

            <CollapsibleSection title={`Today's Schedule (${dayBlocks.length})`}>
              <View style={{ gap: 8 }}>
            {dayBlocks.map((b) => {
              const isDoneToday = !!b.completedDates?.includes(today);
              const isActiveNow =
                b.day === todayDay && isTimeWithinWindow(b.startTime, b.endTime, new Date(nowMinBucket * 60_000));
              const isExpanded = expandedBlockId === b.id;
              return (
                <SwipeableRow
                  key={b.id}
                  onSwipeRight={() => {
                    hapticTap('success');
                    toggleTimetableBlockDone(b.id, today);
                  }}
                  onSwipeLeft={() => {
                    hapticTap('warning');
                    guardTimetableBlockDelete(b);
                  }}
                  rightLabel={isDoneToday ? 'UNDO' : 'DONE'}
                >
                  <Card
                    borderColor={isActiveNow ? theme.accent : undefined}
                  >
                  <View style={styles.rowBetween}>
                    <Pressable
                      onPress={() => {
                        hapticTap('light');
                        toggleTimetableBlockDone(b.id, today);
                      }}
                      style={{ marginRight: 8 }}
                      hitSlop={8}
                    >
                      {isDoneToday ? (
                        <CheckCircle2 size={18} color={theme.emerald} />
                      ) : (
                        <Circle size={18} color={theme.textMuted} />
                      )}
                    </Pressable>
                    <Pressable
                      onPress={() => {
                        hapticTap('light');
                        setExpandedBlockId((cur) => (cur === b.id ? null : b.id));
                      }}
                      style={{ flex: 1, minWidth: 0 }}
                    >
                      {isActiveNow && (
                        <View
                          style={{
                            alignSelf: 'flex-start',
                            flexDirection: 'row',
                            alignItems: 'center',
                            gap: 4,
                            paddingHorizontal: 6,
                            paddingVertical: 2,
                            borderRadius: 6,
                            backgroundColor: theme.emeraldSoft,
                            marginBottom: 3,
                          }}
                        >
                          <View
                            style={{
                              width: 5,
                              height: 5,
                              borderRadius: 2.5,
                              backgroundColor: theme.emerald,
                            }}
                          />
                          <Text
                            style={{
                              fontSize: 8.5,
                              fontWeight: '900',
                              letterSpacing: 0.6,
                              color: theme.emerald,
                            }}
                          >
                            LIVE NOW
                          </Text>
                        </View>
                      )}
                      <Text
                        style={[
                          styles.itemTitle,
                          {
                            color: isDoneToday ? theme.textMuted : theme.text,
                            textDecorationLine: isDoneToday ? 'line-through' : 'none',
                          },
                        ]}
                        numberOfLines={1}
                      >
                        {b.title}
                      </Text>
                      <Text style={[styles.metaTxt, { color: theme.textMuted }]} numberOfLines={1}>
                        {fmt12h(b.startTime)} – {fmt12h(b.endTime)} · {b.category.toUpperCase()}
                        {b.autoBlock ? ' · SHIELD' : ''}
                        {b.autoPomodoro ? ' · POMO' : ''}
                        {b.prepMinutes ? ` · -${b.prepMinutes}M` : ''}
                        {b.profileId ? ` · ${(profileNameMap.get(b.profileId) ?? 'PROF').toUpperCase()}` : ''}
                        {b.enableDnd ? ' · DND' : ''}
                        {b.soundPreset ? ` · ${b.soundPreset.toUpperCase()}` : ''}
                      </Text>
                    </Pressable>
                    <Pressable
                      onPress={() => {
                        hapticTap('light');
                        setExpandedBlockId((cur) => (cur === b.id ? null : b.id));
                      }}
                      hitSlop={10}
                      style={[
                        styles.miniChip,
                        {
                          backgroundColor: isExpanded ? theme.surfaceAlt : theme.surface,
                          borderColor: isExpanded ? theme.accent : theme.border,
                          marginLeft: 8,
                        },
                      ]}
                      accessibilityLabel={isExpanded ? 'Collapse options' : 'Expand options'}
                    >
                      {isExpanded ? (
                        <ChevronUp size={13} color={theme.accent} />
                      ) : (
                        <ChevronDown size={13} color={theme.textMuted} />
                      )}
                    </Pressable>
                  </View>

                  {isExpanded && (
                    <View style={{ marginTop: 10, paddingTop: 10, borderTopWidth: 1, borderTopColor: theme.border, gap: 8 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                          <Pressable
                            onPress={() => {
                              if (b.autoBlock && isLiveProtectedBlock(b)) {
                                Alert.alert('Live Block Protected', 'Cannot disable Shield on a live timetable block until it ends.');
                                return;
                              }
                              hapticTap('light');
                              updateTimetableBlock(b.id, { autoBlock: !b.autoBlock });
                            }}
                            style={[
                              styles.miniChip,
                              {
                                flexDirection: 'row',
                                alignItems: 'center',
                                gap: 4,
                                backgroundColor: b.autoBlock ? theme.primary : theme.surfaceAlt,
                                borderColor: b.autoBlock ? theme.primary : theme.border,
                              },
                            ]}
                          >
                            <Shield size={10} color={b.autoBlock ? theme.primaryText : theme.textMuted} />
                            <Text style={{ fontSize: 9.5, fontWeight: '800', color: b.autoBlock ? theme.primaryText : theme.textMuted }}>
                              SHIELD
                            </Text>
                          </Pressable>
                          <Pressable
                            onPress={() => {
                              hapticTap('light');
                              updateTimetableBlock(b.id, { autoPomodoro: !b.autoPomodoro });
                            }}
                            style={[
                              styles.miniChip,
                              {
                                flexDirection: 'row',
                                alignItems: 'center',
                                gap: 4,
                                backgroundColor: b.autoPomodoro ? theme.primary : theme.surfaceAlt,
                                borderColor: b.autoPomodoro ? theme.primary : theme.border,
                              },
                            ]}
                          >
                            <Clock size={10} color={b.autoPomodoro ? theme.primaryText : theme.textMuted} />
                            <Text style={{ fontSize: 9.5, fontWeight: '800', color: b.autoPomodoro ? theme.primaryText : theme.textMuted }}>
                              POMO
                            </Text>
                          </Pressable>
                          <Pressable
                            onPress={() => {
                              hapticTap('light');
                              updateTimetableBlock(b.id, { notifyStart: b.notifyStart === false });
                            }}
                            style={[
                              styles.miniChip,
                              {
                                flexDirection: 'row',
                                alignItems: 'center',
                                gap: 4,
                                backgroundColor: b.notifyStart !== false ? theme.primary : theme.surfaceAlt,
                                borderColor: b.notifyStart !== false ? theme.primary : theme.border,
                              },
                            ]}
                          >
                            <Bell size={10} color={b.notifyStart !== false ? theme.primaryText : theme.textMuted} />
                            <Text style={{ fontSize: 9.5, fontWeight: '800', color: b.notifyStart !== false ? theme.primaryText : theme.textMuted }}>
                              ALERT
                            </Text>
                          </Pressable>
                        </View>
                        <Pressable onPress={() => guardTimetableBlockDelete(b)} hitSlop={8}>
                          <Trash2 size={15} color={theme.danger} />
                        </Pressable>
                      </View>

                      <View style={styles.chipWrap}>
                        <Pressable
                          onPress={() => {
                            hapticTap('light');
                            const cycle = [0, 5, 10, 15];
                            const cur = b.prepMinutes ?? 0;
                            const next = cycle[(cycle.indexOf(cur) + 1) % cycle.length];
                            updateTimetableBlock(b.id, { prepMinutes: next > 0 ? next : null });
                          }}
                          style={[
                            styles.miniChip,
                            {
                              backgroundColor: b.prepMinutes ? theme.primarySoft : theme.surfaceAlt,
                              borderColor: b.prepMinutes ? theme.primary : theme.border,
                            },
                          ]}
                        >
                          <Text style={{ fontSize: 9.5, fontWeight: '800', color: b.prepMinutes ? theme.accent : theme.textMuted }}>
                            {b.prepMinutes ? `PREP -${b.prepMinutes}M` : 'PREP'}
                          </Text>
                        </Pressable>
                        {db.profiles.length > 0 && (
                          <Pressable
                            onPress={() => {
                              hapticTap('light');
                              const ids: (string | null)[] = [null, ...db.profiles.map((p) => p.id)];
                              const cur = b.profileId ?? null;
                              updateTimetableBlock(b.id, { profileId: ids[(ids.indexOf(cur) + 1) % ids.length] });
                            }}
                            style={[
                              styles.miniChip,
                              {
                                backgroundColor: b.profileId ? theme.primarySoft : theme.surfaceAlt,
                                borderColor: b.profileId ? theme.primary : theme.border,
                              },
                            ]}
                          >
                            <Text style={{ fontSize: 9.5, fontWeight: '800', color: b.profileId ? theme.accent : theme.textMuted }}>
                              {b.profileId ? (profileNameMap.get(b.profileId) ?? 'PROFILE').toUpperCase() : 'PROFILE'}
                            </Text>
                          </Pressable>
                        )}
                        <Pressable
                          onPress={() => {
                            hapticTap('light');
                            updateTimetableBlock(b.id, { enableDnd: !b.enableDnd });
                          }}
                          style={[
                            styles.miniChip,
                            {
                              backgroundColor: b.enableDnd ? theme.primarySoft : theme.surfaceAlt,
                              borderColor: b.enableDnd ? theme.primary : theme.border,
                            },
                          ]}
                        >
                          <Text style={{ fontSize: 9.5, fontWeight: '800', color: b.enableDnd ? theme.accent : theme.textMuted }}>
                            {b.enableDnd ? 'DND ON' : 'DND'}
                          </Text>
                        </Pressable>
                        <Pressable
                          onPress={() => {
                            hapticTap('light');
                            const cycle: (AutomationSoundPreset | null)[] = [null, 'lofi', 'piano', 'pad', 'acoustic', 'ambient'];
                            const cur = b.soundPreset ?? null;
                            updateTimetableBlock(b.id, { soundPreset: cycle[(cycle.indexOf(cur) + 1) % cycle.length] });
                          }}
                          style={[
                            styles.miniChip,
                            {
                              backgroundColor: b.soundPreset ? theme.primarySoft : theme.surfaceAlt,
                              borderColor: b.soundPreset ? theme.primary : theme.border,
                            },
                          ]}
                        >
                          <Text style={{ fontSize: 9.5, fontWeight: '800', color: b.soundPreset ? theme.accent : theme.textMuted }}>
                            {b.soundPreset ? b.soundPreset.toUpperCase() : 'LO-FI'}
                          </Text>
                        </Pressable>
                      </View>
                    </View>
                  )}
                </Card>
                </SwipeableRow>
              );
            })}
              </View>
            </CollapsibleSection>

            <SectionHeader title="Free Slot Finder" />
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {freeSlots.map((slot, idx) => (
                <Pressable
                  key={idx}
                  onPress={() => {
                    setTtStart(slot.start);
                    setTtEnd(slot.end);
                    setTtCategory('study');
                  }}
                  style={[styles.slotCard, { backgroundColor: theme.surface, borderColor: theme.border }]}
                >
                  <Text style={{ fontSize: 12, fontWeight: '800', color: theme.text }}>
                    {fmt12h(slot.start)} – {fmt12h(slot.end)}
                  </Text>
                  <Text style={{ fontSize: 10, color: theme.textMuted, marginTop: 2 }}>
                    {slot.minutes}m free · Tap to fill
                  </Text>
                </Pressable>
              ))}
            </View>

            <SectionHeader title="Semester Setup" />
            <Card style={{ gap: 8 }}>
              <TextInput
                value={semName}
                onChangeText={setSemName}
                placeholder="Semester name (e.g. Sem 4)"
                placeholderTextColor={theme.textMuted}
                style={[styles.input, { backgroundColor: theme.surfaceAlt, color: theme.text, borderColor: theme.border }]}
              />
              <TextInput
                value={semExams}
                onChangeText={setSemExams}
                placeholder="Exam weeks (e.g. May 10–22)"
                placeholderTextColor={theme.textMuted}
                style={[styles.input, { backgroundColor: theme.surfaceAlt, color: theme.text, borderColor: theme.border }]}
              />
              <TextInput
                value={semHolidays}
                onChangeText={setSemHolidays}
                placeholder="Holidays (e.g. Jan 14, Mar 8)"
                placeholderTextColor={theme.textMuted}
                style={[styles.input, { backgroundColor: theme.surfaceAlt, color: theme.text, borderColor: theme.border }]}
              />
              <Button
                title="Save Semester"
                compact
                onPress={() => {
                  updateSemesterConfig({ name: semName, examWeeksLabel: semExams, holidaysLabel: semHolidays });
                  hapticTap('success');
                  Alert.alert('Saved', 'Semester setup updated offline.');
                }}
              />
            </Card>
          </View>
        )}

        {/* ========== TASKS ========== */}
        {tab === 'tasks' && (
          <View style={{ gap: 10 }}>
            <Card style={{ gap: 8 }}>
              <IndexLabel index="QUICK" label="ADD TASK" />
              <TextInput
                value={taskTitle}
                onChangeText={setTaskTitle}
                placeholder="Task title (e.g. Literature review draft)"
                placeholderTextColor={theme.textMuted}
                style={[styles.input, { backgroundColor: theme.surfaceAlt, color: theme.text, borderColor: theme.border }]}
              />
              <View style={styles.inlineRow}>
                <TextInput
                  value={taskDue}
                  onChangeText={setTaskDue}
                  placeholder="YYYY-MM-DD"
                  placeholderTextColor={theme.textMuted}
                  style={[styles.input, { flex: 1, backgroundColor: theme.surfaceAlt, color: theme.text, borderColor: theme.border }]}
                />
                {(['high', 'medium', 'low'] as PlannerPriority[]).map((p) => (
                  <Pressable
                    key={p}
                    onPress={() => setTaskPriority(p)}
                    style={[
                      styles.miniChip,
                      {
                        backgroundColor: taskPriority === p ? theme.primary : theme.surfaceAlt,
                        borderColor: taskPriority === p ? theme.primary : theme.border,
                      },
                    ]}
                  >
                    <Text style={{ fontSize: 10, fontWeight: '800', color: taskPriority === p ? theme.primaryText : theme.textSecondary }}>
                      {p[0].toUpperCase()}
                    </Text>
                  </Pressable>
                ))}
              </View>
              <View style={styles.chipWrap}>
                {(['classes', 'research', 'career', 'personal'] as PlannerArea[]).map((a) => (
                  <Pressable
                    key={a}
                    onPress={() => setTaskArea(a)}
                    style={[
                      styles.miniChip,
                      {
                        backgroundColor: taskArea === a ? theme.primary : theme.surfaceAlt,
                        borderColor: taskArea === a ? theme.primary : theme.border,
                      },
                    ]}
                  >
                    <Text style={{ fontSize: 10, fontWeight: '800', color: taskArea === a ? theme.primaryText : theme.textSecondary }}>
                      {a.toUpperCase()}
                    </Text>
                  </Pressable>
                ))}
                <Pressable
                  onPress={() => setTaskTopThree(!taskTopThree)}
                  style={[
                    styles.miniChip,
                    {
                      backgroundColor: taskTopThree ? theme.primary : theme.surfaceAlt,
                      borderColor: taskTopThree ? theme.primary : theme.border,
                    },
                  ]}
                >
                  <Text style={{ fontSize: 10, fontWeight: '800', color: taskTopThree ? theme.primaryText : theme.textSecondary }}>
                    TOP 3
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() =>
                    setTaskRecurring(taskRecurring === 'none' ? 'weekly' : taskRecurring === 'weekly' ? 'daily' : 'none')
                  }
                  style={[styles.miniChip, { backgroundColor: theme.surfaceAlt, borderColor: theme.border }]}
                >
                  <Text style={{ fontSize: 10, fontWeight: '800', color: theme.textSecondary }}>
                    {taskRecurring === 'none' ? 'ONCE' : taskRecurring.toUpperCase()}
                  </Text>
                </Pressable>
              </View>
              <Button
                title="Add Task"
                compact
                fullWidth
                onPress={() => {
                  if (!taskTitle.trim()) return;
                  addPlannerTask({
                    title: taskTitle.trim(),
                    dueDate: taskDue.trim() || today,
                    priority: taskPriority,
                    status: 'todo',
                    area: taskArea,
                    isTopThree: taskTopThree,
                    recurring: taskRecurring,
                    estimatedMin: 30,
                    subtasks: [],
                  });
                  setTaskTitle('');
                  setTaskTopThree(false);
                }}
              />
            </Card>

            <TextInput
              value={taskSearch}
              onChangeText={setTaskSearch}
              placeholder="Search tasks..."
              placeholderTextColor={theme.textMuted}
              style={[styles.input, { backgroundColor: theme.surface, color: theme.text, borderColor: theme.border }]}
            />
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
              {(
                [
                  { id: 'all', label: 'ALL' },
                  { id: 'top3', label: 'TOP 3' },
                  { id: 'today', label: 'TODAY' },
                  { id: 'late', label: 'LATE' },
                  { id: 'done', label: 'DONE' },
                ] as const
              ).map((f) => {
                const active = taskFilter === f.id;
                return (
                  <Pressable
                    key={f.id}
                    onPress={() => setTaskFilter(f.id)}
                    style={[
                      styles.miniChip,
                      {
                        backgroundColor: active ? theme.primary : theme.surface,
                        borderColor: active ? theme.primary : theme.border,
                      },
                    ]}
                  >
                    <Text style={{ fontSize: 10, fontWeight: '800', color: active ? theme.primaryText : theme.textSecondary }}>
                      {f.label}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            <View style={styles.pairRow}>
              {(['list', 'board'] as const).map((v) => (
                <Pressable
                  key={v}
                  onPress={() => setTaskView(v)}
                  style={[
                    styles.tabChip,
                    {
                      flex: 1,
                      alignItems: 'center',
                      backgroundColor: taskView === v ? theme.primary : theme.surface,
                      borderColor: taskView === v ? theme.primary : theme.border,
                    },
                  ]}
                >
                  <Text style={{ fontSize: 11, fontWeight: '800', color: taskView === v ? theme.primaryText : theme.textSecondary }}>
                    {v === 'list' ? 'LIST VIEW' : 'BOARD VIEW'}
                  </Text>
                </Pressable>
              ))}
            </View>

            {taskView === 'board' ? (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
                {STATUS_ORDER.map((status) => {
                  const items = tasksByStatus[status];
                  return (
                    <Card key={status} style={{ width: 220, gap: 8 }}>
                      <IndexLabel index={String(items.length)} label={STATUS_LABELS[status]} />
                      {items.map((t) => (
                        <Pressable
                          key={t.id}
                          onPress={() => {
                            const nextIdx = (STATUS_ORDER.indexOf(t.status) + 1) % STATUS_ORDER.length;
                            updatePlannerTask(t.id, { status: STATUS_ORDER[nextIdx] });
                          }}
                          style={[styles.boardItem, { backgroundColor: theme.surfaceAlt, borderColor: theme.border }]}
                        >
                          <Text style={[styles.itemTitle, { color: theme.text }]}>{t.title}</Text>
                          <Text style={[styles.metaTxt, { color: theme.textMuted }]}>
                            {t.dueDate} · Tap to advance
                          </Text>
                        </Pressable>
                      ))}
                    </Card>
                  );
                })}
              </ScrollView>
            ) : (
              filteredTasks.map((t) => {
                const doneSub = t.subtasks.filter((s) => s.done).length;
                const pct = t.subtasks.length > 0 ? Math.round((doneSub / t.subtasks.length) * 100) : t.status === 'done' ? 100 : 0;
                return (
                  <SwipeableRow
                    key={t.id}
                    onSwipeRight={() => {
                      hapticTap('success');
                      updatePlannerTask(t.id, { status: t.status === 'done' ? 'todo' : 'done' });
                    }}
                    onSwipeLeft={() => {
                      hapticTap('warning');
                      deletePlannerTask(t.id);
                    }}
                    rightLabel={t.status === 'done' ? 'UNDO' : 'DONE'}
                  >
                    <Card style={{ gap: 8 }}>
                    <View style={styles.rowBetween}>
                      <Pressable
                        onPress={() => updatePlannerTask(t.id, { status: t.status === 'done' ? 'todo' : 'done' })}
                        style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}
                      >
                        {t.status === 'done' ? (
                          <CheckCircle2 size={18} color={theme.emerald} />
                        ) : (
                          <Circle size={18} color={theme.textMuted} />
                        )}
                        <View style={{ flex: 1 }}>
                          <Text style={[styles.itemTitle, { color: theme.text, textDecorationLine: t.status === 'done' ? 'line-through' : 'none' }]}>
                            {t.title}
                          </Text>
                          <Text style={[styles.metaTxt, { color: theme.textMuted }]}>
                            {t.dueDate} · {t.area.toUpperCase()} · {STATUS_LABELS[t.status]} · {pct}%
                          </Text>
                        </View>
                      </Pressable>
                      <Pressable
                        onPress={() => updatePlannerTask(t.id, { isTopThree: !t.isTopThree })}
                        style={[
                          styles.miniChip,
                          {
                            backgroundColor: t.isTopThree ? theme.primary : theme.surfaceAlt,
                            borderColor: t.isTopThree ? theme.primary : theme.border,
                            marginRight: 6,
                          },
                        ]}
                      >
                        <Text style={{ fontSize: 9, fontWeight: '900', color: t.isTopThree ? theme.primaryText : theme.textMuted }}>
                          TOP 3
                        </Text>
                      </Pressable>
                      {t.status !== 'done' && (
                        <Pressable
                          onPress={() => handleOneTapStart(t.title, t.estimatedMin || 25)}
                          hitSlop={8}
                          style={{ marginRight: 8 }}
                        >
                          <Play size={14} color={theme.text} />
                        </Pressable>
                      )}
                      <Pressable onPress={() => deletePlannerTask(t.id)} hitSlop={8}>
                        <Trash2 size={15} color={theme.textMuted} />
                      </Pressable>
                    </View>
                    {t.subtasks.length > 0 && (
                      <SegmentedMeter segments={14} height={4} value={doneSub / t.subtasks.length} />
                    )}
                    {t.subtasks.map((s) => (
                      <Pressable
                        key={s.id}
                        onPress={() => togglePlannerSubtask(t.id, s.id)}
                        style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingLeft: 26 }}
                      >
                        {s.done ? <CheckCircle2 size={14} color={theme.emerald} /> : <Circle size={14} color={theme.textMuted} />}
                        <Text style={{ fontSize: 12, color: s.done ? theme.textMuted : theme.text }}>{s.title}</Text>
                      </Pressable>
                    ))}
                    <View style={styles.inlineRow}>
                      <TextInput
                        value={subtaskDraft[t.id] ?? ''}
                        onChangeText={(txt) => setSubtaskDraft((prev) => ({ ...prev, [t.id]: txt }))}
                        placeholder="Add subtask..."
                        placeholderTextColor={theme.textMuted}
                        style={[styles.input, { flex: 1, height: 34, fontSize: 12, backgroundColor: theme.surfaceAlt, color: theme.text, borderColor: theme.border }]}
                      />
                      <Button
                        title="+"
                        compact
                        onPress={() => {
                          const label = (subtaskDraft[t.id] ?? '').trim();
                          if (!label) return;
                          updatePlannerTask(t.id, {
                            subtasks: [...t.subtasks, { id: `sub_${Date.now()}`, title: label, done: false }],
                          });
                          setSubtaskDraft((prev) => ({ ...prev, [t.id]: '' }));
                        }}
                      />
                    </View>
                  </Card>
                  </SwipeableRow>
                );
              })
            )}

            <SectionHeader title="Deadline Timeline" />
            <Card style={{ gap: 8 }}>
              {upcomingDeadlines.length === 0 ? (
                <Text style={[styles.metaTxt, { color: theme.textMuted }]}>No upcoming deadlines yet.</Text>
              ) : (
                upcomingDeadlines.map((d) => {
                  const left = daysUntilDate(d.dueDate);
                  return (
                    <View key={d.id} style={styles.rowBetween}>
                      <Text style={{ fontSize: 13, fontWeight: '700', color: theme.text, flex: 1 }}>{d.title}</Text>
                      <Text style={{ fontSize: 11, fontWeight: '800', color: left !== null && left <= 2 ? theme.danger : theme.textMuted }}>
                        {left === null ? d.dueDate : left < 0 ? `${Math.abs(left)}d late` : left === 0 ? 'TODAY' : `${left}d left`}
                      </Text>
                    </View>
                  );
                })
              )}
            </Card>
          </View>
        )}

        {/* ========== RESEARCH & CAREER ========== */}
        {tab === 'research' && (
          <View style={{ gap: 10 }}>
            <SectionHeader title="Thesis / Project Chapters" />
            <Card style={{ gap: 8 }}>
              <View style={styles.inlineRow}>
                <TextInput
                  value={chapTitle}
                  onChangeText={setChapTitle}
                  placeholder="Chapter or milestone..."
                  placeholderTextColor={theme.textMuted}
                  style={[styles.input, { flex: 1, backgroundColor: theme.surfaceAlt, color: theme.text, borderColor: theme.border }]}
                />
                <Button
                  title="Add"
                  compact
                  onPress={() => {
                    if (!chapTitle.trim()) return;
                    addThesisChapter({ title: chapTitle.trim(), milestone: 'Draft', targetDate: chapDate, progress: 0, done: false });
                    setChapTitle('');
                  }}
                />
              </View>
              {db.thesisChapters.map((c) => (
                <View key={c.id} style={styles.rowBetween}>
                  <Pressable
                    onPress={() => updateThesisChapter(c.id, { done: !c.done, progress: !c.done ? 100 : 0 })}
                    style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}
                  >
                    {c.done ? <CheckCircle2 size={16} color={theme.emerald} /> : <Circle size={16} color={theme.textMuted} />}
                    <Text style={{ color: theme.text, fontWeight: '700', fontSize: 13 }}>{c.title}</Text>
                  </Pressable>
                  <Text style={{ color: theme.textMuted, fontSize: 11, marginRight: 8 }}>{c.targetDate}</Text>
                  <Pressable onPress={() => deleteThesisChapter(c.id)} hitSlop={8}>
                    <Trash2 size={14} color={theme.textMuted} />
                  </Pressable>
                </View>
              ))}
            </Card>

            <SectionHeader title="Guide Meeting Notes" />
            <Card style={{ gap: 8 }}>
              <TextInput
                value={meetTitle}
                onChangeText={setMeetTitle}
                placeholder="Meeting topic"
                placeholderTextColor={theme.textMuted}
                style={[styles.input, { backgroundColor: theme.surfaceAlt, color: theme.text, borderColor: theme.border }]}
              />
              <TextInput
                value={meetSummary}
                onChangeText={setMeetSummary}
                placeholder="Summary notes"
                placeholderTextColor={theme.textMuted}
                style={[styles.input, { backgroundColor: theme.surfaceAlt, color: theme.text, borderColor: theme.border }]}
              />
              <TextInput
                value={meetAction}
                onChangeText={setMeetAction}
                placeholder="Next action item (can convert to task)"
                placeholderTextColor={theme.textMuted}
                style={[styles.input, { backgroundColor: theme.surfaceAlt, color: theme.text, borderColor: theme.border }]}
              />
              <Button
                title="Save Note"
                compact
                onPress={() => {
                  if (!meetTitle.trim()) return;
                  addMeetingNote({
                    title: meetTitle.trim(),
                    date: today,
                    summary: meetSummary.trim(),
                    actions: meetAction.trim() ? [{ id: `act_${Date.now()}`, text: meetAction.trim(), convertedTaskId: null }] : [],
                  });
                  setMeetTitle('');
                  setMeetSummary('');
                  setMeetAction('');
                }}
              />
              {db.meetingNotes.map((n) => (
                <View key={n.id} style={[styles.boardItem, { backgroundColor: theme.surfaceAlt, borderColor: theme.border, gap: 4 }]}>
                  <View style={styles.rowBetween}>
                    <Text style={{ color: theme.text, fontWeight: '800', fontSize: 13 }}>{n.title}</Text>
                    <Pressable onPress={() => deleteMeetingNote(n.id)} hitSlop={8}>
                      <Trash2 size={14} color={theme.textMuted} />
                    </Pressable>
                  </View>
                  {n.summary ? <Text style={[styles.metaTxt, { color: theme.textSecondary }]}>{n.summary}</Text> : null}
                  {n.actions.map((a) => (
                    <View key={a.id} style={styles.rowBetween}>
                      <Text style={{ fontSize: 12, color: theme.text, flex: 1 }}>• {a.text}</Text>
                      <Pressable onPress={() => convertMeetingActionToTask(n.id, a.id)}>
                        <Text style={{ fontSize: 10, fontWeight: '800', color: a.convertedTaskId ? theme.emerald : theme.accent }}>
                          {a.convertedTaskId ? 'TASK ADDED' : 'MAKE TASK →'}
                        </Text>
                      </Pressable>
                    </View>
                  ))}
                </View>
              ))}
            </Card>

            <SectionHeader title="Reading List (Papers & Books)" />
            <Card style={{ gap: 8 }}>
              <View style={styles.inlineRow}>
                <TextInput
                  value={readTitle}
                  onChangeText={setReadTitle}
                  placeholder="Paper / book title"
                  placeholderTextColor={theme.textMuted}
                  style={[styles.input, { flex: 1, backgroundColor: theme.surfaceAlt, color: theme.text, borderColor: theme.border }]}
                />
                <Pressable
                  onPress={() => setReadKind(readKind === 'paper' ? 'book' : 'paper')}
                  style={[styles.miniChip, { backgroundColor: theme.surfaceAlt, borderColor: theme.border }]}
                >
                  <Text style={{ fontSize: 10, fontWeight: '800', color: theme.textSecondary }}>{readKind.toUpperCase()}</Text>
                </Pressable>
                <Button
                  title="Add"
                  compact
                  onPress={() => {
                    if (!readTitle.trim()) return;
                    addReadingItem({ title: readTitle.trim(), author: readAuthor.trim(), kind: readKind, status: 'queued', notes: '' });
                    setReadTitle('');
                    setReadAuthor('');
                  }}
                />
              </View>
              {db.readingList.map((r) => (
                <View key={r.id} style={styles.rowBetween}>
                  <BookOpen size={14} color={theme.textSecondary} />
                  <Text style={{ color: theme.text, fontSize: 13, fontWeight: '700', flex: 1, marginLeft: 8 }}>{r.title}</Text>
                  <Pressable
                    onPress={() =>
                      updateReadingItem(r.id, {
                        status: r.status === 'queued' ? 'reading' : r.status === 'reading' ? 'done' : 'queued',
                      })
                    }
                    style={{ marginRight: 8 }}
                  >
                    <Text style={{ fontSize: 10, fontWeight: '800', color: r.status === 'done' ? theme.emerald : theme.textMuted }}>
                      {r.status.toUpperCase()}
                    </Text>
                  </Pressable>
                  <Pressable onPress={() => deleteReadingItem(r.id)} hitSlop={8}>
                    <Trash2 size={14} color={theme.textMuted} />
                  </Pressable>
                </View>
              ))}
            </Card>

            <SectionHeader title="Application Tracker" />
            <Card style={{ gap: 8 }}>
              <View style={styles.inlineRow}>
                <TextInput
                  value={appOrg}
                  onChangeText={setAppOrg}
                  placeholder="Company / University"
                  placeholderTextColor={theme.textMuted}
                  style={[styles.input, { flex: 1, backgroundColor: theme.surfaceAlt, color: theme.text, borderColor: theme.border }]}
                />
                <TextInput
                  value={appRole}
                  onChangeText={setAppRole}
                  placeholder="Role / Program"
                  placeholderTextColor={theme.textMuted}
                  style={[styles.input, { flex: 1, backgroundColor: theme.surfaceAlt, color: theme.text, borderColor: theme.border }]}
                />
              </View>
              <View style={styles.inlineRow}>
                {(['internship', 'job', 'higher_studies'] as const).map((k) => (
                  <Pressable
                    key={k}
                    onPress={() => setAppKind(k)}
                    style={[
                      styles.miniChip,
                      {
                        backgroundColor: appKind === k ? theme.primary : theme.surfaceAlt,
                        borderColor: appKind === k ? theme.primary : theme.border,
                      },
                    ]}
                  >
                    <Text style={{ fontSize: 10, fontWeight: '800', color: appKind === k ? theme.primaryText : theme.textSecondary }}>
                      {k === 'higher_studies' ? 'MS/PHD' : k.toUpperCase()}
                    </Text>
                  </Pressable>
                ))}
                <Button
                  title="Track"
                  compact
                  onPress={() => {
                    if (!appOrg.trim()) return;
                    addApplicationEntry({
                      org: appOrg.trim(),
                      role: appRole.trim() || 'Candidate',
                      kind: appKind,
                      status: 'applied',
                      deadline: today,
                      notes: '',
                    });
                    setAppOrg('');
                    setAppRole('');
                  }}
                />
              </View>
              {db.applications.map((a) => (
                <View key={a.id} style={styles.rowBetween}>
                  <Briefcase size={14} color={theme.textSecondary} />
                  <Text style={{ color: theme.text, fontSize: 13, fontWeight: '700', flex: 1, marginLeft: 8 }}>
                    {a.org} · {a.role}
                  </Text>
                  <Pressable
                    onPress={() =>
                      updateApplicationEntry(a.id, {
                        status:
                          a.status === 'applied'
                            ? 'interview'
                            : a.status === 'interview'
                              ? 'offer'
                              : a.status === 'offer'
                                ? 'rejected'
                                : 'applied',
                      })
                    }
                    style={{ marginRight: 8 }}
                  >
                    <Text style={{ fontSize: 10, fontWeight: '800', color: a.status === 'offer' ? theme.emerald : theme.textMuted }}>
                      {a.status.toUpperCase()}
                    </Text>
                  </Pressable>
                  <Pressable onPress={() => deleteApplicationEntry(a.id)} hitSlop={8}>
                    <Trash2 size={14} color={theme.textMuted} />
                  </Pressable>
                </View>
              ))}
            </Card>

            <SectionHeader title="Skill Tracker" />
            <Card style={{ gap: 8 }}>
              <View style={styles.inlineRow}>
                <TextInput
                  value={skillName}
                  onChangeText={setSkillName}
                  placeholder="Skill (e.g. DSA, English, ML)"
                  placeholderTextColor={theme.textMuted}
                  style={[styles.input, { flex: 1, backgroundColor: theme.surfaceAlt, color: theme.text, borderColor: theme.border }]}
                />
                <Button
                  title="Add"
                  compact
                  onPress={() => {
                    addSkillEntry(skillName);
                    setSkillName('');
                  }}
                />
              </View>
              {db.skills.map((s) => (
                <View key={s.id} style={styles.rowBetween}>
                  <Text style={{ color: theme.text, fontSize: 13, fontWeight: '700', flex: 1 }}>
                    {s.name} ({Math.round((s.minutesLogged / 60) * 10) / 10}h)
                  </Text>
                  <Pressable
                    onPress={() => logSkillMinutes(s.id, 15)}
                    style={[styles.miniChip, { backgroundColor: theme.surfaceAlt, borderColor: theme.border, marginRight: 6 }]}
                  >
                    <Text style={{ fontSize: 10, fontWeight: '800', color: theme.text }}>+15M</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => logSkillMinutes(s.id, 30)}
                    style={[styles.miniChip, { backgroundColor: theme.primary, borderColor: theme.primary, marginRight: 6 }]}
                  >
                    <Text style={{ fontSize: 10, fontWeight: '800', color: theme.primaryText }}>+30M</Text>
                  </Pressable>
                  <Pressable onPress={() => deleteSkillEntry(s.id)} hitSlop={8}>
                    <Trash2 size={14} color={theme.textMuted} />
                  </Pressable>
                </View>
              ))}
            </Card>
          </View>
        )}

        {/* ========== PROGRESS ========== */}
        {tab === 'progress' && (
          <View style={{ gap: 10 }}>
            <SectionHeader title="Planned vs Done (Today)" />
            <Card style={{ gap: 10 }}>
              <View style={styles.rowBetween}>
                <Text style={{ color: theme.textSecondary, fontSize: 12, fontWeight: '700' }}>
                  Planned Timetable
                </Text>
                <Text style={{ color: theme.text, fontSize: 14, fontWeight: '900' }}>
                  {progressStats.plannedTodayMin}m
                </Text>
              </View>
              <View style={styles.rowBetween}>
                <Text style={{ color: theme.textSecondary, fontSize: 12, fontWeight: '700' }}>
                  Focused Today
                </Text>
                <Text style={{ color: theme.text, fontSize: 14, fontWeight: '900' }}>
                  {stats.todayFocusMin}m
                </Text>
              </View>
              <SegmentedMeter
                segments={16}
                value={
                  progressStats.plannedTodayMin > 0
                    ? Math.min(1, stats.todayFocusMin / progressStats.plannedTodayMin)
                    : 0
                }
              />
            </Card>

            <SectionHeader title="Weekly Review" />
            <BentoHousing>
              <View style={{ flexDirection: 'row', gap: 1 }}>
                <BentoCell>
                  <IndexLabel index="01" label="FINISHED" />
                  <Text style={[styles.bentoVal, { color: theme.text }]}>{progressStats.doneTasks}</Text>
                </BentoCell>
                <BentoCell>
                  <IndexLabel index="02" label="PENDING" />
                  <Text style={[styles.bentoVal, { color: theme.text }]}>{progressStats.pendingTasks}</Text>
                </BentoCell>
              </View>
            </BentoHousing>

            <SectionHeader title="Time by Area" />
            <Card style={{ gap: 12 }}>
              {(() => {
                const rows = [
                  { label: 'Classes & Study', val: progressStats.byArea.classes },
                  { label: 'Research', val: progressStats.byArea.research },
                  { label: 'Career & Skills', val: progressStats.byArea.career },
                  { label: 'Personal', val: progressStats.byArea.personal },
                ];
                const total = Math.max(
                  1,
                  rows.reduce((acc, r) => acc + r.val, 0)
                );
                return rows.map((row) => {
                  const ratio = row.val / total;
                  return (
                    <View key={row.label} style={{ gap: 5 }}>
                      <View style={styles.rowBetween}>
                        <Text style={{ color: theme.textSecondary, fontSize: 12, fontWeight: '700' }}>
                          {row.label}
                        </Text>
                        <Text style={{ color: theme.text, fontSize: 12, fontWeight: '900', fontVariant: ['tabular-nums'] }}>
                          {(row.val / 60).toFixed(1)}h · {Math.round(ratio * 100)}%
                        </Text>
                      </View>
                      <SegmentedMeter segments={18} height={4} value={ratio} />
                    </View>
                  );
                });
              })()}
            </Card>
          </View>
        )}

        <View style={{ height: 48 }} />
      </ScrollView>
      <QuickCaptureModal visible={captureOpen} onClose={() => setCaptureOpen(false)} />
      {editingGridBlockId && (() => {
        const blk = db.timetableBlocks.find((x) => x.id === editingGridBlockId);
        if (!blk) return null;
        const isDoneToday = !!blk.completedDates?.includes(today);
        return (
          <Modal
            visible
            animationType="fade"
            transparent
            onRequestClose={() => setEditingGridBlockId(null)}
          >
            <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.65)', justifyContent: 'flex-end', padding: 14 }}>
              <Card>
                <View style={[styles.rowBetween, { marginBottom: 10 }]}>
                  <IndexLabel index={DAYS[blk.day] ?? 'DAY'} label="QUICK EDIT BLOCK" />
                  <Pressable onPress={() => setEditingGridBlockId(null)} hitSlop={8}>
                    <X size={18} color={theme.textMuted} />
                  </Pressable>
                </View>

                <TextInput
                  value={gridEditTitle}
                  onChangeText={setGridEditTitle}
                  placeholder="Block title"
                  placeholderTextColor={theme.textMuted}
                  style={[styles.input, { backgroundColor: theme.surfaceAlt, color: theme.text, borderColor: theme.border }]}
                />
                <View style={styles.inlineRow}>
                  <TextInput
                    value={gridEditStart}
                    onChangeText={setGridEditStart}
                    placeholder="09:00"
                    placeholderTextColor={theme.textMuted}
                    style={[styles.input, { flex: 1, backgroundColor: theme.surfaceAlt, color: theme.text, borderColor: theme.border }]}
                  />
                  <Text style={{ color: theme.textMuted, fontWeight: '700' }}>to</Text>
                  <TextInput
                    value={gridEditEnd}
                    onChangeText={setGridEditEnd}
                    placeholder="10:00"
                    placeholderTextColor={theme.textMuted}
                    style={[styles.input, { flex: 1, backgroundColor: theme.surfaceAlt, color: theme.text, borderColor: theme.border }]}
                  />
                </View>

                <View style={[styles.chipWrap, { marginTop: 10 }]}>
                  <Pressable
                    onPress={() => {
                      hapticTap('light');
                      toggleTimetableBlockDone(blk.id, today);
                    }}
                    style={[
                      styles.miniChip,
                      {
                        backgroundColor: isDoneToday ? theme.emeraldSoft : theme.surfaceAlt,
                        borderColor: isDoneToday ? theme.emerald : theme.border,
                      },
                    ]}
                  >
                    <Text style={{ fontSize: 10, fontWeight: '800', color: isDoneToday ? theme.emerald : theme.textSecondary }}>
                      {isDoneToday ? 'DONE TODAY' : 'MARK DONE'}
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={() => {
                      if (blk.autoBlock && isLiveProtectedBlock(blk)) {
                        Alert.alert('Live Block Protected', 'Cannot disable Shield on a live timetable block until it ends.');
                        return;
                      }
                      updateTimetableBlock(blk.id, { autoBlock: !blk.autoBlock });
                    }}
                    style={[
                      styles.miniChip,
                      {
                        backgroundColor: blk.autoBlock ? theme.primary : theme.surfaceAlt,
                        borderColor: blk.autoBlock ? theme.primary : theme.border,
                      },
                    ]}
                  >
                    <Text style={{ fontSize: 10, fontWeight: '800', color: blk.autoBlock ? theme.primaryText : theme.textSecondary }}>
                      SHIELD
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={() => updateTimetableBlock(blk.id, { autoPomodoro: !blk.autoPomodoro })}
                    style={[
                      styles.miniChip,
                      {
                        backgroundColor: blk.autoPomodoro ? theme.primary : theme.surfaceAlt,
                        borderColor: blk.autoPomodoro ? theme.primary : theme.border,
                      },
                    ]}
                  >
                    <Text style={{ fontSize: 10, fontWeight: '800', color: blk.autoPomodoro ? theme.primaryText : theme.textSecondary }}>
                      POMO
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={() => updateTimetableBlock(blk.id, { enableDnd: !blk.enableDnd })}
                    style={[
                      styles.miniChip,
                      {
                        backgroundColor: blk.enableDnd ? theme.primary : theme.surfaceAlt,
                        borderColor: blk.enableDnd ? theme.primary : theme.border,
                      },
                    ]}
                  >
                    <Text style={{ fontSize: 10, fontWeight: '800', color: blk.enableDnd ? theme.primaryText : theme.textSecondary }}>
                      DND
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={() => {
                      const cycle = [0, 5, 10, 15];
                      const cur = blk.prepMinutes ?? 0;
                      const next = cycle[(cycle.indexOf(cur) + 1) % cycle.length];
                      updateTimetableBlock(blk.id, { prepMinutes: next > 0 ? next : null });
                    }}
                    style={[
                      styles.miniChip,
                      {
                        backgroundColor: blk.prepMinutes ? theme.primarySoft : theme.surfaceAlt,
                        borderColor: blk.prepMinutes ? theme.primary : theme.border,
                      },
                    ]}
                  >
                    <Text style={{ fontSize: 10, fontWeight: '800', color: blk.prepMinutes ? theme.accent : theme.textSecondary }}>
                      {blk.prepMinutes ? `PREP -${blk.prepMinutes}M` : 'PREP'}
                    </Text>
                  </Pressable>
                </View>

                <View style={[styles.inlineRow, { marginTop: 12 }]}>
                  <Button
                    title="Save Changes"
                    compact
                    style={{ flex: 1 }}
                    onPress={() => {
                      const nextStart = gridEditStart.trim() || blk.startTime;
                      const nextEnd = gridEditEnd.trim() || blk.endTime;
                      const timeRe = /^([01]\d|2[0-3]):([0-5]\d)$/;
                      if (!timeRe.test(nextStart) || !timeRe.test(nextEnd)) {
                        Alert.alert('Invalid Time', 'Use 24h HH:MM format (e.g., 09:00 and 10:30).');
                        return;
                      }
                      if (
                        isLiveProtectedBlock(blk) &&
                        (nextStart !== blk.startTime || nextEnd !== blk.endTime)
                      ) {
                        Alert.alert('Live Block Protected', `"${blk.title}" time window cannot be shifted while active.`);
                        return;
                      }
                      updateTimetableBlock(blk.id, {
                        title: gridEditTitle.trim() || blk.title,
                        startTime: nextStart,
                        endTime: nextEnd,
                      });
                      setEditingGridBlockId(null);
                      hapticTap('success');
                    }}
                  />
                  <Button
                    title="Delete"
                    variant="danger"
                    compact
                    onPress={() => {
                      if (isLiveProtectedBlock(blk)) {
                        Alert.alert('Live Block Protected', `"${blk.title}" cannot be deleted while active.`);
                        return;
                      }
                      deleteTimetableBlock(blk.id);
                      setEditingGridBlockId(null);
                      hapticTap('warning');
                    }}
                  />
                </View>
              </Card>
            </View>
          </Modal>
        );
      })()}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { paddingHorizontal: Spacing.lg, paddingTop: Spacing.sm, paddingBottom: 120 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: Spacing.md },
  headerIcon: { width: 38, height: 38, borderRadius: 11, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 19, fontWeight: '900', letterSpacing: 2 },
  closeBtn: { width: 38, height: 38, borderRadius: 12, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  tabsRow: { gap: 8, paddingVertical: 12 },
  tabChip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 10, borderWidth: 1 },
  tabLabel: { fontSize: 11, fontWeight: '800', letterSpacing: 0.8 },
  pairRow: { flexDirection: 'row', gap: 10 },
  bentoVal: { fontSize: 18, fontWeight: '900', marginTop: 6 },
  metaTxt: { fontSize: 11, marginTop: 3 },
  itemTitle: { fontSize: 14, fontWeight: '700' },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  dayChip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10, borderWidth: 1 },
  input: { height: 40, borderRadius: Radius.md, borderWidth: 1, paddingHorizontal: 12, fontSize: 13 },
  inlineRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8 },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 },
  miniChip: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 9, paddingVertical: 6, borderRadius: 8, borderWidth: 1 },
  slotCard: { padding: 10, borderRadius: 10, borderWidth: 1, minWidth: '47%', flex: 1 },
  boardItem: { padding: 10, borderRadius: 10, borderWidth: 1 },
});
