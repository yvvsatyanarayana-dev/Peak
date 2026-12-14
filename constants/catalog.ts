export interface AppTemplate {
  name: string;
  identifier: string;
  category: string;
  supportsReels: boolean;
  supportsExplore: boolean;
  suggestedLimitMin: number;
}

// Reference catalog for optional one-tap selection (Android package IDs & section capabilities).
// None of these are pre-inserted into the user's database.
export const ANDROID_APP_CATALOG: AppTemplate[] = [
  { name: 'Instagram', identifier: 'com.instagram.android', category: 'Social', supportsReels: true, supportsExplore: true, suggestedLimitMin: 30 },
  { name: 'YouTube', identifier: 'com.google.android.youtube', category: 'Video', supportsReels: true, supportsExplore: true, suggestedLimitMin: 45 },
  { name: 'TikTok', identifier: 'com.zhiliaoapp.musically', category: 'Short Video', supportsReels: true, supportsExplore: true, suggestedLimitMin: 20 },
  { name: 'X (Twitter)', identifier: 'com.twitter.android', category: 'Social', supportsReels: false, supportsExplore: true, suggestedLimitMin: 25 },
  { name: 'Reddit', identifier: 'com.reddit.frontpage', category: 'Social', supportsReels: false, supportsExplore: true, suggestedLimitMin: 25 },
  { name: 'Snapchat', identifier: 'com.snapchat.android', category: 'Social', supportsReels: true, supportsExplore: true, suggestedLimitMin: 20 },
  { name: 'Facebook', identifier: 'com.facebook.katana', category: 'Social', supportsReels: true, supportsExplore: true, suggestedLimitMin: 25 },
  { name: 'Netflix', identifier: 'com.netflix.mediaclient', category: 'Streaming', supportsReels: false, supportsExplore: false, suggestedLimitMin: 60 },
  { name: 'Twitch', identifier: 'tv.twitch.android.app', category: 'Streaming', supportsReels: false, supportsExplore: true, suggestedLimitMin: 45 },
  { name: 'Discord', identifier: 'com.discord', category: 'Messaging', supportsReels: false, supportsExplore: false, suggestedLimitMin: 40 },
  { name: 'Chrome', identifier: 'com.android.chrome', category: 'Browser', supportsReels: false, supportsExplore: false, suggestedLimitMin: 0 },
  { name: 'Pinterest', identifier: 'com.pinterest', category: 'Social', supportsReels: false, supportsExplore: true, suggestedLimitMin: 20 },
];

export const SAFE_EMERGENCY_PACKAGES = [
  'com.android.dialer',
  'com.google.android.dialer',
  'com.android.phone',
  'com.android.mms',
  'com.google.android.apps.messaging',
  'com.android.emergency',
  'com.android.settings',
];

export const TYPING_CHALLENGE_PARAGRAPHS = [
  'Discipline is choosing between what I want right now and what I want most. A single mindful pause protects hours of deep work and keeps my momentum intact.',
  'My attention is finite and valuable. Before unlocking this distraction, I pause to verify that opening it serves a clear purpose rather than an automatic impulse.',
  'Small consistent choices shape every day. Stepping away from endless scrolling frees time for learning, building meaningful projects, and resting well.',
  'Focus grows stronger every time I decline an unnecessary interruption. Returning to my current task keeps my daily goal and streak completely safe.',
];

export const INTENT_REASONS = [
  'Work / Study lookup',
  'Reply to an important message',
  'Check a specific update',
  'Planned break',
  'Boredom / Habit',
];

export const BADGE_DEFINITIONS = [
  { id: 'first_session', title: 'First Spark', description: 'Complete your first focus session', threshold: 1, metric: 'sessions' as const, color: '#FFFFFF' },
  { id: 'streak_3', title: '3-Day Flame', description: 'Keep a 3-day focus streak alive', threshold: 3, metric: 'streak' as const, color: '#FFFFFF' },
  { id: 'streak_7', title: 'Unbreakable Week', description: 'Reach a 7-day focus streak', threshold: 7, metric: 'streak' as const, color: '#FFFFFF' },
  { id: 'streak_30', title: 'Deep Master', description: 'Maintain a 30-day focus streak', threshold: 30, metric: 'streak' as const, color: '#FFFFFF' },
  { id: 'saved_60', title: 'Hour Reclaimed', description: 'Resist distractions to save 60 min', threshold: 60, metric: 'savedMin' as const, color: '#FFFFFF' },
  { id: 'focus_300', title: 'Deep Work Club', description: 'Log 5 hours of completed focus', threshold: 300, metric: 'focusMin' as const, color: '#FFFFFF' },
  { id: 'blocks_10', title: 'Shield Bearer', description: 'Deflect 10 blocked attempts', threshold: 10, metric: 'deflected' as const, color: '#FFFFFF' },
];
