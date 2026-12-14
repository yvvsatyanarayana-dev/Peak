import React, { useMemo, useState } from 'react';
import {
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
  ArrowRight,
  BellOff,
  BookOpen,
  Briefcase,
  ChevronDown,
  ChevronUp,
  Clock,
  DatabaseBackup,
  Flame,
  Globe,
  Headphones,
  KeyRound,
  Lock,
  Mountain,
  Nfc,
  Radio,
  Search,
  Shield,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Timer,
  X,
  Zap,
} from 'lucide-react-native';
import { useFocusLock } from '@/context/FocusLockContext';
import { BentoPageHero } from '@/components/ui/BentoPageHero';
import { Card } from '@/components/ui/Card';
import { IndexLabel } from '@/components/ui/HudPrimitives';
import { Radius, Spacing } from '@/constants/theme';

type GuideCategory = 'all' | 'setup' | 'block' | 'focus' | 'rules' | 'pro' | 'labs' | 'stats';

interface GuideItem {
  id: string;
  category: Exclude<GuideCategory, 'all'>;
  title: string;
  summary: string;
  steps: string[];
  tip: string;
  route?: string;
  routeLabel?: string;
  icon: typeof Shield;
}

const CATEGORIES: { id: GuideCategory; label: string }[] = [
  { id: 'all', label: 'ALL' },
  { id: 'setup', label: 'SETUP' },
  { id: 'block', label: 'BLOCK' },
  { id: 'focus', label: 'FOCUS' },
  { id: 'rules', label: 'RULES' },
  { id: 'pro', label: 'PRO' },
  { id: 'labs', label: 'LABS' },
  { id: 'stats', label: 'STATS' },
];

