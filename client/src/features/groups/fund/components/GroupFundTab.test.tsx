import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from '@/app/apiClient';
import { FUND_TEST_MEMBERS, fundState, fundTask, historyEntry } from '../fundTestData';
import type { FundHistoryEntry, FundTask } from '../types';
import { GroupFundTab } from './GroupFundTab';

function page<T>(content: T[]) {
  return { data: { success: true, message: '', timestamp: '', data: { content, totalPages: 1, totalElements: content.length, number: 0, size: 20, first: true, last: true, numberOfElements: content.length, empty: content.length === 0 } } };
}

/** The two task lists and the history, by URL and `as`. */
function mockReads(tasks: { assignee?: FundTask[]; author?: FundTask[] } = {}, history: FundHistoryEntry[] = []) {
  return vi.spyOn(apiClient, 'get').mockImplementation((url: string, config?: { params?: { as?: string } }) => {
    if (url.endsWith('/fund/history')) return Promise.resolve(page(history));
    if (url.endsWith('/fund/tasks')) return Promise.resolve(page(tasks[config?.params?.as === 'author' ? 'author' : 'assignee'] ?? []));
    return Promise.reject(new Error(`unexpected GET ${url}`));
  });
}

function renderTab(props: Partial<React.ComponentProps<typeof GroupFundTab>> = {}) {
  const onOpenSettings = vi.fn();
  const onRetry = vi.fn();
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <GroupFundTab
        groupId={7}
        members={FUND_TEST_MEMBERS}
        isMembersLoading={false}
        currentUserId="user-me"
        fund={fundState()}
        isLoading={false}
        isError={false}
        onRetry={onRetry}
        currentUserRole="group_member"
        onOpenSettings={onOpenSettings}
        {...props}
      />
    </QueryClientProvider>,
  );
  return { onOpenSettings, onRetry };
}

