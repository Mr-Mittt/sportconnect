import { focusManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from '@/app/apiClient';
import { useAuthStore } from '@/app/authStore';
import { useMyProfile } from './useMyProfile';
import type { UserResponse } from './types';

function wrapper({ children }: { children: ReactNode }) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
}

const testUser = {
  id: 'user-1',
  email: 'jordan@example.com',
  firstName: 'Jordan',
  lastName: 'Lee',
  username: 'jordanlee',
  phoneNumber: null,
  avatarUrl: null,
  roles: ['ROLE_USER'],
};

const fixtureProfile: UserResponse = {
  id: 'user-1',
  email: 'jordan@example.com',
  firstName: 'Jordan',
  lastName: 'Lee',
  username: 'jordanlee',
  phoneNumber: null,
  dateOfBirth: null,
  gender: null,
  bio: 'Weekend baller.',
  avatarUrl: null,
  coverUrl: null,
  location: null,
  city: 'Hanoi',
  country: 'Vietnam',
  countryId: 1,
  regionId: 101,
  regionName: 'Hanoi',
  heightCm: null,
  weightKg: null,
  shoeSizeMm: null,
  isEmailVerified: true,
  isActive: true,
  roles: ['USER'],
  createdAt: '2026-01-01T00:00:00Z',
  lastLoginAt: null,
  fullName: 'Jordan Lee',
};

describe('useMyProfile', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    useAuthStore.getState().setSession(testUser, 'access-token');
  });

  afterEach(() => {
    useAuthStore.getState().clearSession();
  });

  it('fetches the logged-in user\'s full profile by their own id', async () => {
    vi.spyOn(apiClient, 'get').mockResolvedValueOnce({
      data: { success: true, message: '', data: fixtureProfile, timestamp: '' },
    });

    const { result } = renderHook(() => useMyProfile(), { wrapper });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(apiClient.get).toHaveBeenCalledWith('/users/me');
    expect(result.current.data?.city).toBe('Hanoi');
    expect(result.current.data?.country).toBe('Vietnam');
  });

  it('reads the profile again when the window regains focus (an email verified in the mail tab shows up, ACCOUNT-7)', async () => {
    const get = vi.spyOn(apiClient, 'get').mockResolvedValue({
      data: { success: true, message: '', data: fixtureProfile, timestamp: '' },
    });
    const { result } = renderHook(() => useMyProfile(), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(get).toHaveBeenCalledTimes(1);

    act(() => {
      focusManager.setFocused(false);
      focusManager.setFocused(true);
    });

    await waitFor(() => expect(get).toHaveBeenCalledTimes(2));
  });

  it('does not fetch while no user id is known yet', () => {
    useAuthStore.getState().clearSession();
    const spy = vi.spyOn(apiClient, 'get');

    renderHook(() => useMyProfile(), { wrapper });

    expect(spy).not.toHaveBeenCalled();
  });
});
