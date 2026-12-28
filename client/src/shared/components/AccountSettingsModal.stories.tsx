import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState, type ReactNode } from 'react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { apiClient } from '@/app/apiClient';
import type { CountryResponse, LanguageResponse, RegionResponse } from '@/shared/types/reference';
import type { UserResponse } from '@/features/profile/types';
import { userEvent, within } from 'storybook/test';
import { AccountSettingsModal } from './AccountSettingsModal';

const languages: LanguageResponse[] = [
  { code: 'en', name: 'English', nativeName: 'English' },
  { code: 'vi', name: 'Vietnamese', nativeName: 'Tiếng Việt' },
];
const vietnam: CountryResponse = { id: 1, iso2: 'VN', iso3: 'VNM', name: 'Vietnam', defaultLanguageCode: 'vi' };
const countries: CountryResponse[] = [vietnam];
const hanoi: RegionResponse = { id: 101, countryId: 1, isoCode: 'VN-HN', name: 'Hanoi', nativeName: 'Hà Nội' };
const regions: RegionResponse[] = [hanoi];

function apiResponse<T>(data: T) {
  return { data: { success: true, message: '', data, timestamp: '' } };
}

/**
 * CLIENT-REF-3: `AccountSettingsModal` now wires `useGeoLocaleFieldsData()` itself (real TanStack
 * Query hooks) — same `apiClient`-mocking approach `RegisterForm.stories.tsx` established (no
 * `msw-storybook-addon` wired into this repo's `.storybook/`).
 */
function mockGet(url: string): { data: unknown } {
  if (url === '/reference/languages') return apiResponse(languages);
  if (url === '/reference/countries') return apiResponse(countries);
  if (url.startsWith('/reference/countries/')) return apiResponse(regions);
  throw new globalThis.Error(`unexpected GET ${url}`);
}
apiClient.get = (async (url: string) => mockGet(url)) as typeof apiClient.get;
apiClient.post = (async () =>
  apiResponse({ language: null, country: null, region: null, source: null })) as typeof apiClient.post;

/** The modal's unsaved-changes guard (ACCOUNT-5) uses `useBlocker`, which needs a data router. */
function WithDataRouter({ children }: { children: ReactNode }) {
  const [router] = useState(() => createMemoryRouter([{ path: '/', element: children }]));
  return <RouterProvider router={router} />;
}

const baseUser: UserResponse = {
  id: 'user-1',
  email: 'jordan@example.com',
  firstName: 'Jordan',
  lastName: 'Lee',
  username: 'jordanlee',
  phoneNumber: '0123456789',
  dateOfBirth: '1995-06-12',
  gender: 'FEMALE',
  bio: 'Weekend baller, always up for a pickup game.',
  avatarUrl: null,
  coverUrl: null,
  location: null,
  city: 'Hanoi',
  country: 'Vietnam',
  countryId: 1,
  regionId: 101,
  regionName: 'Hanoi',
  heightCm: 170,
  weightKg: 62,
  shoeSizeMm: 240,
  isEmailVerified: true,
  isActive: true,
  roles: ['USER'],
  createdAt: '2026-01-01T00:00:00Z',
  lastLoginAt: null,
  fullName: 'Jordan Lee',
};

const meta = {
  title: 'Shared/AccountSettingsModal',
  component: AccountSettingsModal,
  decorators: [
    (Story) => (
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <WithDataRouter>
          <Story />
        </WithDataRouter>
      </QueryClientProvider>
    ),
  ],
  args: {
    isOpen: true,
    onClose: () => {},
    user: baseUser,
    languageCode: 'vi',
    onSave: () => {},
    isSaving: false,
    errorMessage: null,
  },
} satisfies Meta<typeof AccountSettingsModal>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

/** ACCOUNT-3: the Password section shows once `AppShell` passes the change-password handler. */
export const WithChangePassword: Story = { args: { onChangePassword: () => {} } };

/** ACCOUNT-7: the email row above Change password (verified), and the unverified variant with its link. */
export const WithEmailRow: Story = {
  args: {
    onChangePassword: () => {},
    onChangeEmail: () => {},
    emailVerification: { send: () => {}, isSending: false, hasSent: false, resendSecondsLeft: 0, errorMessage: null },
  },
};
/** CLIENT-PWA-2: the Notifications switch, shown where this browser can take a web push. */
export const WithNotificationsSwitch: Story = {
  args: {
    pushNotifications: {
      status: 'off',
      isBusy: false,
      errorMessage: null,
      enable: async () => {},
      disable: async () => {},
      release: async () => {},
    },
  },
};

export const WithUnverifiedEmailRow: Story = {
  args: {
    ...WithEmailRow.args,
    user: { ...baseUser, isEmailVerified: false },
  },
};

/** Every optional field unset — the empty-state layout, including no Country/Region/Language
 * chosen yet (CLIENT-REF-3). */
export const EmptyProfile: Story = {
  args: {
    user: {
      ...baseUser,
      firstName: null,
      lastName: null,
      username: null,
      phoneNumber: null,
      dateOfBirth: null,
      gender: null,
      bio: null,
      city: null,
      country: null,
      countryId: null,
      regionId: null,
      regionName: null,
      heightCm: null,
      weightKg: null,
      shoeSizeMm: null,
    },
    languageCode: null,
  },
};

/** CLIENT-REF-3: `countryId` is `null` but `country` still holds old free text — the legacy hint
 * renders above the (empty) Country select. */
export const LegacyUnmatchedCountry: Story = {
  args: {
    user: { ...baseUser, country: 'USA', countryId: null, regionId: null, regionName: null },
  },
};

/** U25: the saved phone could not be parsed (status INVALID), so the hint shows under the field. */
export const InvalidPhone: Story = {
  args: { user: { ...baseUser, phoneNumber: '555-0100', phoneStatus: 'INVALID' } },
};

export const Saving: Story = {
  args: { isSaving: true },
};

/** ACCOUNT-8: the first name emptied and Save pressed: the inline error under the field, focus on it, nothing sent. */
export const FirstNameRequired: Story = {
  play: async () => {
    const dialog = within(document.body);
    const field = await dialog.findByLabelText(/^First name/);
    await userEvent.clear(field);
    await userEvent.click(dialog.getByRole('button', { name: 'Save changes' }));
  },
};

export const ErrorState: Story = {
  args: { errorMessage: 'Username must be between 3 and 50 characters' },
};
