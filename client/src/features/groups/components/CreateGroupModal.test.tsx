import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from '@/app/apiClient';
import i18n from '@/app/i18n';
import type { SportKey, SportProfile } from '@/shared/types/sport';
import { CreateGroupModal } from './CreateGroupModal';

const sportsByKey: Record<SportKey, SportProfile> = {
  football: { key: 'football', label: 'Football', iconUrl: '/images/sports/football.png', colorRamp: 'teal' },
  basketball: { key: 'basketball', label: 'Basketball', iconUrl: '/images/sports/basketball.png', colorRamp: 'coral' },
  tennis: { key: 'tennis', label: 'Tennis', iconUrl: '/images/sports/tennis.png', colorRamp: 'purple' },
};

const ok = (data: unknown) => ({ data: { success: true, message: '', timestamp: '', data } });
const countries = [
  { id: 1, iso2: 'VN', iso3: 'VNM', name: 'Vietnam', defaultLanguageCode: 'vi' },
  { id: 2, iso2: 'SG', iso3: 'SGP', name: 'Singapore', defaultLanguageCode: null },
];
const regionsByCountry: Record<string, unknown[]> = {
  '1': [
    { id: 101, countryId: 1, isoCode: 'VN-HN', name: 'Hanoi', nativeName: 'Hà Nội' },
    { id: 102, countryId: 1, isoCode: 'VN-SG', name: 'Ho Chi Minh City', nativeName: 'Hồ Chí Minh' },
  ],
  '2': [],
};

const baseProps = {
  isOpen: true,
  onClose: () => {},
  sportsByKey,
  initialSport: 'football' as SportKey | null,
  initialGeo: { countryId: 1, regionId: 101 } as { countryId: number | null; regionId: number | null },
  onSubmit: () => {},
  isSubmitting: false,
  isError: false,
};

function renderModal(props: Partial<React.ComponentProps<typeof CreateGroupModal>> = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  const view = render(<CreateGroupModal {...baseProps} {...props} />, { wrapper });
  const rerenderWith = (next: Partial<React.ComponentProps<typeof CreateGroupModal>>) =>
    view.rerender(<CreateGroupModal {...baseProps} {...props} {...next} />);
  return { ...view, rerenderWith };
}

const country = () => screen.getByLabelText('Country') as HTMLSelectElement;
const region = () => screen.getByLabelText('Region') as HTMLSelectElement;
const sport = () => screen.getByLabelText('Sport') as HTMLSelectElement;
const submitButton = () => screen.getByRole('button', { name: 'Create group' });

let uploadStatus: 'idle' | 'uploading' = 'idle';
vi.mock('@/shared/hooks/useImageUpload', () => ({
  useImageUpload: () => ({
    state: uploadStatus === 'uploading' ? { status: 'uploading', progress: 0.3 } : { status: 'done', mediaId: 'm-9' },
    previewUrl: null,
    start: vi.fn(async () => 'm-9'),
    cancel: vi.fn(),
    retry: vi.fn(),
    reset: vi.fn(),
  }),
}));
vi.mock('@/shared/components/ImageCropDialog', () => ({
  ImageCropDialog: ({ file, onConfirm }: { file: File | null; onConfirm: (a: unknown) => void }) =>
    file ? <button onClick={() => onConfirm({ x: 0, y: 0, width: 1, height: 1 })}>crop-ok</button> : null,
}));

