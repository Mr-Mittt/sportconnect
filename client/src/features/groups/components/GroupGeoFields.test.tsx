import { render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { apiClient } from '@/app/apiClient';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GroupGeoFields, type GroupGeo } from './GroupGeoFields';
import { geoCountries, mockReferenceReads, withQueryClient } from './groupGeoTestHelpers';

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

// AUTH-21: the pre-fill of a single country or region is opt-in.
describe('GroupGeoFields: prefillSingleOption (AUTH-21)', () => {
  afterEach(() => vi.restoreAllMocks());

  function mockOnlyVietnam(regions: unknown[]) {
    vi.spyOn(apiClient, 'get').mockImplementation(async (url: string) => {
      const ok = (data: unknown) => ({ data: { success: true, message: '', timestamp: '', data } }) as never;
      if (url === '/reference/countries') return ok([geoCountries[0]]);
      if (/^\/reference\/countries\/\d+\/regions$/.test(url)) return ok(regions);
      throw new Error('unexpected ' + url);
    });
  }

  it('fills the only country, then the only region, through onPrefill (not onChange)', async () => {
    mockOnlyVietnam([{ id: 101, countryId: 1, isoCode: 'VN-HN', name: 'Hanoi', nativeName: 'Hà Nội' }]);
    const onChange = vi.fn();
    const onPrefill = vi.fn();
    function Harness() {
      const [value, setValue] = useState<GroupGeo>({ countryId: null, regionId: null });
      return (
        <GroupGeoFields
          idPrefix="t"
          value={value}
          onChange={(next) => {
            onChange(next);
            setValue(next);
          }}
          prefillSingleOption
          onPrefill={(next) => {
            onPrefill(next);
            setValue(next);
          }}
        />
      );
    }
    render(<Harness />, { wrapper: withQueryClient });
    await waitFor(() => expect(onPrefill).toHaveBeenCalledWith({ countryId: 1, regionId: null }));
    await waitFor(() => expect(onPrefill).toHaveBeenCalledWith({ countryId: 1, regionId: 101 }));
    expect(onChange).not.toHaveBeenCalled();
  });

  it('does nothing without the prop, and does not fill a country the user cleared', async () => {
    mockOnlyVietnam([]);
    const onChange = vi.fn();
    const user = userEvent.setup();
    const { rerender } = render(
      <GroupGeoFields idPrefix="t" value={{ countryId: null, regionId: null }} onChange={onChange} />,
      { wrapper: withQueryClient },
    );
    await screen.findByRole('option', { name: 'Vietnam' });
    expect(onChange).not.toHaveBeenCalled();

    rerender(
      <GroupGeoFields idPrefix="t" value={{ countryId: 1, regionId: null }} onChange={onChange} prefillSingleOption />,
    );
    await user.selectOptions(screen.getByLabelText('Country'), '');
    rerender(
      <GroupGeoFields idPrefix="t" value={{ countryId: null, regionId: null }} onChange={onChange} prefillSingleOption />,
    );
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith({ countryId: null, regionId: null });
  });
});
