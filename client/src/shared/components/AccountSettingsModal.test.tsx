import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement } from 'react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import i18n from '@/app/i18n';
import { apiClient } from '@/app/apiClient';
import { MAX_BIO_LENGTH } from '@/features/profile/types';
import type { UserResponse } from '@/features/profile/types';
import type { CountryResponse, LanguageResponse, RegionResponse } from '@/shared/types/reference';
import { AccountSettingsModal } from './AccountSettingsModal';

const languages: LanguageResponse[] = [
  { code: 'en', name: 'English', nativeName: 'English' },
  { code: 'vi', name: 'Vietnamese', nativeName: 'Tiếng Việt' },
];
const vietnam: CountryResponse = { id: 1, iso2: 'VN', iso3: 'VNM', name: 'Vietnam', defaultLanguageCode: 'vi' };
const singapore: CountryResponse = { id: 2, iso2: 'SG', iso3: 'SGP', name: 'Singapore', defaultLanguageCode: null };
const countries: CountryResponse[] = [vietnam, singapore];
const hanoi: RegionResponse = { id: 101, countryId: 1, isoCode: 'VN-HN', name: 'Hanoi', nativeName: 'Hà Nội' };
const hcmc: RegionResponse = { id: 102, countryId: 1, isoCode: 'VN-SG', name: 'Ho Chi Minh City', nativeName: 'Hồ Chí Minh' };
const regionsByCountry: Record<number, RegionResponse[]> = { 1: [hanoi, hcmc], 2: [] };

function apiResponse<T>(data: T) {
  return { data: { success: true, message: '', data, timestamp: '' } };
}
const allNullResolve = apiResponse({ language: null, country: null, region: null, source: null });

/**
 * CLIENT-REF-3: `AccountSettingsModal` now wires `useGeoLocaleFieldsData()` itself (real TanStack
 * Query hooks), so rendering it for real needs a `QueryClientProvider` and the same
 * `apiClient`-mocking approach `RegisterForm.test.tsx` established — an all-null resolve keeps
 * every pre-existing assertion below unaffected (the geo fields render seeded from `user`/
 * `languageCode` props, untouched by the silent mount resolve).
 */
beforeEach(() => {
  vi.spyOn(apiClient, 'get').mockImplementation(async (url: unknown) => {
    const path = url as string;
    if (path === '/reference/languages') return apiResponse(languages);
    if (path === '/reference/countries') return apiResponse(countries);
    const regionsMatch = /\/reference\/countries\/(\d+)\/regions/.exec(path);
    if (regionsMatch) return apiResponse(regionsByCountry[Number(regionsMatch[1])] ?? []);
    throw new Error(`unexpected GET ${path}`);
  });
  vi.spyOn(apiClient, 'post').mockResolvedValue(allNullResolve);
});

function renderWithProviders(ui: ReactElement) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  // The unsaved-changes guard (ACCOUNT-5) uses `useBlocker`, which needs a data router.
  const router = createMemoryRouter([{ path: '/', element: ui }]);
  return render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}

function user(overrides: Partial<UserResponse> = {}): UserResponse {
  return {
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
    ...overrides,
  };
}

