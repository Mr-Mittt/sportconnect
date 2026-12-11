// CLIENT-GROUP-FUND-1: the query keys of a group's fund (same shape as feedKeys/sessionConfigKeys).
export const fundKeys = {
  all: ['group-fund'] as const,
  state: (groupId: number) => [...fundKeys.all, 'state', groupId] as const,
};
