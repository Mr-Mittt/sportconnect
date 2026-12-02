import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { selectAnyPartDirty, useSettingsDirtyStore } from './settingsDirtyStore';

describe('settingsDirtyStore', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    useSettingsDirtyStore.setState({
      dirty: { seasonForm: false, groupGeo: false, statistics: false, rankingSingle: false, rankingPair: false },
      blinking: null,
      openRequest: null,
    });
  });

  it('any part dirty makes the selector true, and clearing it makes it false', () => {
    expect(selectAnyPartDirty(useSettingsDirtyStore.getState())).toBe(false);
    useSettingsDirtyStore.getState().setDirty('rankingPair', true);
    expect(selectAnyPartDirty(useSettingsDirtyStore.getState())).toBe(true);
    useSettingsDirtyStore.getState().setDirty('rankingPair', false);
    expect(selectAnyPartDirty(useSettingsDirtyStore.getState())).toBe(false);
  });

  it('the group location part reports like the others and counts as any part dirty', () => {
    useSettingsDirtyStore.getState().setDirty('groupGeo', true);
    expect(selectAnyPartDirty(useSettingsDirtyStore.getState())).toBe(true);
    useSettingsDirtyStore.getState().setDirty('groupGeo', false);
    expect(selectAnyPartDirty(useSettingsDirtyStore.getState())).toBe(false);
  });

  it('a box blinks for a short while, then stops; a new blink restarts the clock', () => {
    const { blink } = useSettingsDirtyStore.getState();
    blink('statistics');
    expect(useSettingsDirtyStore.getState().blinking).toBe('statistics');
    vi.advanceTimersByTime(1000);
    blink('rankingSingle');
    vi.advanceTimersByTime(1000);
    expect(useSettingsDirtyStore.getState().blinking).toBe('rankingSingle');
    vi.advanceTimersByTime(1000);
    expect(useSettingsDirtyStore.getState().blinking).toBeNull();
  });

  it('the same open request made twice counts twice (a new nonce)', () => {
    useSettingsDirtyStore.getState().requestOpen('permission');
    const first = useSettingsDirtyStore.getState().openRequest;
    useSettingsDirtyStore.getState().requestOpen('permission');
    expect(useSettingsDirtyStore.getState().openRequest?.nonce).toBe((first?.nonce ?? 0) + 1);
  });

  it('the season form reports like the others and counts as any part dirty', () => {
    useSettingsDirtyStore.getState().setDirty('seasonForm', true);
    expect(selectAnyPartDirty(useSettingsDirtyStore.getState())).toBe(true);
    useSettingsDirtyStore.getState().setDirty('seasonForm', false);
    expect(selectAnyPartDirty(useSettingsDirtyStore.getState())).toBe(false);
  });
});
