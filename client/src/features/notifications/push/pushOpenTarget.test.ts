import { describe, expect, it } from 'vitest';
import {
  parsePushOpenMessage,
  parsePushOpenTarget,
  pushOpenMessage,
  pushOpenUrl,
  readPushOpenTarget,
  stripPushOpenParams,
} from './pushOpenTarget';

const target = {
  notificationId: 9,
  type: 'group.join_request.created',
  entityType: 'GROUP',
  entityId: '5',
};

describe('pushOpenTarget', () => {
  it('a URL round-trips the target', () => {
    const url = pushOpenUrl(target);
    expect(url.startsWith('/?')).toBe(true);
    expect(readPushOpenTarget(url.slice(1))).toEqual(target);
  });

  it('keeps an id that is a long Snowflake string intact', () => {
    const post = { ...target, entityType: 'POST', entityId: '1234567890123456789' };
    expect(readPushOpenTarget(pushOpenUrl(post).slice(1))).toEqual(post);
  });

  it.each([
    '',
    '?pushOpen=9',
    '?pushOpen=abc&pushType=a&pushEntityType=b&pushEntityId=c',
    '?pushType=a&pushEntityType=b&pushEntityId=c',
  ])('reads nothing from %j', (search) => {
    expect(readPushOpenTarget(search)).toBeNull();
  });

  it('strips only its own parameters', () => {
    expect(stripPushOpenParams(`${pushOpenUrl(target).slice(1)}&session=3`)).toBe('?session=3');
    expect(stripPushOpenParams(pushOpenUrl(target).slice(1))).toBe('');
  });

  it('a message round-trips and a foreign one is ignored', () => {
    expect(parsePushOpenMessage(pushOpenMessage(target))).toEqual(target);
    expect(parsePushOpenMessage({ kind: 'other', target })).toBeNull();
    expect(parsePushOpenMessage('push-open')).toBeNull();
    expect(parsePushOpenMessage({ kind: 'push-open', target: { notificationId: 'x' } })).toBeNull();
  });

  it('a notification data object is validated the same way', () => {
    expect(parsePushOpenTarget(target)).toEqual(target);
    expect(parsePushOpenTarget(undefined)).toBeNull();
    expect(parsePushOpenTarget({ ...target, entityId: 5 })).toBeNull();
  });
});
