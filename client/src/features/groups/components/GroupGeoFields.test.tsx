import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GroupGeoFields } from './GroupGeoFields';
import { mockReferenceReads, withQueryClient } from './groupGeoTestHelpers';

function renderFields(props: Partial<React.ComponentProps<typeof GroupGeoFields>> = {}) {
  const onChange = vi.fn();
  const view = render(
    <GroupGeoFields idPrefix="t" value={{ countryId: 1, regionId: 101 }} onChange={onChange} {...props} />,
    { wrapper: withQueryClient },
  );
  return { onChange, ...view };
}

describe('GroupGeoFields', () => {
  beforeEach(() => {
    mockReferenceReads();
  });
  afterEach(() => vi.restoreAllMocks());

  it('shows the Country and Region selects with the saved values, ids from the prefix', async () => {
    renderFields();
    await waitFor(() => expect((screen.getByLabelText('Country') as HTMLSelectElement).value).toBe('1'));
    await waitFor(() => expect((screen.getByLabelText('Region') as HTMLSelectElement).value).toBe('101'));
    expect(screen.getByLabelText('Country')).toHaveAttribute('id', 't-country');
    expect(screen.getByLabelText('Region')).toHaveAttribute('id', 't-region');
  });

  it('picking another country clears the region in the same change', async () => {
    const user = userEvent.setup();
    const { onChange } = renderFields();
    await screen.findByRole('option', { name: 'Singapore' });
    await user.selectOptions(screen.getByLabelText('Country'), '2');
    expect(onChange).toHaveBeenCalledWith({ countryId: 2, regionId: null });
  });

  it('picking a region keeps the country', async () => {
    const user = userEvent.setup();
    const { onChange } = renderFields();
    await screen.findByRole('option', { name: 'Ho Chi Minh City' });
    await user.selectOptions(screen.getByLabelText('Region'), '102');
    expect(onChange).toHaveBeenCalledWith({ countryId: 1, regionId: 102 });
  });

  it('the region select is disabled until a country is picked', () => {
    renderFields({ value: { countryId: null, regionId: null } });
    expect(screen.getByLabelText('Region')).toBeDisabled();
  });

  it('marks the field that "Check unsaved changes" points at, and only that one', () => {
    const { rerender } = renderFields({ blinkRegion: true });
    expect(screen.getByLabelText('Region').closest('.settings-blink')).not.toBeNull();
    expect(screen.getByLabelText('Country').closest('.settings-blink')).toBeNull();
    rerender(<GroupGeoFields idPrefix="t" value={{ countryId: 1, regionId: 101 }} onChange={() => {}} blinkCountry />);
    expect(screen.getByLabelText('Country').closest('.settings-blink')).not.toBeNull();
  });
});
