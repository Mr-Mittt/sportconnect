import { describe, expect, it, vi } from 'vitest';
import { routeNotificationTarget } from './useNotificationBellData';

function handlers() {
  return {
    onViewSession: vi.fn(),
    onViewFriendRequests: vi.fn(),
    onViewPost: vi.fn(),
    onViewGroup: vi.fn(),
  };
}

describe('routeNotificationTarget', () => {
  it('opens a session by its number', () => {
    const h = handlers();
    routeNotificationTarget(
      { type: 'session.comment.created', entityType: 'SESSION', entityId: '42' },
      h,
    );
    expect(h.onViewSession).toHaveBeenCalledWith(42);
  });

  it('opens a post by its id as a string (a Snowflake id loses digits as a number)', () => {
    const h = handlers();
    routeNotificationTarget(
      { type: 'post.like.created', entityType: 'POST', entityId: '1234567890123456789' },
      h,
    );
    expect(h.onViewPost).toHaveBeenCalledWith('1234567890123456789');
  });

  it('a group notification goes to its tab, the All view, or nowhere', () => {
    const tab = handlers();
    routeNotificationTarget(
      { type: 'group.join_request.created', entityType: 'GROUP', entityId: '5' },
      tab,
    );
    expect(tab.onViewGroup).toHaveBeenCalledWith(5, 'members');

    const all = handlers();
    routeNotificationTarget(
      { type: 'group.invitation.created', entityType: 'GROUP', entityId: '5' },
      all,
    );
    expect(all.onViewGroup).toHaveBeenCalledWith(null, 'posts');

    const none = handlers();
    routeNotificationTarget(
      { type: 'group.fund.task.verified', entityType: 'GROUP', entityId: '5' },
      none,
    );
    expect(none.onViewGroup).not.toHaveBeenCalled();
  });

  it('a friend request opens Friends with the reason', () => {
    const created = handlers();
    routeNotificationTarget(
      { type: 'user.friend_request.created', entityType: 'USER', entityId: 'u1' },
      created,
    );
    expect(created.onViewFriendRequests).toHaveBeenCalledWith('u1', 'created');
    const accepted = handlers();
    routeNotificationTarget(
      { type: 'user.friend_request.accepted', entityType: 'USER', entityId: 'u1' },
      accepted,
    );
    expect(accepted.onViewFriendRequests).toHaveBeenCalledWith('u1', 'accepted');
  });

  it('an unknown entity type goes nowhere', () => {
    const h = handlers();
    routeNotificationTarget(
      { type: 'session.comment.created', entityType: 'OTHER', entityId: '1' },
      h,
    );
    expect(Object.values(h).every((fn) => fn.mock.calls.length === 0)).toBe(true);
  });
});
