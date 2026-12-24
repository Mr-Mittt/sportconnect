import type { HttpHandler } from 'msw';
import { adminFeedbackHandlers } from './adminFeedback.ts';
import { adminImportHandlers } from './adminImport.ts';
import { authHandlers } from './auth.ts';
import { chatHandlers } from './chat.ts';
import { feedbackHandlers } from './feedback.ts';
import { feedHandlers } from './feed.ts';
import { friendHandlers } from './friends.ts';
import { groupHandlers } from './groups.ts';
import { headToHeadHandlers } from './headToHead.ts';
import { locationHandlers } from './locations.ts';
import { mediaHandlers } from './media.ts';
import { notificationHandlers } from './notifications.ts';
import { preferenceHandlers } from './preferences.ts';
import { referenceHandlers } from './reference.ts';
import { sessionHandlers } from './sessions.ts';
import { sessionReminderHandlers } from './sessionReminders.ts';
import { sportHandlers } from './sport.ts';
import { leaderboardHandlers } from './leaderboard.ts';
import { seasonStatsHandlers } from './seasonStats.ts';
import { statsHandlers } from './stats.ts';

export const handlers: HttpHandler[] = [
  ...authHandlers,
  ...feedHandlers,
  ...groupHandlers,
  ...sportHandlers,
  ...friendHandlers,
  ...chatHandlers,
  ...locationHandlers,
  ...sessionHandlers,
  ...sessionReminderHandlers,
  ...notificationHandlers,
  ...preferenceHandlers,
  ...referenceHandlers,
  ...adminImportHandlers,
  ...statsHandlers,
  ...leaderboardHandlers,
  ...seasonStatsHandlers,
  ...headToHeadHandlers,
  ...mediaHandlers,
  ...feedbackHandlers,
  ...adminFeedbackHandlers,
];
