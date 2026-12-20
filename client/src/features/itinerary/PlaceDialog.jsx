import { useEffect, useReducer, useState } from 'react';
import { useDispatch } from 'react-redux';
import Dialog from '../../components/Dialog.jsx';
import Field from '../../components/Field.jsx';
import Alert from '../../components/Alert.jsx';
import Button from '../../components/Button.jsx';
import { Row } from '../../components/Layout.jsx';
import { addPlace, updatePlace } from './itinerarySlice.js';
import { fieldErrors } from '../../api/http.js';
import { CATEGORIES, PRIORITIES } from '../../lib/place-fields.js';
import { emptyPlaceForm, formFromPlace, placeFormReducer, placePayload } from './place-form.js';
import { useToast } from '../../app/Announcer.jsx';

function Half({ children }) {
  return <div style={{ flex: '1 1 160px' }}>{children}</div>;
}

// Add or edit a place typed in by hand. useReducer keeps the many fields in
// one state object; an edit sends the version it started from, so if
// someone else saved first the server answers 409 with their version.
export default function PlaceDialog({ open, onClose, dayId, place, currency }) {
  const dispatch = useDispatch();
  const toast = useToast();
  const [form, change] = useReducer(placeFormReducer, null, emptyPlaceForm);
  const [errors, setErrors] = useState({});
  const [problem, setProblem] = useState(null);
  const [saving, setSaving] = useState(false);

  useEffect(function loadForm() {
    if (!open) return;
    change({ type: 'load', form: place ? formFromPlace(place, currency) : emptyPlaceForm() });
    setErrors({});
    setProblem(null);
  }, [open, place, currency]);

  function bind(field) {
    return {
      name: field,
      value: form[field],
      onChange: function update(event) { change({ type: 'set', field, value: event.target.value }); }
    };
  }

  async function handleSubmit(event) {
    event.preventDefault();
    const result = placePayload(form, currency);
    if (result.errors) {
      setErrors(result.errors);
      return;
    }
    setSaving(true);
    try {
      if (place) await dispatch(updatePlace({ placeId: place.id, fields: result.payload })).unwrap();
      else await dispatch(addPlace({ dayId, fields: result.payload })).unwrap();
      toast.show(place ? 'Place saved' : `${result.payload.name} added`);
      onClose();
    } catch (failure) {
      setErrors(fieldErrors(failure));
      setProblem(failure);
    } finally {
      setSaving(false);
    }
  }

  function loadLatest() {
    change({ type: 'load', form: formFromPlace(problem.details.current, currency) });
    setProblem(null);
  }

  const conflict = problem && problem.status === 409 && problem.details && problem.details.current;
  return (
    <Dialog open={open} title={place ? `Edit ${place.name}` : 'Add a place'} onClose={onClose} labelledBy="place-dialog-title" wide>
      {conflict && (
        <Alert tone="warning">
          {problem.message}. <Button $variant="secondary" $size="sm" onClick={loadLatest}>Load their version</Button>
        </Alert>
      )}
      {problem && !conflict && <Alert tone="error">{problem.message}</Alert>}
      <form onSubmit={handleSubmit} noValidate>
        <Field label="Name" required maxLength={100} error={errors.name} {...bind('name')} />
        <Row $gap="16px" style={{ alignItems: 'flex-start' }}>
          <Half>
            <Field label="Category" as="select" {...bind('category')}>
              {CATEGORIES.map(function option([value, label]) { return <option key={value} value={value}>{label}</option>; })}
            </Field>
          </Half>
          <Half>
            <Field label="Priority" as="select" {...bind('priority')}>
              {PRIORITIES.map(function option([value, label]) { return <option key={value} value={value}>{label}</option>; })}
            </Field>
          </Half>
        </Row>
        <Row $gap="16px" style={{ alignItems: 'flex-start' }}>
          <Half><Field label="Time there (minutes)" type="number" min={5} max={720} step={5} error={errors.durationMinutes} {...bind('durationMinutes')} /></Half>
          <Half><Field label={`Cost per person (${currency})`} inputMode="decimal" error={errors.costMinor} {...bind('cost')} /></Half>
        </Row>
        <Row $gap="16px" style={{ alignItems: 'flex-start' }}>
          <Half><Field label="Opens" type="time" error={errors.openingHours} {...bind('open')} /></Half>
          <Half><Field label="Closes" type="time" hint="Earlier than opening = past midnight" {...bind('close')} /></Half>
          <Half><Field label="Booked time (optional)" type="time" hint="The schedule keeps it exactly" {...bind('fixedStart')} /></Half>
        </Row>
        <Row $gap="16px" style={{ alignItems: 'flex-start' }}>
          <Half><Field label="Latitude" inputMode="decimal" error={errors.location} hint="For the route; optional" {...bind('lat')} /></Half>
          <Half><Field label="Longitude" inputMode="decimal" {...bind('lng')} /></Half>
        </Row>
        <Field label="Notes" as="textarea" maxLength={1000} {...bind('notes')} />
        <Row style={{ justifyContent: 'flex-end' }}>
          <Button $variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={saving}>{saving ? 'Saving…' : place ? 'Save' : 'Add place'}</Button>
        </Row>
      </form>
    </Dialog>
  );
}
