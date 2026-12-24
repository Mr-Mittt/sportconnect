import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AxiosError, type AxiosResponse } from 'axios';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from '@/app/apiClient';
import { useAuthStore } from '@/app/authStore';
import type { Location } from '@/shared/types/location';
import { getViewerZoneId } from '@/shared/lib/viewerZone';
import type { SessionReminder } from '../types';
import { SessionRemindersDialog } from './SessionRemindersDialog';

const venue: Location = {
  id: 77,
  sportId: 5,
  sportName: 'Football',
  name: 'Court A',
  address: null,
  latitude: null,
  longitude: null,
  sourceMapsUrl: null,
  claimedByVendorId: null,
  createdBy: 'user-1',
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
};

function reminder(overrides: Partial<SessionReminder> = {}): SessionReminder {
  return {
    id: 1,
    sportId: 5,
    areaType: 'LOCATION',
    locationId: 77,
    timeMode: 'WINDOW',
    zoneId: 'UTC',
    fromAt: '2026-12-25T11:00:00Z',
    toAt: '2026-12-25T13:00:00Z',
    createdAt: '2026-12-24T03:00:00Z',
    ...overrides,
  };
}

function envelope<T>(data: T) {
  return { data: { success: true, message: '', data, timestamp: '' } };
}

interface Backend {
  reminders: SessionReminder[];
  regionId: number | null;
  regionName: string | null;
}

function mockBackend({ reminders, regionId, regionName }: Backend) {
  vi.spyOn(apiClient, 'get').mockImplementation((url) => {
    if (url === '/session-reminders') return Promise.resolve(envelope(reminders));
    if (url === '/users/me')
      return Promise.resolve(envelope({ id: 'user-1', regionId, regionName }));
    if (url === '/sports/profiles') {
      return Promise.resolve(
        envelope([
          { id: 1, userId: 'user-1', sportId: 5, sportName: 'Football', isActive: true },
          { id: 2, userId: 'user-1', sportId: 6, sportName: 'Basketball', isActive: true },
        ]),
      );
    }
    if (url === '/locations/favorites') return Promise.resolve(envelope({ content: [venue] }));
    if (url === '/locations/77') return Promise.resolve(envelope(venue));
    throw new Error(`Unmocked GET ${String(url)}`);
  });
}

function renderDialog(props: Partial<Parameters<typeof SessionRemindersDialog>[0]> = {}) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <SessionRemindersDialog
        isOpen
        onClose={() => {}}
        activeSportId={5}
        prefillLocation={null}
        startInForm={false}
        {...props}
      />
    </QueryClientProvider>,
  );
}

