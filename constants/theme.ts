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
  bgElevated: '#070708',
  surface: '#0B0B0D',
  surfaceAlt: '#131316',
  surfacePressed: '#1D1D22',
  border: '#1E1E24',
  borderStrong: '#34343E',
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
  lg: 24,
  xl: 30,
  pill: 999,
} as const;

export type AccentPresetId =
  | 'white'
  | 'crimson'
  | 'coral'
  | 'amber'
  | 'lime'
  | 'emerald'
  | 'teal'
  | 'cyan'
  | 'cobalt'
  | 'indigo'
  | 'violet'
  | 'magenta'
  | 'rose'
  | 'slate'
  | 'custom';

export interface AccentPresetSpec {
  id: AccentPresetId;
  label: string;
  shortLabel: string;
  darkPrimary: string;
  darkPrimaryText: string;
  darkAccent: string;
  lightPrimary: string;
  lightPrimaryText: string;
  lightAccent: string;
  softRgb: string;
}

export const ACCENT_PRESETS: readonly AccentPresetSpec[] = [
  {
    id: 'white',
    label: 'Pure',
    shortLabel: 'PURE',
    darkPrimary: '#FFFFFF',
    darkPrimaryText: '#000000',
    darkAccent: '#FFFFFF',
    lightPrimary: '#09090B',
    lightPrimaryText: '#FFFFFF',
    lightAccent: '#09090B',
    softRgb: '255,255,255',
  },
  {
    id: 'emerald',
    label: 'Emerald',
    shortLabel: 'EMERALD',
    darkPrimary: '#10B981',
    darkPrimaryText: '#03150E',
    darkAccent: '#34D399',
    lightPrimary: '#059669',
    lightPrimaryText: '#FFFFFF',
    lightAccent: '#047857',
    softRgb: '16,185,129',
  },
  {
    id: 'cyan',
    label: 'Ice',
    shortLabel: 'ICE',
    darkPrimary: '#38BDF8',
    darkPrimaryText: '#04121C',
    darkAccent: '#7DD3FC',
    lightPrimary: '#0284C7',
    lightPrimaryText: '#FFFFFF',
    lightAccent: '#0369A1',
    softRgb: '56,189,248',
  },
  {
    id: 'amber',
    label: 'Amber',
    shortLabel: 'AMBER',
    darkPrimary: '#F59E0B',
    darkPrimaryText: '#1A1002',
    darkAccent: '#FBBF24',
    lightPrimary: '#D97706',
    lightPrimaryText: '#FFFFFF',
    lightAccent: '#B45309',
    softRgb: '245,158,11',
  },
  {
    id: 'crimson',
    label: 'Crimson',
    shortLabel: 'CRIMSON',
    darkPrimary: '#EF4444',
    darkPrimaryText: '#FFFFFF',
    darkAccent: '#F87171',
    lightPrimary: '#DC2626',
    lightPrimaryText: '#FFFFFF',
    lightAccent: '#B91C1C',
    softRgb: '239,68,68',
  },
  {
    id: 'cobalt',
    label: 'Cobalt',
    shortLabel: 'COBALT',
    darkPrimary: '#3B82F6',
    darkPrimaryText: '#FFFFFF',
    darkAccent: '#60A5FA',
    lightPrimary: '#2563EB',
    lightPrimaryText: '#FFFFFF',
    lightAccent: '#1D4ED8',
    softRgb: '59,130,246',
  },
  {
    id: 'indigo',
    label: 'Indigo',
    shortLabel: 'INDIGO',
    darkPrimary: '#818CF8',
    darkPrimaryText: '#0B0D24',
    darkAccent: '#A5B4FC',
    lightPrimary: '#4F46E5',
    lightPrimaryText: '#FFFFFF',
    lightAccent: '#4338CA',
    softRgb: '129,140,248',
  },
  {
    id: 'violet',
    label: 'Violet',
    shortLabel: 'VIOLET',
    darkPrimary: '#A855F7',
    darkPrimaryText: '#FFFFFF',
    darkAccent: '#C084FC',
    lightPrimary: '#7C3AED',
    lightPrimaryText: '#FFFFFF',
    lightAccent: '#6D28D9',
    softRgb: '168,85,247',
  },
  {
    id: 'rose',
    label: 'Rose',
    shortLabel: 'ROSE',
    darkPrimary: '#FB7185',
    darkPrimaryText: '#1F060C',
    darkAccent: '#FDA4AF',
    lightPrimary: '#E11D48',
    lightPrimaryText: '#FFFFFF',
    lightAccent: '#BE123C',
    softRgb: '251,113,133',
  },
  {
    id: 'teal',
    label: 'Teal',
    shortLabel: 'TEAL',
    darkPrimary: '#14B8A6',
    darkPrimaryText: '#021715',
    darkAccent: '#2DD4BF',
    lightPrimary: '#0D9488',
    lightPrimaryText: '#FFFFFF',
    lightAccent: '#0F766E',
    softRgb: '20,184,166',
  },
  {
    id: 'coral',
    label: 'Coral',
    shortLabel: 'CORAL',
    darkPrimary: '#FB923C',
    darkPrimaryText: '#1F0B02',
    darkAccent: '#FDBA74',
    lightPrimary: '#EA580C',
    lightPrimaryText: '#FFFFFF',
    lightAccent: '#C2410C',
    softRgb: '249,115,22',
  },
  {
    id: 'lime',
    label: 'Lime',
    shortLabel: 'LIME',
    darkPrimary: '#A3E635',
    darkPrimaryText: '#0F1A03',
    darkAccent: '#BEF264',
    lightPrimary: '#65A30D',
    lightPrimaryText: '#FFFFFF',
    lightAccent: '#4D7C0F',
    softRgb: '132,204,22',
  },
  {
    id: 'magenta',
    label: 'Magenta',
    shortLabel: 'MAGENTA',
    darkPrimary: '#E879F9',
    darkPrimaryText: '#1E0424',
    darkAccent: '#F0ABFC',
    lightPrimary: '#C026D3',
    lightPrimaryText: '#FFFFFF',
    lightAccent: '#A21CAF',
    softRgb: '217,70,239',
  },
  {
    id: 'slate',
    label: 'Graphite',
    shortLabel: 'GRAPHITE',
    darkPrimary: '#94A3B8',
    darkPrimaryText: '#090D14',
    darkAccent: '#CBD5E1',
    lightPrimary: '#475569',
    lightPrimaryText: '#FFFFFF',
    lightAccent: '#334155',
    softRgb: '148,163,184',
  },
] as const;

