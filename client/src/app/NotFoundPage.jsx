import { Link } from 'react-router-dom';
import { Page, Narrow, Muted } from '../components/Layout.jsx';
import useDocumentTitle from '../lib/useDocumentTitle.js';

export default function NotFoundPage({ message = 'This page doesn\'t exist, or you no longer have access to it.' }) {
  useDocumentTitle('Not found');
  return (
    <Page>
      <Narrow>
        <h1>Not found</h1>
        <Muted>{message}</Muted>
        <Link to="/trips">Go to your trips</Link>
      </Narrow>
    </Page>
  );
}
