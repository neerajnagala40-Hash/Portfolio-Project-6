import { useId } from 'react';
import styled from 'styled-components';

const Wrapper = styled.div`
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin-bottom: 16px;
`;

const Label = styled.label`
  font-weight: 600;
  font-size: 15px;
`;

const Hint = styled.p`
  margin: 0;
  font-size: 14px;
  color: ${function muted(p) { return p.theme.colors.textMuted; }};
`;

const ErrorText = styled.p`
  margin: 0;
  font-size: 14px;
  font-weight: 600;
  color: ${function danger(p) { return p.theme.colors.danger; }};
`;

export const inputStyles = `
  width: 100%;
  min-height: 40px;
  padding: 8px 12px;
  border-radius: 8px;
  background: #ffffff;
`;

export const Input = styled.input`
  ${inputStyles}
  border: 1px solid ${function border(p) { return p.$invalid ? p.theme.colors.danger : p.theme.colors.border; }};
`;

export const TextArea = styled.textarea`
  ${inputStyles}
  min-height: 96px;
  resize: vertical;
  border: 1px solid ${function border(p) { return p.$invalid ? p.theme.colors.danger : p.theme.colors.border; }};
`;

export const Select = styled.select`
  ${inputStyles}
  border: 1px solid ${function border(p) { return p.theme.colors.border; }};
`;

// A labelled input with hint and error, wired with aria-describedby so a
// screen reader reads the error with the field.
export default function Field({ label, hint, error, as = 'input', children, ...inputProps }) {
  const id = useId();
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(' ') || undefined;
  const Control = as === 'textarea' ? TextArea : as === 'select' ? Select : Input;
  return (
    <Wrapper>
      <Label htmlFor={id}>{label}</Label>
      {hint && <Hint id={hintId}>{hint}</Hint>}
      <Control id={id} aria-invalid={error ? true : undefined} aria-describedby={describedBy} $invalid={Boolean(error)} {...inputProps}>
        {children}
      </Control>
      {error && <ErrorText id={errorId}>{error}</ErrorText>}
    </Wrapper>
  );
}