function hexToRgbTuple(hex: string): [number, number, number] | null {
  const clean = hex.replace('#', '').trim();
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return null;
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function contrastInkForHex(hex: string): string {
  const rgb = hexToRgbTuple(hex);
  if (!rgb) return '#FFFFFF';
  const [r, g, b] = rgb.map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return luminance > 0.38 ? '#09090B' : '#FFFFFF';
}

export function applyAccentPreset(
  base: FocusTheme,
  presetId?: AccentPresetId,
  customHex?: string | null
): FocusTheme {
  const id = presetId ?? 'white';
  if (id === 'custom' && customHex) {
    const rgb = hexToRgbTuple(customHex);
    if (rgb) {
      const softRgb = `${rgb[0]},${rgb[1]},${rgb[2]}`;
      const soft = `rgba(${softRgb},${base.isDark ? 0.14 : 0.11})`;
      return {
        ...base,
        primary: customHex,
        primaryText: contrastInkForHex(customHex),
        primarySoft: soft,
        accent: customHex,
        emerald: customHex,
        emeraldSoft: soft,
        borderStrong: base.isDark ? `rgba(${softRgb},0.34)` : `rgba(${softRgb},0.30)`,
      };
    }
  }
  if (id === 'white') return base;
  const spec = ACCENT_PRESETS.find((p) => p.id === id);
  if (!spec) return base;
  const primary = base.isDark ? spec.darkPrimary : spec.lightPrimary;
  const primaryText = base.isDark ? spec.darkPrimaryText : spec.lightPrimaryText;
  const accent = base.isDark ? spec.darkAccent : spec.lightAccent;
  const soft = `rgba(${spec.softRgb},${base.isDark ? 0.14 : 0.11})`;
  return {
    ...base,
    primary,
    primaryText,
    primarySoft: soft,
    accent,
    emerald: primary,
    emeraldSoft: soft,
    borderStrong: base.isDark ? `rgba(${spec.softRgb},0.34)` : `rgba(${spec.softRgb},0.30)`,
  };
}

export type CardDensity = 'compact' | 'standard' | 'spacious';

export interface DensityTokens {
  cardPad: number;
  cellPad: number;
  cardRadius: number;
  controlRadius: number;
  screenPadH: number;
  heroPadH: number;
  heroPadV: number;
  heroFontSize: number;
  footerPadV: number;
  rowPadV: number;
  sectionGapTop: number;
  sectionGapBottom: number;
  listGap: number;
}

const DENSITY_PRESETS: Record<CardDensity, DensityTokens> = {
  compact: {
    cardPad: 12,
    cellPad: 10,
    cardRadius: 16,
    controlRadius: 10,
    screenPadH: 10,
    heroPadH: 14,
    heroPadV: 12,
    heroFontSize: 40,
    footerPadV: 8,
    rowPadV: 7,
    sectionGapTop: 16,
    sectionGapBottom: 7,
    listGap: 7,
  },
  standard: {
    cardPad: 18,
    cellPad: 14,
    cardRadius: 22,
    controlRadius: 12,
    screenPadH: 12,
    heroPadH: 20,
    heroPadV: 17,
    heroFontSize: 46,
    footerPadV: 11,
    rowPadV: 10,
    sectionGapTop: 24,
    sectionGapBottom: 10,
    listGap: 11,
  },
  spacious: {
    cardPad: 22,
    cellPad: 17,
    cardRadius: 28,
    controlRadius: 15,
    screenPadH: 18,
    heroPadH: 24,
    heroPadV: 21,
    heroFontSize: 52,
    footerPadV: 14,
    rowPadV: 13,
    sectionGapTop: 30,
    sectionGapBottom: 13,
    listGap: 15,
  },
};

export function getDensityTokens(density: CardDensity = 'standard'): DensityTokens {
  return DENSITY_PRESETS[density] ?? DENSITY_PRESETS.standard;
}
