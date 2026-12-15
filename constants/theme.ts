export type ThemeMode = 'dark' | 'light' | 'system';

export interface FocusTheme {
  isDark: boolean;
  bg: string;
  bgElevated: string;
  surface: string;
  surfaceAlt: string;
  surfacePressed: string;
  border: string;
  borderStrong: string;
  text: string;
  textSecondary: string;
  textMuted: string;
  // Monochrome semantic tokens — zero AI-slop neon/indigo gradients
  primary: string;        // solid white on dark, solid black on light
  primarySoft: string;    // subtle translucent tint
  primaryText: string;    // inverted ink on primary surface
  accent: string;         // high-contrast ink
  emerald: string;        // active monochrome indicator (pure white/black)
  emeraldSoft: string;
  amber: string;          // muted silver-gray
  amberSoft: string;
  danger: string;         // restrained signal red only for destructive/lockdown
  dangerSoft: string;
  cyan: string;           // neutral crisp slate
  cyanSoft: string;
  violet: string;         // neutral silver
  violetSoft: string;
  tabBarBg: string;
  tabBarBorder: string;
  shadowColor: string;
}

export const DarkTheme: FocusTheme = {
  isDark: true,
  // Machined Obsidian OLED palette — true #000000 canvas, neutral carbon elevation, crisp silver inks
  bg: '#000000',
  bgElevated: '#080809',
  surface: '#0C0C0E',
  surfaceAlt: '#141417',
  surfacePressed: '#1E1E23',
  border: '#1F1F24',
  borderStrong: '#32323A',
  text: '#FAFAFA',
  textSecondary: '#C4C4CC',
  textMuted: '#8E8E98',
  primary: '#FFFFFF',
  primarySoft: 'rgba(255, 255, 255, 0.11)',
  primaryText: '#000000',
  accent: '#FFFFFF',
  emerald: '#FFFFFF',
  emeraldSoft: 'rgba(255, 255, 255, 0.09)',
  amber: '#E4E4E7',
  amberSoft: 'rgba(228, 228, 231, 0.10)',
  danger: '#F04444',
  dangerSoft: 'rgba(240, 68, 68, 0.14)',
  cyan: '#E4E4E7',
  cyanSoft: 'rgba(228, 228, 231, 0.09)',
  violet: '#A8A8B2',
  violetSoft: 'rgba(168, 168, 178, 0.10)',
  tabBarBg: '#09090B',
  tabBarBorder: '#24242A',
  shadowColor: '#000000',
};

export const LightTheme: FocusTheme = {
  isDark: false,
  bg: '#F4F4F5',
  bgElevated: '#FAFAFA',
  surface: '#FFFFFF',
  surfaceAlt: '#F0F0F2',
  surfacePressed: '#E4E4E7',
  border: '#E4E4E7',
  borderStrong: '#D4D4D8',
  text: '#09090B',
  textSecondary: '#52525B',
  textMuted: '#71717A',
  primary: '#09090B',
  primarySoft: 'rgba(9, 9, 11, 0.08)',
  primaryText: '#FFFFFF',
  accent: '#09090B',
  emerald: '#09090B',
  emeraldSoft: 'rgba(9, 9, 11, 0.07)',
  amber: '#52525B',
  amberSoft: 'rgba(82, 82, 91, 0.08)',
  danger: '#DC2626',
  dangerSoft: 'rgba(220, 38, 38, 0.09)',
  cyan: '#27272A',
  cyanSoft: 'rgba(39, 39, 42, 0.07)',
  violet: '#52525B',
  violetSoft: 'rgba(82, 82, 91, 0.07)',
  tabBarBg: '#FFFFFF',
  tabBarBorder: '#E4E4E7',
  shadowColor: '#000000',
};

export const Spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
} as const;

export const Radius = {
  sm: 12,
  md: 16,
  lg: 22,
  xl: 28,
  pill: 999,
} as const;
