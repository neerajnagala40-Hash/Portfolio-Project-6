// Design tokens (pure JS, no React): colours, spacing, type, radii.
// Every text/background pair used in the UI is listed in CONTRAST_PAIRS and
// checked by tests/contrast.test.js against WCAG AA (4.5:1 text, 3:1 borders
// and graphics), a lesson carried over from Projects 1–5.
export const colors = {
  bg: '#f4f6f5',
  surface: '#ffffff',
  column: '#e7ecea',
  text: '#1c2a27',
  textMuted: '#4a5a56',
  border: '#788a85',
  borderSubtle: '#d3dbd8',
  primary: '#0f766e',
  primaryHover: '#115e59',
  primaryText: '#ffffff',
  primarySoft: '#ccfbf1',
  accent: '#fbbf24',
  danger: '#b91c1c',
  dangerSoft: '#fee2e2',
  success: '#166534',
  successSoft: '#dcfce7',
  warning: '#854d0e',
  warningSoft: '#fef3c7',
  focus: '#0f766e',
  overlay: 'rgba(17, 24, 39, 0.55)'
};

// Place categories → readable pairs (shown with a word, never colour alone).
export const categoryColors = {
  sight: { bg: '#dbeafe', fg: '#1e40af' },
  museum: { bg: '#ede9fe', fg: '#5b21b6' },
  food: { bg: '#ffedd5', fg: '#9a3412' },
  nature: { bg: '#dcfce7', fg: '#166534' },
  shopping: { bg: '#fce7f3', fg: '#9d174d' },
  nightlife: { bg: '#e0e7ff', fg: '#3730a3' },
  activity: { bg: '#ccfbf1', fg: '#115e59' },
  hotel: { bg: '#fef3c7', fg: '#854d0e' },
  transport: { bg: '#e5e7eb', fg: '#374151' },
  other: { bg: '#e5e7eb', fg: '#374151' }
};

// 1 must see, 2 would like to, 3 if there's time.
export const priorityColors = {
  1: { bg: '#fee2e2', fg: '#991b1b' },
  2: { bg: '#dbeafe', fg: '#1e40af' },
  3: { bg: '#e5e7eb', fg: '#374151' }
};

export const theme = {
  colors,
  categoryColors,
  priorityColors,
  font: {
    body: "system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif",
    mono: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace"
  },
  space: function space(n) { return `${n * 4}px`; },
  radius: { sm: '4px', md: '8px', lg: '12px', pill: '999px' },
  shadow: { card: '0 1px 2px rgba(17, 24, 39, 0.12)', raised: '0 8px 24px rgba(17, 24, 39, 0.18)' },
  breakpoints: { sm: '480px', md: '768px', lg: '1024px', xl: '1440px' }
};

// [foreground, background, minimum ratio, where it's used]
export const CONTRAST_PAIRS = [
  [colors.text, colors.bg, 4.5, 'body text on page'],
  [colors.text, colors.surface, 4.5, 'text on cards and dialogs'],
  [colors.text, colors.column, 4.5, 'text on day columns'],
  [colors.textMuted, colors.surface, 4.5, 'secondary text on cards'],
  [colors.textMuted, colors.column, 4.5, 'secondary text on day columns'],
  [colors.textMuted, colors.bg, 4.5, 'secondary text on page'],
  [colors.primary, colors.surface, 4.5, 'links on white'],
  [colors.primary, colors.bg, 4.5, 'links on page'],
  [colors.primaryText, colors.primary, 4.5, 'primary button'],
  [colors.primaryText, colors.primaryHover, 4.5, 'primary button hover'],
  [colors.primaryHover, colors.primarySoft, 4.5, 'selected item text'],
  [colors.danger, colors.surface, 4.5, 'error text'],
  [colors.danger, colors.dangerSoft, 4.5, 'error banner'],
  [colors.primaryText, colors.danger, 4.5, 'danger button'],
  [colors.success, colors.successSoft, 4.5, 'success banner, money owed to you'],
  [colors.success, colors.surface, 4.5, 'positive balance on white'],
  [colors.warning, colors.warningSoft, 4.5, 'warning banner'],
  [colors.border, colors.surface, 3, 'input borders'],
  [colors.border, colors.column, 3, 'input borders on day columns'],
  [colors.focus, colors.surface, 3, 'focus ring on white'],
  [colors.focus, colors.column, 3, 'focus ring on day columns'],
  [colors.focus, colors.bg, 3, 'focus ring on page'],
  [colors.text, colors.accent, 4.5, 'text on the accent (route stops)'],
  [colors.primary, colors.column, 3, 'budget bar: on track'],
  [colors.warning, colors.column, 3, 'budget bar: close to the budget'],
  [colors.danger, colors.column, 3, 'budget bar: over budget'],
  ...Object.entries(categoryColors).map(function category([name, pair]) { return [pair.fg, pair.bg, 4.5, `category ${name}`]; }),
  ...Object.entries(priorityColors).map(function priority([name, pair]) { return [pair.fg, pair.bg, 4.5, `priority ${name}`]; })
];
