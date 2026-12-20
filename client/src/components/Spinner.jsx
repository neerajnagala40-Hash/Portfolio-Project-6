import styled, { keyframes } from 'styled-components';

const spin = keyframes`to { transform: rotate(360deg); }`;

const Circle = styled.span`
  display: inline-block;
  width: 24px;
  height: 24px;
  border: 3px solid ${function track(p) { return p.theme.colors.borderSubtle; }};
  border-top-color: ${function head(p) { return p.theme.colors.primary; }};
  border-radius: 50%;
  animation: ${spin} 0.8s linear infinite;
`;

const Center = styled.div`
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 12px;
  padding: 48px 16px;
  color: ${function muted(p) { return p.theme.colors.textMuted; }};
`;

export default function Spinner({ label = 'Loading…' }) {
  return (
    <Center role="status">
      <Circle aria-hidden="true" />
      <span>{label}</span>
    </Center>
  );
}
