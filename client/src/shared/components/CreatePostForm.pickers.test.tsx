import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mockReferenceReads, withQueryClient } from '@/features/groups/components/groupGeoTestHelpers';
import type { SportProfile } from '@/shared/types/sport';
import { CreatePostForm } from './CreatePostForm';

const noop = () => {};
const sports: SportProfile[] = [{ key: 'football', label: 'Football', iconUrl: null, colorRamp: 'teal' }];
const baseProps = {
  currentUser: { firstName: 'Jordan', fullName: 'Jordan Lee', avatarUrl: null },
  onSubmit: noop,
  isSubmitting: false,
  onPhotoClick: noop,
  onLocationClick: noop,
  onTagSportClick: noop,
};

function renderForm(props: Partial<React.ComponentProps<typeof CreatePostForm>>) {
  const router = createMemoryRouter([{ path: '/', element: <CreatePostForm {...baseProps} {...props} /> }]);
  return render(<RouterProvider router={router} />, { wrapper: withQueryClient });
}

describe('CreatePostForm sport and location chips (FEED-13, FEED-16)', () => {
  beforeEach(() => {
    mockReferenceReads();
  });
  afterEach(() => vi.restoreAllMocks());

  it('without the pickers the inert Location and Tag sport buttons stay (Groups page, profile)', async () => {
    const onLocationClick = vi.fn();
    const onTagSportClick = vi.fn();
    renderForm({ onLocationClick, onTagSportClick });
    await userEvent.click(screen.getByRole('button', { name: 'Location' }));
    await userEvent.click(screen.getByRole('button', { name: 'Tag sport' }));
    expect(onLocationClick).toHaveBeenCalledTimes(1);
    expect(onTagSportClick).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('post-sport-picker')).not.toBeInTheDocument();
  });

  it('showSportAndLocation={false} (a group post) removes both buttons and keeps Photo', () => {
    renderForm({ showSportAndLocation: false });
    expect(screen.queryByRole('button', { name: 'Location' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Tag sport' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Photo' })).toBeInTheDocument();
  });

  it('with the pickers, Tag sport becomes the sport chip and Location the community chip', () => {
    renderForm({
      sportPicker: { options: sports, value: 'football', onChange: noop },
      communityPicker: { value: { countryId: 1, regionId: 101 }, onChange: noop },
    });
    expect(screen.getByTestId('post-sport-trigger')).toHaveTextContent('Football');
    expect(screen.getByTestId('post-community-trigger')).toBeEnabled();
  });

  it('the location chip is disabled, with the reason, while the post has no sport', () => {
    renderForm({
      sportPicker: { options: sports, value: null, onChange: noop },
      communityPicker: { value: { countryId: 1, regionId: null }, onChange: noop },
    });
    expect(screen.getByTestId('post-community-trigger')).toBeDisabled();
    expect(screen.getByTestId('post-community-trigger')).toHaveAttribute('title', expect.stringContaining('Pick a sport first'));
  });
});
