import { useEffect, useState } from 'react';
import { useDispatch } from 'react-redux';
import { useNavigate } from 'react-router-dom';
import styled from 'styled-components';
import Avatar from '../../components/Avatar.jsx';
import Button from '../../components/Button.jsx';
import Alert from '../../components/Alert.jsx';
import { Input, Select } from '../../components/Field.jsx';
import { Badge } from '../../components/Layout.jsx';
import useConfirm from '../../components/useConfirm.jsx';
import { useToast } from '../../app/Announcer.jsx';
import { fetchTrip } from '../itinerary/itinerarySlice.js';
import { fetchTrips } from '../trips/tripsSlice.js';
import { changeRole, removeMember, fetchTripInvites, sendInvite, revokeInvite } from './collabSlice.js';
import { fieldErrors } from '../../api/http.js';

export const ROLE_TEXT = { owner: 'Owner', editor: 'Editor', viewer: 'Viewer' };
const ROLE_HELP = 'Editors change the plan and expenses; viewers only look; owners also manage people and can delete the trip.';

const Panel = styled.section`
  background: ${function surface(p) { return p.theme.colors.surface; }};
  border: 1px solid ${function border(p) { return p.theme.colors.borderSubtle; }};
  border-radius: 12px;
  padding: 16px;
  h2 { font-size: 18px; }
  h3 { font-size: 15px; margin-top: 16px; }
  ul { list-style: none; padding: 0; margin: 0; }
  li { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: 6px 0; }
  .name { flex: 1; min-width: 120px; overflow-wrap: anywhere; }
  select { width: auto; min-height: 32px; padding: 2px 8px; }
  label { font-weight: 600; font-size: 14px; }
`;

const ErrorText = styled.p`
  margin: 4px 0;
  font-size: 14px;
  font-weight: 600;
  color: ${function danger(p) { return p.theme.colors.danger; }};
`;

const LinkBox = styled.div`
  margin-top: 8px;
  font-size: 14px;
  input { font-family: ${function mono(p) { return p.theme.font.mono; }}; font-size: 13px; }
`;

