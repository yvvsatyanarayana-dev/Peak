import React, { useMemo, useState } from 'react';
import {
  Alert,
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
  BookOpen,
  Briefcase,
  CalendarClock,
  CheckCircle2,
  Circle,
  GraduationCap,
  Play,
  Plus,
  RefreshCw,
  Shield,
  Trash2,
  X,
} from 'lucide-react-native';
import { useFocusLock, useFocusStats } from '@/context/FocusLockContext';
import { BentoPageHero } from '@/components/ui/BentoPageHero';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { QuickCaptureModal } from '@/components/ui/QuickCaptureModal';
import { SectionHeader } from '@/components/ui/ToggleRow';
import { IndexLabel, SegmentedMeter } from '@/components/ui/HudPrimitives';
import {
  PlannerArea,
  PlannerBlockCategory,
  PlannerPriority,
  PlannerTask,
  PlannerTaskStatus,
  TimetableBlock,
} from '@/types/models';
import { Radius, Spacing } from '@/constants/theme';
import { addDaysKey, daysUntilDate, isTimeWithinWindow, parseHHMM, todayKey } from '@/utils/time';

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
  const [hRaw, mRaw] = hhmm.split(':');
  const h = parseInt(hRaw || '0', 10);
  const m = parseInt(mRaw || '0', 10);
  const suffix = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${suffix}`;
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
  const {
    theme,
    db,
    nowMs,
    startFocusSession,
    addTimetableBlock,
    updateTimetableBlock,
    deleteTimetableBlock,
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
  } = useFocusLock();
  const stats = useFocusStats();

  const [tab, setTab] = useState<PlannerTab>('today');
  const [captureOpen, setCaptureOpen] = useState(false);
  const today = todayKey();
  const { todayDay, nowMin } = useMemo(() => {
    const dt = new Date(nowMs);
    return { todayDay: dt.getDay(), nowMin: dt.getHours() * 60 + dt.getMinutes() };
  }, [nowMs]);

  // Timetable state
  const [selectedDay, setSelectedDay] = useState<number>(todayDay);
  const [ttTitle, setTtTitle] = useState('');
  const [ttStart, setTtStart] = useState('09:00');
  const [ttEnd, setTtEnd] = useState('10:00');
  const [ttCategory, setTtCategory] = useState<PlannerBlockCategory>('class');
  const [ttAutoBlock, setTtAutoBlock] = useState(true);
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
    () => {
      const dow = new Date().getDay();
      return db.timetableBlocks
        .filter((b) => b.day === dow)
        .sort((a, b) => parseHHMM(a.startTime) - parseHHMM(b.startTime));
    },
    [db.timetableBlocks]
  );

  const dayBlocks = useMemo(
    () =>
      db.timetableBlocks
        .filter((b) => b.day === selectedDay)
        .sort((a, b) => parseHHMM(a.startTime) - parseHHMM(b.startTime)),
    [db.timetableBlocks, selectedDay]
  );

  const clashes = useMemo(() => {
    const found: [TimetableBlock, TimetableBlock][] = [];
    for (let i = 0; i < dayBlocks.length; i += 1) {
      for (let j = i + 1; j < dayBlocks.length; j += 1) {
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
    () => todayBlocks.find((b) => isTimeWithinWindow(b.startTime, b.endTime, new Date(nowMs))) ?? null,
    [todayBlocks, nowMs]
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
    startFocusSession({ label, mode: 'custom', focusMin: minutes });
    router.push('/(tabs)/focus');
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
                    {(
                      db.timetableBlocks.reduce(
                        (acc, b) => acc + Math.max(0, parseHHMM(b.endTime) - parseHHMM(b.startTime)),
                        0
                      ) / 60
                    ).toFixed(1)}h
                  </Text>
                </View>
                <View style={{ width: 1, backgroundColor: theme.border }} />
                <View style={{ flex: 1, alignItems: 'center', paddingVertical: 11 }}>
                  <Text style={{ fontSize: 8, fontWeight: '800', letterSpacing: 1.1, color: theme.textMuted }}>
                    AUTO-BLOCKED
                  </Text>
                  <Text style={{ fontSize: 15, fontWeight: '900', color: theme.text, marginTop: 2, fontVariant: ['tabular-nums'] }}>
                    {db.timetableBlocks.filter((b) => b.autoBlock).length}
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
              </View>
              <Button
                title="Add Block"
                compact
                fullWidth
                icon={<Plus size={14} color={theme.primaryText} />}
                onPress={() => {
                  if (!ttTitle.trim()) return;
                  addTimetableBlock({
                    title: ttTitle.trim(),
                    day: selectedDay,
                    startTime: ttStart.trim() || '09:00',
                    endTime: ttEnd.trim() || '10:00',
                    category: ttCategory,
                    autoBlock: ttAutoBlock,
                  });
                  setTtTitle('');
                }}
                style={{ marginTop: 10 }}
              />
            </Card>

            {dayBlocks.map((b) => (
              <Card key={b.id} style={styles.rowBetween}>
                <View style={{ flex: 1 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <CalendarClock size={14} color={theme.textSecondary} />
                    <Text style={[styles.itemTitle, { color: theme.text }]}>{b.title}</Text>
                  </View>
                  <Text style={[styles.metaTxt, { color: theme.textMuted }]}>
                    {fmt12h(b.startTime)} – {fmt12h(b.endTime)} · {b.category.toUpperCase()}
                    {b.autoBlock ? ' · AUTO-BLOCK' : ''}
                  </Text>
                </View>
                <Pressable
                  onPress={() => {
                    hapticTap('light');
                    updateTimetableBlock(b.id, { autoBlock: !b.autoBlock });
                  }}
                  style={[
                    styles.miniChip,
                    {
                      backgroundColor: b.autoBlock ? theme.primary : theme.surfaceAlt,
                      borderColor: b.autoBlock ? theme.primary : theme.border,
                      marginRight: 6,
                    },
                  ]}
                >
                  <Shield size={10} color={b.autoBlock ? theme.primaryText : theme.textMuted} />
                </Pressable>
                <Pressable
                  onPress={() => {
                    hapticTap('light');
                    addTimetableBlock({
                      title: b.title,
                      day: (b.day + 1) % 7,
                      startTime: b.startTime,
                      endTime: b.endTime,
                      category: b.category,
                      autoBlock: b.autoBlock,
                    });
                  }}
                  style={[styles.miniChip, { backgroundColor: theme.surfaceAlt, borderColor: theme.border, marginRight: 6 }]}
                >
                  <Text style={{ fontSize: 10, fontWeight: '800', color: theme.textSecondary }}>
                    + {DAYS[(b.day + 1) % 7]}
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => updateTimetableBlock(b.id, { day: (b.day + 1) % 7 })}
                  style={[styles.miniChip, { backgroundColor: theme.surfaceAlt, borderColor: theme.border, marginRight: 6 }]}
                >
                  <Text style={{ fontSize: 10, fontWeight: '800', color: theme.textSecondary }}>
                    MOVE → {DAYS[(b.day + 1) % 7]}
                  </Text>
                </Pressable>
                <Pressable onPress={() => deleteTimetableBlock(b.id)} hitSlop={8}>
                  <Trash2 size={15} color={theme.textMuted} />
                </Pressable>
              </Card>
            ))}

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
                  <Card key={t.id} style={{ gap: 8 }}>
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
            <View style={styles.pairRow}>
              <Card style={{ flex: 1 }}>
                <IndexLabel index="01" label="FINISHED" />
                <Text style={[styles.bentoVal, { color: theme.text }]}>{progressStats.doneTasks}</Text>
              </Card>
              <Card style={{ flex: 1 }}>
                <IndexLabel index="02" label="PENDING" />
                <Text style={[styles.bentoVal, { color: theme.text }]}>{progressStats.pendingTasks}</Text>
              </Card>
            </View>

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
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { paddingHorizontal: Spacing.md, paddingTop: Spacing.sm },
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
