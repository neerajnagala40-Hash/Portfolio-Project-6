import styled, { css } from 'styled-components';

// variant: primary | secondary | danger | ghost; size: md | sm.
const variants = {
  primary: css`
    background: ${function bg(p) { return p.theme.colors.primary; }};
    color: ${function fg(p) { return p.theme.colors.primaryText; }};
    border-color: ${function border(p) { return p.theme.colors.primary; }};
    &:hover:not(:disabled) { background: ${function hover(p) { return p.theme.colors.primaryHover; }}; }
  `,
  secondary: css`
    background: ${function bg(p) { return p.theme.colors.surface; }};
    color: ${function fg(p) { return p.theme.colors.text; }};
    border-color: ${function border(p) { return p.theme.colors.border; }};
    &:hover:not(:disabled) { background: ${function hover(p) { return p.theme.colors.bg; }}; }
  `,
  danger: css`
    background: ${function bg(p) { return p.theme.colors.danger; }};
    color: #ffffff;
    border-color: ${function border(p) { return p.theme.colors.danger; }};
    &:hover:not(:disabled) { filter: brightness(0.9); }
  `,
  ghost: css`
    background: transparent;
    color: ${function fg(p) { return p.theme.colors.text; }};
    border-color: transparent;
    &:hover:not(:disabled) { background: rgba(17, 24, 39, 0.08); }
  `
};

const Button = styled.button.attrs(function defaults(props) { return { type: props.type || 'button' }; })`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-height: ${function height(p) { return p.$size === 'sm' ? '32px' : '40px'; }};
  padding: ${function padding(p) { return p.$size === 'sm' ? '4px 10px' : '8px 16px'; }};
  font-size: ${function size(p) { return p.$size === 'sm' ? '14px' : '16px'; }};
  font-weight: 600;
  border: 1px solid;
  border-radius: ${function radius(p) { return p.theme.radius.md; }};
  cursor: pointer;
  white-space: nowrap;
  ${function variant(p) { return variants[p.$variant || 'primary']; }}
  &:disabled { opacity: 0.6; cursor: not-allowed; }
`;

export default Button;
