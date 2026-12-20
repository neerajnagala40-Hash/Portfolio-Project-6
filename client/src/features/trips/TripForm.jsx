import { useActionState } from 'react';
import Field from '../../components/Field.jsx';
import Alert from '../../components/Alert.jsx';
import SubmitButton from '../../components/SubmitButton.jsx';
import { Row } from '../../components/Layout.jsx';
import { fieldErrors } from '../../api/http.js';
import { CURRENCY_CODES, parseMoney, toInputValue } from '../../lib/money.js';

// The create / edit form for a trip. React 19's useActionState keeps the
// errors and what was typed between attempts; SubmitButton shows "Saving…"
// through useFormStatus. Money is parsed as text into minor units.
export default function TripForm({ initial, submitLabel, onSubmit }) {
  const [state, formAction] = useActionState(async function submitTrip(previous, formData) {
    const values = Object.fromEntries(formData.entries());
    const budgetMinor = parseMoney(values.budget, values.currency);
    if (Number.isNaN(budgetMinor)) {
      return { error: null, fields: { budgetMinor: 'Enter an amount like 1500 or 1500.50' }, values };
    }
    try {
      await onSubmit({
        title: values.title,
        destination: values.destination,
        startDate: values.startDate,
        endDate: values.endDate,
        currency: values.currency,
        budgetMinor: budgetMinor ?? 0
      });
      return { error: null, fields: {}, values };
    } catch (problem) {
      return { error: problem.message, fields: fieldErrors(problem), values };
    }
  }, { error: null, fields: {}, values: null });

  const values = state.values || {
    title: initial.title || '',
    destination: initial.destination || '',
    startDate: initial.startDate || '',
    endDate: initial.endDate || '',
    currency: initial.currency || 'INR',
    budget: toInputValue(initial.budgetMinor, initial.currency || 'INR')
  };

  return (
    <form action={formAction} noValidate>
      {state.error && <Alert tone="error">{state.error}</Alert>}
      <Field label="Trip name" name="title" required maxLength={80} defaultValue={values.title} error={state.fields.title} placeholder="Rome in spring" />
      <Field label="Destination" name="destination" required maxLength={80} defaultValue={values.destination} error={state.fields.destination} hint="City and country, e.g. Paris, France. Place search knows Paris, Rome, Tokyo, Delhi and London." />
      <Row $gap="16px" style={{ alignItems: 'flex-start' }}>
        <div style={{ flex: '1 1 180px' }}>
          <Field label="First day" name="startDate" type="date" required defaultValue={values.startDate} error={state.fields.startDate} />
        </div>
        <div style={{ flex: '1 1 180px' }}>
          <Field label="Last day" name="endDate" type="date" required defaultValue={values.endDate} error={state.fields.endDate} hint="Up to 30 days" />
        </div>
      </Row>
      <Row $gap="16px" style={{ alignItems: 'flex-start' }}>
        <div style={{ flex: '1 1 120px' }}>
          <Field label="Currency" name="currency" as="select" defaultValue={values.currency} error={state.fields.currency}>
            {CURRENCY_CODES.map(function option(code) { return <option key={code} value={code}>{code}</option>; })}
          </Field>
        </div>
        <div style={{ flex: '2 1 200px' }}>
          <Field label="Budget for the group (optional)" name="budget" inputMode="decimal" defaultValue={values.budget} error={state.fields.budgetMinor} placeholder="0" />
        </div>
      </Row>
      <SubmitButton>{submitLabel}</SubmitButton>
    </form>
  );
}
