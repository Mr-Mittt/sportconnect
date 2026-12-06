import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mockReferenceReads, withQueryClient } from '@/features/groups/components/groupGeoTestHelpers';
import { NO_COMMUNITY } from '@/shared/lib/community';
import { CommunityPicker } from './CommunityPicker';

function renderPicker(props: Partial<React.ComponentProps<typeof CommunityPicker>> = {}) {
  const onChange = vi.fn();
  render(<CommunityPicker value={NO_COMMUNITY} onChange={onChange} {...props} />, { wrapper: withQueryClient });
  return { onChange };
}

describe('CommunityPicker (FEED-16)', () => {
  beforeEach(() => {
    mockReferenceReads();
  });
  afterEach(() => vi.restoreAllMocks());

  it('is a plain "Location" button while nothing is chosen, with no clear cross', () => {
    renderPicker();
    expect(screen.getByRole('button', { name: 'Choose a location' })).toHaveTextContent('Location');
    expect(screen.queryByRole('button', { name: 'Clear location' })).not.toBeInTheDocument();
  });

  it('shows "{country}-{region}" with a red cross that clears it', async () => {
    const user = userEvent.setup();
    const { onChange } = renderPicker({ value: { countryId: 1, regionId: 101 } });
    await waitFor(() => expect(screen.getByTestId('community-trigger')).toHaveTextContent('Vietnam-Hanoi'));
    await user.click(screen.getByRole('button', { name: 'Clear location' }));
    expect(onChange).toHaveBeenCalledWith({ countryId: null, regionId: null });
  });

  it('shows just the country when no region is chosen', async () => {
    renderPicker({ value: { countryId: 1, regionId: null } });
    await waitFor(() => expect(screen.getByTestId('community-trigger')).toHaveTextContent(/^Vietnam$/));
  });

  it('with a country on the profile, the first two options are the country and the profile {country}-{region}, then its regions', async () => {
    const user = userEvent.setup();
    const { onChange } = renderPicker({ value: NO_COMMUNITY, home: { countryId: 1, regionId: 101 } });
    await user.click(screen.getByTestId('community-trigger'));
    await screen.findByRole('button', { name: 'Ho Chi Minh City' });
    const options = within(screen.getByTestId('community-options')).getAllByRole('button').map((button) => button.textContent);
    expect(options.slice(0, 2)).toEqual(['Vietnam', 'Vietnam-Hanoi']);
    expect(options).toContain('Ho Chi Minh City');
    // The profile's own region is a default, so it is not repeated under "Other regions".
    expect(options.filter((label) => label === 'Hanoi')).toHaveLength(0);
    expect(screen.getByText('Other regions')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Vietnam-Hanoi' }));
    expect(onChange).toHaveBeenCalledWith({ countryId: 1, regionId: 101 });
  });

  it('with a country but no region on the profile there is just the country first, and picking it chooses the whole country', async () => {
    const user = userEvent.setup();
    const { onChange } = renderPicker({ value: NO_COMMUNITY, home: { countryId: 1, regionId: null } });
    await user.click(screen.getByTestId('community-trigger'));
    await screen.findByRole('button', { name: 'Hanoi' });
    expect(within(screen.getByTestId('community-options')).getAllByRole('button')[0]).toHaveTextContent('Vietnam');
    expect(screen.queryByRole('button', { name: /^Vietnam-/ })).not.toBeInTheDocument();
    await user.click(screen.getAllByRole('button', { name: 'Vietnam' })[0]);
    expect(onChange).toHaveBeenCalledWith({ countryId: 1, regionId: null });
  });

  it('with a country on the profile the country cannot be changed here: no country list, no "Change country"', async () => {
    const user = userEvent.setup();
    renderPicker({ value: NO_COMMUNITY, home: { countryId: 1, regionId: null } });
    await user.click(screen.getByTestId('community-trigger'));
    await screen.findByRole('button', { name: 'Hanoi' });
    expect(screen.queryByRole('button', { name: 'Singapore' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Change country' })).not.toBeInTheDocument();
  });

  it('with no country on the profile, lists the countries first and then the regions of that country', async () => {
    const user = userEvent.setup();
    const { onChange } = renderPicker();
    await user.click(screen.getByTestId('community-trigger'));
    expect(onChange).not.toHaveBeenCalled();
    await user.click(await screen.findByRole('button', { name: 'Vietnam' }));
    expect(onChange).not.toHaveBeenCalled(); // choosing a country alone only moves on to its regions
    await user.click(await screen.findByRole('button', { name: 'Hanoi' }));
    expect(onChange).toHaveBeenCalledWith({ countryId: 1, regionId: 101 });
  });

  it('disabled: the options do not open and the clear cross is inert', async () => {
    const user = userEvent.setup();
    const { onChange } = renderPicker({ value: { countryId: 1, regionId: null }, disabled: true, disabledHint: 'Pick a sport first' });
    expect(screen.getByTestId('community-trigger')).toBeDisabled();
    expect(screen.getByTestId('community-trigger')).toHaveAttribute('title', 'Pick a sport first');
    await user.click(screen.getByTestId('community-trigger'));
    expect(screen.queryByTestId('community-options')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Clear location' })).toBeDisabled();
    expect(onChange).not.toHaveBeenCalled();
  });
});
