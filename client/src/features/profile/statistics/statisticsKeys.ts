/** CLIENT-SESSION-41: TanStack Query keys of the Profile's statistics tab. */
export const statisticsKeys = {
  all: ['statistics'] as const,
  /** `GET /stats/me` for one sport (the pages of its pairs or partners share the key). */
  mine: (sportId: number) => [...statisticsKeys.all, 'me', sportId] as const,
  /** `GET /stats/me/games` for one sport. */
  myGames: (sportId: number) => [...statisticsKeys.all, 'me', sportId, 'games'] as const,
};
