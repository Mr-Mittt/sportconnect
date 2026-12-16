import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import i18n from '@/app/i18n';
import { ProfileTabs } from './ProfileTabs';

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

describe('ProfileTabs', () => {
  afterEach(() => {
    Reflect.deleteProperty(window, 'matchMedia');
  });

  it('marks the active tab as selected', () => {
    render(<ProfileTabs activeTab="memories" onChange={() => {}} />);
    expect(screen.getByRole('tab', { name: 'Memories' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: 'Posts' })).toHaveAttribute('aria-selected', 'false');
  });

  it('calls onChange when a tab is clicked', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<ProfileTabs activeTab="posts" onChange={onChange} />);

    await user.click(screen.getByRole('tab', { name: 'Settings' }));
    expect(onChange).toHaveBeenCalledWith('settings');
  });

  it('moves selection with arrow keys', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<ProfileTabs activeTab="posts" onChange={onChange} />);

    screen.getByRole('tab', { name: 'Posts' }).focus();
    await user.keyboard('{ArrowDown}');
    expect(onChange).toHaveBeenCalledWith('memories');

    await user.keyboard('{ArrowUp}');
    expect(onChange).toHaveBeenLastCalledWith('posts');
  });

  it('renders Posts, Memories, Statistics, Settings in order', () => {
    render(<ProfileTabs activeTab="posts" onChange={() => {}} />);
    const tabs = screen.getAllByRole('tab').map((tab) => tab.textContent);
    expect(tabs).toEqual(['Posts', 'Memories', 'Statistics', 'Settings']);
  });

  // CLIENT-I18N-6: set and restore the locale explicitly — don't rely on a global reset.
  it('renders Vietnamese copy when the locale is vi', async () => {
    await i18n.changeLanguage('vi');
    render(<ProfileTabs activeTab="posts" onChange={() => {}} />);
    expect(screen.getByRole('tablist', { name: 'Các mục hồ sơ' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Bài viết' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Thống kê' })).toBeInTheDocument();
    await i18n.changeLanguage('en');
  });

  it('prefers an override-prefix key over the default copy', async () => {
    await i18n.changeLanguage('en');
    i18n.addResourceBundle(
      'en',
      'profileOverrideTest',
      { custom: { tabs: { posts: 'My writing' } } },
      true,
      true,
    );
    render(
      <ProfileTabs
        activeTab="posts"
        onChange={() => {}}
        i18nOverridePrefix="profileOverrideTest:custom"
      />,
    );
    expect(screen.getByRole('tab', { name: 'My writing' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Settings' })).toBeInTheDocument();
  });

  // CLIENT-SESSION-65
  it('is a 150px vertical rail from 640px and one scrolling line below it (CLIENT-MOBILE-SUPPORT-3: it no longer wraps)', () => {
    render(<ProfileTabs activeTab="posts" onChange={() => {}} />);
    const list = screen.getByRole('tablist');
    expect(list).toHaveClass('flex-row', 'overflow-x-auto', 'sm:w-[clamp(7.5rem,24%,9.375rem)]', 'sm:flex-col', 'sm:overflow-visible');
    expect(list).not.toHaveClass('flex-wrap');
    expect(list).not.toHaveClass('flex-col');
    for (const tab of screen.getAllByRole('tab')) expect(tab).toHaveClass('shrink-0', 'whitespace-nowrap');
  });

  it('says vertical on a wide viewport and horizontal on a phone, and moves with Left and Right in the row', async () => {
    stubViewport(true);
    render(<ProfileTabs activeTab="posts" onChange={() => {}} />);
    expect(screen.getByRole('tablist')).toHaveAttribute('aria-orientation', 'vertical');
    cleanup();
    stubViewport(false);
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<ProfileTabs activeTab="posts" onChange={onChange} />);
    expect(screen.getByRole('tablist')).toHaveAttribute('aria-orientation', 'horizontal');
    screen.getByRole('tab', { name: 'Posts' }).focus();
    await user.keyboard('{ArrowRight}');
    expect(onChange).toHaveBeenLastCalledWith('memories');
    onChange.mockClear();
    await user.keyboard('{ArrowDown}');
    expect(onChange).not.toHaveBeenCalled();
  });
});
