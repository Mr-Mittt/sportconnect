import { describe, expect, it } from 'vitest';
import { parsePushPayload } from './pushPayload';

const valid = {
  v: 1,
  notificationId: 7,
  type: 'session.comment.created',
  entityType: 'SESSION',
  entityId: '42',
  actorName: 'Alice Nguyen',
  actorCount: 1,
  entityTitle: 'Friday Pickup Game',
  lang: 'vi',
  unreadCount: 3,
};

describe('parsePushPayload', () => {
  it('reads a version-1 payload', () => {
    expect(parsePushPayload(valid)).toEqual({ ...valid, message: undefined });
  });

  it('refuses another version, so the worker shows the generic notification instead of guessing', () => {
    expect(parsePushPayload({ ...valid, v: 2 })).toBeNull();
    expect(parsePushPayload({ ...valid, v: undefined })).toBeNull();
  });

  it.each([null, undefined, 'text', 12, []])('refuses %j', (raw) => {
    expect(parsePushPayload(raw)).toBeNull();
  });

  it.each(['notificationId', 'type', 'entityType', 'entityId'])(
    'refuses a payload without %s (a tap could not route)',
    (field) => {
      expect(parsePushPayload({ ...valid, [field]: undefined })).toBeNull();
    },
  );

  it('defaults what the server may omit (nulls are left out of the payload)', () => {
    const parsed = parsePushPayload({
      v: 1,
      notificationId: 1,
      type: 'x',
      entityType: 'SESSION',
      entityId: '1',
    });
    expect(parsed).toMatchObject({
      actorName: undefined,
      actorCount: 0,
      entityTitle: undefined,
      lang: undefined,
      unreadCount: 0,
    });
  });

  it('keeps only en and vi as the language', () => {
    expect(parsePushPayload({ ...valid, lang: 'fr' })?.lang).toBeUndefined();
  });
});
