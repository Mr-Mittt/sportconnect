import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from '@/app/apiClient';
import type {
  SessionAttributeSchema,
  SportAttributeSchema,
  SportResponse,
} from '@/shared/types/sport';
import badmintonRecordSchema from '@/features/session/recordSchema/badminton-record-schema-v1.json';
import { AdminSportsPage } from './AdminSportsPage';

/**
 * SPORT-19: the statistics and ranking switch inside the "Record schema" section of the admin sport
 * detail, through the real page. Its own file because it needs a catalogue whose `statisticsEnabled`
 * changes between the PUT and the refetch (the page shows the saved state, never an optimistic one).
 */

function apiResponse<T>(data: T) {
  return { data: { success: true, message: '', data, timestamp: '' } };
}

const badminton: SportResponse = {
  id: 1,
  name: 'Badminton',
  description: null,
  category: 'Racket',
  iconUrl: null,
  minPlayers: 2,
  maxPlayers: 4,
  isActive: true,
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
};

const attributeSchema: SportAttributeSchema = {
  defaultLocale: 'en',
  groups: [
    {
      key: 'gear',
      label: { en: 'Gear' },
      isAvailable: true,
      attributes: [{ key: 'racketBrand', label: { en: 'Racket brand' }, type: 'STRING' }],
    },
  ],
};

const sessionSchema: SessionAttributeSchema = {
  defaultLocale: 'en',
  groups: [
    {
      key: 'match',
      label: { en: 'Match details' },
      isAvailable: true,
      attributes: [{ key: 'format', label: { en: 'Format' }, type: 'STRING', isAvailable: true }],
    },
  ],
};

const switchName = { name: 'Statistics and ranking' };

function renderPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={['/admin/sports/1']}>
        <Routes>
          <Route path="/admin/sports/:sportId" element={<AdminSportsPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

/** A mutable catalogue: `state.statisticsEnabled` is what the next `GET /sports/all` answers. */
function mockCatalogue(
  initial: boolean | undefined,
  resultSchema: Record<string, unknown> | null = badmintonRecordSchema,
  resultSchemaFails = false,
) {
  const state = { statisticsEnabled: initial };
  vi.spyOn(apiClient, 'get').mockImplementation(async (url: string) => {
    if (url === '/sports/all') {
      return apiResponse([
        state.statisticsEnabled === undefined
          ? badminton
          : { ...badminton, statisticsEnabled: state.statisticsEnabled },
      ]);
    }
    if (url === '/sports/all/1/attribute-schema') return apiResponse(attributeSchema);
    if (url === '/sports/all/1/session-attribute-schema') return apiResponse(sessionSchema);
    if (url === '/sports/all/1/result-schema') {
      if (resultSchemaFails) throw new Error('boom');
      return apiResponse(resultSchema);
    }
    throw new Error(`unexpected GET ${url}`);
  });
  return state;
}

function rejectWith(message: string) {
  return vi.spyOn(apiClient, 'put').mockRejectedValue({
    isAxiosError: true,
    response: { data: { success: false, message }, status: 404 },
  });
}

describe('AdminSportsPage statistics switch (SPORT-19)', () => {
  beforeEach(() => vi.restoreAllMocks());

  it('shows the saved state, above the record schema editor', async () => {
    mockCatalogue(true);
    renderPage();

    const toggle = await screen.findByRole('switch', switchName);
    expect(toggle).toHaveAttribute('aria-checked', 'true');
    const editor = screen.getByLabelText('Record schema document (JSON)');
    expect(toggle.compareDocumentPosition(editor) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('reads an absent statisticsEnabled as off', async () => {
    mockCatalogue(undefined);
    renderPage();

    expect(await screen.findByRole('switch', switchName)).toHaveAttribute('aria-checked', 'false');
  });

  it('switching on saves at once, sends only the switch, and shows the saved state', async () => {
    const state = mockCatalogue(false);
    const putSpy = vi.spyOn(apiClient, 'put').mockImplementation(async () => {
      state.statisticsEnabled = true;
      return apiResponse({ ...badminton, statisticsEnabled: true });
    });
    const user = userEvent.setup();
    renderPage();

    await user.click(await screen.findByRole('switch', switchName));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await waitFor(() => expect(putSpy).toHaveBeenCalledWith('/sports/1', { statisticsEnabled: true }));
    await waitFor(() =>
      expect(screen.getByRole('switch', switchName)).toHaveAttribute('aria-checked', 'true'),
    );
  });

  it('switching off asks first and sends nothing until it is confirmed', async () => {
    const state = mockCatalogue(true);
    const putSpy = vi.spyOn(apiClient, 'put').mockImplementation(async () => {
      state.statisticsEnabled = false;
      return apiResponse({ ...badminton, statisticsEnabled: false });
    });
    const user = userEvent.setup();
    renderPage();

    await user.click(await screen.findByRole('switch', switchName));

    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('Switch off statistics and ranking?');
    expect(dialog).toHaveTextContent('Badminton');
    expect(putSpy).not.toHaveBeenCalled();
    // The open dialog hides the page behind it from the accessibility tree.
    expect(screen.getByRole('switch', { ...switchName, hidden: true })).toHaveAttribute(
      'aria-checked',
      'true',
    );

    await user.click(within(dialog).getByRole('button', { name: 'Switch off' }));

    await waitFor(() =>
      expect(putSpy).toHaveBeenCalledWith('/sports/1', { statisticsEnabled: false }),
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await waitFor(() =>
      expect(screen.getByRole('switch', switchName)).toHaveAttribute('aria-checked', 'false'),
    );
  });

  it('cancelling the switch-off sends nothing and keeps it on', async () => {
    mockCatalogue(true);
    const putSpy = vi.spyOn(apiClient, 'put');
    const user = userEvent.setup();
    renderPage();

    await user.click(await screen.findByRole('switch', switchName));
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Cancel' }),
    );

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(putSpy).not.toHaveBeenCalled();
    expect(screen.getByRole('switch', switchName)).toHaveAttribute('aria-checked', 'true');
  });

  it('a failed switch-off keeps the old state and shows the server message under the switch', async () => {
    mockCatalogue(true);
    rejectWith('Sport not found');
    const user = userEvent.setup();
    renderPage();

    await user.click(await screen.findByRole('switch', switchName));
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Switch off' }),
    );

    // The dialog closes when the call settles, so the failure is visible and the state is unchanged.
    expect(await screen.findByText('Sport not found')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.getByRole('switch', switchName)).toHaveAttribute('aria-checked', 'true');
  });

  it('a failed switch-on keeps it off and shows the message once, not on the fields form', async () => {
    mockCatalogue(false);
    rejectWith('Sport not found');
    const user = userEvent.setup();
    renderPage();

    await user.click(await screen.findByRole('switch', switchName));

    expect(await screen.findByText('Sport not found')).toBeInTheDocument();
    expect(screen.getAllByText('Sport not found')).toHaveLength(1);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(screen.getByRole('switch', switchName)).toHaveAttribute('aria-checked', 'false');
  });

  it('disables the switch while the save is in flight', async () => {
    mockCatalogue(false);
    let release: (value: unknown) => void = () => undefined;
    vi.spyOn(apiClient, 'put').mockImplementation(
      () =>
        new Promise((resolve) => {
          release = resolve;
        }),
    );
    const user = userEvent.setup();
    renderPage();

    await user.click(await screen.findByRole('switch', switchName));
    await waitFor(() => expect(screen.getByRole('switch', switchName)).toBeDisabled());
    release(apiResponse({ ...badminton, statisticsEnabled: true }));
    await waitFor(() => expect(screen.getByRole('switch', switchName)).toBeEnabled());
  });

  it('notes, without blocking, that an on sport has no scoreboard columns in its record schema', async () => {
    mockCatalogue(true, null);
    renderPage();

    expect(await screen.findByRole('note')).toHaveTextContent('STATISTICS_NOT_CONFIGURED');
  });

  it('shows no note when the record schema lists columns', async () => {
    mockCatalogue(true);
    renderPage();

    await screen.findByRole('switch', switchName);
    await screen.findByLabelText('Record schema document (JSON)');
    expect(screen.queryByRole('note')).not.toBeInTheDocument();
  });

  it('shows no note while the switch is off, even with no columns', async () => {
    mockCatalogue(false, null);
    renderPage();

    await screen.findByRole('switch', switchName);
    await screen.findByLabelText('Record schema document (JSON)');
    expect(screen.queryByRole('note')).not.toBeInTheDocument();
  });

  it('shows no note when the record schema could not be loaded', async () => {
    mockCatalogue(true, null, true);
    renderPage();

    await screen.findByRole('switch', switchName);
    await screen.findByText('Could not load this sport’s record schema.');
    expect(screen.queryByRole('note')).not.toBeInTheDocument();
  });

  it('leaves a half-edited record schema untouched when the switch is saved', async () => {
    const state = mockCatalogue(false);
    vi.spyOn(apiClient, 'put').mockImplementation(async () => {
      state.statisticsEnabled = true;
      return apiResponse({ ...badminton, statisticsEnabled: true });
    });
    const user = userEvent.setup();
    renderPage();

    const textarea = await screen.findByLabelText('Record schema document (JSON)');
    await user.clear(textarea);
    await user.click(textarea);
    await user.paste('{"version":1,"draft":true}');
    await user.click(screen.getByRole('switch', switchName));
    await waitFor(() =>
      expect(screen.getByRole('switch', switchName)).toHaveAttribute('aria-checked', 'true'),
    );

    expect(screen.getByLabelText('Record schema document (JSON)')).toHaveValue(
      '{"version":1,"draft":true}',
    );
  });
});
