import type { LoginStyleId, NavStyleId, ThemeId } from '../shared/types.ts';

export interface ThemeOption {
  id: ThemeId;
  name: string;
  description: string;
  canvas: string;
  surface: string;
  accent: string;
  text: string;
}

export const THEME_OPTIONS: ThemeOption[] = [
  {
    id: 'midnight-dark',
    name: 'Midnight Dark',
    description: 'Deep slate canvas with balanced cobalt controls.',
    canvas: '#0b0f17',
    surface: '#111827',
    accent: '#6366f1',
    text: '#f1f5f9',
  },
  {
    id: 'royal-indigo',
    name: 'Royal Indigo',
    description: 'Rich indigo-navy workspace for executive operations.',
    canvas: '#0e1026',
    surface: '#151936',
    accent: '#818cf8',
    text: '#eef0ff',
  },
  {
    id: 'emerald-slate',
    name: 'Emerald Slate',
    description: 'Grounded charcoal-forest tones with crisp emerald actions.',
    canvas: '#0a1211',
    surface: '#101c1a',
    accent: '#10b981',
    text: '#ecfdf5',
  },
  {
    id: 'classic-light',
    name: 'Classic Light',
    description: 'Bright paper canvas with high-contrast slate typography.',
    canvas: '#f4f6f9',
    surface: '#ffffff',
    accent: '#1d4ed8',
    text: '#0f172a',
  },
];

export interface LoginStyleOption {
  id: LoginStyleId;
  name: string;
  description: string;
}

export const LOGIN_STYLE_OPTIONS: LoginStyleOption[] = [
  {
    id: 'split-screen',
    name: 'Split Screen Brand Panel',
    description: 'Editorial visual left panel paired with clean sign-in form.',
  },
  {
    id: 'glassmorphism',
    name: 'Centered Glassmorphism Card',
    description: 'Translucent frosted surface centered over soft depth layers.',
  },
  {
    id: 'minimal-clean',
    name: 'Minimal Clean',
    description: 'Quiet single-column typography with zero distractions.',
  },
  {
    id: 'full-bleed-gradient',
    name: 'Full-Bleed Gradient',
    description: 'Atmospheric edge-to-edge gradient with crisp auth panel.',
  },
];

export interface NavStyleOption {
  id: NavStyleId;
  name: string;
  description: string;
}

export const NAV_STYLE_OPTIONS: NavStyleOption[] = [
  {
    id: 'left-collapsible',
    name: 'Left Collapsible Sidebar',
    description: 'Full navigation rail that collapses smoothly for wide tables.',
  },
  {
    id: 'top-horizontal',
    name: 'Top Horizontal Navbar',
    description: 'Single-row header navigation maximizing horizontal workspace.',
  },
  {
    id: 'compact-rail',
    name: 'Compact Icon Rail Sidebar',
    description: 'Slim 72px icon column built for high-density tracking views.',
  },
];

export const TIMEZONES: string[] = [
  'UTC',
  'America/New_York',
  'America/Chicago',
  'America/Los_Angeles',
  'America/Sao_Paulo',
  'Europe/London',
  'Europe/Berlin',
  'Europe/Madrid',
  'Asia/Dubai',
  'Asia/Kolkata',
  'Asia/Singapore',
  'Asia/Tokyo',
  'Australia/Sydney',
];