describe('CreateGroupModal', () => {
  beforeEach(() => {
    vi.spyOn(apiClient, 'get').mockImplementation(async (url: string) => {
      if (url === '/reference/countries') return ok(countries);
      const match = url.match(/^\/reference\/countries\/(\d+)\/regions$/);
      if (match) return ok(regionsByCountry[match[1]] ?? []);
      throw new Error('unexpected ' + url);
    });
  });
  afterEach(() => vi.restoreAllMocks());

  it('always shows the sport select, pre-filled with the active sport', () => {
    renderModal();
    expect(sport()).toBeInTheDocument();
    expect(sport().value).toBe('football');
  });

  it('lets the user pick another of their sports', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    renderModal({ onSubmit });
    await waitFor(() => expect(region().value).toBe('101'));
    await user.selectOptions(sport(), 'tennis');
    await user.type(screen.getByLabelText('Group name'), 'Riverside Ballers');
    await user.click(submitButton());
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ sportId: 2 }), expect.anything());
  });

  it('starts with an empty sport select, and Create disabled, while there is no active sport', async () => {
    const user = userEvent.setup();
    renderModal({ initialSport: null });
    expect(sport().value).toBe('');
    await waitFor(() => expect(region().value).toBe('101'));
    await user.type(screen.getByLabelText('Group name'), 'Riverside Ballers');
    expect(submitButton()).toBeDisabled();
    await user.selectOptions(sport(), 'basketball');
    expect(submitButton()).toBeEnabled();
  });

  it('pre-fills the country and region from the owner\'s profile, and says so', async () => {
    renderModal();
    await waitFor(() => expect(country().value).toBe('1'));
    await waitFor(() => expect(region().value).toBe('101'));
    expect(screen.getByText('Pre-filled from your profile. You can change it.')).toBeInTheDocument();
  });

  it('a profile with no country or region starts the selects empty and says nothing about a pre-fill', () => {
    renderModal({ initialGeo: { countryId: null, regionId: null } });
    expect(country().value).toBe('');
    expect(region().value).toBe('');
    expect(region()).toBeDisabled();
    expect(screen.queryByText(/Pre-filled from your profile/)).toBeNull();
  });

  it('disables Create until the name, the sport, the country and the region are all set', async () => {
    const user = userEvent.setup();
    renderModal({ initialGeo: { countryId: null, regionId: null } });
    await user.type(screen.getByLabelText('Group name'), 'Riverside Ballers');
    expect(submitButton()).toBeDisabled();
    await user.selectOptions(country(), '1');
    expect(submitButton()).toBeDisabled(); // a country alone is not enough
    await waitFor(() => expect(region()).toBeEnabled());
    await user.selectOptions(region(), '102');
    expect(submitButton()).toBeEnabled();
  });

  it('picking another country clears the region (a region belongs to one country), and a country with no regions disables the select', async () => {
    const user = userEvent.setup();
    renderModal();
    await waitFor(() => expect(region().value).toBe('101'));
    await user.selectOptions(country(), '2');
    expect(region().value).toBe('');
    await waitFor(() => expect(region()).toBeDisabled());
    expect(await screen.findByText('No regions available for this country')).toBeInTheDocument();
    await user.type(screen.getByLabelText('Group name'), 'Riverside Ballers');
    expect(submitButton()).toBeDisabled();
  });

  it("fills the geo from a profile that arrives after the form opened, unless the user already picked one", async () => {
    const user = userEvent.setup();
    const first = renderModal({ initialGeo: { countryId: null, regionId: null } });
    first.rerenderWith({ initialGeo: { countryId: 1, regionId: 102 } });
    await waitFor(() => expect(region().value).toBe('102'));
    first.unmount();

    const second = renderModal({ initialGeo: { countryId: null, regionId: null } });
    await screen.findByRole('option', { name: 'Singapore' });
    await user.selectOptions(country(), '2');
    second.rerenderWith({ initialGeo: { countryId: 1, regionId: 102 } });
    expect(country().value).toBe('2'); // the user's pick wins
  });

  it('fills the sport from an active sport that arrives after the form opened, unless the user already picked one', async () => {
    const user = userEvent.setup();
    const first = renderModal({ initialSport: null });
    first.rerenderWith({ initialSport: 'tennis' });
    expect(sport().value).toBe('tennis');
    first.unmount();

    const second = renderModal({ initialSport: null });
    await user.selectOptions(sport(), 'basketball');
    second.rerenderWith({ initialSport: 'tennis' });
    expect(sport().value).toBe('basketball');
  });

  it('submits the sport, the trimmed name, the description, the privacy and the country and region together', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    renderModal({ initialSport: 'basketball', onSubmit });
    await waitFor(() => expect(region().value).toBe('101'));

    await user.type(screen.getByLabelText('Group name'), '  Riverside Ballers  ');
    await user.type(screen.getByLabelText('Description (optional)'), 'Weekly matches');
    await user.click(screen.getByLabelText('Private group'));
    await user.selectOptions(region(), '102');
    await user.click(submitButton());

    expect(onSubmit).toHaveBeenCalledWith({
      sportId: 6,
      groupName: 'Riverside Ballers',
      description: 'Weekly matches',
      isPrivate: true,
      countryId: 1,
      regionId: 102,
    }, { avatarMediaId: null, coverMediaId: null });
  });

  it('passes the confirmed picture ids to the page, and keeps Create disabled while one is uploading', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    uploadStatus = 'uploading';
    const { unmount } = renderModal({ onSubmit });
    await user.type(screen.getByLabelText('Group name'), 'Riverside Ballers');
    await waitFor(() => expect(region().value).toBe('101'));
    await waitFor(() => expect(submitButton()).toBeDisabled());
    unmount();
    uploadStatus = 'idle';
    renderModal({ onSubmit });
    await user.type(screen.getByLabelText('Group name'), 'Riverside Ballers');
    await waitFor(() => expect(region().value).toBe('101'));
    await user.upload(screen.getByLabelText('Group avatar file'), new File(['x'], 'a.png', { type: 'image/png' }));
    await user.click(screen.getByText('crop-ok'));
    await waitFor(() => expect(screen.getAllByText('Ready. Applied when you create the group.').length).toBeGreaterThan(0));
    await user.click(submitButton());
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ groupName: 'Riverside Ballers' }), { avatarMediaId: 'm-9', coverMediaId: null });
  });

  it('shows a "Creating…" label and disables submit while submitting', () => {
    renderModal({ isSubmitting: true });
    expect(screen.getByRole('button', { name: 'Creating…' })).toBeDisabled();
  });

  it('shows an error message when isError is true', () => {
    renderModal({ isError: true });
    expect(screen.getByRole('alert')).toHaveTextContent("Couldn't create the group");
  });

  it('shows the specific errorText instead of the static line (CLIENT-ERR-5)', () => {
    renderModal({ isError: true, errorText: 'A group with this name already exists. Pick another name.' });
    expect(screen.getByRole('alert')).toHaveTextContent('A group with this name already exists');
    expect(screen.queryByText(/Couldn't create the group/)).not.toBeInTheDocument();
  });

  it('pre-fills the name field from initialGroupName (GRP-1)', async () => {
    renderModal({ initialGroupName: 'Riverside Ballers' });
    expect(screen.getByLabelText('Group name')).toHaveValue('Riverside Ballers');
    await waitFor(() => expect(submitButton()).toBeEnabled());
  });

  it('renders Vietnamese copy when the locale is vi', async () => {
    await i18n.changeLanguage('vi');
    renderModal({ isError: true });
    expect(screen.getByRole('dialog', { name: 'Tạo nhóm' })).toBeInTheDocument();
    expect(screen.getByLabelText('Tên nhóm')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('Không thể tạo nhóm. Vui lòng thử lại.');
    expect(screen.getByRole('button', { name: 'Tạo nhóm' })).toBeInTheDocument();
    expect(screen.getByText('Được điền sẵn từ hồ sơ của bạn. Bạn có thể thay đổi.')).toBeInTheDocument();
    await i18n.changeLanguage('en');
  });
});
