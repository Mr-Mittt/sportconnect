import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useSettingsDirtyStore } from '@/app/settingsDirtyStore';
import { GroupGeoSection } from './GroupGeoSection';
import { mockReferenceReads, withQueryClient } from './groupGeoTestHelpers';

function renderSection(props: Partial<React.ComponentProps<typeof GroupGeoSection>> = {}) {
  const onSave = vi.fn();
  const view = render(
    <GroupGeoSection countryId={1} regionId={101} canEdit onSave={onSave} isSaving={false} isError={false} {...props} />,
    { wrapper: withQueryClient },
  );
  return { onSave, ...view };
}

const country = () => screen.getByLabelText('Country') as HTMLSelectElement;
const region = () => screen.getByLabelText('Region') as HTMLSelectElement;
const save = () => screen.getByRole('button', { name: 'Save' });

describe('GroupGeoSection', () => {
  beforeEach(() => {
    mockReferenceReads();
  });
  afterEach(() => {
    vi.restoreAllMocks();
    useSettingsDirtyStore.setState({
      dirty: { seasonForm: false, groupGeo: false, statistics: false, rankingSingle: false, rankingPair: false },
      blinking: null,
    });
  });

  it('an owner or admin sees the saved pair, with Save (the blue button) and Undo disabled until something changes', async () => {
    renderSection();
    await waitFor(() => expect(region().value).toBe('101'));
    expect(save()).toHaveClass('bg-accent-solid');
    expect(save()).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Undo' })).toBeDisabled();
  });

  it('a changed region saves the pair together: one call with the country and the region', async () => {
    const user = userEvent.setup();
    const { onSave } = renderSection();
    await screen.findByRole('option', { name: 'Ho Chi Minh City' });
    await waitFor(() => expect(region().value).toBe('101'));
    await user.selectOptions(region(), '102');
    expect(save()).toBeEnabled();
    await user.click(save());
    expect(onSave).toHaveBeenCalledWith({ countryId: 1, regionId: 102 });
  });

  it('a country picked without a region cannot be saved (the pair is both or neither)', async () => {
    const user = userEvent.setup();
    const { onSave } = renderSection();
    await screen.findByRole('option', { name: 'Singapore' });
    await user.selectOptions(country(), '2');
    expect(region().value).toBe('');
    expect(save()).toBeDisabled();
    expect(onSave).not.toHaveBeenCalled();
  });

  it('Undo asks first; only "Undo changes" puts the saved pair back, Back keeps the draft', async () => {
    const user = userEvent.setup();
    renderSection();
    await screen.findByRole('option', { name: 'Ho Chi Minh City' });
    await waitFor(() => expect(region().value).toBe('101'));
    await user.selectOptions(region(), '102');
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Back' }));
    expect(region().value).toBe('102');
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Undo changes' }));
    expect(region().value).toBe('101');
    expect(save()).toBeDisabled();
  });

  it('shows a failed save under the section: the coded text, else the generic line', () => {
    const { rerender } = renderSection({ isError: true, errorText: "That region is no longer available. Pick another one." });
    expect(screen.getByRole('alert')).toHaveTextContent('That region is no longer available');
    rerender(<GroupGeoSection countryId={1} regionId={101} canEdit onSave={() => {}} isSaving={false} isError />);
    expect(screen.getByRole('alert')).toHaveTextContent("Couldn't save the location. Try again.");
  });

  it('shows Saving… and disables Save while the save is in flight', () => {
    renderSection({ isSaving: true });
    expect(screen.getByRole('button', { name: 'Saving…' })).toBeDisabled();
  });

  it('a member reads the place as text: no selects, no Save', async () => {
    renderSection({ canEdit: false });
    await waitFor(() => expect(screen.getByTestId('group-geo-text')).toHaveTextContent('Vietnam, Hanoi'));
    expect(screen.queryByLabelText('Country')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
  });

  it('reports its unsaved changes to the Settings tab, and clears them when it goes away', async () => {
    const user = userEvent.setup();
    const { unmount } = renderSection();
    await screen.findByRole('option', { name: 'Ho Chi Minh City' });
    await waitFor(() => expect(region().value).toBe('101'));
    expect(useSettingsDirtyStore.getState().dirty.groupGeo).toBe(false);
    await user.selectOptions(region(), '102');
    expect(useSettingsDirtyStore.getState().dirty.groupGeo).toBe(true);
    unmount();
    expect(useSettingsDirtyStore.getState().dirty.groupGeo).toBe(false);
  });

  it('nothing blinks while nothing is changed, even when a check points at the part', async () => {
    renderSection();
    await waitFor(() => expect(region().value).toBe('101'));
    act(() => useSettingsDirtyStore.setState({ blinking: 'groupGeo' }));
    expect(region().closest('.settings-blink')).toBeNull();
    expect(country().closest('.settings-blink')).toBeNull();
  });

  it('"Check unsaved changes" makes the changed select blink, and only that one', async () => {
    const user = userEvent.setup();
    renderSection();
    await screen.findByRole('option', { name: 'Ho Chi Minh City' });
    await waitFor(() => expect(region().value).toBe('101'));
    await user.selectOptions(region(), '102');
    act(() => useSettingsDirtyStore.setState({ blinking: 'groupGeo' }));
    expect(region().closest('.settings-blink')).not.toBeNull();
    expect(country().closest('.settings-blink')).toBeNull();
  });
});
