import { useFormStatus } from 'react-dom';
import Button from './Button.jsx';

// React 19's useFormStatus: the button knows its <form action> is running
// without the form passing a "loading" prop down.
export default function SubmitButton({ children, pendingText = 'Saving…', ...rest }) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" disabled={pending} aria-disabled={pending} {...rest}>
      {pending ? pendingText : children}
    </Button>
  );
}