const GUIDE_ITEMS: GuideItem[] = [
  // SETUP
  {
    id: 'permissions',
    category: 'setup',
    title: 'Android Permissions Setup',
    summary: 'Turn these on once so Peak can detect and block apps reliably even when closed.',
    steps: [
      'Open Settings → Peak Permissions and turn ON Accessibility (Peak Blocking Engine).',
      'Turn ON Usage Access (real-time daily limits) and Display Over Apps (the block screen).',
      'Optional: Turn ON Notification Access for the Vault and Device Admin for uninstall protection.',
    ],
    tip: 'On Samsung Android 13+, if Accessibility is greyed out, open App info → ⋮ → Allow restricted settings first.',
    route: '/settings',
    routeLabel: 'Open Settings',
    icon: ShieldCheck,
  },
  {
    id: 'onboarding-theme',
    category: 'setup',
    title: 'Theme, Haptics, Sounds & Intent',
    summary: 'Customize Peak’s look, tactile feedback, and personal focus message.',
    steps: [
      'Tap the Sun / Moon icon on Home to switch between OLED Dark and crisp Light mode.',
      'Open Settings to choose Dark / Light / System and toggle Haptics, Sounds, and Intent Prompt.',
      'Add a short personal message in Settings — it displays directly on your block screen.',
    ],
    tip: 'Pure OLED Dark saves battery on AMOLED screens.',
    route: '/settings',
    routeLabel: 'Open Settings',
    icon: Smartphone,
  },

  // BLOCK
  {
    id: 'quick-block',
    category: 'block',
    title: 'Quick Block, Tile & Widget',
    summary: 'Instantly lock all non-whitelisted apps with one tap from the dock, shade, or home screen.',
    steps: [
      'Tap the circular lightning button on the right side of the bottom dock to start or stop Quick Block.',
      'Long-press the lightning button anytime to jump straight to Rules & Automation.',
      'Add the “Peak” Quick Settings tile or Home Screen Widget for one-tap control outside the app.',
    ],
    tip: 'The ring around the lightning button fills with a live countdown while Quick Block is active.',
    route: '/(tabs)/block',
    routeLabel: 'Open Blocklist',
    icon: Zap,
  },
  {
    id: 'block-modes',
    category: 'block',
    title: 'Full Block vs Daily Limit vs Whitelist',
    summary: 'Every app in Peak uses one of 3 clear rules.',
    steps: [
      'Full Block (0m/day): Blocks the entire app immediately whenever the rule is active.',
      'Daily Limit (e.g. 45m/day): Lets you use the app until your daily time runs out, even when Peak is closed.',
      'Whitelist: Marks an app as “always allowed” — Peak never blocks it (use only for essential apps like Maps or Notes).',
    ],
    tip: 'Always leave Whitelist OFF on Instagram, Chrome, YouTube, or any app you want blocked.',
    route: '/(tabs)/block',
    routeLabel: 'Manage Apps',
    icon: Shield,
  },
  {
    id: 'reels-explore',
    category: 'block',
    title: 'Reels / Shorts & Explore Blocking',
    summary: 'Automatically exit short-video and discovery feeds while keeping useful parts of an app.',
    steps: [
      'Open Blocklist → APPS and set a Daily Limit (above 0m/day) for apps like Instagram or YouTube.',
      'Toggle REELS / SHORTS and/or EXPLORE FEED ON.',
      'Whenever you open Reels, Shorts, or Explore, Peak automatically presses Back for you.',
    ],
    tip: 'If Daily Limit is 0m/day, Full Block takes priority and blocks the whole app.',
    route: '/(tabs)/block',
    routeLabel: 'Configure Feeds',
    icon: Shield,
  },
  {
    id: 'swipe-cap',
    category: 'block',
    title: 'Swipe Cap & Screen Dim Veil',
    summary: 'Gently darkens the screen as you scroll too much, then pauses the app at your daily cap.',
    steps: [
      'Open Blocklist → APPS and tap SWIPE CAP on an app card.',
      'Peak enforces a 60-swipe daily budget for that app.',
      'After 30 swipes the screen dims progressively; at 60 swipes the app pauses automatically.',
    ],
    tip: 'Swipe counts reset automatically every midnight.',
    route: '/(tabs)/block',
    routeLabel: 'Open Blocklist',
    icon: Shield,
  },
  {
    id: 'allow-only',
    category: 'block',
    title: 'Allow-Only Mode & 24h Auto-Block',
    summary: 'Two global protection toggles at the top of Blocklist.',
    steps: [
      'Allow-Only: During Focus sessions or Quick Block, blocks every app except your Whitelisted ones (calls, SMS, keyboards, and emergency apps always stay safe).',
      '24h Auto-Block: Automatically locks brand-new apps you install for 24 hours so reinstalling cannot bypass rules.',
    ],
    tip: 'Play Store app updates are ignored — only truly new installs trigger the 24h lock.',
    route: '/(tabs)/block',
    routeLabel: 'View Switches',
    icon: ShieldCheck,
  },
  {
    id: 'web-keyword',
    category: 'block',
    title: 'Website & Keyword Blocking',
    summary: 'Blocks distracting domains and search keywords completely offline in supported browsers.',
    steps: [
      'Open Blocklist → WEB.',
      'Select Website Domain (e.g. reddit.com) or Keyword Match (e.g. shorts).',
      'Tap Add — works in Chrome, Firefox, Brave, Edge, Samsung Internet, and Opera.',
    ],
    tip: 'Keywords match URLs and search bars automatically with zero internet needed.',
    route: '/(tabs)/block?tab=web',
    routeLabel: 'Open Web Blocker',
    icon: Globe,
  },
  {
    id: 'vault',
    category: 'block',
    title: 'Notification Vault',
    summary: 'Silently holds notifications from blocked apps so pings never interrupt focus.',
    steps: [
      'Turn ON Notification Access in Android Settings once.',
      'Alerts from blocked apps are cleared from your status bar and stored in Blocklist → VAULT.',
      'Open the Vault anytime to read, Release All, or Clear held alerts.',
    ],
    tip: 'Completing a Focus session automatically releases your held notifications.',
    route: '/(tabs)/block?tab=vault',
    routeLabel: 'Open Vault',
    icon: BellOff,
  },

  // FOCUS
  {
    id: 'focus-timer',
    category: 'focus',
    title: 'Focus Timer, Pomodoro & Tasks',
    summary: 'Run timed focus or Pomodoro sessions linked to your tasks while Peak blocks distractions.',
    steps: [
      'Open the Focus tab and choose Custom Timer or Pomodoro mode.',
      'Add a task (optionally lock it to the session) and pick your focus duration.',
      'Tap Start — you’ll receive a local Android alert when focus or break ends.',
    ],
    tip: 'Completed sessions automatically add to your daily goal, streak, and reward wallet.',
    route: '/(tabs)/focus',
    routeLabel: 'Open Focus Timer',
    icon: Timer,
  },
  {
    id: 'sounds',
    category: 'focus',
    title: 'Offline Ambient Sound Synth',
    summary: 'Generates calming focus audio on-device with zero downloads or internet.',
    steps: [
      'Open Sounds from Home or the Focus screen.',
      'Tap any preset to start instant synthesized playback.',
      'Adjust volume or tap Off anytime.',
    ],
    tip: 'Runs natively with very low battery usage.',
    route: '/sounds',
    routeLabel: 'Open Sounds',
    icon: Headphones,
  },
  {
    id: 'unlock-challenges',
    category: 'focus',
    title: 'Unlock Challenges & Partner PIN',
    summary: 'Adds intentional friction before you can temporarily open a blocked app.',
    steps: [
      'On the block screen, pick Hold to Unlock (15s–120s), 3-Flashcard Unlock, Math, Typing, Steps, QR Key, or Partner PIN.',
      'Set your 4+ digit Partner PIN in Settings (saved privately on your phone).',
      'Complete the challenge to receive a short temporary unlock.',
    ],
    tip: 'Ask a friend or family member to hold your Partner PIN for maximum accountability.',
    route: '/unlock-challenge',
    routeLabel: 'Open Challenges',
    icon: KeyRound,
  },

  // RULES
  {
    id: 'rules-automation',
    category: 'rules',
    title: 'Profiles, Schedules & Smart Rules',
    summary: 'Automatically turn Peak on by clock schedule, Wi-Fi, charging, or location.',
    steps: [
      'Open Rules to create recurring Schedules (choose days, start/end times, and reminders).',
      'Build Profiles for Study, Work, or Sleep with custom lock levels.',
      'Add Smart Rules triggered by Wi-Fi network, charger state, or location arrival.',
    ],
    tip: 'All schedule reminders use offline local notifications.',
    route: '/(tabs)/rules',
    routeLabel: 'Open Rules',
    icon: Shield,
  },
  {
    id: 'lockdown',
    category: 'rules',
    title: 'Lockdown Mode & 24h Delayed Changes',
    summary: 'Stops impulsive moments from weakening your rules.',
    steps: [
      'Start a timed Lockdown to prevent deleting or disabling rules until the timer finishes.',
      'Turn ON 24h Delayed Changes so pausing or removing a rule waits 24 hours first.',
      'Combine with Settings Guard & Device Admin for strong anti-bypass protection.',
    ],
    tip: 'Start with short Lockdowns (e.g. 2 hours) until you’re comfortable with your rules.',
    route: '/(tabs)/rules',
    routeLabel: 'Open Rules',
    icon: Lock,
  },

  // PRO HUB
  {
    id: 'pro-work',
    category: 'pro',
    title: 'Projects, Timesheet & CSV Export',
    summary: 'Track deep-work hours per project and export clean offline timesheets.',
    steps: [
      'Open Pro Hub → Projects & Timesheet and add your projects.',
      'Assign focus time to each project as you work.',
      'Tap Export CSV to save or share your full timesheet offline.',
    ],
    tip: 'Great for freelancing, exam prep hours, or semester tracking.',
    route: '/pro-hub',
    routeLabel: 'Open Pro Hub',
    icon: Briefcase,
  },
  {
    id: 'pro-matrix',
    category: 'pro',
    title: 'Priority Matrix (Q1–Q4)',
    summary: 'Sort tasks by urgency and importance so you always focus on what moves the needle.',
    steps: [
      'Open Pro Hub to view the 4 quadrants: Q1 Do Now, Q2 Schedule, Q3 Delegate, Q4 Drop.',
      'Prioritize Q1 and Q2 tasks for your locked Focus sessions.',
    ],
    tip: 'Spending more time in Q2 (important, not urgent) reduces daily stress.',
    route: '/pro-hub',
    routeLabel: 'Open Matrix',
    icon: Briefcase,
  },
  {
    id: 'pro-notes-review',
    category: 'pro',
    title: 'Distraction Notepad & Daily Review',
    summary: 'Park random thoughts without leaving focus, and reflect briefly at the end of the day.',
    steps: [
      'Type any distracting thought into Distraction Notepad and tap Save to handle it later.',
      'Complete the Daily Review each night to record wins and improvements.',
    ],
    tip: 'Capturing an intrusive thought immediately stops it from pulling you into a browser.',
    route: '/pro-hub',
    routeLabel: 'Open Pro Hub',
    icon: Briefcase,
  },
  {
    id: 'anti-bypass',
    category: 'pro',
    title: 'Anti-Bypass, Parent Mode & Biometric Lock',
    summary: 'Hardens Peak against shortcuts and locks Settings & rules behind your fingerprint or PIN.',
    steps: [
      'Open Pro Hub to see your Protection Health score and toggle Settings Guard, Split-Screen Block, and In-App Browser Block.',
      'Enable Parent Mode for PIN-protected rules on a child’s device, or Fingerprint / Biometric Lock to guard Settings & rules.',
      'Tap Manage Whitelisted Apps under Minimal Launcher Apps to keep only essential apps visible during focus.',
    ],
    tip: 'Keep Device Admin enabled in Settings to discourage uninstalling during strict Lockdown.',
    route: '/pro-hub',
    routeLabel: 'Check Protection',
    icon: ShieldCheck,
  },
  {
    id: 'pro-share',
    category: 'pro',
    title: 'QR Rule Sharing, Weekly Card & Buddy Challenge',
    summary: 'Share setups offline via QR, track time bought back, and compare focus scores with a friend.',
    steps: [
      'Open Pro Hub → Share tab to share rules offline via QR or export a Progress Snapshot.',
      'Set a Time Bought Back Goal and review your Weekly Progress Card each week.',
      'Update your Buddy Challenge score locally to stay accountable with a friend.',
    ],
    tip: 'You can also edit your personal “Message From Yourself” here — it appears on your block screen.',
    route: '/pro-hub',
    routeLabel: 'Open Share Tab',
    icon: Briefcase,
  },

  // LABS (ALL 24 FEATURES)
  {
    id: 'labs-sensors',
    category: 'labs',
    title: 'Sensor Guards & Danger Hour Shield',
    summary: 'Uses on-device motion, light, and charger sensors to trigger focus automatically.',
    steps: [
      'Open Peak Labs → SENSORS to toggle Motion, Light, Walking, Pickup, and Charger Lock guards.',
      'Watch the Danger Hour Shield alert for peak distraction windows.',
    ],
    tip: 'Night Charger Lock keeps distracting apps blocked automatically while plugged in overnight.',
    route: '/futuristic',
    routeLabel: 'Open Peak Labs',
    icon: Sparkles,
  },
  {
    id: 'labs-scroll-desk',
    category: 'labs',
    title: 'Scroll Altitude, Book Key & Desk Mode',
    summary: 'Measure how far you scroll, unlock Study mode with a real book barcode, or open a clean desk clock.',
    steps: [
      'Track total distance scrolled in Scroll Altitude (or log swipes manually).',
      'Bind any real book barcode with Book Key — scan it to enter Study mode.',
      'Tap Open Desk for a distraction-free full-screen focus clock & timer.',
    ],
    tip: 'Desk Mode pairs great with a phone stand and offline ambient sounds.',
    route: '/futuristic',
    routeLabel: 'Open Peak Labs',
    icon: Clock,
  },
  {
    id: 'labs-nfc',
    category: 'labs',
    title: 'NFC Stations (Desk / Gym / Bedside)',
    summary: 'Tap a physical NFC sticker to trigger a station or unlock workflow offline.',
    steps: [
      'Open Peak Labs → SENSORS → NFC Stations.',
      'Tap Read Last NFC Tag after scanning a tag on your phone, then save it as Desk, Gym, or Bedside.',
    ],
    tip: 'If your phone has no NFC hardware, Peak disables NFC actions safely without errors.',
    route: '/futuristic',
    routeLabel: 'Open NFC Stations',
    icon: Nfc,
  },
  {
    id: 'labs-mind',
    category: 'labs',
    title: 'Flashcards, Hold-to-Unlock & Time Capsule',
    summary: 'Learn instead of doomscrolling with spaced revision, patient holds, and future-self letters.',
    steps: [
      'Add Q&A flashcards and review due cards with “Again (1d)” or “Got It”.',
      'Choose your Hold-to-Unlock duration (15s, 30s, 60s, or 120s).',
      'Seal a Time Capsule message that stays locked until you hit your focus-hour target.',
    ],
    tip: 'Due flashcards also power the 3-Flashcard Unlock option directly on the block screen.',
    route: '/futuristic',
    routeLabel: 'Open Mind Tools',
    icon: Sparkles,
  },
  {
    id: 'labs-climb',
    category: 'labs',
    title: 'Living Mountain, Day Orbit & Energy Map',
    summary: 'Visualizes your lifetime focus progress, 24-hour rhythm, and best performing hour.',
    steps: [
      'Check Living Mountain in Peak Labs and tap Set as Live Wallpaper to put your climber on your home screen.',
      'Inspect Day Orbit (24h ring), Energy Map (best hour), and Estimate Trainer to sharpen planning.',
      'Add multi-camp Summit Goals to track long-term milestones.',
    ],
    tip: 'The live wallpaper refreshes every 30s for ultra-low battery draw.',
    route: '/futuristic',
    routeLabel: 'Open Climb Tools',
    icon: Mountain,
  },
  {
    id: 'labs-rituals-ble',
    category: 'labs',
    title: 'Launchpad, Auto-Blocks, Nearby Rooms & Shutdown',
    summary: 'Start routines in one tap, study nearby offline over Bluetooth, and close each day intentionally.',
    steps: [
      'Use 2-Minute Instant Focus when starting feels hard, or Auto-Fill to schedule time blocks.',
      'Create One-Tap Launchpads for repeatable study/work setups.',
      'Start an offline Bluetooth Focus Room code to see nearby study partners, and run the Shutdown Ritual nightly to set tomorrow’s top 3 priorities.',
    ],
    tip: 'Nearby Focus Rooms require zero internet and automatically stop when you leave the screen.',
    route: '/futuristic',
    routeLabel: 'Open Ritual Tools',
    icon: Radio,
  },

  // STATS & BACKUP
  {
    id: 'student-planner',
    category: 'focus',
    title: 'Graduate Student Planner (Study Hub)',
    summary: 'Complete offline timetable, task board, research tracker, applications, and weekly progress.',
    steps: [
      'Open Study Hub from Home to see Now & Next, Top Three tasks, and one-tap Focus Start.',
      'Add classes in Timetable (with Clash Warnings, Free Slot Finder, Semester Setup, and Auto-Block).',
      'Track tasks in List or Board view with subtasks, plus Thesis chapters, Meeting Notes (1-tap Make Task), Reading List, Applications, and Skills.',
    ],
    tip: 'Timetable blocks with AUTO-BLOCK turned ON automatically lock distractions during class hours.',
    route: '/planner',
    routeLabel: 'Open Study Hub',
    icon: Timer,
  },
  {
    id: 'stats-streaks',
    category: 'stats',
    title: 'Stats, Streaks, Habits & Earn-to-Unlock',
    summary: 'Monitor real focus time, blocked attempts, daily habits, time blocks, and reward minutes.',
    steps: [
      'Open Stats to view daily goal progress, streaks, habits, and session history.',
      'Complete focus sessions to earn reward minutes in your Wallet (ratio configurable in Settings).',
      'Use a Streak Freeze to protect your streak on a recovery day.',
    ],
    tip: '100% of your numbers come from real on-device activity — no mock data or cloud tracking.',
    route: '/(tabs)/stats',
    routeLabel: 'Open Stats',
    icon: Flame,
  },
  {
    id: 'standout-stats-tools',
    category: 'stats',
    title: 'Clean Phone Grade, Radar, Receipt & Brutal Truth',
    summary: 'Live charts and insights built directly from your daily focus activity.',
    steps: [
      'Check your Daily Clean Phone Grade (S–F), 180° Discipline Gauge, 5-Axis Radar, and 28-Day Velocity Matrix in Stats.',
      'Read Weekly Brutal Truth (Worst App, Danger Hour, Best Day) and review your Intention Log Audit.',
      'Export the Executive Study Report PDF, Share your thermal Focus Receipt, or challenge a friend offline with Focus Duel QR.',
    ],
    tip: 'Missed a day? Run the Streak Recovery Quest (90m focus + 0 temp unlocks) to earn a +1 Streak Freeze.',
    route: '/(tabs)/stats',
    routeLabel: 'Open Stats',
    icon: Flame,
  },
  {
    id: 'os-smart-guards',
    category: 'setup',
    title: 'Auto-DND, Auto-Pause & Top-Used Apps',
    summary: 'Native Android OS integrations that keep Peak effortless and safe.',
    steps: [
      'Enable Auto-DND During Focus in Settings so Android Do Not Disturb turns ON during Focus/Quick Block/Auto-Block and restores your sound mode afterwards.',
      'Your Focus Timer auto-pauses and resumes during active phone calls or Maps/Waze navigation.',
      'Check Stats → Top-Used Apps Today for real Android usage with 1-tap + Block buttons.',
    ],
    tip: 'Pin your Morning Top 1 win directly on the Home screen and use + CAPTURE anywhere to dump tasks or notes fast.',
    route: '/settings',
    routeLabel: 'Open Settings',
    icon: ShieldCheck,
  },
  {
    id: 'backup',
    category: 'stats',
    title: 'Offline Backup, Restore & Reset',
    summary: 'Save or move all your Peak data securely as a private backup file.',
    steps: [
      'Open Settings → Backup & Restore.',
      'Optionally enter a passphrase to encrypt the export file.',
      'Tap Export Backup to save/share it, or Import Backup to restore on any device.',
    ],
    tip: 'Peak stores everything locally — export a backup before switching phones.',
    route: '/settings',
    routeLabel: 'Open Backup',
    icon: DatabaseBackup,
  },
];

