// CLIENT-GROUP-SESSION-4: the query keys of a group's regular-session configuration (same shape as feedKeys/sessionKeys).
export const sessionConfigKeys = {
  all: ['group-session-config'] as const,
  settings: (groupId: number) => [...sessionConfigKeys.all, 'settings', groupId] as const,
  recurrences: (groupId: number) => [...sessionConfigKeys.all, 'recurrences', groupId] as const,
  /** CLIENT-SESSION-62: the group's own ranking rules (`GET .../leaderboard/rules`). */
  rankingRules: (groupId: number) => [...sessionConfigKeys.all, 'rankingRules', groupId] as const,
  /** CLIENT-SESSION-73: a sport's default ranking rules (`GET /sessions/ranking/rules/{sportId}`, any signed-in user). */
  sportDefaultRules: (sportId: number) => [...sessionConfigKeys.all, 'sportDefaultRules', sportId] as const,
};
