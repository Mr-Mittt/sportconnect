import { describe, expect, it, vi } from 'vitest';
import { handleNotificationClick, handlePush } from './pushWorker';

const body = {
  v: 1,
  notificationId: 7,
  type: 'session.comment.created',
  entityType: 'SESSION',
  entityId: '42',
  actorName: 'Alice Nguyen',
  actorCount: 1,
  entityTitle: 'Friday Pickup Game',
  lang: 'vi',
  unreadCount: 1,
};

function pushDeps() {
  return {
    setLanguage: vi.fn().mockResolvedValue(undefined),
    show: vi.fn().mockResolvedValue(undefined),
  };
}

describe('handlePush', () => {
  it('shows the notification in the payload language', async () => {
    const deps = pushDeps();
    await handlePush(() => body, deps);
    expect(deps.setLanguage).toHaveBeenCalledWith('vi');
    expect(deps.show).toHaveBeenCalledTimes(1);
    expect(deps.show.mock.calls[0]![0]).toMatchObject({
      title: 'YourSport',
      options: { tag: 'notification-7' },
    });
  });

  it('English when the payload names no language', async () => {
    const deps = pushDeps();
    await handlePush(() => ({ ...body, lang: undefined }), deps);
    expect(deps.setLanguage).toHaveBeenCalledWith('en');
  });

  it.each([
    ['an unknown version', () => ({ ...body, v: 9 })],
    [
      'a body that is not JSON',
      () => {
        throw new SyntaxError('bad json');
      },
    ],
    ['no body', () => undefined],
  ])(
    'still shows a generic notification for %s, because a push that shows nothing gets the subscription dropped',
    async (_name, read) => {
      const deps = pushDeps();
      await handlePush(read, deps);
      expect(deps.show).toHaveBeenCalledTimes(1);
      expect(deps.show.mock.calls[0]![0].options.data).toBeUndefined();
    },
  );
});

function win() {
  return { focus: vi.fn().mockResolvedValue(undefined), postMessage: vi.fn() };
}

const data = {
  notificationId: 7,
  type: 'session.comment.created',
  entityType: 'SESSION',
  entityId: '42',
};

describe('handleNotificationClick', () => {
  it('focuses an open window and tells it which notification to open', async () => {
    const open = win();
    const openWindow = vi.fn();
    await handleNotificationClick(data, { listWindows: async () => [open], openWindow });
    expect(open.focus).toHaveBeenCalledTimes(1);
    expect(open.postMessage).toHaveBeenCalledWith({ kind: 'push-open', target: data });
    expect(openWindow).not.toHaveBeenCalled();
  });

  it('opens a new window on a URL that carries the target when none is open', async () => {
    const openWindow = vi.fn().mockResolvedValue(undefined);
    await handleNotificationClick(data, { listWindows: async () => [], openWindow });
    expect(openWindow).toHaveBeenCalledTimes(1);
    const url = new URL(openWindow.mock.calls[0]![0] as string, 'https://app.example');
    expect(url.pathname).toBe('/');
    expect(url.searchParams.get('pushOpen')).toBe('7');
    expect(url.searchParams.get('pushEntityId')).toBe('42');
  });

  it('a notification with no target (the generic one) just brings the app up', async () => {
    const open = win();
    await handleNotificationClick(undefined, {
      listWindows: async () => [open],
      openWindow: vi.fn(),
    });
    expect(open.focus).toHaveBeenCalled();
    expect(open.postMessage).not.toHaveBeenCalled();

    const openWindow = vi.fn().mockResolvedValue(undefined);
    await handleNotificationClick(undefined, { listWindows: async () => [], openWindow });
    expect(openWindow).toHaveBeenCalledWith('/');
  });
});
