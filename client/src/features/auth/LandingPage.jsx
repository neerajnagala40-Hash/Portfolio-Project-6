import { Link } from 'react-router-dom';
import styled from 'styled-components';
import { Page } from '../../components/Layout.jsx';
import useDocumentTitle from '../../lib/useDocumentTitle.js';

const Hero = styled.section`
  max-width: 760px;
  margin: 24px auto 40px;
  text-align: center;
  h1 { font-size: clamp(32px, 6vw, 48px); margin-bottom: 16px; }
  p { font-size: 18px; color: ${function muted(p) { return p.theme.colors.textMuted; }}; }
`;

// Optimised by Gulp (npm run images) from assets/img/route-hero.svg.
// Width and height are set so the page doesn't jump when it loads.
const Illustration = styled.img`
  display: block;
  width: 100%;
  max-width: 640px;
  height: auto;
  margin: 32px auto 0;
`;

const Actions = styled.div`
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 12px;
  margin-top: 24px;
  a {
    display: inline-flex; align-items: center; min-height: 44px; padding: 10px 20px;
    border-radius: 8px; font-weight: 700; text-decoration: none;
  }
  .primary { background: ${function bg(p) { return p.theme.colors.primary; }}; color: #ffffff; }
  .primary:hover { background: ${function hover(p) { return p.theme.colors.primaryHover; }}; color: #ffffff; }
  .secondary { border: 1px solid ${function border(p) { return p.theme.colors.border; }}; color: ${function text(p) { return p.theme.colors.text; }}; background: #ffffff; }
`;

const Features = styled.ul`
  list-style: none;
  padding: 0;
  margin: 0 auto;
  max-width: 1000px;
  display: grid;
  gap: 16px;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  li {
    background: #ffffff;
    border: 1px solid ${function border(p) { return p.theme.colors.borderSubtle; }};
    border-radius: 12px;
    padding: 20px;
  }
  h2 { font-size: 18px; }
  p { margin: 0; color: ${function muted(p) { return p.theme.colors.textMuted; }}; }
`;

const FEATURES = [
  ['Plan together, live', 'Invite friends as editors or viewers. Every change to the itinerary shows up for everyone at once, with who is looking at which day.'],
  ['The shortest route', 'One click orders a day’s places by travel distance: a graph of nearby places, Dijkstra, then a greedy route improved with 2-opt.'],
  ['A day that fits', 'The scheduler fits your places into opening hours by priority, keeps booked times, and tells you what didn’t fit and why.'],
  ['Costs split fairly', 'Record who paid for what, split equally or by shares, and settle up in a handful of payments.']
];

export default function LandingPage() {
  useDocumentTitle('');
  return (
    <Page>
      <Hero>
        <h1>Plan the trip together.</h1>
        <p>TripWeave is a collaborative trip planner: days and places, the shortest route through each day, a schedule that respects opening hours, and a budget split fairly between friends.</p>
        <Actions>
          <Link className="primary" to="/register">Create a free account</Link>
          <Link className="secondary" to="/login">Log in</Link>
        </Actions>
        <Illustration src="/img/route-hero.svg" width="640" height="220" alt="A day's route through four numbered stops" />
      </Hero>
      <Features>
        {FEATURES.map(function feature([title, text]) {
          return <li key={title}><h2>{title}</h2><p>{text}</p></li>;
        })}
      </Features>
    </Page>
  );
}