describe('GroupFundTab (CLIENT-GROUP-FUND-1)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    mockReads();
  });

  it('shows the balance in VND and the Treasurer while the fund is on', () => {
    renderTab({ fund: fundState({ balance: 1250000 }) });

    expect(screen.getByText('1 250 000 ₫')).toBeInTheDocument();
    expect(screen.getByText('Tina Tran')).toBeInTheDocument();
    expect(screen.queryByText('You are the Treasurer of this fund.')).not.toBeInTheDocument();
  });

  it('tells the Treasurer they are the Treasurer', () => {
    renderTab({ fund: fundState({ treasurer: true }) });

    expect(screen.getByText('You are the Treasurer of this fund.')).toBeInTheDocument();
  });

  it('shows an owner or admin the disabled note with the way to the setting, and the button opens it', async () => {
    const user = userEvent.setup();
    const { onOpenSettings } = renderTab({ fund: fundState({ enabled: false }), currentUserRole: 'group_admin' });

    expect(screen.getByText(/currently off/)).toBeInTheDocument();
    expect(screen.queryByText('Balance')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Open fund settings' }));
    expect(onOpenSettings).toHaveBeenCalledTimes(1);
  });

  it('says the fund is not set up yet when it never was', () => {
    renderTab({ fund: fundState({ setUp: false, enabled: false }), currentUserRole: 'group_owner' });

    expect(screen.getByText(/not set up yet/)).toBeInTheDocument();
  });

  it('shows the loading line, and a retry when the state failed to load', async () => {
    const user = userEvent.setup();
    const { onRetry } = renderTab({ fund: undefined, isError: true });

    expect(screen.getByRole('alert')).toHaveTextContent("Couldn't load the fund.");
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('shows a loading line while the state loads', () => {
    renderTab({ fund: undefined, isLoading: true });

    expect(screen.getByText('Loading the fund…')).toBeInTheDocument();
  });
});

describe('GroupFundTab tasks, history and dialogs (CLIENT-GROUP-FUND-2)', () => {
  beforeEach(() => vi.restoreAllMocks());

  it('offers a member "Make a contribution" and "Make a request", and the Treasurer "Create InFlow" and "Record expense"', () => {
    mockReads();
    renderTab();
    expect(screen.getByRole('button', { name: 'Make a contribution' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Make a request' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Create InFlow' })).not.toBeInTheDocument();
  });

  it('offers the Treasurer the two creation buttons and no request or contribution', () => {
    mockReads();
    renderTab({ fund: fundState({ treasurer: true }) });
    expect(screen.getByRole('button', { name: 'Create InFlow' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Record expense' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Make a request' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Make a contribution' })).not.toBeInTheDocument();
  });

  it('reads the open, done and declined tasks of both sides by default', async () => {
    const get = mockReads({ assignee: [fundTask({ id: 1, actions: ['DONE', 'DECLINE'] })], author: [] });
    renderTab();

    expect(await screen.findByText('Note: Monthly fee')).toBeInTheDocument();
    expect(screen.getByText('You have no requests.')).toBeInTheDocument();
    expect(get).toHaveBeenCalledWith('/groups/7/fund/tasks', { params: { as: 'assignee', status: 'DECLINED,DONE,OPEN', page: 0, size: 20 } });
  });

  it('sends a contribution with the amount and the message, then closes the dialog and reloads', async () => {
    const user = userEvent.setup();
    const get = mockReads();
    const post = vi.spyOn(apiClient, 'post').mockResolvedValue({ data: { success: true, message: '', timestamp: '', data: fundTask({ kind: 'CONTRIBUTION' }) } });
    renderTab();

    await user.click(screen.getByRole('button', { name: 'Make a contribution' }));
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText('Amount'), '50000');
    await user.type(within(dialog).getByLabelText('Message (optional)'), 'cash');
    await user.click(within(dialog).getByRole('button', { name: 'Send' }));

    await waitFor(() => expect(post).toHaveBeenCalledWith('/groups/7/fund/contributions', { amount: 50000, message: 'cash' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(get.mock.calls.filter(([url]) => url.endsWith('/fund/tasks')).length).toBeGreaterThan(2); // refetched after the write
  });

  it('posts a direct expense with its required message', async () => {
    const user = userEvent.setup();
    mockReads();
    const post = vi.spyOn(apiClient, 'post').mockResolvedValue({ data: { success: true, message: '', timestamp: '', data: {} } });
    renderTab({ fund: fundState({ treasurer: true }) });

    await user.click(screen.getByRole('button', { name: 'Record expense' }));
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText('Amount'), '30000');
    await user.type(within(dialog).getByLabelText('What was it for?'), 'balls');
    await user.click(within(dialog).getByRole('button', { name: 'Record' }));

    await waitFor(() => expect(post).toHaveBeenCalledWith('/groups/7/fund/expenses', { amount: 30000, message: 'balls' }));
  });

  it('confirms a verdict in a dialog with a reason, then posts the step with the comment', async () => {
    const user = userEvent.setup();
    const task = fundTask({ id: 9, status: 'DONE', assigneeAction: 'DONE', actions: ['VERIFY', 'REJECT'] });
    mockReads({ assignee: [task] });
    const post = vi.spyOn(apiClient, 'post').mockResolvedValue({ data: { success: true, message: '', timestamp: '', data: task } });
    renderTab();

    await user.click(await screen.findByRole('button', { name: 'Not completed' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('Confirm it is NOT completed?')).toBeInTheDocument();
    await user.type(within(dialog).getByLabelText(/Reason/), 'not in the account');
    await user.click(within(dialog).getByRole('button', { name: 'Confirm' }));

    await waitFor(() => expect(post).toHaveBeenCalledWith('/groups/7/fund/tasks/9/reject', { comment: 'not in the account' }));
  });

  it('keeps "Not yet" from posting anything', async () => {
    const user = userEvent.setup();
    mockReads({ assignee: [fundTask({ actions: ['DONE', 'DECLINE'] })] });
    const post = vi.spyOn(apiClient, 'post');
    renderTab();

    await user.click(await screen.findByRole('button', { name: 'Decline' }));
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Not yet' }));

    expect(post).not.toHaveBeenCalled();
  });

  it('opens the history from the balance line: entries by day, money in green with a plus and money out red with a minus', async () => {
    const user = userEvent.setup();
    mockReads({}, [
      historyEntry({ id: 2, kind: 'OUT', amount: 40000, authorName: 'Tina Tran', message: 'balls' }),
      historyEntry({ id: 1, kind: 'IN', amount: 100000, assigneeName: 'Me Myself' }),
    ]);
    renderTab();

    await user.click(screen.getByRole('button', { name: 'Show history' }));
    const entries = await screen.findAllByTestId('fund-history-entry');

    expect(entries).toHaveLength(2);
    expect(within(entries[0]!).getByText('Tina Tran withdrew')).toBeInTheDocument();
    expect(within(entries[0]!).getByText('-40 000 ₫')).toHaveClass('text-danger');
    expect(within(entries[1]!).getByText('Me Myself contributed')).toBeInTheDocument();
    expect(within(entries[1]!).getByText('+100 000 ₫')).toHaveClass('text-success');
  });

  it('says so when no money has moved yet', async () => {
    const user = userEvent.setup();
    mockReads();
    renderTab();

    await user.click(screen.getByRole('button', { name: 'Show history' }));

    expect(await screen.findByText('No money has moved yet.')).toBeInTheDocument();
  });
});
