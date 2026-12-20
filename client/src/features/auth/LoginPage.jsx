import { useActionState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useDispatch } from 'react-redux';
import { Page, Card, Narrow, Muted } from '../../components/Layout.jsx';
import Field from '../../components/Field.jsx';
import Alert from '../../components/Alert.jsx';
import SubmitButton from '../../components/SubmitButton.jsx';
import { login } from './authSlice.js';
import { fieldErrors } from '../../api/http.js';
import { safeNext, registerPath } from '../../lib/navigation.js';
import useDocumentTitle from '../../lib/useDocumentTitle.js';

export default function LoginPage() {
  useDocumentTitle('Log in');
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const next = safeNext(params.get('next'));

  // React 19's useActionState: the form's action is an async function; React
  // tracks pending state (SubmitButton reads it with useFormStatus) and keeps
  // what it returns (errors, the typed email) between attempts.
  const [state, formAction] = useActionState(async function submitLogin(previous, formData) {
    const email = String(formData.get('email') || '');
    const password = String(formData.get('password') || '');
    try {
      await dispatch(login({ email, password })).unwrap();
      navigate(next, { replace: true });
      return { error: null, fields: {}, email };
    } catch (problem) {
      return { error: problem.message, fields: fieldErrors(problem), email };
    }
  }, { error: null, fields: {}, email: params.get('email') || '' });

  return (
    <Page>
      <Narrow>
        <h1>Log in</h1>
        <Muted>Welcome back. New here? <Link to={registerPath(next, params.get('email') ? { email: params.get('email') } : {})}>Create an account</Link>.</Muted>
        <Card>
          {state.error && <Alert tone="error">{state.error}</Alert>}
          <form action={formAction} noValidate>
            <Field label="Email" name="email" type="email" autoComplete="email" required defaultValue={state.email} error={state.fields.email} />
            <Field label="Password" name="password" type="password" autoComplete="current-password" required error={state.fields.password} />
            <SubmitButton pendingText="Logging in…" style={{ width: '100%' }}>Log in</SubmitButton>
          </form>
        </Card>
      </Narrow>
    </Page>
  );
}
