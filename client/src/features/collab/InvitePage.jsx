import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { Page, Card, Narrow, Muted, Row } from '../../components/Layout.jsx';
import Alert from '../../components/Alert.jsx';
import Button from '../../components/Button.jsx';
import Spinner from '../../components/Spinner.jsx';
import { useToast } from '../../app/Announcer.jsx';
import { tokenFromHash, loginPath, registerPath } from '../../lib/navigation.js';
import { formatRange } from '../../lib/dates.js';
import useDocumentTitle from '../../lib/useDocumentTitle.js';
import { selectAuth, logout } from '../auth/authSlice.js';
import { fetchTrips } from '../trips/tripsSlice.js';
import { previewInvite, acceptInviteToken } from './collabSlice.js';
import { ROLE_TEXT } from './MembersPanel.jsx';

// /invite#token=… (public, P5 flow). Shows who invited whom to which trip,
// then sends the person to log in or sign up (with the invited address
// filled in) and back here to accept.
export default function InvitePage() {
  useDocumentTitle('Invitation');
  const location = useLocation();
  const navigate = useNavigate();
  const dispatch = useDispatch();
  const toast = useToast();
  const auth = useSelector(selectAuth);
  const token = tokenFromHash(location.hash);
  const [preview, setPreview] = useState({ status: token ? 'loading' : 'invalid' });
  const [accepting, setAccepting] = useState(false);

  useEffect(function load() {
    if (!token) return undefined;
    let cancelled = false;
    dispatch(previewInvite(token)).unwrap()
      .then(function show(data) { if (!cancelled) setPreview({ status: 'ready', ...data }); })
      .catch(function failed(problem) { if (!cancelled) setPreview({ status: 'failed', problem }); });
    return function cancel() { cancelled = true; };
  }, [dispatch, token]);

  async function handleAccept() {
    setAccepting(true);
    try {
      const result = await dispatch(acceptInviteToken(token)).unwrap();
      dispatch(fetchTrips());
      toast.show(`Welcome to ${result.trip.title}`);
      navigate(`/trips/${result.trip.id}`, { replace: true });
    } catch (problem) {
      setAccepting(false);
      toast.show(problem.message, 'error');
    }
  }

  async function handleSwitchAccount() {
    await dispatch(logout());
    navigate(loginPath(`/invite#token=${token}`, { email: preview.invite.email }));
  }

  if (preview.status === 'invalid') {
    return <Page><Narrow><h1>Invitation</h1><Alert tone="error">This invitation link is incomplete. Open the link from the email again, or ask for a new invite.</Alert></Narrow></Page>;
  }
  if (preview.status === 'loading' || auth.status === 'unknown' || auth.status === 'checking') return <Spinner label="Opening your invitation…" />;
  if (preview.status === 'failed') {
    return <Page><Narrow><h1>Invitation</h1><Alert tone="error">{preview.problem.message}</Alert><Link to="/trips">Go to your trips</Link></Narrow></Page>;
  }

  const { invite, accountExists } = preview;
  const here = `/invite#token=${token}`;
  const signedInAsInvitee = auth.status === 'authenticated' && auth.user.email === invite.email;

  return (
    <Page>
      <Narrow>
        <h1>You’re invited</h1>
        <Card>
          <p style={{ marginTop: 0 }}>
            <strong>{invite.invitedBy ? invite.invitedBy.name : 'Someone'}</strong> invited <strong>{invite.email}</strong> to plan
            {' '}<strong>{invite.trip ? invite.trip.title : 'a trip'}</strong>
            {invite.trip ? ` (${invite.trip.destination}, ${formatRange(invite.trip.startDate, invite.trip.endDate)})` : ''} as {ROLE_TEXT[invite.role].toLowerCase()}.
          </p>
          <Muted>The invitation is valid until {new Date(invite.expiresAt).toLocaleDateString()}.</Muted>

          {signedInAsInvitee && <Button onClick={handleAccept} disabled={accepting}>{accepting ? 'Joining…' : 'Accept and open the trip'}</Button>}

          {auth.status === 'authenticated' && !signedInAsInvitee && (
            <>
              <Alert tone="warning">You’re signed in as {auth.user.email}. This invitation is for {invite.email}.</Alert>
              <Button $variant="secondary" onClick={handleSwitchAccount}>Log in as {invite.email}</Button>
            </>
          )}

          {auth.status === 'anonymous' && (
            <Row>
              {accountExists ? (
                <Link to={loginPath(here, { email: invite.email })}>Log in to accept</Link>
              ) : (
                <>
                  <Link to={registerPath(here, { email: invite.email })}>Create an account to accept</Link>
                  <span aria-hidden="true">·</span>
                  <Link to={loginPath(here, { email: invite.email })}>I already have one</Link>
                </>
              )}
            </Row>
          )}
        </Card>
      </Narrow>
    </Page>
  );
}