export default function GuideScreen() {
  const router = useRouter();
  const { theme, hapticTap } = useFocusLock();
  const [category, setCategory] = useState<GuideCategory>('all');
  const [query, setQuery] = useState('');
  const [expandedId, setExpandedId] = useState<string>('permissions');

  const counts = useMemo(() => {
    const map: Record<string, number> = { block: 0, focus: 0, labs: 0, other: 0 };
    for (const g of GUIDE_ITEMS) {
      if (g.category === 'block') map.block += 1;
      else if (g.category === 'focus') map.focus += 1;
      else if (g.category === 'labs') map.labs += 1;
      else map.other += 1;
    }
    return map;
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return GUIDE_ITEMS.filter((item) => {
      if (category !== 'all' && item.category !== category) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.summary.toLowerCase().includes(q) ||
        item.tip.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        item.steps.some((s) => s.toLowerCase().includes(q))
      );
    });
  }, [category, query]);

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.bg }]} edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        showsVerticalScrollIndicator={false}
        removeClippedSubviews={Platform.OS === 'android'}
      >
        <View style={styles.header}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <View
              style={[
                styles.headerIcon,
                { backgroundColor: theme.surface, borderColor: theme.border },
              ]}
            >
              <BookOpen size={17} color={theme.text} />
            </View>
            <View>
              <IndexLabel index="HELP" label="COMPLETE MANUAL" />
              <Text style={[styles.title, { color: theme.text, marginTop: 2 }]}>APP GUIDE</Text>
            </View>
          </View>
          <Pressable
            onPress={() => {
              hapticTap('light');
              if (router.canGoBack()) router.back();
            else router.replace('/(tabs)');
            }}
            style={[styles.closeBtn, { backgroundColor: theme.surface, borderColor: theme.border }]}
          >
            <X size={18} color={theme.text} />
          </Pressable>
        </View>

        <BentoPageHero
          index="GUIDE"
          eyebrow="EVERY FEATURE COVERED"
          pillText="OFFLINE"
          headline={`${GUIDE_ITEMS.length} GUIDES`}
          subtitle="Simple step-by-step instructions for every tool in Peak"
          inverted
          stats={[
            { label: 'BLOCK', value: String(counts.block) },
            { label: 'FOCUS', value: String(counts.focus) },
            { label: 'LABS', value: String(counts.labs) },
            { label: 'MORE', value: String(counts.other) },
          ]}
        />

        {/* Quick Start 3-Step Strip */}
        <View
          style={[
            styles.quickStart,
            { backgroundColor: theme.surface, borderColor: theme.border },
          ]}
        >
          <IndexLabel index="START" label="3-STEP SETUP" />
          <View style={styles.quickRow}>
            {[
              { n: '01', label: 'Turn on Accessibility' },
              { n: '02', label: 'Add apps & leave Whitelist OFF' },
              { n: '03', label: 'Tap lightning orb to test' },
            ].map((step) => (
              <View
                key={step.n}
                style={[styles.quickCell, { backgroundColor: theme.surfaceAlt, borderColor: theme.border }]}
              >
                <Text style={[styles.quickNum, { color: theme.text }]}>{step.n}</Text>
                <Text style={[styles.quickLabel, { color: theme.textSecondary }]}>{step.label}</Text>
              </View>
            ))}
          </View>
        </View>

        {/* Search */}
        <View
          style={[
            styles.searchWrap,
            { backgroundColor: theme.surface, borderColor: theme.border },
          ]}
        >
          <Search size={15} color={theme.textMuted} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search any feature (reels, nfc, matrix, wallpaper)..."
            placeholderTextColor={theme.textMuted}
            style={[styles.searchInput, { color: theme.text }]}
          />
          {query.length > 0 && (
            <Pressable onPress={() => setQuery('')} hitSlop={8}>
              <X size={15} color={theme.textMuted} />
            </Pressable>
          )}
        </View>

        {/* Category filter bar */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.catRow}
        >
          {CATEGORIES.map((c) => {
            const active = category === c.id;
            return (
              <Pressable
                key={c.id}
                onPress={() => {
                  hapticTap('light');
                  setCategory(c.id);
                }}
                style={[
                  styles.catChip,
                  {
                    backgroundColor: active ? theme.primary : theme.surface,
                    borderColor: active ? theme.primary : theme.border,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.catLabel,
                    { color: active ? theme.primaryText : theme.textSecondary },
                  ]}
                >
                  {c.label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {/* Expandable Guide Cards */}
        <View style={{ marginTop: Spacing.sm, gap: 10 }}>
          {filtered.length === 0 ? (
            <Card style={styles.emptyCard}>
              <Text style={[styles.emptyTitle, { color: theme.text }]}>No matching guide</Text>
              <Text style={[styles.emptySub, { color: theme.textMuted }]}>
                Try searching for “block”, “whitelist”, “matrix”, “wallpaper”, or “backup”.
              </Text>
            </Card>
          ) : (
            filtered.map((item) => {
              const Icon = item.icon;
              const open = expandedId === item.id;
              return (
                <Card key={item.id} style={styles.guideCard}>
                  <Pressable
                    onPress={() => {
                      hapticTap('light');
                      setExpandedId(open ? '' : item.id);
                    }}
                    style={styles.guideHead}
                  >
                    <View
                      style={[
                        styles.guideIconBox,
                        {
                          backgroundColor: open ? theme.primary : theme.surfaceAlt,
                          borderColor: open ? theme.primary : theme.border,
                        },
                      ]}
                    >
                      <Icon size={16} color={open ? theme.primaryText : theme.text} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.catTag, { color: theme.textMuted }]}>
                        {item.category.toUpperCase()}
                      </Text>
                      <Text style={[styles.guideTitle, { color: theme.text }]}>
                        {item.title}
                      </Text>
                    </View>
                    {open ? (
                      <ChevronUp size={18} color={theme.textSecondary} />
                    ) : (
                      <ChevronDown size={18} color={theme.textMuted} />
                    )}
                  </Pressable>

                  <Text style={[styles.guideSummary, { color: theme.textSecondary }]}>
                    {item.summary}
                  </Text>

                  {open && (
                    <View style={[styles.guideBody, { borderTopColor: theme.border }]}>
                      <Text style={[styles.subHeading, { color: theme.textMuted }]}>
                        HOW TO USE
                      </Text>
                      {item.steps.map((step, idx) => (
                        <View key={idx} style={styles.stepRow}>
                          <View
                            style={[
                              styles.stepBadge,
                              { backgroundColor: theme.surfaceAlt, borderColor: theme.border },
                            ]}
                          >
                            <Text style={[styles.stepNum, { color: theme.text }]}>
                              {idx + 1}
                            </Text>
                          </View>
                          <Text style={[styles.stepText, { color: theme.text }]}>{step}</Text>
                        </View>
                      ))}

                      <View
                        style={[
                          styles.tipBox,
                          { backgroundColor: theme.surfaceAlt, borderColor: theme.border },
                        ]}
                      >
                        <Text style={[styles.tipLabel, { color: theme.textMuted }]}>TIP</Text>
                        <Text style={[styles.tipText, { color: theme.textSecondary }]}>
                          {item.tip}
                        </Text>
                      </View>

                      {item.route && (
                        <Pressable
                          onPress={() => {
                            hapticTap('light');
                            router.push(item.route as never);
                          }}
                          style={[styles.jumpBtn, { backgroundColor: theme.primary }]}
                        >
                          <Text style={[styles.jumpTxt, { color: theme.primaryText }]}>
                            {item.routeLabel ?? 'Open Feature'}
                          </Text>
                          <ArrowRight size={15} color={theme.primaryText} />
                        </Pressable>
                      )}
                    </View>
                  )}
                </Card>
              );
            })
          )}
        </View>

        <View style={{ height: 48 }} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { paddingHorizontal: Spacing.md, paddingTop: Spacing.sm },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: Spacing.md,
  },
  headerIcon: {
    width: 36,
    height: 36,
    borderRadius: 11,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { fontSize: 19, fontWeight: '900', letterSpacing: 2 },
  closeBtn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickStart: {
    marginTop: 12,
    padding: 14,
    borderRadius: Radius.lg,
    borderWidth: 1,
  },
  quickRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 10,
  },
  quickCell: {
    flex: 1,
    padding: 10,
    borderRadius: 12,
    borderWidth: 1,
  },
  quickNum: { fontSize: 15, fontWeight: '900', fontVariant: ['tabular-nums'] },
  quickLabel: { fontSize: 11, fontWeight: '600', marginTop: 4, lineHeight: 15 },
  searchWrap: {
    marginTop: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    height: 44,
    borderRadius: 12,
    borderWidth: 1,
  },
  searchInput: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
    paddingVertical: 0,
  },
  catRow: {
    gap: 8,
    paddingVertical: 12,
  },
  catChip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
  },
  catLabel: { fontSize: 11, fontWeight: '800', letterSpacing: 0.9 },
  guideCard: { padding: 14 },
  guideHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  guideIconBox: {
    width: 36,
    height: 36,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  catTag: { fontSize: 9, fontWeight: '800', letterSpacing: 1.1 },
  guideTitle: { fontSize: 15, fontWeight: '800', marginTop: 1 },
  guideSummary: { fontSize: 13, lineHeight: 19, marginTop: 10 },
  guideBody: {
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: 1,
  },
  subHeading: { fontSize: 10, fontWeight: '800', letterSpacing: 1.2, marginBottom: 8 },
  stepRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, marginBottom: 8 },
  stepBadge: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  stepNum: { fontSize: 11, fontWeight: '800', fontVariant: ['tabular-nums'] },
  stepText: { flex: 1, fontSize: 13, lineHeight: 19 },
  tipBox: {
    marginTop: 6,
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
  },
  tipLabel: { fontSize: 9, fontWeight: '900', letterSpacing: 1.2 },
  tipText: { fontSize: 12, lineHeight: 17, marginTop: 3 },
  jumpBtn: {
    marginTop: 12,
    height: 40,
    borderRadius: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  jumpTxt: { fontSize: 12, fontWeight: '800', letterSpacing: 0.4 },
  emptyCard: { alignItems: 'center', paddingVertical: 28 },
  emptyTitle: { fontSize: 15, fontWeight: '800' },
  emptySub: { fontSize: 12, marginTop: 4, textAlign: 'center' },
});
