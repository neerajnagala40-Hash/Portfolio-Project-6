import { useState } from 'react';
import { useDispatch } from 'react-redux';
import Dialog from '../../components/Dialog.jsx';
import Field from '../../components/Field.jsx';
import Alert from '../../components/Alert.jsx';
import Button from '../../components/Button.jsx';
import { Row } from '../../components/Layout.jsx';
import { updateDay } from './itinerarySlice.js';
import { fieldErrors } from '../../api/http.js';

// A day's title, notes and the hours the scheduler may use.
export default function DayDialog({ day, onClose }) {
  const dispatch = useDispatch();
  const [problem, setProblem] = useState(null);

  async function handleSubmit(event) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget).entries());
    try {
      await dispatch(updateDay({ dayId: day.id, fields: values })).unwrap();
      onClose();
    } catch (failure) {
      setProblem(failure);
    }
  }

  const errors = problem ? fieldErrors(problem) : {};
  return (
    <Dialog open={Boolean(day)} title="Day settings" onClose={onClose} labelledBy="day-dialog-title">
      {day && (
        <form onSubmit={handleSubmit} noValidate>
          {problem && <Alert tone="error">{problem.message}</Alert>}
          <Field label="Title (optional)" name="title" maxLength={80} defaultValue={day.title} error={errors.title} placeholder="Museums and the river" />
          <Row $gap="16px" style={{ alignItems: 'flex-start' }}>
            <div style={{ flex: '1 1 140px' }}><Field label="Day starts" name="startTime" type="time" defaultValue={day.startTime} error={errors.startTime} /></div>
            <div style={{ flex: '1 1 140px' }}><Field label="Day ends" name="endTime" type="time" defaultValue={day.endTime} error={errors.endTime} /></div>
          </Row>
          <Field label="Notes" name="notes" as="textarea" maxLength={1000} defaultValue={day.notes} error={errors.notes} />
          <Row style={{ justifyContent: 'flex-end' }}>
            <Button $variant="secondary" onClick={onClose}>Cancel</Button>
            <Button type="submit">Save</Button>
          </Row>
        </form>
      )}
    </Dialog>
  );
}