describe('AccountSettingsModal', () => {
  it('renders seeded from the user prop, including the physical-stats fields', async () => {
    renderWithProviders(
      <AccountSettingsModal
        isOpen
        onClose={vi.fn()}
        user={user({ phoneNumber: '0123456789', heightCm: 180, weightKg: 75, shoeSizeMm: 265 })}
        languageCode="vi"
        onSave={vi.fn()}
        isSaving={false}
        errorMessage={null}
      />,
    );

    expect(screen.getByLabelText(/^First name/)).toHaveValue('Jordan');
    expect(screen.getByLabelText('Last name')).toHaveValue('Lee');
    expect(screen.getByLabelText('Username')).toHaveValue('jordanlee');
    expect(screen.getByLabelText('Bio')).toHaveValue('Weekend baller.');
    // Options render only once the mocked reference GETs resolve.
    await waitFor(() => expect(screen.getByLabelText('Country')).toHaveValue('1'));
    await waitFor(() => expect(screen.getByLabelText('Region')).toHaveValue('101'));
    await waitFor(() => expect(screen.getByLabelText('Language')).toHaveValue('vi'));
    expect(screen.getByLabelText('Phone number')).toHaveValue('0123456789');
    expect(screen.getByLabelText('Height (cm)')).toHaveValue(180);
    expect(screen.getByLabelText('Weight (kg)')).toHaveValue(75);
    expect(screen.getByLabelText('Shoe size (JP, mm)')).toHaveValue(265);
  });

  it('allows a shoe size up to the raised 500 bound (PROFILE-10)', () => {
    renderWithProviders(
      <AccountSettingsModal
        isOpen
        onClose={vi.fn()}
        user={user()}
        languageCode="vi"
        onSave={vi.fn()}
        isSaving={false}
        errorMessage={null}
      />,
    );

    expect(screen.getByLabelText('Shoe size (JP, mm)')).toHaveAttribute('max', '500');
  });

  it('clamps the bio textarea at MAX_BIO_LENGTH', () => {
    renderWithProviders(
      <AccountSettingsModal
        isOpen
        onClose={vi.fn()}
        user={user({ bio: '' })}
        languageCode="vi"
        onSave={vi.fn()}
        isSaving={false}
        errorMessage={null}
      />,
    );

    const bio = screen.getByLabelText('Bio');
    expect(bio).toHaveAttribute('maxLength', String(MAX_BIO_LENGTH));

    fireEvent.change(bio, { target: { value: 'a'.repeat(510) } });

    expect(bio).toHaveValue('a'.repeat(500));
    expect(screen.getByText('500/500')).toBeInTheDocument();
  });

  it('Save is disabled until a field actually changes', async () => {
    const testUser = userEvent.setup();
    const onSave = vi.fn();
    renderWithProviders(
      <AccountSettingsModal
        isOpen
        onClose={vi.fn()}
        user={user()}
        languageCode="vi"
        onSave={onSave}
        isSaving={false}
        errorMessage={null}
      />,
    );

    expect(screen.getByRole('button', { name: 'Save changes' })).toBeDisabled();

    await testUser.clear(screen.getByLabelText('Bio'));
    await testUser.type(screen.getByLabelText('Bio'), 'New bio');

    expect(screen.getByRole('button', { name: 'Save changes' })).toBeEnabled();
  });

  it('submit calls onSave with only the changed profile fields, languageCode omitted when unchanged', async () => {
    const testUser = userEvent.setup();
    const onSave = vi.fn();
    renderWithProviders(
      <AccountSettingsModal
        isOpen
        onClose={vi.fn()}
        user={user()}
        languageCode="vi"
        onSave={onSave}
        isSaving={false}
        errorMessage={null}
      />,
    );

    await testUser.clear(screen.getByLabelText('Bio'));
    await testUser.type(screen.getByLabelText('Bio'), 'New bio');
    await testUser.click(screen.getByRole('button', { name: 'Save changes' }));

    expect(onSave).toHaveBeenCalledWith({ profile: { bio: 'New bio' }, languageCode: undefined }, expect.anything());
  });

  describe('clean text input (AUTH-21)', () => {
    function renderModal(onSave = vi.fn(), overrides: Partial<UserResponse> = {}) {
      renderWithProviders(
        <AccountSettingsModal
          isOpen
          onClose={vi.fn()}
          user={user(overrides)}
          languageCode="vi"
          onSave={onSave}
          isSaving={false}
          errorMessage={null}
        />,
      );
      return onSave;
    }

    it('a space typed at the start of a name, username or phone is ignored', async () => {
      const testUser = userEvent.setup();
      renderModal();
      const lastName = screen.getByLabelText('Last name');
      await testUser.clear(lastName);
      await testUser.type(lastName, '   Tran');
      expect(lastName).toHaveValue('Tran');
      const username = screen.getByLabelText('Username');
      await testUser.clear(username);
      await testUser.type(username, ' bao');
      expect(username).toHaveValue('bao');
    });

    it('leaving a field trims it, and the saved value is the trimmed one', async () => {
      const testUser = userEvent.setup();
      const onSave = renderModal();
      const firstName = screen.getByLabelText(/^First name/);
      await testUser.clear(firstName);
      await testUser.type(firstName, 'bao     ');
      await testUser.tab();
      expect(firstName).toHaveValue('bao');

      await testUser.click(screen.getByRole('button', { name: 'Save changes' }));
      expect(onSave).toHaveBeenCalledWith({ profile: { firstName: 'bao' }, languageCode: undefined }, expect.anything());
    });

    it('a stored value that already has trailing spaces stays untouched until it is edited, and editing it saves the trimmed value', async () => {
      const testUser = userEvent.setup();
      const onSave = renderModal(vi.fn(), { firstName: 'bao     ' });
      expect(screen.getByRole('button', { name: 'Save changes' })).toBeDisabled();

      const firstName = screen.getByLabelText(/^First name/);
      await testUser.click(firstName);
      await testUser.tab();
      expect(firstName).toHaveValue('bao');
      await testUser.click(screen.getByRole('button', { name: 'Save changes' }));
      expect(onSave).toHaveBeenCalledWith({ profile: { firstName: 'bao' }, languageCode: undefined }, expect.anything());
    });

    it('the bio loses only its trailing whitespace; inner spaces and line breaks stay', async () => {
      const testUser = userEvent.setup();
      const onSave = renderModal(vi.fn(), { bio: '' });
      await testUser.type(screen.getByLabelText('Bio'), 'one  two{Enter}three  {Enter}{Enter}');
      await testUser.click(screen.getByRole('button', { name: 'Save changes' }));
      expect(onSave.mock.calls[0][0].profile.bio).toBe('one  two\nthree');
    });
  });

  describe('first name is required (ACCOUNT-8)', () => {
    function renderModal(onSave = vi.fn(), firstName: string | null = 'Jordan') {
      renderWithProviders(
        <AccountSettingsModal
          isOpen
          onClose={vi.fn()}
          user={user({ firstName })}
          languageCode="vi"
          onSave={onSave}
          isSaving={false}
          errorMessage={null}
        />,
      );
      return onSave;
    }

    it.each([['empty', ''], ['spaces only', '   ']])(
      'a %s first name is not sent: the inline error shows and focus goes to the field',
      async (_label, typed) => {
        const testUser = userEvent.setup();
        const onSave = renderModal();
        const field = screen.getByLabelText(/^First name/);

        await testUser.clear(field);
        if (typed !== '') await testUser.type(field, typed);
        await testUser.click(screen.getByRole('button', { name: 'Save changes' }));

        expect(onSave).not.toHaveBeenCalled();
        expect(screen.getByText('Your first name can’t be empty.')).toBeInTheDocument();
        expect(field).toHaveAttribute('aria-invalid', 'true');
        expect(field).toHaveFocus();
      },
    );

    it('typing clears the error and a valid first name saves', async () => {
      const testUser = userEvent.setup();
      const onSave = renderModal();
      const field = screen.getByLabelText(/^First name/);
      await testUser.clear(field);
      await testUser.click(screen.getByRole('button', { name: 'Save changes' }));
      expect(screen.getByText('Your first name can’t be empty.')).toBeInTheDocument();

      await testUser.type(field, 'Lan');
      expect(screen.queryByText('Your first name can’t be empty.')).not.toBeInTheDocument();
      await testUser.click(screen.getByRole('button', { name: 'Save changes' }));

      expect(onSave).toHaveBeenCalledWith({ profile: { firstName: 'Lan' }, languageCode: undefined }, expect.anything());
    });

    it('an account whose stored first name is empty can still save another field', async () => {
      const testUser = userEvent.setup();
      const onSave = renderModal(vi.fn(), null);

      await testUser.type(screen.getByLabelText('Bio'), ' more');
      await testUser.click(screen.getByRole('button', { name: 'Save changes' }));

      expect(onSave).toHaveBeenCalledTimes(1);
      expect(onSave.mock.calls[0][0].profile).not.toHaveProperty('firstName');
    });

    it('marks the field required and limits it to 100 characters', () => {
      renderModal();
      const field = screen.getByLabelText(/^First name/);
      expect(field).toBeRequired();
      expect(field).toHaveAttribute('maxlength', '100');
    });
  });

  it('omits a cleared height/weight/shoe-size/date-of-birth rather than sending it as 0/empty', async () => {
    const testUser = userEvent.setup();
    const onSave = vi.fn();
    renderWithProviders(
      <AccountSettingsModal
        isOpen
        onClose={vi.fn()}
        user={user({ heightCm: 180 })}
        languageCode="vi"
        onSave={onSave}
        isSaving={false}
        errorMessage={null}
      />,
    );

    await testUser.clear(screen.getByLabelText('Height (cm)'));
    await testUser.clear(screen.getByLabelText('Bio'));
    await testUser.type(screen.getByLabelText('Bio'), 'New bio');
    await testUser.click(screen.getByRole('button', { name: 'Save changes' }));

    expect(onSave).toHaveBeenCalledWith({ profile: { bio: 'New bio' }, languageCode: undefined }, expect.anything());
  });

  it('renders the server error message when passed', () => {
    renderWithProviders(
      <AccountSettingsModal
        isOpen
        onClose={vi.fn()}
        user={user()}
        languageCode="vi"
        onSave={vi.fn()}
        isSaving={false}
        errorMessage="Username must be between 3 and 50 characters"
      />,
    );

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Username must be between 3 and 50 characters',
    );
  });

  describe('CLIENT-REF-3: Country / Region / Language', () => {
    it('seeds Country/Region/Language from user.countryId/regionId and the languageCode prop', async () => {
      renderWithProviders(
        <AccountSettingsModal
          isOpen
          onClose={vi.fn()}
          user={user()}
          languageCode="vi"
          onSave={vi.fn()}
          isSaving={false}
          errorMessage={null}
        />,
      );

      await waitFor(() => expect(screen.getByLabelText('Country')).toHaveValue('1'));
      await waitFor(() => expect(screen.getByLabelText('Region')).toHaveValue('101'));
      await waitFor(() => expect(screen.getByLabelText('Language')).toHaveValue('vi'));
    });

    it('picking a country with a default language, with no stored language, saves that language with it (U35 follow-up)', async () => {
      const testUser = userEvent.setup();
      const onSave = vi.fn();
      renderWithProviders(
        <AccountSettingsModal
          isOpen
          onClose={vi.fn()}
          user={user({ country: null, countryId: null, regionId: null, regionName: null })}
          languageCode={null}
          onSave={onSave}
          isSaving={false}
          errorMessage={null}
        />,
      );
      await waitFor(() => expect(within(screen.getByLabelText('Country')).getByRole('option', { name: 'Vietnam' })).toBeInTheDocument());
      await waitFor(() => expect(within(screen.getByLabelText('Language')).getByRole('option', { name: 'Tiếng Việt' })).toBeInTheDocument());

      await testUser.selectOptions(screen.getByLabelText('Country'), 'Vietnam');
      expect(screen.getByLabelText('Language')).toHaveValue('vi');
      await testUser.click(screen.getByRole('button', { name: 'Save changes' }));

      expect(onSave).toHaveBeenCalledWith(
        { profile: expect.objectContaining({ countryId: 1 }), languageCode: 'vi' },
        expect.anything(),
      );
    });

    it('picking a country with no default language leaves the language out of the save (U35 follow-up)', async () => {
      const testUser = userEvent.setup();
      const onSave = vi.fn();
      renderWithProviders(
        <AccountSettingsModal
          isOpen
          onClose={vi.fn()}
          user={user({ country: null, countryId: null, regionId: null, regionName: null })}
          languageCode="en"
          onSave={onSave}
          isSaving={false}
          errorMessage={null}
        />,
      );
      await waitFor(() => expect(within(screen.getByLabelText('Country')).getByRole('option', { name: 'Singapore' })).toBeInTheDocument());

      await testUser.selectOptions(screen.getByLabelText('Country'), 'Singapore');
      await testUser.click(screen.getByRole('button', { name: 'Save changes' }));

      expect(onSave).toHaveBeenCalledWith({ profile: expect.objectContaining({ countryId: 2 }), languageCode: undefined }, expect.anything());
    });

    it('shows no hint, only the empty select, when countryId is null but country still holds old free text', () => {
      renderWithProviders(
        <AccountSettingsModal
          isOpen
          onClose={vi.fn()}
          user={user({ country: 'USA', countryId: null, regionId: null, regionName: null })}
          languageCode="vi"
          onSave={vi.fn()}
          isSaving={false}
          errorMessage={null}
        />,
      );

      expect(screen.queryByText(/Currently set to/)).not.toBeInTheDocument();
      // The blank option is always present regardless of load state, so this stays synchronous.
      expect(screen.getByLabelText('Country')).toHaveValue('');
    });

    it('hints that a saved phone is invalid (U25), and drops the hint once the field is edited', async () => {
      const testUser = userEvent.setup();
      renderWithProviders(
        <AccountSettingsModal
          isOpen
          onClose={vi.fn()}
          user={user({ phoneNumber: '555-0100', phoneStatus: 'INVALID' })}
          languageCode="en"
          onSave={vi.fn()}
          isSaving={false}
          errorMessage={null}
        />,
      );

      expect(screen.getByText('This phone number doesn’t look valid. Check it and save again.')).toBeInTheDocument();
      expect(screen.getByLabelText('Phone number')).toHaveAccessibleDescription(/doesn’t look valid/);
      await testUser.type(screen.getByLabelText('Phone number'), '1');
      expect(screen.queryByText(/doesn’t look valid/)).not.toBeInTheDocument();
    });

    it('shows no phone hint for a valid or verified phone', () => {
      renderWithProviders(
        <AccountSettingsModal
          isOpen
          onClose={vi.fn()}
          user={user({ phoneNumber: '+84901234567', phoneStatus: 'VERIFIED' })}
          languageCode="en"
          onSave={vi.fn()}
          isSaving={false}
          errorMessage={null}
        />,
      );

      expect(screen.queryByText(/doesn’t look valid/)).not.toBeInTheDocument();
    });

    it('submit sends countryId and regionId together when the country changes', async () => {
      const testUser = userEvent.setup();
      const onSave = vi.fn();
      renderWithProviders(
        <AccountSettingsModal
          isOpen
          onClose={vi.fn()}
          user={user()}
          languageCode="vi"
          onSave={onSave}
          isSaving={false}
          errorMessage={null}
        />,
      );

      // Wait for the reference GETs to resolve (the Singapore option doesn't exist until then).
      await waitFor(() => expect(screen.getByLabelText('Country')).toHaveValue('1'));
      await testUser.selectOptions(screen.getByLabelText('Country'), '2'); // Singapore, no regions
      await waitFor(() => expect(screen.getByLabelText('Region')).toBeDisabled());
      await testUser.click(screen.getByRole('button', { name: 'Save changes' }));

      const payload = onSave.mock.calls[0][0];
      expect(payload.profile.countryId).toBe(2);
      // Singapore has no regions — onCountryChange clears regionId, and applyGeoSelection omits a
      // null regionId from the payload (the same "absent means clear" server semantics).
      expect(payload.profile.regionId).toBeUndefined();
    });

    it('U35: emptying the country enables Save and sends clearCountry without a country, a region or a location', async () => {
      const testUser = userEvent.setup();
      const onSave = vi.fn();
      renderWithProviders(
        <AccountSettingsModal
          isOpen
          onClose={vi.fn()}
          user={user()}
          languageCode="vi"
          onSave={onSave}
          isSaving={false}
          errorMessage={null}
        />,
      );

      await waitFor(() => expect(screen.getByLabelText('Country')).toHaveValue('1'));
      await testUser.selectOptions(screen.getByLabelText('Country'), '');
      const save = screen.getByRole('button', { name: 'Save changes' });
      await waitFor(() => expect(save).toBeEnabled());
      await testUser.click(save);

      const payload = onSave.mock.calls[0][0];
      expect(payload.profile.clearCountry).toBe(true);
      expect(payload.profile.countryId).toBeUndefined();
      expect(payload.profile.regionId).toBeUndefined();
      expect(payload.profile.location).toBeUndefined();
    });

    it('submit reports languageCode only when it actually changed', async () => {
      const testUser = userEvent.setup();
      const onSave = vi.fn();
      renderWithProviders(
        <AccountSettingsModal
          isOpen
          onClose={vi.fn()}
          user={user()}
          languageCode="vi"
          onSave={onSave}
          isSaving={false}
          errorMessage={null}
        />,
      );

      await waitFor(() => expect(screen.getByLabelText('Language')).toHaveValue('vi'));
      await testUser.selectOptions(screen.getByLabelText('Language'), 'en');
      await testUser.click(screen.getByRole('button', { name: 'Save changes' }));

      expect(onSave).toHaveBeenCalledWith({ profile: {}, languageCode: 'en' }, expect.anything());
    });

    it('Save is enabled by a language-only change', async () => {
      const testUser = userEvent.setup();
      renderWithProviders(
        <AccountSettingsModal
          isOpen
          onClose={vi.fn()}
          user={user()}
          languageCode="vi"
          onSave={vi.fn()}
          isSaving={false}
          errorMessage={null}
        />,
      );

      expect(screen.getByRole('button', { name: 'Save changes' })).toBeDisabled();
      await waitFor(() => expect(screen.getByLabelText('Language')).toHaveValue('vi'));
      await testUser.selectOptions(screen.getByLabelText('Language'), 'en');
      expect(screen.getByRole('button', { name: 'Save changes' })).toBeEnabled();
    });
  });

  it('gender is a Male/Female dropdown that sends the enum value (ACCOUNT-1)', async () => {
    const testUser = userEvent.setup();
    const onSave = vi.fn();
    renderWithProviders(
      <AccountSettingsModal isOpen onClose={vi.fn()} user={user()} languageCode="vi" onSave={onSave} isSaving={false} errorMessage={null} />,
    );

    const gender = screen.getByLabelText('Gender');
    expect(gender.tagName).toBe('SELECT');
    expect(within(gender).getAllByRole('option').map((o) => o.textContent)).toEqual(['Not specified', 'Male', 'Female']);

    await testUser.selectOptions(gender, 'FEMALE');
    await testUser.click(screen.getByRole('button', { name: 'Save changes' }));

    expect(onSave).toHaveBeenCalledWith({ profile: { gender: 'FEMALE' }, languageCode: undefined }, expect.anything());
  });

  it('preselects a stored gender without marking the form dirty (ACCOUNT-2)', () => {
    renderWithProviders(
      <AccountSettingsModal isOpen onClose={vi.fn()} user={user({ gender: 'FEMALE' })} languageCode="vi" onSave={vi.fn()} isSaving={false} errorMessage={null} />,
    );

    expect(screen.getByLabelText('Gender')).toHaveValue('FEMALE');
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeDisabled();
  });

  it('"Not specified" sends an empty string to clear a stored gender (ACCOUNT-2)', async () => {
    const testUser = userEvent.setup();
    const onSave = vi.fn();
    renderWithProviders(
      <AccountSettingsModal isOpen onClose={vi.fn()} user={user({ gender: 'MALE' })} languageCode="vi" onSave={onSave} isSaving={false} errorMessage={null} />,
    );

    await testUser.selectOptions(screen.getByLabelText('Gender'), '');
    await testUser.click(screen.getByRole('button', { name: 'Save changes' }));

    expect(onSave).toHaveBeenCalledWith({ profile: { gender: '' }, languageCode: undefined }, expect.anything());
  });

  it('shows the gender-validation message from the server verbatim (ACCOUNT-2)', () => {
    renderWithProviders(
      <AccountSettingsModal isOpen onClose={vi.fn()} user={user()} languageCode="vi" onSave={vi.fn()} isSaving={false} errorMessage="gender must be one of: MALE, FEMALE" />,
    );

    expect(screen.getByText('gender must be one of: MALE, FEMALE')).toBeInTheDocument();
  });

  it('height/weight/shoe size reject e, +, -, . keystrokes and non-digit pastes; the phone field rejects letters', () => {
    renderWithProviders(
      <AccountSettingsModal isOpen onClose={vi.fn()} user={user()} languageCode="vi" onSave={vi.fn()} isSaving={false} errorMessage={null} />,
    );

    for (const label of ['Height (cm)', 'Weight (kg)', 'Shoe size (JP, mm)']) {
      for (const key of ['e', '-', '+', '.']) {
        // fireEvent returns false when the event's default was prevented.
        expect(fireEvent.keyDown(screen.getByLabelText(label), { key })).toBe(false);
      }
      expect(fireEvent.keyDown(screen.getByLabelText(label), { key: '7' })).toBe(true);
      expect(fireEvent.paste(screen.getByLabelText(label), { clipboardData: { getData: () => '-5' } })).toBe(false);
    }

    const phone = screen.getByLabelText('Phone number');
    expect(fireEvent.keyDown(phone, { key: 'a' })).toBe(false);
    expect(fireEvent.keyDown(phone, { key: '+' })).toBe(true);
    expect(fireEvent.paste(phone, { clipboardData: { getData: () => 'call me!' } })).toBe(false);
  });

  it('does not offer avatar or cover fields (they stay in EditProfileModal)', () => {
    renderWithProviders(
      <AccountSettingsModal
        isOpen
        onClose={vi.fn()}
        user={user()}
        languageCode="vi"
        onSave={vi.fn()}
        isSaving={false}
        errorMessage={null}
      />,
    );

    expect(screen.queryByLabelText('Avatar URL')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Cover URL')).not.toBeInTheDocument();
  });

  describe('i18n', () => {
    afterEach(async () => {
      await i18n.changeLanguage('en');
    });

    it('renders Vietnamese copy', async () => {
      await i18n.changeLanguage('vi');
      renderWithProviders(
        <AccountSettingsModal
          isOpen
          onClose={vi.fn()}
          user={user()}
          languageCode="vi"
          onSave={vi.fn()}
          isSaving={false}
          errorMessage={null}
        />,
      );

      expect(screen.getByRole('dialog', { name: 'Cài đặt tài khoản' })).toBeInTheDocument();
      expect(screen.getByLabelText(/^Tên \*$/)).toHaveValue('Jordan');
      expect(screen.getByLabelText('Tiểu sử')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Lưu thay đổi' })).toBeInTheDocument();
    });

    it('prefers an override-prefix key over the default copy', () => {
      i18n.addResourceBundle(
        'en',
        'accountSettingsOverrideTest',
        { custom: { title: 'My details' } },
        true,
        true,
      );
      renderWithProviders(
        <AccountSettingsModal
          isOpen
          onClose={vi.fn()}
          user={user()}
          languageCode="vi"
          onSave={vi.fn()}
          isSaving={false}
          errorMessage={null}
          i18nOverridePrefix="accountSettingsOverrideTest:custom"
        />,
      );

      expect(screen.getByRole('dialog', { name: 'My details' })).toBeInTheDocument();
      // Untouched keys fall back to the default namespace.
      expect(screen.getByLabelText(/^First name/)).toBeInTheDocument();
    });
  });
});

describe('AccountSettingsModal · deactivate account (ACCOUNT-4)', () => {
  const baseProps = {
    isOpen: true,
    onClose: vi.fn(),
    languageCode: 'en',
    onSave: vi.fn(),
    isSaving: false,
    errorMessage: null,
  };

  it('has no deactivate section when no handler is given', () => {
    renderWithProviders(<AccountSettingsModal {...baseProps} user={user()} />);
    expect(screen.queryByRole('button', { name: 'Deactivate account' })).not.toBeInTheDocument();
  });

  it('shows the section and calls onDeactivate, without saving or submitting the form', async () => {
    const onDeactivate = vi.fn();
    const onSave = vi.fn();
    renderWithProviders(
      <AccountSettingsModal {...baseProps} onSave={onSave} user={user()} onDeactivate={onDeactivate} />,
    );

    await userEvent.click(screen.getByRole('button', { name: 'Deactivate account' }));

    expect(onDeactivate).toHaveBeenCalledTimes(1);
    expect(onSave).not.toHaveBeenCalled();
  });

  it('has no password section when no change-password handler is given (ACCOUNT-3)', () => {
    renderWithProviders(<AccountSettingsModal {...baseProps} user={user()} />);
    expect(screen.queryByRole('button', { name: 'Change password' })).not.toBeInTheDocument();
  });

  it('shows the password section and calls onChangePassword, without saving (ACCOUNT-3)', async () => {
    const onChangePassword = vi.fn();
    const onSave = vi.fn();
    renderWithProviders(
      <AccountSettingsModal {...baseProps} onSave={onSave} user={user()} onChangePassword={onChangePassword} />,
    );

    await userEvent.click(screen.getByRole('button', { name: 'Change password' }));

    expect(onChangePassword).toHaveBeenCalledTimes(1);
    expect(onSave).not.toHaveBeenCalled();
  });

  const verification = { send: vi.fn(), isSending: false, hasSent: false, resendSecondsLeft: 0, errorMessage: null };

  it('has no email row without its handler and sender (ACCOUNT-7)', () => {
    renderWithProviders(<AccountSettingsModal {...baseProps} user={user()} />);
    expect(screen.queryByRole('button', { name: 'Change email' })).not.toBeInTheDocument();
  });

  it('shows the email row above Change password and calls onChangeEmail, without saving (ACCOUNT-7)', async () => {
    const onChangeEmail = vi.fn();
    const onSave = vi.fn();
    renderWithProviders(
      <AccountSettingsModal
        {...baseProps}
        onSave={onSave}
        user={user()}
        onChangePassword={vi.fn()}
        onChangeEmail={onChangeEmail}
        emailVerification={verification}
      />,
    );

    const emailButton = screen.getByRole('button', { name: 'Change email' });
    const passwordButton = screen.getByRole('button', { name: 'Change password' });
    expect(emailButton.compareDocumentPosition(passwordButton) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    await userEvent.click(emailButton);

    expect(onChangeEmail).toHaveBeenCalledTimes(1);
    expect(onSave).not.toHaveBeenCalled();
  });

  it('shows the verification status of the user (ACCOUNT-7)', () => {
    renderWithProviders(
      <AccountSettingsModal
        {...baseProps}
        user={{ ...user(), isEmailVerified: false }}
        onChangeEmail={vi.fn()}
        emailVerification={verification}
      />,
    );
    expect(screen.getByText('Not verified yet.')).toBeInTheDocument();
  });

  const push = {
    status: 'off' as const,
    isBusy: false,
    errorMessage: null,
    enable: vi.fn().mockResolvedValue(undefined),
    disable: vi.fn().mockResolvedValue(undefined),
    release: vi.fn().mockResolvedValue(undefined),
  };

  it('has no Notifications section without the push control (CLIENT-PWA-2)', () => {
    renderWithProviders(<AccountSettingsModal {...baseProps} user={user()} />);
    expect(screen.queryByRole('switch', { name: 'Notifications on this device' })).not.toBeInTheDocument();
  });

  it('the Notifications switch acts at once, without saving the form (CLIENT-PWA-2)', async () => {
    const onSave = vi.fn();
    renderWithProviders(<AccountSettingsModal {...baseProps} onSave={onSave} user={user()} pushNotifications={push} />);

    await userEvent.click(screen.getByRole('switch', { name: 'Notifications on this device' }));

    expect(push.enable).toHaveBeenCalledTimes(1);
    expect(onSave).not.toHaveBeenCalled();
  });
});

describe('AccountSettingsModal · unsaved-changes guard (ACCOUNT-5)', () => {
  function setup(overrides: Partial<React.ComponentProps<typeof AccountSettingsModal>> = {}) {
    const props = {
      isOpen: true,
      onClose: vi.fn(),
      onSave: vi.fn(),
      isSaving: false,
      errorMessage: null,
      languageCode: 'en',
      user: user(),
      ...overrides,
    };
    renderWithProviders(<AccountSettingsModal {...props} />);
    return props;
  }

  async function editBio() {
    await userEvent.type(screen.getByLabelText('Bio'), ' Edited');
  }

  it('closes straight away when nothing was edited', async () => {
    const props = setup();
    await userEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(props.onClose).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog', { name: 'Unsaved changes' })).not.toBeInTheDocument();
  });

  it('asks first when closing with edits, and Close/Esc do not close the modal', async () => {
    const props = setup();
    await editBio();

    await userEvent.click(screen.getByRole('button', { name: 'Close' }));

    expect(await screen.findByRole('dialog', { name: 'Unsaved changes' })).toBeInTheDocument();
    expect(props.onClose).not.toHaveBeenCalled();
  });

  it('Esc with edits asks first', async () => {
    const props = setup();
    await editBio();

    await userEvent.keyboard('{Escape}');

    expect(await screen.findByRole('dialog', { name: 'Unsaved changes' })).toBeInTheDocument();
    expect(props.onClose).not.toHaveBeenCalled();
  });

  it('Discard closes the modal without saving', async () => {
    const props = setup();
    await editBio();
    await userEvent.keyboard('{Escape}');

    await userEvent.click(await screen.findByRole('button', { name: 'Discard changes' }));

    expect(props.onClose).toHaveBeenCalled();
    expect(props.onSave).not.toHaveBeenCalled();
  });

  it('Save in the prompt runs the modal save with the edited payload', async () => {
    const props = setup();
    await editBio();
    await userEvent.keyboard('{Escape}');

    const prompt = await screen.findByRole('dialog', { name: 'Unsaved changes' });
    await userEvent.click(within(prompt).getByRole('button', { name: 'Save changes' }));

    expect(props.onSave).toHaveBeenCalledTimes(1);
    expect(vi.mocked(props.onSave).mock.calls[0][0].profile).toEqual({ bio: 'Weekend baller. Edited' });
    expect(props.onClose).not.toHaveBeenCalled();
  });

  it('closing the prompt keeps the modal and the edits', async () => {
    const props = setup();
    await editBio();
    await userEvent.keyboard('{Escape}');
    const prompt = await screen.findByRole('dialog', { name: 'Unsaved changes' });

    await userEvent.click(within(prompt).getByRole('button', { name: 'Close' }));

    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Unsaved changes' })).not.toBeInTheDocument());
    expect(props.onClose).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Bio')).toHaveValue('Weekend baller. Edited');
  });

  it('does not count detection pre-fills (no stored language or country) as unsaved edits', async () => {
    const props = setup({ languageCode: null, user: user({ countryId: null, regionId: null, regionName: null, country: null }) });
    // Wait for the reference data so any detection pre-fill has landed.
    await waitFor(() => expect(screen.getByLabelText('Language')).toBeInTheDocument());

    await userEvent.click(screen.getByRole('button', { name: 'Close' }));

    expect(props.onClose).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog', { name: 'Unsaved changes' })).not.toBeInTheDocument();
  });

  it('counts a hand-picked language as an unsaved edit', async () => {
    const props = setup({ languageCode: 'en' });
    await waitFor(() => expect(screen.getByLabelText('Language')).toHaveValue('en'));

    await userEvent.selectOptions(screen.getByLabelText('Language'), 'vi');
    await userEvent.keyboard('{Escape}');

    expect(await screen.findByRole('dialog', { name: 'Unsaved changes' })).toBeInTheDocument();
    expect(props.onClose).not.toHaveBeenCalled();
  });

  it('shows the save error inside the prompt', async () => {
    setup({ errorMessage: 'Something went wrong on our side. Try again.' });
    await editBio();
    await userEvent.keyboard('{Escape}');

    const prompt = await screen.findByRole('dialog', { name: 'Unsaved changes' });
    expect(within(prompt).getByRole('alert')).toHaveTextContent('Something went wrong on our side. Try again.');
  });
});