describe('SessionRemindersDialog', () => {
  beforeEach(() => {
    useAuthStore.setState({
      user: { id: 'user-1' } as never,
      accessToken: 'token',
      isBootstrapping: false,
    });
  });

  describe('the list', () => {
    it('lists a venue reminder and a region reminder with their place and time rule', async () => {
      mockBackend({
        reminders: [
          reminder(),
          reminder({ id: 2, areaType: 'PROFILE_REGION', locationId: null, timeMode: 'BEFORE' }),
        ],
        regionId: 3,
        regionName: 'Hanoi',
      });
      renderDialog();

      expect(await screen.findByText(/Football · Court A/)).toBeInTheDocument();
      expect(screen.getByText(/Football · Your region \(Hanoi\)/)).toBeInTheDocument();
      expect(screen.getAllByText(/^On \w{3}, \w{3} \d+, \d\d:\d\d – \d\d:\d\d$/)).toHaveLength(1);
      expect(screen.getAllByText(/^Before /)).toHaveLength(1);
    });

    it('says so when there is nothing yet, centered by EmptyHint', async () => {
      mockBackend({ reminders: [], regionId: null, regionName: null });
      renderDialog();

      expect(await screen.findByText(/No reminders yet/)).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Add a reminder' })).toBeEnabled();
    });

    it('replaces the add button with the limit hint at 10 reminders', async () => {
      mockBackend({
        reminders: Array.from({ length: 10 }, (_, index) => reminder({ id: index + 1 })),
        regionId: null,
        regionName: null,
      });
      renderDialog();

      expect(await screen.findByText(/most allowed/)).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Add a reminder' })).not.toBeInTheDocument();
    });

    it('Delete from the three-dot menu calls DELETE for that reminder', async () => {
      mockBackend({ reminders: [reminder()], regionId: null, regionName: null });
      const del = vi.spyOn(apiClient, 'delete').mockResolvedValue({ data: {} });
      renderDialog();
      const user = userEvent.setup();

      await user.click(await screen.findByRole('button', { name: 'Reminder actions' }));
      await user.click(await screen.findByRole('menuitem', { name: 'Delete' }));

      await waitFor(() => expect(del).toHaveBeenCalledWith('/session-reminders/1'));
    });

    it('Detail shows the reminder read-only, with its zone, and Back returns to the list', async () => {
      mockBackend({ reminders: [reminder()], regionId: null, regionName: null });
      renderDialog();
      const user = userEvent.setup();

      await user.click(await screen.findByRole('button', { name: 'Reminder actions' }));
      await user.click(await screen.findByRole('menuitem', { name: 'Detail' }));

      expect(await screen.findByText('Time zone')).toBeInTheDocument();
      expect(screen.getByText('UTC')).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Back' }));
      expect(await screen.findByText(/Football · Court A/)).toBeInTheDocument();
    });
  });

  describe('the add form', () => {
    it('starts with the active sport and a venue that came from the discover filters', async () => {
      mockBackend({ reminders: [], regionId: 3, regionName: 'Hanoi' });
      renderDialog({ startInForm: true, prefillLocation: venue });

      const sport = await screen.findByLabelText('Sport');
      await waitFor(() => expect(sport).toHaveValue('5'));
      expect(screen.getByText('Court A')).toBeInTheDocument();
    });

    it('drops a prefilled venue that belongs to another sport', async () => {
      mockBackend({ reminders: [], regionId: 3, regionName: 'Hanoi' });
      renderDialog({ startInForm: true, prefillLocation: { ...venue, sportId: 6 } });

      await screen.findByLabelText('Sport');
      expect(screen.getByText('No location chosen')).toBeInTheDocument();
    });

    it('changing the sport drops a venue chosen for the old one', async () => {
      mockBackend({ reminders: [], regionId: 3, regionName: 'Hanoi' });
      renderDialog({ startInForm: true, prefillLocation: venue });
      const user = userEvent.setup();

      expect(await screen.findByText('Court A')).toBeInTheDocument();
      await user.selectOptions(await screen.findByLabelText('Sport'), '6');

      expect(screen.queryByText('Court A')).not.toBeInTheDocument();
      expect(screen.getByText('No location chosen')).toBeInTheDocument();
    });

    it('the time rule is one line of radios, and a range shows visible From and To labels that Before and After do not', async () => {
      mockBackend({ reminders: [], regionId: 3, regionName: 'Hanoi' });
      renderDialog({ startInForm: true });
      const user = userEvent.setup();

      const group = await screen.findByRole('radiogroup', { name: 'When' });
      expect(
        within(group)
          .getAllByRole('radio')
          .map((radio) => (radio as HTMLInputElement).value),
      ).toEqual(['WINDOW', 'BEFORE', 'AFTER']);
      expect(within(group).getByRole('radio', { name: 'Range' })).toBeChecked();
      expect(screen.getByText('From', { exact: true })).toBeInTheDocument();
      expect(screen.getByText('To', { exact: true })).toBeInTheDocument();

      await user.click(within(group).getByRole('radio', { name: 'Before' }));
      expect(screen.queryByText('From', { exact: true })).not.toBeInTheDocument();
      expect(screen.queryByText('To', { exact: true })).not.toBeInTheDocument();
    });

    it('disables "Your region" with a hint when the profile has no region', async () => {
      mockBackend({ reminders: [], regionId: null, regionName: null });
      renderDialog({ startInForm: true });

      expect(await screen.findByRole('radio', { name: 'Your region' })).toBeDisabled();
      expect(await screen.findByText(/Add your region in your profile/)).toBeInTheDocument();
    });

    it('names the profile region on the radio when there is one', async () => {
      mockBackend({ reminders: [], regionId: 3, regionName: 'Hanoi' });
      renderDialog({ startInForm: true });

      expect(await screen.findByRole('radio', { name: 'Your region (Hanoi)' })).toBeEnabled();
    });

    it('does not send an invalid form and shows the rule it breaks', async () => {
      mockBackend({ reminders: [], regionId: 3, regionName: 'Hanoi' });
      const post = vi.spyOn(apiClient, 'post');
      renderDialog({ startInForm: true });
      const user = userEvent.setup();

      await user.click(await screen.findByRole('button', { name: 'Save reminder' }));

      expect(await screen.findByText('Choose a location.')).toBeInTheDocument();
      expect(post).not.toHaveBeenCalled();
    });

    it('sends a region reminder with only what its mode needs and the browser zone', async () => {
      mockBackend({ reminders: [], regionId: 3, regionName: 'Hanoi' });
      const post = vi.spyOn(apiClient, 'post').mockResolvedValue(envelope(reminder({ id: 9 })));
      renderDialog({ startInForm: true });
      const user = userEvent.setup();

      await user.click(await screen.findByRole('radio', { name: 'Your region (Hanoi)' }));
      await user.click(screen.getByRole('radio', { name: 'Before' }));
      await user.click(screen.getByRole('button', { name: 'Save reminder' }));

      await waitFor(() => expect(post).toHaveBeenCalledTimes(1));
      const [url, body] = post.mock.calls[0] as [string, Record<string, unknown>];
      expect(url).toBe('/session-reminders');
      expect(body).toMatchObject({
        sportId: 5,
        areaType: 'PROFILE_REGION',
        timeMode: 'BEFORE',
        zoneId: getViewerZoneId(),
      });
      expect(body.locationId).toBeUndefined();
      expect(body.fromAt).toBeUndefined();
      expect(typeof body.toAt).toBe('string');
      // a success returns to the list
      expect(await screen.findByRole('button', { name: 'Add a reminder' })).toBeInTheDocument();
    });

    it("shows the server's coded error in the player's language and stays on the form", async () => {
      mockBackend({ reminders: [], regionId: 3, regionName: 'Hanoi' });
      const response = {
        status: 409,
        data: { success: false, message: 'x', errorCode: 'SESSION_REMINDER_LIMIT_REACHED' },
      } as AxiosResponse;
      vi.spyOn(apiClient, 'post').mockRejectedValue(
        new AxiosError('limit', '409', undefined, undefined, response),
      );
      renderDialog({ startInForm: true });
      const user = userEvent.setup();

      await user.click(await screen.findByRole('radio', { name: 'Your region (Hanoi)' }));
      await user.click(screen.getByRole('radio', { name: 'Before' }));
      await user.click(screen.getByRole('button', { name: 'Save reminder' }));

      const alert = await screen.findByText(
        'You already have 10 reminders. Delete one to add another.',
      );
      expect(
        within(alert.parentElement as HTMLElement).getByRole('button', { name: 'Save reminder' }),
      ).toBeInTheDocument();
    });
  });
});
