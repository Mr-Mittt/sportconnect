import { afterEach, describe, expect, it } from 'vitest';
import { useGroupsPageStore } from './groupsPageStore';
import { useHomeFeedStore } from './homeFeedStore';

/** CLIENT-SESSION-42: the "All" pill is gone; a stored 'all' from an old session means "not resolved yet" (the first held sport). */
describe('the Home Feed and Groups sport pill stores', () => {
  afterEach(() => {
    sessionStorage.clear();
    useHomeFeedStore.setState({ activeSport: null });
    useGroupsPageStore.setState({ activeSport: null });
  });

  it('start without a sport (it is the first held one, resolved by the page)', () => {
    expect(useHomeFeedStore.getState().activeSport).toBeNull();
    expect(useGroupsPageStore.getState().activeSport).toBeNull();
  });

  it("Home Feed: a stored 'all' becomes null and a stored sport is kept", async () => {
    sessionStorage.setItem(
      'home-feed-storage',
      JSON.stringify({ state: { activeSport: 'all' }, version: 0 }),
    );
    await useHomeFeedStore.persist.rehydrate();
    expect(useHomeFeedStore.getState().activeSport).toBeNull();
    sessionStorage.setItem(
      'home-feed-storage',
      JSON.stringify({ state: { activeSport: 'tennis' }, version: 0 }),
    );
    await useHomeFeedStore.persist.rehydrate();
    expect(useHomeFeedStore.getState().activeSport).toBe('tennis');
  });

  it("Groups: a stored 'all' becomes null and the rest of the saved view is kept", async () => {
    sessionStorage.setItem(
      'groups-page-storage',
      JSON.stringify({
        state: {
          activeSport: 'all',
          selectedGroupId: 4,
          selectedGroupSportId: 2,
          activeGroupTab: 'chat',
        },
        version: 0,
      }),
    );
    await useGroupsPageStore.persist.rehydrate();
    const state = useGroupsPageStore.getState();
    expect(state.activeSport).toBeNull();
    expect(state.selectedGroupId).toBe(4);
    expect(state.activeGroupTab).toBe('chat');
  });
});
