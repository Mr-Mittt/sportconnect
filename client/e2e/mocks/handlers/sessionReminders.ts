import { http, HttpResponse, type HttpHandler } from 'msw';
import type { ApiResponse } from '../../../src/shared/types/api.ts';
import type {
  CreateSessionReminderPayload,
  SessionReminder,
} from '../../../src/features/sessionReminders/types.ts';
import { createSessionStore, sessionIdFromRequest } from '../sessionStore.ts';

function apiResponse<T>(data: T, message = 'Success'): ApiResponse<T> {
  return { success: true, message, data, timestamp: new Date().toISOString() };
}

function apiError(message: string, errorCode?: string): ApiResponse<null> {
  return { success: false, message, data: null, timestamp: new Date().toISOString(), errorCode };
}

interface RemindersSession {
  reminders: SessionReminder[];
  nextId: number;
}

const remindersSessions = createSessionStore<RemindersSession>(() => ({
  reminders: [],
  nextId: 1,
}));

/** The most reminders the server allows (SESSION-110). */
const LIMIT = 10;

/**
 * CLIENT-SESSION-85: stands in for SESSION-110's `/api/session-reminders` (list, create, delete) with per-test state. Create keeps the
 * server's two rules a journey can reach: the 10-reminder limit (`409 SESSION_REMINDER_LIMIT_REACHED`) and a venue reminder
 * without a venue (`400 SESSION_REMINDER_TIME_INVALID` stands for any 400 here). It fills the open end like the server does: a
 * `BEFORE` starts now, an `AFTER` ends at the start of the next day (24 h after the start is close enough for a stand-in).
 */
export const sessionReminderHandlers: HttpHandler[] = [
  http.get('/api/session-reminders', ({ request }) => {
    if (!request.headers.get('Authorization'))
      return HttpResponse.json(apiError('Unauthorized'), { status: 401 });
    return HttpResponse.json(
      apiResponse(remindersSessions.get(sessionIdFromRequest(request)).reminders),
    );
  }),

  http.post('/api/session-reminders', async ({ request }) => {
    if (!request.headers.get('Authorization'))
      return HttpResponse.json(apiError('Unauthorized'), { status: 401 });
    const state = remindersSessions.get(sessionIdFromRequest(request));
    const body = (await request.json()) as CreateSessionReminderPayload;
    if (state.reminders.length >= LIMIT) {
      return HttpResponse.json(apiError('Too many reminders', 'SESSION_REMINDER_LIMIT_REACHED'), {
        status: 409,
      });
    }
    const now = new Date().toISOString();
    const reminder: SessionReminder = {
      id: state.nextId++,
      sportId: body.sportId,
      areaType: body.areaType,
      locationId: body.locationId ?? null,
      timeMode: body.timeMode,
      zoneId: body.zoneId,
      fromAt: body.fromAt ?? now,
      toAt:
        body.toAt ??
        new Date(new Date(body.fromAt ?? now).getTime() + 24 * 60 * 60 * 1000).toISOString(),
      createdAt: now,
    };
    state.reminders.push(reminder);
    return HttpResponse.json(apiResponse(reminder, 'Reminder created'), { status: 201 });
  }),

  http.delete('/api/session-reminders/:reminderId', ({ request, params }) => {
    if (!request.headers.get('Authorization'))
      return HttpResponse.json(apiError('Unauthorized'), { status: 401 });
    const state = remindersSessions.get(sessionIdFromRequest(request));
    const id = Number(params.reminderId);
    const before = state.reminders.length;
    state.reminders = state.reminders.filter((reminder) => reminder.id !== id);
    if (state.reminders.length === before) {
      return HttpResponse.json(apiError('Reminder not found', 'SESSION_REMINDER_NOT_FOUND'), {
        status: 404,
      });
    }
    return HttpResponse.json(apiResponse(null, 'Reminder deleted'));
  }),
];
