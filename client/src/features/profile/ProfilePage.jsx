import { useActionState, useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Page, PageHeader, Card, Row, Muted } from '../../components/Layout.jsx';
import Field from '../../components/Field.jsx';
import Alert from '../../components/Alert.jsx';
import Button from '../../components/Button.jsx';
import Avatar from '../../components/Avatar.jsx';
import SubmitButton from '../../components/SubmitButton.jsx';
import { selectCurrentUser, updateProfile, uploadAvatar, removeAvatar, changePassword } from '../auth/authSlice.js';
import { fieldErrors } from '../../api/http.js';
import { resizeAvatar } from '../../lib/image-resize.js';
import useDocumentTitle from '../../lib/useDocumentTitle.js';
import { useToast } from '../../app/Announcer.jsx';

function NameForm({ user }) {
  const dispatch = useDispatch();
  const toast = useToast();
  const [state, formAction] = useActionState(async function save(previous, formData) {
    try {
      await dispatch(updateProfile({ name: String(formData.get('name') || '') })).unwrap();
      toast.show('Name saved');
      return { error: null, fields: {} };
    } catch (problem) {
      return { error: problem.message, fields: fieldErrors(problem) };
    }
  }, { error: null, fields: {} });
  return (
    <form action={formAction} noValidate>
      {state.error && <Alert tone="error">{state.error}</Alert>}
      <Field label="Name" name="name" autoComplete="name" defaultValue={user.name} error={state.fields.name} required />
      <SubmitButton>Save name</SubmitButton>
    </form>
  );
}

function PasswordForm() {
  const dispatch = useDispatch();
  const formRef = useRef(null);
  const [state, formAction] = useActionState(async function save(previous, formData) {
    try {
      await dispatch(changePassword({ currentPassword: String(formData.get('currentPassword')), newPassword: String(formData.get('newPassword')) })).unwrap();
      formRef.current.reset();
      return { done: true, error: null, fields: {} };
    } catch (problem) {
      return { done: false, error: problem.message, fields: fieldErrors(problem) };
    }
  }, { done: false, error: null, fields: {} });
  return (
    <form action={formAction} ref={formRef} noValidate>
      {state.done && <Alert tone="success">Password changed. You were logged out on every other device.</Alert>}
      {state.error && <Alert tone="error">{state.error}</Alert>}
      <Field label="Current password" name="currentPassword" type="password" autoComplete="current-password" required error={state.fields.currentPassword} />
      <Field label="New password" name="newPassword" type="password" autoComplete="new-password" required hint="At least 8 characters" error={state.fields.newPassword} />
      <SubmitButton pendingText="Changing…">Change password</SubmitButton>
    </form>
  );
}

export default function ProfilePage() {
  useDocumentTitle('Profile');
  const dispatch = useDispatch();
  const toast = useToast();
  const user = useSelector(selectCurrentUser);
  const fileRef = useRef(null);
  const [busy, setBusy] = useState(false);

  async function handleFile(event) {
    const file = event.target.files[0];
    event.target.value = '';
    if (!file) return;
    setBusy(true);
    try {
      const blob = await resizeAvatar(file);
      await dispatch(uploadAvatar(blob)).unwrap();
      toast.show('Picture updated');
    } catch (problem) {
      toast.show(problem.message || 'This picture could not be used', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function handleRemove() {
    setBusy(true);
    try {
      await dispatch(removeAvatar()).unwrap();
      toast.show('Picture removed');
    } catch (problem) {
      toast.show(problem.message, 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Page>
      <PageHeader><div><h1>Profile</h1><p>{user.email}</p></div></PageHeader>
      <Card aria-labelledby="picture-heading">
        <h2 id="picture-heading">Picture</h2>
        <Row $gap="16px">
          <Avatar name={user.name} src={user.avatarUrl} size={72} title="" />
          <div>
            <Muted>PNG, JPEG or WebP. It is cropped to a square and shrunk before upload.</Muted>
            <Row>
              <Button $variant="secondary" disabled={busy} onClick={function choose() { fileRef.current.click(); }}>{busy ? 'Working…' : user.avatarUrl ? 'Change picture' : 'Upload picture'}</Button>
              {user.avatarUrl && <Button $variant="ghost" disabled={busy} onClick={handleRemove}>Remove</Button>}
            </Row>
            <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={handleFile} aria-label="Choose a picture" />
          </div>
        </Row>
      </Card>
      <Card aria-labelledby="name-heading">
        <h2 id="name-heading">Name</h2>
        <NameForm user={user} />
      </Card>
      <Card aria-labelledby="password-heading">
        <h2 id="password-heading">Password</h2>
        <PasswordForm />
      </Card>
    </Page>
  );
}
