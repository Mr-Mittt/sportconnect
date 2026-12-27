import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import i18n from '@/app/i18n';
import { RegionCommunityLine } from '@/features/regionCommunity/components/RegionCommunityLine';
import { FeedbackButton } from './FeedbackButton';
import { TopBar } from './TopBar';

const user = { initials: 'JL', name: 'Jordan Lee', email: 'jordan@example.com', avatarUrl: null };

describe('TopBar', () => {
  // The vi test switches i18n directly (not via localeStore), which src/test/setup.ts's own
  // revert doesn't cover.
  afterEach(async () => {
    await i18n.changeLanguage('en');
  });

  it('draws the install slot just before the bell, and nothing when it is not given', () => {
    const props = { user, onLogout: vi.fn(), onOpenProfile: vi.fn(), onOpenAccountSettings: vi.fn() };
    const { rerender } = render(<TopBar {...props} notificationBell={<button type="button">Bell</button>} />);
    expect(screen.queryByRole('button', { name: 'Install the app' })).not.toBeInTheDocument();
    rerender(
      <TopBar
        {...props}
        notificationBell={<button type="button">Bell</button>}
        installButton={<button type="button">Install the app</button>}
      />,
    );
    const install = screen.getByRole('button', { name: 'Install the app' });
    const bell = screen.getByRole('button', { name: 'Bell' });
    expect(install.compareDocumentPosition(bell) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('renders the feedback slot beside the sport slot, and nothing when it is not given', () => {
    const { rerender } = render(
      <TopBar user={user} onLogout={vi.fn()} onOpenProfile={vi.fn()} onOpenAccountSettings={vi.fn()} notificationBell={null} />,
    );
    expect(screen.queryByRole('button', { name: 'Feedback' })).not.toBeInTheDocument();
    rerender(
      <TopBar
        user={user}
        onLogout={vi.fn()}
        onOpenProfile={vi.fn()}
        onOpenAccountSettings={vi.fn()}
        notificationBell={null}
        feedbackButton={<FeedbackButton variant="icon" onClick={vi.fn()} />}
      />,
    );
    expect(screen.getByRole('button', { name: 'Feedback' })).toBeInTheDocument();
  });

  it('renders the region line under the wordmark when given, and nothing when not (SPORT-20)', () => {
    const { rerender } = render(
      <TopBar user={user} onLogout={vi.fn()} onOpenProfile={vi.fn()} onOpenAccountSettings={vi.fn()} notificationBell={null} />,
    );
    expect(screen.queryByText(/Hanoi · 4 players/)).not.toBeInTheDocument();
    rerender(
      <TopBar
        user={user}
        onLogout={vi.fn()}
        onOpenProfile={vi.fn()}
        onOpenAccountSettings={vi.fn()}
        notificationBell={null}
        regionLine={<RegionCommunityLine countryName="Vietnam" regionName="Hanoi" count={4} />}
      />,
    );
    const line = screen.getByText(/Hanoi · 4 players/);
    // Its own grid row under the wordmark's cell (col 1, row 2 from md; full width on its own row below md), not beside it.
    const cell = line.closest('div.row-start-2');
    expect(cell).toHaveClass('col-span-2', 'md:col-span-1', 'md:col-start-1');
    expect(cell).not.toContainElement(screen.getByText('YourSport'));
    expect(screen.getByText('YourSport').compareDocumentPosition(line) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('shows the user initials', () => {
    render(<TopBar user={user} onLogout={vi.fn()} onOpenProfile={vi.fn()} onOpenAccountSettings={vi.fn()} notificationBell={null} />);
    expect(screen.getByText('JL')).toBeInTheDocument();
  });

  describe('avatar (A36)', () => {
    const originalImage = window.Image;
    // Radix only renders the <img> after the browser loads it; jsdom never does, so a stand-in image that loads (or fails) on cue.
    function stubImage(outcome: 'load' | 'error') {
      class StubImage {
        referrerPolicy = '';
        crossOrigin: string | null = null;
        complete = false;
        naturalWidth = 0;
        private listeners = new Map<string, (event: { currentTarget: unknown }) => void>();
        addEventListener(type: string, listener: (event: { currentTarget: unknown }) => void) {
          this.listeners.set(type, listener);
        }
        removeEventListener(type: string) {
          this.listeners.delete(type);
        }
        set src(_value: string) {
          queueMicrotask(() => {
            this.complete = true;
            this.naturalWidth = outcome === 'load' ? 1 : 0;
            this.listeners.get(outcome)?.({ currentTarget: this });
          });
        }
      }
      window.Image = StubImage as unknown as typeof Image;
    }
    afterEach(() => {
      window.Image = originalImage;
    });

    it('shows the avatar picture in the account button and in the open menu when there is one', async () => {
      stubImage('load');
      const player = userEvent.setup();
      const { container } = render(
        <TopBar
          user={{ ...user, avatarUrl: 'https://lh3.googleusercontent.com/a/photo=s96-c' }}
          onLogout={vi.fn()}
          onOpenProfile={vi.fn()} onOpenAccountSettings={vi.fn()}
          notificationBell={null}
        />,
      );
      await vi.waitFor(() => expect(container.querySelector('img')?.getAttribute('src')).toBe('https://lh3.googleusercontent.com/a/photo=s96-c'));
      expect(container.querySelector('img')?.getAttribute('referrerpolicy')).toBe('no-referrer');

      await player.click(screen.getByRole('button', { name: 'Your account' }));
      await vi.waitFor(() => expect(document.body.querySelectorAll('img')).toHaveLength(2));
    });

    it('keeps the initials when there is no avatar', () => {
      const { container } = render(<TopBar user={user} onLogout={vi.fn()} onOpenProfile={vi.fn()} onOpenAccountSettings={vi.fn()} notificationBell={null} />);
      expect(container.querySelector('img')).toBeNull();
      expect(screen.getByText('JL')).toBeInTheDocument();
    });

    it('falls back to the initials when the picture cannot be loaded', async () => {
      stubImage('error');
      const { container } = render(
        <TopBar user={{ ...user, avatarUrl: 'https://lh3.googleusercontent.com/gone' }} onLogout={vi.fn()} onOpenProfile={vi.fn()} onOpenAccountSettings={vi.fn()} notificationBell={null} />,
      );
      expect(screen.getByText('JL')).toBeInTheDocument();
      await Promise.resolve();
      expect(container.querySelector('img')).toBeNull();
    });
  });

  it('renders the notificationBell slot beside the account menu, with no search button (SPORT-20 follow-up: it did nothing)', () => {
    render(
      <TopBar
        user={user}
        onLogout={vi.fn()}
        onOpenProfile={vi.fn()}
        onOpenAccountSettings={vi.fn()}
        notificationBell={<button type="button">Notifications</button>}
      />,
    );

    expect(screen.getByRole('button', { name: 'Notifications' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Your account' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Search' })).not.toBeInTheDocument();
  });

  it('opens the account menu on click, showing the identity header', async () => {
    const player = userEvent.setup();
    render(<TopBar user={user} onLogout={vi.fn()} onOpenProfile={vi.fn()} onOpenAccountSettings={vi.fn()} notificationBell={null} />);

    expect(screen.queryByText('jordan@example.com')).not.toBeInTheDocument();
    await player.click(screen.getByRole('button', { name: 'Your account' }));

    expect(screen.getByText('Jordan Lee')).toBeInTheDocument();
    expect(screen.getByText('jordan@example.com')).toBeInTheDocument();
  });

  it('calls onLogout when the Log out item is selected', async () => {
    const player = userEvent.setup();
    const onLogout = vi.fn();
    render(<TopBar user={user} onLogout={onLogout} onOpenProfile={vi.fn()} onOpenAccountSettings={vi.fn()} notificationBell={null} />);

    await player.click(screen.getByRole('button', { name: 'Your account' }));
    await player.click(screen.getByRole('menuitem', { name: 'Log out' }));

    expect(onLogout).toHaveBeenCalledTimes(1);
  });

  it('closes the menu on Escape without calling onLogout', async () => {
    const player = userEvent.setup();
    const onLogout = vi.fn();
    render(<TopBar user={user} onLogout={onLogout} onOpenProfile={vi.fn()} onOpenAccountSettings={vi.fn()} notificationBell={null} />);

    await player.click(screen.getByRole('button', { name: 'Your account' }));
    expect(screen.getByRole('menuitem', { name: 'Log out' })).toBeInTheDocument();

    await player.keyboard('{Escape}');
    expect(screen.queryByRole('menuitem', { name: 'Log out' })).not.toBeInTheDocument();
    expect(onLogout).not.toHaveBeenCalled();
  });

  // CLIENT-I18N-1's "small integration test that switching language re-renders a translated
  // component" — proof the infrastructure actually works end to end, not just that localeStore's
  // own unit tests pass. src/test/setup.ts's afterEach reverts i18n back to 'en' for every other
  // test in the suite.
  it('renders the Log out item in Vietnamese when the locale is vi (CLIENT-I18N-1)', async () => {
    const player = userEvent.setup();
    await i18n.changeLanguage('vi');
    render(<TopBar user={user} onLogout={vi.fn()} onOpenProfile={vi.fn()} onOpenAccountSettings={vi.fn()} notificationBell={null} />);

    await player.click(screen.getByRole('button', { name: 'Tài khoản của bạn' }));

    expect(screen.getByRole('menuitem', { name: 'Đăng xuất' })).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: 'Cài đặt tài khoản' })).toBeInTheDocument();
  });

  it('calls onOpenAccountSettings (not onLogout) when Account settings is selected (ACCOUNT-1)', async () => {
    const player = userEvent.setup();
    const onLogout = vi.fn();
    const onOpenAccountSettings = vi.fn();
    render(
      <TopBar
        user={user}
        onLogout={onLogout}
        onOpenProfile={vi.fn()}
        onOpenAccountSettings={onOpenAccountSettings}
        notificationBell={null}
      />,
    );

    await player.click(screen.getByRole('button', { name: 'Your account' }));
    await player.click(screen.getByRole('menuitem', { name: 'Account settings' }));

    expect(onOpenAccountSettings).toHaveBeenCalledTimes(1);
    expect(onLogout).not.toHaveBeenCalled();
  });

  it('lists Profile first in the account menu and opens the profile page without the other actions (CLIENT-MOBILE-SUPPORT-3)', async () => {
    const player = userEvent.setup();
    const onLogout = vi.fn();
    const onOpenProfile = vi.fn();
    const onOpenAccountSettings = vi.fn();
    render(
      <TopBar
        user={user}
        onLogout={onLogout}
        onOpenProfile={onOpenProfile}
        onOpenAccountSettings={onOpenAccountSettings}
        notificationBell={null}
      />,
    );

    await player.click(screen.getByRole('button', { name: 'Your account' }));
    expect(screen.getAllByRole('menuitem').map((item) => item.textContent)).toEqual(['Profile', 'Account settings', 'Log out']);
    await player.click(screen.getByRole('menuitem', { name: 'Profile' }));

    expect(onOpenProfile).toHaveBeenCalledTimes(1);
    expect(onOpenAccountSettings).not.toHaveBeenCalled();
    expect(onLogout).not.toHaveBeenCalled();
  });

  it('reaches Profile from the keyboard: the menu opens on Enter and focus starts on Profile (CLIENT-MOBILE-SUPPORT-3)', async () => {
    const player = userEvent.setup();
    const onOpenProfile = vi.fn();
    render(
      <TopBar user={user} onLogout={vi.fn()} onOpenProfile={onOpenProfile} onOpenAccountSettings={vi.fn()} notificationBell={null} />,
    );

    screen.getByRole('button', { name: 'Your account' }).focus();
    await player.keyboard('{Enter}');
    expect(screen.getByRole('menuitem', { name: 'Profile' })).toHaveFocus();
    await player.keyboard('{Enter}');

    expect(onOpenProfile).toHaveBeenCalledTimes(1);
  });
});
