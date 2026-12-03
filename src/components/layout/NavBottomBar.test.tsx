import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import NavBottomBar from './NavBottomBar';
import { AuthProvider } from '../../store/AuthContext';
function setup(path = '/dashboard') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AuthProvider>
        <NavBottomBar />
      </AuthProvider>
    </MemoryRouter>,
  );
}
describe('NavBottomBar (mobile tabs)', () => {
  it('shows Home, Girl AI, SOS, Safety and More with SOS linking to /sos', () => {
    setup();
    const nav = screen.getByRole('navigation', { name: 'Main navigation' });
    expect(within(nav).getByRole('link', { name: 'Open SOS' })).toHaveAttribute('href', '/sos');
    expect(within(nav).getByRole('link', { name: 'Home' })).toHaveAttribute('aria-current', 'page');
    expect(within(nav).getByRole('link', { name: 'Girl AI' })).toHaveAttribute('href', '/girl-ai');
    expect(within(nav).getByRole('link', { name: 'Safety' })).toHaveAttribute('href', '/safety-center');
    expect(within(nav).getByRole('button', { name: 'More' })).toBeInTheDocument();
  });
  it('More opens a sheet with the other sections and closes on Escape', () => {
    setup();
    fireEvent.click(screen.getByRole('button', { name: 'More' }));
    const dialog = screen.getByRole('dialog', { name: 'All sections' });
    for (const name of ['Trusted Contacts', 'Journey Planner', 'Emergency Services', 'Safety History', 'Cycle tracker', 'Safe Places', 'Settings', 'Support']) {
      expect(within(dialog).getByRole('link', { name })).toBeInTheDocument();
    }
    expect(within(dialog).queryByRole('link', { name: 'Admin' })).toBeNull();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
