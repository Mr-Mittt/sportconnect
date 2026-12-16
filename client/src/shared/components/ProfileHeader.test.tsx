import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ProfileHeader } from './ProfileHeader';
import type { UserResponse } from '@/features/profile/types';

const baseUser: UserResponse = {
  id: 'user-1',
  email: 'bilal@example.com',
  firstName: 'Bilal',
  lastName: 'Nasser',
  username: 'bnasser',
  phoneNumber: null,
  dateOfBirth: null,
  gender: null,
  bio: 'Midfielder for FC Weekend Warriors.',
  avatarUrl: null,
  coverUrl: null,
  location: null,
  city: 'Riverside',
  country: null,
  countryId: null,
  regionId: 101,
  regionName: 'Riverside',
  heightCm: null,
  weightKg: null,
  shoeSizeMm: null,
  isEmailVerified: true,
  isActive: true,
  roles: ['USER'],
  createdAt: '2026-03-01T00:00:00Z',
  lastLoginAt: null,
  fullName: 'Bilal Nasser',
};

function renderHeader(overrides: Partial<UserResponse> = {}) {
  const onEditProfile = vi.fn();
  render(<ProfileHeader user={{ ...baseUser, ...overrides }} onEditProfile={onEditProfile} />);
  return { onEditProfile };
}

describe('ProfileHeader', () => {
  it('renders full name, handle, regionName, and bio in italic, wrapped in quotes', () => {
    renderHeader();
    expect(screen.getByText('Bilal Nasser')).toBeInTheDocument();
    expect(screen.getByText('@bnasser · Riverside')).toBeInTheDocument();
    const bio = screen.getByText('“Midfielder for FC Weekend Warriors.”');
    expect(bio).toBeInTheDocument();
    expect(bio).toHaveClass('italic');
  });

  it('falls back to initials when avatarUrl is null', () => {
    renderHeader({ avatarUrl: null });
    expect(screen.getByText('BN')).toBeInTheDocument();
  });

  it('renders no bio paragraph when bio is null', () => {
    renderHeader({ bio: null });
    expect(screen.queryByText('“Midfielder for FC Weekend Warriors.”')).not.toBeInTheDocument();
  });

  it('renders no bio paragraph when bio is an empty string', () => {
    renderHeader({ bio: '' });
    expect(screen.getByText('Bilal Nasser')).toBeInTheDocument();
    expect(screen.queryByRole('paragraph')).not.toBeInTheDocument();
  });

  it('omits @username from the handle line when username is null', () => {
    renderHeader({ username: null });
    expect(screen.getByText('Riverside')).toBeInTheDocument();
    expect(screen.queryByText(/@/)).not.toBeInTheDocument();
  });

  it('omits the region segment from the handle line when regionName is null', () => {
    renderHeader({ regionId: null, regionName: null });
    expect(screen.getByText('@bnasser')).toBeInTheDocument();
  });

  it('never falls back to the legacy city string when regionName is null (CLIENT-REF-3, user decision)', () => {
    renderHeader({ regionId: null, regionName: null });
    expect(screen.queryByText(/Riverside/)).not.toBeInTheDocument();
  });

  it('renders no handle line at all when both username and regionName are null', () => {
    renderHeader({ username: null, regionId: null, regionName: null });
    expect(screen.queryByText(/@|Riverside/)).not.toBeInTheDocument();
  });

  it('calls onEditProfile when the button is clicked', async () => {
    const user = userEvent.setup();
    const { onEditProfile } = renderHeader();

    await user.click(screen.getByRole('button', { name: 'Edit profile' }));

    expect(onEditProfile).toHaveBeenCalledTimes(1);
  });

  // CLIENT-MOBILE-SUPPORT-3
  it('keeps "Edit profile" as the accessible name while the text is visually hidden below md', () => {
    renderHeader();
    const button = screen.getByRole('button', { name: 'Edit profile' });
    expect(button.querySelector('span')).toHaveClass('max-md:sr-only');
  });

  it('has an 80px avatar below md (120px from md) and a small bottom gap below md', () => {
    const { container } = render(<ProfileHeader user={baseUser} onEditProfile={() => {}} />);
    const avatar = container.querySelector('[data-slot="avatar"], span.rounded-full') as HTMLElement;
    expect(avatar).toHaveClass('size-20', 'md:size-[120px]');
    expect(container.firstElementChild).toHaveClass('mb-1', 'md:mb-3.5');
  });

});
