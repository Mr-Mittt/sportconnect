// CLIENT-GROUP-FUND-1: the query keys of a group's fund (same shape as feedKeys/sessionConfigKeys).
export const fundKeys = {
  all: ['group-fund'] as const,
  state: (groupId: number) => [...fundKeys.all, 'state', groupId] as const,
  tasks: (groupId: number) => [...fundKeys.all, 'tasks', groupId] as const,
  taskList: (groupId: number, side: string, statuses: string) => [...fundKeys.all, 'tasks', groupId, side, statuses] as const,
  history: (groupId: number) => [...fundKeys.all, 'history', groupId] as const,
};
