// Single source of truth for this feature's TanStack Query keys — same shape as locationKeys / feedKeys.
export const sessionReminderKeys = {
  all: ['sessionReminders'] as const,
  list: () => [...sessionReminderKeys.all, 'list'] as const,
  venue: (locationId: number) => [...sessionReminderKeys.all, 'venue', locationId] as const,
};
