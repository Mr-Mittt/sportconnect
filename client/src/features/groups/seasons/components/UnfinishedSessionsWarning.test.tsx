import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { makeSeasonSession } from '../seasonTestData';
import { UnfinishedSessionsWarning } from './UnfinishedSessionsWarning';

const one = [makeSeasonSession({ sessionId: 1, title: 'Late rally', status: 'ONGOING' })];

function renderWarning(sessions = one) {
  const onFinaliseAnyway = vi.fn();
  const onWait = vi.fn();
  render(
    <UnfinishedSessionsWarning
      sessions={sessions}
      onFinaliseAnyway={onFinaliseAnyway}
      onWait={onWait}
    />,
  );
  return { onFinaliseAnyway, onWait };
}

describe('UnfinishedSessionsWarning', () => {
  it('names the session and says finalising now leaves it out for good', () => {
    renderWarning();
    expect(screen.getByRole('alert')).toHaveTextContent(
      '1 session of this season is not finished yet',
    );
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Late rally. If you finalise now they are left out for good.',
    );
  });

  it('counts several, names the first three and says how many more', () => {
    renderWarning(
      ['A', 'B', 'C', 'D', 'E'].map((title, index) =>
        makeSeasonSession({ sessionId: index + 1, title, status: 'SCHEDULED' }),
      ),
    );
    expect(screen.getByRole('alert')).toHaveTextContent(
      '5 sessions of this season are not finished yet',
    );
    expect(screen.getByRole('alert')).toHaveTextContent('A, B, C and 2 more');
  });

  it('offers to finalise anyway or to wait for the automatic finalise', async () => {
    const { onFinaliseAnyway, onWait } = renderWarning();
    await userEvent.click(screen.getByRole('button', { name: 'Finalise now anyway' }));
    await userEvent.click(screen.getByRole('button', { name: 'Wait for the automatic finalise' }));
    expect(onFinaliseAnyway).toHaveBeenCalledTimes(1);
    expect(onWait).toHaveBeenCalledTimes(1);
  });
});
