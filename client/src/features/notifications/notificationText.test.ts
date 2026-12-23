import i18n from '@/app/i18n';
import { describe, expect, it, vi } from 'vitest';
import { getNotificationText, notificationTextToString } from './notificationText';
import type { Notification, NotificationType } from './types';

function baseNotification(overrides: Partial<Notification> = {}): Notification {
  return {
    id: 1,
    type: 'session.comment.created',
    entityType: 'SESSION',
    entityId: '42',
    actorIds: ['actor-1'],
    actorCount: 1,
    isRead: false,
    createdAt: '2026-08-18T10:00:00Z',
    updatedAt: '2026-08-18T10:00:00Z',
    actors: [{ id: 'actor-1', fullName: 'Alice Nguyen' }],
    entityTitle: 'Friday Pickup Game',
    ...overrides,
  };
}

describe('getNotificationText', () => {
  it('renders a single actor by name for session.comment.created, with only the actor and title bold', () => {
    const segments = getNotificationText(baseNotification());
    expect(notificationTextToString(segments)).toBe('Alice Nguyen commented on "Friday Pickup Game"');
    expect(segments).toEqual([
      { text: 'Alice Nguyen', bold: true },
      { text: ' commented on ', bold: false },
      { text: '"Friday Pickup Game"', bold: true },
    ]);
  });

  it('renders "and N others" from distinct actors.length, not actorCount, as one bold segment', () => {
    const notification = baseNotification({
      actorCount: 5,
      actors: [
        { id: 'a1', fullName: 'Alice Nguyen' },
        { id: 'a2', fullName: 'Bao Tran' },
        { id: 'a3', fullName: 'Chi Le' },
      ],
    });
    const segments = getNotificationText(notification);
    expect(notificationTextToString(segments)).toBe('Alice Nguyen and 2 others commented on "Friday Pickup Game"');
    expect(segments[0]).toEqual({ text: 'Alice Nguyen and 2 others', bold: true });
  });

  it('does not say "and others" when actorCount exceeds actors.length due to one repeat actor', () => {
    const notification = baseNotification({ actorCount: 4, actors: [{ id: 'a1', fullName: 'Alice Nguyen' }] });
    expect(notificationTextToString(getNotificationText(notification))).toBe(
      'Alice Nguyen commented on "Friday Pickup Game"',
    );
  });

  it('falls back to "Someone" (not bold) when actors is empty (every actorId was missing from user-api)', () => {
    const segments = getNotificationText(baseNotification({ actors: [] }));
    expect(segments[0]).toEqual({ text: 'Someone', bold: false });
    expect(notificationTextToString(segments)).toBe('Someone commented on "Friday Pickup Game"');
  });

  it('falls back to "your session" (not bold) when entityTitle is null', () => {
    const segments = getNotificationText(baseNotification({ entityTitle: null }));
    expect(segments.at(-1)).toEqual({ text: 'your session', bold: false });
    expect(notificationTextToString(segments)).toBe('Alice Nguyen commented on your session');
  });

  it.each([
    ['session.participant.joined', 'Alice Nguyen joined "Friday Pickup Game"'],
    ['session.join_request.created', 'Alice Nguyen requested to join "Friday Pickup Game"'],
    ['session.join_request.approved', 'Your request to join "Friday Pickup Game" was approved'],
    ['session.join_request.rejected', 'Your request to join "Friday Pickup Game" was declined'],
    ['session.invitation.created', 'Alice Nguyen invited you to join "Friday Pickup Game"'],
    ['session.share.created', 'Alice Nguyen shared "Friday Pickup Game" with you'],
    // CLIENT-GROUP-SESSION-3
    ['session.group.created', 'Alice Nguyen created "Friday Pickup Game"'],
    ['session.group.cancelled', 'Alice Nguyen cancelled "Friday Pickup Game"'],
    ['session.details.updated', 'Alice Nguyen updated "Friday Pickup Game"'],
    ['session.participant.left', 'Alice Nguyen left "Friday Pickup Game"'],
    ['session.record.changed', 'Alice Nguyen updated the result of "Friday Pickup Game"'],
    ['session.record.verification_requested', 'Alice Nguyen asked you to confirm a ranked game in "Friday Pickup Game"'],
    ['session.status.started', '"Friday Pickup Game" has started'],
    ['user.friend_request.created', 'Alice Nguyen wants to be your friend'],
    ['user.friend_request.accepted', 'Alice Nguyen is now your friend'],
    // SESSION-96 / CLIENT-NOTIF-8
    ['session.like.created', 'Alice Nguyen liked "Friday Pickup Game"'],
    ['session.comment_like.created', 'Alice Nguyen liked your comment on "Friday Pickup Game"'],
    // post-impl B7 + NTF-9 / CLIENT-NOTIF-8: a POST entity has no title, so none of these names one
    ['post.like.created', 'Alice Nguyen liked your post'],
    ['post.comment_like.created', 'Alice Nguyen liked your comment'],
    ['post.comment.created', 'Alice Nguyen commented on a post you are part of'],
    ['post.comment.replied', 'Alice Nguyen replied to a comment on a post you are part of'],
  ] as [NotificationType, string][])('renders %s correctly', (type, expected) => {
    expect(notificationTextToString(getNotificationText(baseNotification({ type })))).toBe(expected);
  });

  it.each([
    'user.friend_request.created',
    'user.friend_request.accepted',
  ] as NotificationType[])('%s bolds only the actor name — no entity segment (USER entity has no title)', (type) => {
    const segments = getNotificationText(baseNotification({ type }));
    expect(segments.filter((s) => s.bold)).toEqual([{ text: 'Alice Nguyen', bold: true }]);
  });

  it.each(['post.like.created', 'post.comment_like.created', 'session.like.created', 'session.comment_like.created'] as NotificationType[])(
    '%s counts the people with actorCount (a like row counts every like), not with the three names',
    (type) => {
      const threeNames = [
        { id: 'a1', fullName: 'Alice Nguyen' },
        { id: 'a2', fullName: 'Bao Tran' },
        { id: 'a3', fullName: 'Chi Le' },
      ];
      const many = getNotificationText(baseNotification({ type, actorCount: 5, actors: threeNames }));
      expect(many[0]).toEqual({ text: 'Alice Nguyen and 4 others', bold: true });
      const two = getNotificationText(baseNotification({ type, actorCount: 2, actors: threeNames }));
      expect(two[0]).toEqual({ text: 'Alice Nguyen and 1 other', bold: true });
      // some of the shown people took their like back: never fewer than one person
      const fewer = getNotificationText(baseNotification({ type, actorCount: 1, actors: threeNames }));
      expect(fewer[0]).toEqual({ text: 'Alice Nguyen', bold: true });
    },
  );

  it.each(['post.like.created', 'post.comment_like.created', 'post.comment.created', 'post.comment.replied'] as NotificationType[])(
    '%s bolds only the actor — a POST entity has no title segment',
    (type) => {
      const segments = getNotificationText(baseNotification({ type, entityType: 'POST', entityId: '123', entityTitle: null }));
      expect(segments.filter((s) => s.bold)).toEqual([{ text: 'Alice Nguyen', bold: true }]);
    },
  );

  it('the approval/rejection outcome types never bold an actor (the text never names one)', () => {
    const segments = getNotificationText(baseNotification({ type: 'session.join_request.approved' }));
    expect(segments.filter((s) => s.bold)).toEqual([{ text: '"Friday Pickup Game"', bold: true }]);
  });

  it('session.status.started names no actor even if one is somehow present (the job, not a person, started it)', () => {
    const segments = getNotificationText(
      baseNotification({ type: 'session.status.started', actors: [{ id: 'a1', fullName: 'Alice Nguyen' }] }),
    );
    expect(notificationTextToString(segments)).toBe('"Friday Pickup Game" has started');
    expect(segments.filter((s) => s.bold)).toEqual([{ text: '"Friday Pickup Game"', bold: true }]);
  });

  it('session.status.started falls back to "your session" (not bold) when entityTitle is null', () => {
    const segments = getNotificationText(baseNotification({ type: 'session.status.started', entityTitle: null }));
    expect(segments[0]).toEqual({ text: 'your session', bold: false });
    expect(notificationTextToString(segments)).toBe('your session has started');
  });

  // NOTE: the type here must stay one the backend can never emit. It used to be
  // 'post.comment.created', which post-impl B7 is queued to make a real routing
  // key — at which point this test would still pass while silently asserting
  // "known-but-unimplemented" rather than "genuinely unknown".
  // CLIENT-NOTIF-4 typed `Notification.type` as a union, so simulating a type this build has never
  // heard of now needs an explicit cast. The cast is the point of these two tests, not a workaround:
  // a client deployed older than the backend really does receive out-of-union values, which is
  // exactly what the runtime fallback exists for and what no amount of typing can prevent. If these
  // ever stop needing a cast, the union has grown a member that should have its own case instead.
  it('falls back to a generic sentence for an unrecognized type (forward-compat with future producers)', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const segments = getNotificationText(baseNotification({ type: 'not.a.real.routing.key' as NotificationType }));
    expect(segments).toEqual([{ text: 'You have a new notification', bold: false }]);
    warn.mockRestore();
  });

  it('warns in dev when a type hits the fallback, so a new producer is not silently degraded', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    getNotificationText(baseNotification({ type: 'not.a.real.routing.key' as NotificationType }));
    expect(warn).toHaveBeenCalledOnce();
    expect(warn.mock.calls[0]![0]).toContain('not.a.real.routing.key');
    warn.mockRestore();
  });

  it('does not warn for a type it knows how to render', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    getNotificationText(baseNotification({ type: 'session.status.started' }));
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });
  // CLIENT-GROUP-SESSION-3: the group notifications name the actor and the session, never a group (the notification carries no group id).
  it.each(['session.group.created', 'session.group.cancelled'] as NotificationType[])('%s bolds the actor and the session title only', (type) => {
    const segments = getNotificationText(baseNotification({ type }));
    expect(segments.filter((s) => s.bold)).toEqual([
      { text: 'Alice Nguyen', bold: true },
      { text: '"Friday Pickup Game"', bold: true },
    ]);
  });

  it('renders the group notifications in Vietnamese', async () => {
    await i18n.changeLanguage('vi');
    expect(notificationTextToString(getNotificationText(baseNotification({ type: 'session.group.created' })))).toBe('Alice Nguyen đã tạo buổi chơi "Friday Pickup Game"');
    expect(notificationTextToString(getNotificationText(baseNotification({ type: 'session.group.cancelled' })))).toBe('Alice Nguyen đã hủy buổi chơi "Friday Pickup Game"');
    await i18n.changeLanguage('en');
  });

  // CLIENT-SESSION-84: one fixed sentence; the actor and the session title the row carries are never shown or bold.
  it('session.reminder.matched reads a fixed sentence with nothing bold, whatever actor and title it carries', () => {
    const segments = getNotificationText(baseNotification({ type: 'session.reminder.matched' }));
    expect(segments.some((s) => s.bold)).toBe(false);
    expect(notificationTextToString(segments)).toBe('A session match with your reminder');
    const bare = getNotificationText(baseNotification({ type: 'session.reminder.matched', actors: [], entityTitle: null }));
    expect(notificationTextToString(bare)).toBe('A session match with your reminder');
  });

  it('session.reminder.matched reads in Vietnamese', async () => {
    await i18n.changeLanguage('vi');
    expect(notificationTextToString(getNotificationText(baseNotification({ type: 'session.reminder.matched' })))).toBe(
      'Có buổi chơi phù hợp với lời nhắc của bạn',
    );
    await i18n.changeLanguage('en');
  });

  it('does not warn for session.reminder.matched (it has a case)', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    getNotificationText(baseNotification({ type: 'session.reminder.matched' }));
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  // CLIENT-GROUP-FUND-3: a fund row is on the group and merges tasks, so the text is '{group} - a fixed sentence': the group name bold, no actor,
  // no amount, whatever the actors list holds.
  const FUND_TEXT: Array<[NotificationType, string, string]> = [
    ['group.fund.task.assigned', 'Court Kings - a task waiting for you', 'Court Kings - có một thu/chi đang chờ bạn'],
    ['group.fund.task.done', 'Court Kings - a task waiting for you', 'Court Kings - có một thu/chi đang chờ bạn'],
    ['group.fund.task.declined', 'Court Kings - a task waiting for you', 'Court Kings - có một thu/chi đang chờ bạn'],
    ['group.fund.task.rejected', 'Court Kings - a task waiting for you', 'Court Kings - có một thu/chi đang chờ bạn'],
    ['group.fund.task.verified', 'Court Kings - your task was verified', 'Court Kings - thu/chi của bạn đã được xác nhận'],
    ['group.fund.task.cancelled', 'Court Kings - your task was cancelled', 'Court Kings - thu/chi của bạn đã bị hủy'],
    ['group.fund.task.reminded', 'Court Kings - a reminder about a task', 'Court Kings - nhắc nhở về một thu/chi từ nhóm'],
    ['group.fund.task.transferred', 'Court Kings - tasks were handed over to you', 'Court Kings - các thu/chi đã được bàn giao cho bạn'],
    ['group.fund.treasurer.assigned', 'Court Kings - you are now the Treasurer', 'Court Kings - bạn là thủ quỹ'],
  ];

  it.each(FUND_TEXT)('%s reads the group name and a fixed sentence, only the group bold', (type, en) => {
    const segments = getNotificationText(baseNotification({ type, entityType: 'GROUP', entityId: '77', entityTitle: 'Court Kings' }));
    expect(notificationTextToString(segments)).toBe(en);
    expect(segments.filter((s) => s.bold)).toEqual([{ text: 'Court Kings', bold: true }]);
    expect(notificationTextToString(segments)).not.toContain('Alice');
  });

  it.each(FUND_TEXT)('%s reads in Vietnamese', async (type, _en, viText) => {
    await i18n.changeLanguage('vi');
    expect(notificationTextToString(getNotificationText(baseNotification({ type, entityType: 'GROUP', entityTitle: 'Court Kings' })))).toBe(viText);
    await i18n.changeLanguage('en');
  });

  it('a fund row without a group title says "A group", not bold, and never the generic fallback', () => {
    const segments = getNotificationText(baseNotification({ type: 'group.fund.task.verified', entityType: 'GROUP', entityTitle: null }));
    expect(notificationTextToString(segments)).toBe('A group - your task was verified');
    expect(segments.some((s) => s.bold)).toBe(false);
  });

  // CLIENT-GROUP-NOTIF-1 (group-impl B21): the join request and invitation types. The group is always bold; the person is bold when there is one.
  const MEMBERSHIP_TEXT: Array<[NotificationType, string, string, string[]]> = [
    ['group.join_request.created', 'Alice Nguyen asked to join Court Kings', 'Alice Nguyen đã xin tham gia nhóm Court Kings', ['Alice Nguyen', 'Court Kings']],
    ['group.join_request.approved', 'Your request to join Court Kings was approved', 'Yêu cầu tham gia nhóm Court Kings của bạn đã được chấp nhận', ['Court Kings']],
    ['group.join_request.rejected', 'Your request to join Court Kings was declined', 'Yêu cầu tham gia nhóm Court Kings của bạn đã bị từ chối', ['Court Kings']],
    ['group.invitation.created', 'Alice Nguyen invited you to join Court Kings', 'Alice Nguyen đã mời bạn tham gia nhóm Court Kings', ['Alice Nguyen', 'Court Kings']],
    ['group.invitation.pending_approval', 'Alice Nguyen invited someone to Court Kings - waiting for your approval', 'Alice Nguyen đã mời một người vào nhóm Court Kings - đang chờ bạn duyệt', ['Alice Nguyen', 'Court Kings']],
    ['group.invitation.accepted', 'Alice Nguyen accepted your invitation to Court Kings', 'Alice Nguyen đã chấp nhận lời mời vào nhóm Court Kings', ['Alice Nguyen', 'Court Kings']],
    ['group.invitation.declined', 'Alice Nguyen declined your invitation to Court Kings', 'Alice Nguyen đã từ chối lời mời vào nhóm Court Kings', ['Alice Nguyen', 'Court Kings']],
    ['group.invitation.declined_by_owner', 'Your invitation to Court Kings was declined by an owner or admin', 'Lời mời vào nhóm Court Kings đã bị chủ nhóm hoặc quản trị viên từ chối', ['Court Kings']],
  ];

  it.each(MEMBERSHIP_TEXT)('%s reads the sentence with the bold parts named', (type, en, _vi, bold) => {
    const segments = getNotificationText(baseNotification({ type, entityType: 'GROUP', entityId: '77', entityTitle: 'Court Kings' }));
    expect(notificationTextToString(segments)).toBe(en);
    expect(segments.filter((s) => s.bold).map((s) => s.text)).toEqual(bold);
  });

  it.each(MEMBERSHIP_TEXT)('%s reads in Vietnamese', async (type, _en, viText) => {
    await i18n.changeLanguage('vi');
    expect(notificationTextToString(getNotificationText(baseNotification({ type, entityType: 'GROUP', entityTitle: 'Court Kings' })))).toBe(viText);
    await i18n.changeLanguage('en');
  });

  it('a group request names "A group" when the server sent no title (the group is gone), never the generic fallback', () => {
    const segments = getNotificationText(baseNotification({ type: 'group.join_request.approved', entityType: 'GROUP', entityTitle: null }));
    expect(notificationTextToString(segments)).toBe('Your request to join A group was approved');
    expect(segments.some((s) => s.bold)).toBe(false);
  });

  it('several people asking to join one group read "and N others" by distinct actors', () => {
    const segments = getNotificationText(
      baseNotification({
        type: 'group.join_request.created',
        entityType: 'GROUP',
        entityTitle: 'Court Kings',
        actorCount: 9,
        actors: [
          { id: 'a1', fullName: 'Alice Nguyen' },
          { id: 'a2', fullName: 'Bao Tran' },
          { id: 'a3', fullName: 'Chi Le' },
        ],
      }),
    );
    expect(notificationTextToString(segments)).toBe('Alice Nguyen and 2 others asked to join Court Kings');
  });

  it('does not warn for a join request or invitation type (each has a case)', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    for (const [type] of MEMBERSHIP_TEXT) {
      getNotificationText(baseNotification({ type, entityType: 'GROUP' }));
    }
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  it('does not warn for a fund type (it has a case)', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    getNotificationText(baseNotification({ type: 'group.fund.task.transferred', entityType: 'GROUP' }));
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });
});
