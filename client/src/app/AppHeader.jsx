import { useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import styled from 'styled-components';
import Button from '../components/Button.jsx';
import Avatar from '../components/Avatar.jsx';
import { logout, logoutEverywhere, selectCurrentUser } from '../features/auth/authSlice.js';
import { useToast } from './Announcer.jsx';

const Bar = styled.header`
  position: sticky;
  top: 0;
  z-index: 10;
  background: ${function surface(p) { return p.theme.colors.surface; }};
  border-bottom: 1px solid ${function border(p) { return p.theme.colors.borderSubtle; }};
`;

const Inner = styled.div`
  display: flex;
  align-items: center;
  gap: 16px;
  min-height: 56px;
  padding: 0 16px;
  /* Small phones: icons and short labels only, so nothing is pushed off-screen. */
  .narrow { display: none; }
  @media (max-width: 479px) {
    gap: 8px;
    padding: 0 8px;
    .wide { display: none; }
    .narrow { display: inline; }
  }
`;

const Logo = styled(Link)`
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-weight: 800;
  font-size: 20px;
  color: ${function text(p) { return p.theme.colors.text; }};
  text-decoration: none;
`;

const Nav = styled.nav`
  display: flex;
  gap: 4px;
  flex: 1;
  a {
    padding: 8px 10px;
    border-radius: 8px;
    color: ${function text(p) { return p.theme.colors.text; }};
    text-decoration: none;
    font-weight: 600;
  }
  a.active { background: ${function soft(p) { return p.theme.colors.primarySoft; }}; color: ${function strong(p) { return p.theme.colors.primaryHover; }}; }
  @media (max-width: 479px) { a { padding: 8px 6px; } }
`;

const Menu = styled.div`
  position: relative;
`;

const MenuPanel = styled.div`
  position: absolute;
  right: 0;
  top: calc(100% + 8px);
  min-width: 220px;
  padding: 8px;
  background: ${function surface(p) { return p.theme.colors.surface; }};
  border: 1px solid ${function border(p) { return p.theme.colors.borderSubtle; }};
  border-radius: 12px;
  box-shadow: ${function shadow(p) { return p.theme.shadow.raised; }};
  p { margin: 4px 8px 8px; font-size: 14px; color: ${function muted(p) { return p.theme.colors.textMuted; }}; word-break: break-all; }
  button { width: 100%; justify-content: flex-start; }
`;

const SkipLink = styled.a`
  position: absolute;
  left: 8px;
  top: -48px;
  padding: 8px 12px;
  background: ${function bg(p) { return p.theme.colors.primary; }};
  color: #ffffff;
  border-radius: 8px;
  z-index: 100;
  &:focus { top: 8px; color: #ffffff; }
`;

export default function AppHeader() {
  const user = useSelector(selectCurrentUser);
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const toast = useToast();
  const [open, setOpen] = useState(false);

  async function handleLogout() {
    setOpen(false);
    await dispatch(logout());
    navigate('/login');
  }

  async function handleLogoutEverywhere() {
    setOpen(false);
    try {
      await dispatch(logoutEverywhere()).unwrap();
      navigate('/login');
    } catch (problem) {
      toast.show(problem.message, 'error');
    }
  }

  function handleMenuKey(event) {
    if (event.key === 'Escape') setOpen(false);
  }

  return (
    <Bar>
      <SkipLink href="#main">Skip to content</SkipLink>
      <Inner>
        <Logo to={user ? '/trips' : '/'} aria-label="TripWeave home">
          <img src="/favicon.svg" alt="" width="28" height="28" />
          <span className="wide">TripWeave</span>
        </Logo>
        <Nav aria-label="Main">
          {user && <NavLink to="/trips"><span className="wide">My trips</span><span className="narrow">Trips</span></NavLink>}
        </Nav>
        {user ? (
          <Menu onKeyDown={handleMenuKey}>
            <Button $variant="ghost" aria-expanded={open} aria-haspopup="true" onClick={function toggle() { setOpen(!open); }}>
              <Avatar name={user.name} src={user.avatarUrl} size={30} title="" />
              <span className="visually-hidden">Account menu for</span>
              <span className="wide">{user.name.split(' ')[0]}</span>
            </Button>
            {open && (
              <MenuPanel>
                <p>Signed in as {user.email}</p>
                <Button $variant="ghost" onClick={function goProfile() { setOpen(false); navigate('/profile'); }}>Profile and password</Button>
                <Button $variant="ghost" onClick={handleLogout}>Log out</Button>
                <Button $variant="ghost" onClick={handleLogoutEverywhere}>Log out on all devices</Button>
              </MenuPanel>
            )}
          </Menu>
        ) : (
          <Nav aria-label="Account" style={{ flex: 'none' }}>
            <NavLink to="/login">Log in</NavLink>
            <NavLink to="/register">Sign up</NavLink>
          </Nav>
        )}
      </Inner>
    </Bar>
  );
}
