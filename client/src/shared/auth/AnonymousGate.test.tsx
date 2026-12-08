import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import '@/app/i18n';
import { AnonymousGate } from './AnonymousGate';
import { useAuthGate } from './useAuthGate';

function Probe({ action }: { action: () => void }) {
  const gate = useAuthGate();
  return (
    <button type="button" onClick={gate.guard(action)}>
      act
    </button>
  );
}

function LoginSpy() {
  const location = useLocation();
  return <div>Login page from {(location.state as { from: string }).from}</div>;
}

describe('useAuthGate', () => {
  it('runs the action itself outside AnonymousGate (a signed-in screen)', async () => {
    const action = vi.fn();
    render(<Probe action={action} />);
    await userEvent.click(screen.getByRole('button', { name: 'act' }));
    expect(action).toHaveBeenCalledOnce();
    expect(screen.queryByText('Login required')).not.toBeInTheDocument();
  });

  it('inside AnonymousGate never runs the action and opens Login required', async () => {
    const action = vi.fn();
    render(
      <MemoryRouter>
        <AnonymousGate>
          <Probe action={action} />
        </AnonymousGate>
      </MemoryRouter>,
    );
    await userEvent.click(screen.getByRole('button', { name: 'act' }));
    expect(action).not.toHaveBeenCalled();
    expect(screen.getByText('Login required')).toBeInTheDocument();
  });

  it('Got it goes to /login carrying the item link', async () => {
    render(
      <MemoryRouter initialEntries={['/sessions/7?x=1']}>
        <Routes>
          <Route path="/login" element={<LoginSpy />} />
          <Route
            path="/sessions/:id"
            element={
              <AnonymousGate>
                <Probe action={() => undefined} />
              </AnonymousGate>
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await userEvent.click(screen.getByRole('button', { name: 'act' }));
    await userEvent.click(screen.getByRole('button', { name: 'Got it' }));
    expect(screen.getByText('Login page from /sessions/7?x=1')).toBeInTheDocument();
  });
});
