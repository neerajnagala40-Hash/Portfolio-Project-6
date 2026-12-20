import { createGlobalStyle } from 'styled-components';
import { categoryColors, priorityColors } from './theme.js';

// Category and priority colours as CSS variables: badges read them by name,
// and the same values are contrast-tested in theme.js.
const variables = [
  ...Object.entries(categoryColors).map(function category([name, pair]) { return `--cat-${name}-bg: ${pair.bg}; --cat-${name}-fg: ${pair.fg};`; }),
  ...Object.entries(priorityColors).map(function priority([name, pair]) { return `--prio-${name}-bg: ${pair.bg}; --prio-${name}-fg: ${pair.fg};`; })
].join(' ');

// One visible focus style for everything (lesson from Projects 1–4), shown
// for keyboard users (:focus-visible), not on every mouse click.
const GlobalStyle = createGlobalStyle`
  *, *::before, *::after { box-sizing: border-box; }
  html { -webkit-text-size-adjust: 100%; }
  :root { ${variables} }
  body {
    margin: 0;
    font-family: ${function font(p) { return p.theme.font.body; }};
    font-size: 16px;
    line-height: 1.5;
    color: ${function text(p) { return p.theme.colors.text; }};
    background: ${function bg(p) { return p.theme.colors.bg; }};
  }
  h1, h2, h3, h4 { line-height: 1.25; margin: 0 0 0.5em; }
  a { color: ${function link(p) { return p.theme.colors.primary; }}; }
  a:hover { color: ${function linkHover(p) { return p.theme.colors.primaryHover; }}; }
  button, input, select, textarea { font: inherit; color: inherit; }
  :focus-visible {
    outline: 3px solid ${function focus(p) { return p.theme.colors.focus; }};
    outline-offset: 2px;
  }
  .visually-hidden {
    position: absolute !important; width: 1px; height: 1px; padding: 0; margin: -1px;
    overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; border: 0;
  }
  @media (prefers-reduced-motion: reduce) {
    *, *::before, *::after { animation-duration: 0.01ms !important; transition-duration: 0.01ms !important; }
  }
`;

export default GlobalStyle;
