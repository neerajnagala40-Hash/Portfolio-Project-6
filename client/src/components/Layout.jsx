import styled from 'styled-components';

export const Page = styled.main`
  width: 100%;
  max-width: ${function width(p) { return p.$wide ? '100%' : '1120px'; }};
  margin: 0 auto;
  padding: 24px 16px 64px;
  @media (min-width: 768px) { padding: 32px 24px 64px; }
`;

export const PageHeader = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 24px;
  h1 { margin: 0; font-size: 28px; }
  p { margin: 4px 0 0; color: ${function muted(p) { return p.theme.colors.textMuted; }}; }
`;

export const Card = styled.section`
  background: ${function surface(p) { return p.theme.colors.surface; }};
  border: 1px solid ${function border(p) { return p.theme.colors.borderSubtle; }};
  border-radius: ${function radius(p) { return p.theme.radius.lg; }};
  padding: 20px;
  margin-bottom: 24px;
  h2 { font-size: 20px; }
`;

export const Narrow = styled.div`
  max-width: 440px;
  margin: 0 auto;
`;

export const Muted = styled.p`
  color: ${function muted(p) { return p.theme.colors.textMuted; }};
  margin: 0 0 12px;
`;

export const Row = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: ${function gap(p) { return p.$gap || '8px'; }};
`;

export const Badge = styled.span`
  display: inline-block;
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 13px;
  font-weight: 600;
  background: ${function bg(p) { return p.$bg || p.theme.colors.primarySoft; }};
  color: ${function fg(p) { return p.$fg || p.theme.colors.primaryHover; }};
`;
