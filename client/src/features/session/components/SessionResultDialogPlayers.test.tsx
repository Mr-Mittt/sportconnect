import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import badminton from '../recordSchema/badminton-record-schema-v1.json';
import { parseRecordSchema, type RecordSchema } from '../recordSchema';
import type { PlayerNames } from '../resultDisplay';
import { SessionResultDialog } from './SessionResultDialog';

// CLIENT-SESSION-75: group members who did not join in the record dialog's picker.
const schema = parseRecordSchema(badminton) as RecordSchema;

const people = ['Alice', 'Bob', 'Carol', 'Dan', 'Đặng Tuấn', 'Emma', 'Finn', 'Gia', 'Hai', 'Ivy'];
const names: PlayerNames = new Map(people.map((name, index) => [`p${index}`, { name, avatarUrl: null }]));
const ids = people.map((_, index) => `p${index}`);

function renderDialog({ joined = 2, count = people.length, canRank = true } = {}) {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <SessionResultDialog
        isOpen
        onClose={() => {}}
        sessionId={7}
        schema={schema}
        records={[]}
        playerIds={ids.slice(0, joined)}
        pickerIds={ids.slice(0, count)}
        canRank={canRank}
        rankingEnabled
        names={names}
        locale="en"
      />
    </QueryClientProvider>,
  );
  return userEvent.setup();
}

const openFirstSlot = (user: ReturnType<typeof userEvent.setup>) => user.click(screen.getAllByLabelText('Winner, player 1')[0]);
const optionNames = () => within(screen.getByRole('listbox')).getAllByRole('option').map((option) => option.textContent);

describe('SessionResultDialog players (CLIENT-SESSION-75)', () => {
  it('lists the joined players first, then the others under "Other members"', async () => {
    const user = renderDialog({ count: 4 });
    await openFirstSlot(user);
    const items = Array.from(screen.getByRole('listbox').children).map((item) => item.textContent);
    expect(items).toEqual(['AAlice', 'BBob', 'Other members', expect.stringContaining('Carol'), expect.stringContaining('Dan')]);
  });

  it('has no "Other members" heading when everyone joined, and no filter for a short list', async () => {
    const user = renderDialog({ joined: 4, count: 4 });
    await openFirstSlot(user);
    expect(screen.queryByText('Other members')).not.toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: 'Search by name' })).not.toBeInTheDocument();
  });

  it('filters a long list by the app name rule, by mouse or keyboard, and says when nothing matches', async () => {
    const user = renderDialog();
    await openFirstSlot(user);
    const filter = screen.getByRole('textbox', { name: 'Search by name' });
    await user.click(filter);
    await user.type(filter, 'tuan');
    expect(optionNames()).toEqual([expect.stringContaining('Đặng Tuấn')]);
    await user.tab();
    await user.keyboard('{Enter}');
    expect(screen.getAllByLabelText('Winner, player 1')[0]).toHaveTextContent('Đặng Tuấn');

    await user.click(screen.getAllByLabelText('Winner, player 2')[0]);
    await user.type(screen.getByRole('textbox', { name: 'Search by name' }), 'zzz');
    expect(screen.getByText('No player matches.')).toBeInTheDocument();
  });

  it('offers the ranked checkbox only to a caller who may rank', () => {
    renderDialog({ canRank: false });
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
  });

  it('keeps the ranked checkbox for a caller who may rank', () => {
    renderDialog();
    expect(screen.getByRole('checkbox')).toBeInTheDocument();
  });
});
