import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GroupTabs } from './GroupTabs';
import i18n from '@/app/i18n';

/** Makes `window.matchMedia` answer for the 640px breakpoint: `true` = a desktop-width viewport (the rail), `false` = a phone (the row). */
function stubViewport(wide: boolean) {
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: (query: string) => ({
      matches: wide && query.includes('640px'),
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }),
  });
}

describe('GroupTabs', () => {
  afterEach(() => {
    Reflect.deleteProperty(window, 'matchMedia');
  });

  it('marks the active tab as selected', () => {
    render(<GroupTabs activeTab="chat" onChange={() => {}} />);
    expect(screen.getByRole('tab', { name: 'Chat' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: 'Posts' })).toHaveAttribute('aria-selected', 'false');
  });

  it('calls onChange when a tab is clicked', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<GroupTabs activeTab="posts" onChange={onChange} />);

    await user.click(screen.getByRole('tab', { name: 'Settings' }));
    expect(onChange).toHaveBeenCalledWith('settings');
  });

  it('moves selection with arrow keys', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<GroupTabs activeTab="posts" onChange={onChange} />);

    screen.getByRole('tab', { name: 'Posts' }).focus();
    await user.keyboard('{ArrowDown}');
    expect(onChange).toHaveBeenCalledWith('sessions');

    await user.keyboard('{ArrowUp}');
    expect(onChange).toHaveBeenLastCalledWith('posts');
  });

  // GRP-3, CLIENT-GROUP-SESSION-2
  it('renders a Members tab after Chat, before Settings, and calls onChange when clicked', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<GroupTabs activeTab="posts" onChange={onChange} />);

    const tabs = screen.getAllByRole('tab').map((tab) => tab.textContent);
    expect(tabs).toEqual(['Posts', 'Sessions', 'Statistics', 'Chat', 'Members', 'Settings']);

    await user.click(screen.getByRole('tab', { name: 'Members' }));
    expect(onChange).toHaveBeenCalledWith('members');
  });

  // CLIENT-GROUP-SESSION-2
  it('renders a Sessions tab between Posts and Chat and calls onChange when clicked', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<GroupTabs activeTab="posts" onChange={onChange} />);

    await user.click(screen.getByRole('tab', { name: 'Sessions' }));
    expect(onChange).toHaveBeenCalledWith('sessions');
  });

  it('wraps the arrow keys over the six tabs, Sessions and Statistics included', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<GroupTabs activeTab="settings" onChange={onChange} />);
    screen.getByRole('tab', { name: 'Settings' }).focus();
    await user.keyboard('{ArrowDown}');
    expect(onChange).toHaveBeenLastCalledWith('posts');
    await user.keyboard('{End}');
    expect(onChange).toHaveBeenLastCalledWith('settings');
    await user.keyboard('{Home}');
    expect(onChange).toHaveBeenLastCalledWith('posts');
  });

  // CLIENT-GROUP-FUND-1
  it('hides the Fund tab unless the caller says it is visible', () => {
    render(<GroupTabs activeTab="posts" onChange={() => {}} />);
    expect(screen.queryByRole('tab', { name: 'Fund' })).not.toBeInTheDocument();
  });

  it('shows the Fund tab between Statistics and Chat when asked, and calls onChange when clicked', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<GroupTabs activeTab="posts" onChange={onChange} showFund />);

    expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual([
      'Posts',
      'Sessions',
      'Statistics',
      'Fund',
      'Chat',
      'Members',
      'Settings',
    ]);
    await user.click(screen.getByRole('tab', { name: 'Fund' }));
    expect(onChange).toHaveBeenCalledWith('fund');
  });

  it('walks the arrow keys through the Fund tab only while it is shown', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const { rerender } = render(<GroupTabs activeTab="statistics" onChange={onChange} showFund />);
    screen.getByRole('tab', { name: 'Statistics' }).focus();
    await user.keyboard('{ArrowDown}');
    expect(onChange).toHaveBeenLastCalledWith('fund');

    rerender(<GroupTabs activeTab="statistics" onChange={onChange} />);
    screen.getByRole('tab', { name: 'Statistics' }).focus();
    await user.keyboard('{ArrowDown}');
    expect(onChange).toHaveBeenLastCalledWith('chat');
  });

  it('renders the Fund tab in Vietnamese', async () => {
    await i18n.changeLanguage('vi');
    render(<GroupTabs activeTab="posts" onChange={() => {}} showFund />);
    expect(screen.getByRole('tab', { name: 'Quỹ' })).toBeInTheDocument();
    await i18n.changeLanguage('en');
  });

  // CLIENT-I18N-7: set and restore the locale explicitly — don't rely on a global reset.
  it('renders Vietnamese copy when the locale is vi', async () => {
    await i18n.changeLanguage('vi');
    render(<GroupTabs activeTab="posts" onChange={() => {}} />);
    expect(screen.getByRole('tablist', { name: 'Các mục của nhóm' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Buổi chơi' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Trò chuyện' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Cài đặt' })).toBeInTheDocument();
    await i18n.changeLanguage('en');
  });

  it('prefers an override-prefix key over the default copy', async () => {
    await i18n.changeLanguage('en');
    i18n.addResourceBundle(
      'en',
      'groupsOverrideTest',
      { custom: { tabs: { posts: 'My writing' } } },
      true,
      true,
    );
    render(
      <GroupTabs
        activeTab="posts"
        onChange={() => {}}
        i18nOverridePrefix="groupsOverrideTest:custom"
      />,
    );
    expect(screen.getByRole('tab', { name: 'My writing' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Chat' })).toBeInTheDocument(); // un-overridden key falls back
  });

  // CLIENT-SESSION-65
  it('has a Statistics tab right after Sessions that calls onChange when clicked', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<GroupTabs activeTab="posts" onChange={onChange} />);
    const tabs = screen.getAllByRole('tab').map((tab) => tab.textContent);
    expect(tabs.indexOf('Statistics')).toBe(tabs.indexOf('Sessions') + 1);
    await user.click(screen.getByRole('tab', { name: 'Statistics' }));
    expect(onChange).toHaveBeenCalledWith('statistics');
  });

  it('is a 150px vertical rail from 640px and one scrolling line below it (the classes switch at the sm breakpoint; CLIENT-MOBILE-SUPPORT-3: it no longer wraps)', () => {
    render(<GroupTabs activeTab="posts" onChange={() => {}} />);
    const list = screen.getByRole('tablist');
    expect(list).toHaveClass('flex-row', 'overflow-x-auto', 'sm:w-(--side-rail-width)', 'sm:flex-col', 'sm:overflow-visible');
    expect(list).not.toHaveClass('flex-wrap');
    expect(list).not.toHaveClass('flex-col');
    for (const tab of screen.getAllByRole('tab')) expect(tab).toHaveClass('shrink-0', 'whitespace-nowrap');
  });

  it('says vertical on a wide viewport and horizontal on a phone', () => {
    stubViewport(true);
    render(<GroupTabs activeTab="posts" onChange={() => {}} />);
    expect(screen.getByRole('tablist')).toHaveAttribute('aria-orientation', 'vertical');
    cleanup();
    stubViewport(false);
    render(<GroupTabs activeTab="posts" onChange={() => {}} />);
    expect(screen.getByRole('tablist')).toHaveAttribute('aria-orientation', 'horizontal');
  });

  it('moves with Left and Right in the phone row, and no longer with Up and Down', async () => {
    stubViewport(false);
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<GroupTabs activeTab="posts" onChange={onChange} />);
    screen.getByRole('tab', { name: 'Posts' }).focus();
    await user.keyboard('{ArrowRight}');
    expect(onChange).toHaveBeenLastCalledWith('sessions');
    await user.keyboard('{ArrowLeft}');
    expect(onChange).toHaveBeenLastCalledWith('posts');
    onChange.mockClear();
    await user.keyboard('{ArrowDown}');
    expect(onChange).not.toHaveBeenCalled();
  });
});
