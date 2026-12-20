import { useActionState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useDispatch } from 'react-redux';
import { Page, Card, Narrow, Muted } from '../../components/Layout.jsx';
import Field from '../../components/Field.jsx';
import Alert from '../../components/Alert.jsx';
import SubmitButton from '../../components/SubmitButton.jsx';
import { register } from './authSlice.js';
import { fieldErrors } from '../../api/http.js';
import { safeNext, loginPath } from '../../lib/navigation.js';
import useDocumentTitle from '../../lib/useDocumentTitle.js';

export default function RegisterPage() {
  useDocumentTitle('Create an account');
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const next = safeNext(params.get('next'));

  const [state, formAction] = useActionState(async function submitRegister(previous, formData) {
    const values = { name: String(formData.get('name') || ''), email: String(formData.get('email') || ''), password: String(formData.get('password') || '') };
    try {
      await dispatch(register(values)).unwrap();
      navigate(next, { replace: true });
      return { error: null, fields: {}, values };
    } catch (problem) {
      const fields = fieldErrors(problem);
      // A taken email is a field problem the user can act on.
      if (problem.status === 409) fields.email = problem.message;
      return { error: Object.keys(fields).length ? null : problem.message, fields, values };
    }
  }, { error: null, fields: {}, values: { name: '', email: params.get('email') || '' } });

  return (
    <Page>
      <Narrow>
        <h1>Create an account</h1>
        <Muted>Already have one? <Link to={loginPath(next, params.get('email') ? { email: params.get('email') } : {})}>Log in</Link>.</Muted>
        <Card>
          {state.error && <Alert tone="error">{state.error}</Alert>}
          <form action={formAction} noValidate>
            <Field label="Name" name="name" autoComplete="name" required defaultValue={state.values.name} error={state.fields.name} />
            <Field label="Email" name="email" type="email" autoComplete="email" required defaultValue={state.values.email} error={state.fields.email} />
            <Field label="Password" name="password" type="password" autoComplete="new-password" required hint="At least 8 characters." error={state.fields.password} />
            <SubmitButton pendingText="Creating your account…" style={{ width: '100%' }}>Create account</SubmitButton>
          </form>
        </Card>
      </Narrow>
    </Page>
  );
}
