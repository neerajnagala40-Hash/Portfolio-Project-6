import { useEffect } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useNavigate } from 'react-router-dom';
import { Card, Row } from '../../components/Layout.jsx';
import Button from '../../components/Button.jsx';
import { useToast } from '../../app/Announcer.jsx';
import { fetchTrips } from '../trips/tripsSlice.js';
import { fetchMyInvites, acceptInvite, declineInvite, selectMyInvites } from './collabSlice.js';
import { formatRange } from '../../lib/dates.js';
import { ROLE_TEXT } from './MembersPanel.jsx';

// Invitations waiting for my address, on "My trips" (no email link needed).
export default function MyInvites() {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const toast = useToast();
  const invites = useSelector(selectMyInvites);

  useEffect(function load() { dispatch(fetchMyInvites()); }, [dispatch]);

  async function handleAccept(invite) {
    try {
      const result = await dispatch(acceptInvite(invite.id)).unwrap();
      dispatch(fetchTrips());
      navigate(`/trips/${result.trip.id}`);
    } catch (problem) {
      toast.show(problem.message, 'error');
    }
  }

  async function handleDecline(invite) {
    try {
      await dispatch(declineInvite(invite.id)).unwrap();
      toast.show('Invitation declined');
    } catch (problem) {
      toast.show(problem.message, 'error');
    }
  }

  if (invites.length === 0) return null;
  return (
    <Card aria-labelledby="my-invites-heading">
      <h2 id="my-invites-heading">Invitations for you</h2>
      {invites.map(function invite(i) {
        return (
          <Row key={i.id} style={{ justifyContent: 'space-between', padding: '6px 0' }}>
            <span>
              <strong>{i.trip ? i.trip.title : 'A trip'}</strong>{i.trip ? ` · ${i.trip.destination}, ${formatRange(i.trip.startDate, i.trip.endDate)}` : ''} · as {ROLE_TEXT[i.role].toLowerCase()}{i.invitedBy ? `, from ${i.invitedBy.name}` : ''}
            </span>
            <Row>
              <Button $size="sm" onClick={function yes() { handleAccept(i); }}>Join<span className="visually-hidden">{` ${i.trip ? i.trip.title : ''}`}</span></Button>
              <Button $variant="ghost" $size="sm" onClick={function no() { handleDecline(i); }}>Decline</Button>
            </Row>
          </Row>
        );
      })}
    </Card>
  );
}