// People in the trip: roles, removing, leaving, and inviting (owners).
export default function MembersPanel({ trip, meId, canManage }) {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const toast = useToast();
  const [confirmDialog, confirm] = useConfirm();
  const [invites, setInvites] = useState([]);
  const [lastLink, setLastLink] = useState(null);
  const [errors, setErrors] = useState({});
  const [sending, setSending] = useState(false);

  useEffect(function loadInvites() {
    if (!canManage) return;
    dispatch(fetchTripInvites(trip.id)).unwrap().then(setInvites).catch(function ignore() { setInvites([]); });
  }, [dispatch, trip.id, canManage]);

  async function handleRole(member, role) {
    try {
      await dispatch(changeRole({ tripId: trip.id, userId: member.user.id, role })).unwrap();
      toast.show(`${member.user.name} is now ${ROLE_TEXT[role].toLowerCase()}`);
      dispatch(fetchTrip(trip.id));
    } catch (problem) {
      toast.show(problem.message, 'error');
    }
  }

  async function handleRemove(member) {
    const leaving = member.user.id === meId;
    const yes = await confirm(leaving
      ? { title: 'Leave this trip?', message: 'You will lose access until someone invites you again.', confirmLabel: 'Leave trip', danger: true }
      : { title: `Remove ${member.user.name}?`, message: 'They lose access to the trip at once, including any open tabs.', confirmLabel: 'Remove', danger: true });
    if (!yes) return;
    try {
      await dispatch(removeMember({ tripId: trip.id, userId: member.user.id })).unwrap();
      if (leaving) {
        dispatch(fetchTrips());
        toast.show(`You left ${trip.title}`);
        navigate('/trips');
      } else {
        toast.show(`${member.user.name} removed`);
        dispatch(fetchTrip(trip.id));
      }
    } catch (problem) {
      toast.show(problem.message, 'error');
    }
  }

  async function handleInvite(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = Object.fromEntries(new FormData(form).entries());
    setSending(true);
    setErrors({});
    try {
      const result = await dispatch(sendInvite({ tripId: trip.id, email: values.email, role: values.role })).unwrap();
      setInvites(function add(list) { return [result.invite, ...list.filter(function other(i) { return i.email !== result.invite.email; })]; });
      setLastLink({ email: result.invite.email, url: result.inviteUrl, emailed: result.emailed });
      form.reset();
    } catch (problem) {
      setErrors({ ...fieldErrors(problem), general: Object.keys(fieldErrors(problem)).length ? null : problem.message });
    } finally {
      setSending(false);
    }
  }

  async function handleRevoke(invite) {
    try {
      await dispatch(revokeInvite({ tripId: trip.id, inviteId: invite.id })).unwrap();
      setInvites(function without(list) { return list.filter(function keep(i) { return i.id !== invite.id; }); });
      toast.show(`Invite for ${invite.email} withdrawn`);
    } catch (problem) {
      toast.show(problem.message, 'error');
    }
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(lastLink.url);
      toast.show('Link copied');
    } catch {
      toast.show('Copy the link from the box', 'error');
    }
  }

  return (
    <Panel aria-labelledby="members-heading">
      <h2 id="members-heading">People</h2>
      <ul>
        {trip.members.map(function member(m) {
          const isMe = m.user.id === meId;
          return (
            <li key={m.user.id}>
              <Avatar name={m.user.name} src={m.user.avatarUrl} size={30} title="" />
              <span className="name">{m.user.name}{isMe ? ' (you)' : ''}</span>
              {canManage && !isMe ? (
                <label>
                  <span className="visually-hidden">{`Role of ${m.user.name}`}</span>
                  <Select value={m.role} onChange={function pick(event) { handleRole(m, event.target.value); }}>
                    {Object.entries(ROLE_TEXT).map(function option([value, label]) { return <option key={value} value={value}>{label}</option>; })}
                  </Select>
                </label>
              ) : <Badge>{ROLE_TEXT[m.role]}</Badge>}
              {(isMe || canManage) && (
                <Button $variant="ghost" $size="sm" onClick={function remove() { handleRemove(m); }}>{isMe ? 'Leave' : <>Remove<span className="visually-hidden">{` ${m.user.name}`}</span></>}</Button>
              )}
            </li>
          );
        })}
      </ul>

      {canManage && (
        <>
          <h3>Invite someone</h3>
          <form onSubmit={handleInvite} noValidate>
            {errors.general && <Alert tone="error">{errors.general}</Alert>}
            <label htmlFor="invite-email">Email</label>
            <Input id="invite-email" name="email" type="email" autoComplete="off" required aria-invalid={errors.email ? true : undefined} aria-describedby={errors.email ? 'invite-email-error' : 'invite-role-help'} />
            {errors.email && <ErrorText id="invite-email-error">{errors.email}</ErrorText>}
            <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end', marginTop: 8 }}>
              <div>
                <label htmlFor="invite-role">Role</label>
                <Select id="invite-role" name="role" defaultValue="editor" aria-describedby="invite-role-help">
                  <option value="editor">Editor</option>
                  <option value="viewer">Viewer</option>
                  <option value="owner">Owner</option>
                </Select>
              </div>
              <Button type="submit" disabled={sending}>{sending ? 'Sending…' : 'Invite'}</Button>
            </div>
            <p id="invite-role-help" style={{ fontSize: 13, margin: '6px 0 0' }}>{ROLE_HELP}</p>
          </form>
          {lastLink && (
            <LinkBox role="status">
              <p>{lastLink.emailed ? `Email sent to ${lastLink.email}. You can also share this link:` : `${lastLink.email} is a demo address, so no email was sent. Share this link instead:`}</p>
              <Input readOnly value={lastLink.url} aria-label="Invitation link" onFocus={function select(event) { event.target.select(); }} />
              <Button $variant="secondary" $size="sm" onClick={copyLink} style={{ marginTop: 6 }}>Copy link</Button>
            </LinkBox>
          )}
          {invites.length > 0 && (
            <>
              <h3>Waiting to accept</h3>
              <ul>
                {invites.map(function pending(invite) {
                  return (
                    <li key={invite.id}>
                      <span className="name">{invite.email}</span>
                      <Badge>{ROLE_TEXT[invite.role]}</Badge>
                      <Button $variant="ghost" $size="sm" onClick={function revoke() { handleRevoke(invite); }}>Withdraw<span className="visually-hidden">{` invite for ${invite.email}`}</span></Button>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </>
      )}
      {confirmDialog}
    </Panel>
  );
}
