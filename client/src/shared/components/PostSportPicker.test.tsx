import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { SportProfile } from '@/shared/types/sport';
import { PostSportPicker } from './PostSportPicker';

const sports: SportProfile[] = [
  { key: 'football', label: 'Football', iconUrl: '/football.png', colorRamp: 'teal' },
  { key: 'tennis', label: 'Tennis', iconUrl: null, colorRamp: 'purple' },
];

function renderPicker(value: string | null) {
  const onChange = vi.fn();
  render(<PostSportPicker options={sports} value={value} onChange={onChange} emptyLabel="Tag sport" />);
  return { onChange };
}

describe('PostSportPicker (FEED-13)', () => {
  it('is a "Tag sport" button while no sport is set, with no clear cross', () => {
    renderPicker(null);
    expect(screen.getByTestId('post-sport-trigger')).toHaveTextContent('Tag sport');
    expect(screen.queryByTestId('post-sport-clear')).not.toBeInTheDocument();
  });

  it('shows the chosen sport\'s own icon and name, and the red cross clears it', async () => {
    const user = userEvent.setup();
    const { onChange } = renderPicker('football');
    expect(screen.getByTestId('post-sport-trigger')).toHaveTextContent('Football');
    expect(screen.getByTestId('post-sport-trigger').querySelector('img')).toHaveAttribute('src', '/football.png');
    await user.click(screen.getByRole('button', { name: 'Clear sport' }));
    expect(onChange).toHaveBeenCalledWith(null);
  });

  it('opens the author\'s own sports and picking one reports its key', async () => {
    const user = userEvent.setup();
    const { onChange } = renderPicker(null);
    await user.click(screen.getByTestId('post-sport-trigger'));
    await user.click(await screen.findByRole('button', { name: 'Tennis' }));
    expect(onChange).toHaveBeenCalledWith('tennis');
  });
});
