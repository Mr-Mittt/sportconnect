import i18n from '@/app/i18n';
import { afterEach, describe, expect, it } from 'vitest';
import type { NotificationType } from '../types';
import { buildGenericPushNotification, buildPushNotification } from './pushContent';
import type { PushPayload } from './pushPayload';

function payload(overrides: Partial<PushPayload> = {}): PushPayload {
  return {
    v: 1,
    notificationId: 7,
    type: 'session.comment.created',
    entityType: 'SESSION',
    entityId: '42',
    actorName: 'Alice Nguyen',
    actorCount: 1,
    entityTitle: 'Friday Pickup Game',
    unreadCount: 2,
    ...overrides,
  };
}

afterEach(async () => {
  await i18n.changeLanguage('en');
});

describe('buildPushNotification', () => {
  it('writes the bell sentence under the brand title', () => {
    const spec = buildPushNotification(payload());
    expect(spec.title).toBe('YourSport');
    expect(spec.options.body).toBe('Alice Nguyen commented on "Friday Pickup Game"');
  });

  it('writes it in Vietnamese when the language is set to vi', async () => {
    await i18n.changeLanguage('vi');
    const spec = buildPushNotification(payload({ lang: 'vi' }));
    expect(spec.options.body).toContain('Alice Nguyen');
    expect(spec.options.body).not.toBe('Alice Nguyen commented on "Friday Pickup Game"');
  });

  it('one tag per notification, so a second push for it replaces the first', () => {
    expect(buildPushNotification(payload({ notificationId: 7 })).options.tag).toBe(
      'notification-7',
    );
    expect(buildPushNotification(payload({ notificationId: 8 })).options.tag).toBe(
      'notification-8',
    );
  });

  it('hands the tap the four fields the bell routes by', () => {
    expect(
      buildPushNotification(
        payload({ type: 'post.like.created', entityType: 'POST', entityId: '99' }),
      ).options.data,
    ).toEqual({
      notificationId: 7,
      type: 'post.like.created',
      entityType: 'POST',
      entityId: '99',
    });
  });

  it('counts the other people of a like with actorCount, as the bell does', () => {
    const spec = buildPushNotification(
      payload({
        type: 'post.like.created',
        entityType: 'POST',
        entityTitle: undefined,
        actorCount: 4,
      }),
    );
    expect(spec.options.body).toBe('Alice Nguyen and 3 others liked your post');
  });

  it('a row with no actor name reads "Someone", never an empty name', () => {
    expect(
      buildPushNotification(payload({ actorName: undefined, actorCount: 0 })).options.body,
    ).toMatch(/^Someone /);
  });

  it('appends the reason a rejected request carries', () => {
    const spec = buildPushNotification(
      payload({
        type: 'group.join_request.rejected',
        entityType: 'GROUP',
        entityId: '5',
        message: 'The group is full',
      }),
    );
    expect(spec.options.body.endsWith('\nThe group is full')).toBe(true);
  });

  it('a type this client has never heard of gets the generic sentence and still routes', () => {
    const spec = buildPushNotification(payload({ type: 'session.brand.new' }));
    expect(spec.options.body).toBe(i18n.t('enums:notifications.fallback'));
    expect(spec.options.data?.type).toBe('session.brand.new');
  });

  const knownTypes = [
    'session.comment.created',
    'session.participant.joined',
    'session.participant.left',
    'session.status.started',
    'session.join_request.created',
    'session.join_request.approved',
    'session.join_request.rejected',
    'session.invitation.created',
    'session.share.created',
    'session.group.created',
    'session.group.cancelled',
    'session.reminder.matched',
    'session.details.updated',
    'session.record.changed',
    'session.record.verification_requested',
    'session.like.created',
    'session.comment_like.created',
    'post.like.created',
    'post.comment.created',
    'post.comment.replied',
    'post.comment_like.created',
    'user.friend_request.created',
    'user.friend_request.accepted',
    'group.fund.task.assigned',
    'group.fund.task.done',
    'group.fund.task.declined',
    'group.fund.task.verified',
    'group.fund.task.rejected',
    'group.fund.task.cancelled',
    'group.fund.task.reminded',
    'group.fund.task.transferred',
    'group.fund.treasurer.assigned',
    'group.join_request.created',
    'group.join_request.approved',
    'group.join_request.rejected',
    'group.invitation.created',
    'group.invitation.pending_approval',
    'group.invitation.accepted',
    'group.invitation.declined',
    'group.invitation.declined_by_owner',
  ] satisfies NotificationType[];

  it.each(knownTypes)('%s has its own sentence in English and Vietnamese', async (type) => {
    const fallbackEn = i18n.t('enums:notifications.fallback');
    expect(buildPushNotification(payload({ type })).options.body).not.toBe(fallbackEn);
    await i18n.changeLanguage('vi');
    const fallbackVi = i18n.t('enums:notifications.fallback');
    expect(buildPushNotification(payload({ type })).options.body).not.toBe(fallbackVi);
  });
});

describe('buildGenericPushNotification', () => {
  it('shows the generic sentence under the brand, with no target', () => {
    const spec = buildGenericPushNotification();
    expect(spec.title).toBe('YourSport');
    expect(spec.options.body).toBe(i18n.t('enums:notifications.fallback'));
    expect(spec.options.data).toBeUndefined();
  });
});
