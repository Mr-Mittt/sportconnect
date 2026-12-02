import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { makeSeason } from '../seasonTestData';
import { SeasonDetailHeader } from './SeasonDetailHeader';

const before = new Date('2098-12-05T00:00:00Z'); // the fixture season starts on 10 Jan 2099

function renderHeader(props: Partial<React.ComponentProps<typeof SeasonDetailHeader>> = {}) {
  const onEdit = vi.fn();
  const onCancel = vi.fn();
  const onFinalise = vi.fn();
  render(
    <SeasonDetailHeader
      season={makeSeason()}
      canManage
      now={before}
      onEdit={onEdit}
      onCancel={onCancel}
      canFinalise={false}
      onFinalise={onFinalise}
      {...props}
    />,
  );
  return { onEdit, onCancel, onFinalise };
}

describe('SeasonDetailHeader', () => {
  it('shows the name, the status, the dates, the timezone and how the sessions are counted', () => {
    renderHeader({ season: makeSeason({ inheritRanks: true }) });
    expect(screen.getByRole('heading', { name: 'Autumn ladder' })).toBeInTheDocument();
    expect(screen.getByTestId('season-status')).toHaveTextContent('Scheduled');
    expect(screen.getByText('Jan 10 – Jan 30, 2099')).toBeInTheDocument();
    expect(screen.getByText('Asia/Ho_Chi_Minh')).toBeInTheDocument();
    expect(screen.getByText('Automatic')).toBeInTheDocument();
    expect(screen.getByText("From the group's ranks")).toBeInTheDocument();
  });

  it('an owner or admin can Edit and Cancel a SCHEDULED season that has not started', async () => {
    const user = userEvent.setup();
    const { onEdit, onCancel } = renderHeader();
    await user.click(screen.getByRole('button', { name: 'Edit' }));
    await user.click(screen.getByRole('button', { name: 'Cancel season' }));
    expect(onEdit).toHaveBeenCalledTimes(1);
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('no Edit once the start has passed (the clock decides, even while the status still says SCHEDULED), Cancel stays', () => {
    renderHeader({ now: new Date('2099-01-11T00:00:00Z') });
    expect(screen.queryByRole('button', { name: 'Edit' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Cancel season' })).toBeInTheDocument();
  });

  it('an ONGOING season can be cancelled but not edited', () => {
    renderHeader({ season: makeSeason({ status: 'ONGOING' }) });
    expect(screen.queryByRole('button', { name: 'Edit' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Cancel season' })).toBeInTheDocument();
  });

  it('a member sees no actions', () => {
    renderHeader({ canManage: false });
    expect(screen.queryByRole('button', { name: 'Edit' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Cancel season' })).toBeNull();
  });

  it('a COMPLETED season has no action and says its numbers are final once finalised', () => {
    renderHeader({ season: makeSeason({ status: 'COMPLETED' }) });
    expect(screen.queryByRole('button', { name: /Edit|Cancel season/ })).toBeNull();
    expect(screen.getByTestId('season-note')).toHaveTextContent(
      'Its numbers are final once it is finalised.',
    );
  });

  it('a FINALISED season shows when it was finalised and that its numbers are frozen; a CANCELLED one says it was cancelled', () => {
    const { unmount } = (() =>
      render(
        <SeasonDetailHeader
          season={makeSeason({ status: 'FINALISED', finalisedAt: '2026-12-31T10:00:00Z' })}
          canManage
          now={before}
          onEdit={() => {}}
          onCancel={() => {}}
          canFinalise={false}
          onFinalise={() => {}}
        />,
      ))();
    expect(screen.getByTestId('season-note')).toHaveTextContent(
      'Finalised on Dec 31, 2026. The numbers are frozen.',
    );
    expect(screen.queryByRole('button', { name: 'Cancel season' })).toBeNull();
    unmount();
    renderHeader({ season: makeSeason({ status: 'CANCELLED' }) });
    expect(screen.getByTestId('season-note')).toHaveTextContent('This season was cancelled.');
    expect(screen.queryByRole('button', { name: /Edit|Cancel season/ })).toBeNull();
  });

  it('a MANUAL season that has started shows how many sessions are linked', () => {
    renderHeader({
      season: makeSeason({ collectionMode: 'MANUAL', status: 'ONGOING', linkedSessionCount: 3 }),
    });
    expect(screen.getByText('3 sessions linked')).toBeInTheDocument();
    expect(screen.getByText('Manual')).toBeInTheDocument();
  });

  it('a MANUAL season shows how many sessions are linked before it starts too (links are taken from SCHEDULED)', () => {
    renderHeader({
      season: makeSeason({ collectionMode: 'MANUAL', status: 'SCHEDULED', linkedSessionCount: 2 }),
    });
    expect(screen.getByText('2 sessions linked')).toBeInTheDocument();
  });

  it('Finalise now is for an owner or admin of a completed season, and asks to finalise', async () => {
    const user = userEvent.setup();
    const { onFinalise } = renderHeader({
      season: makeSeason({ status: 'COMPLETED' }),
      canFinalise: true,
    });
    await user.click(screen.getByRole('button', { name: 'Finalise now' }));
    expect(onFinalise).toHaveBeenCalledTimes(1);
  });

  it('shows no Finalise now when the season cannot be finalised by this viewer', () => {
    renderHeader({ season: makeSeason({ status: 'COMPLETED' }), canFinalise: false });
    expect(screen.queryByRole('button', { name: 'Finalise now' })).toBeNull();
  });
});
