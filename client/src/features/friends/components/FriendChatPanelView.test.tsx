import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ChatMessage } from '@/features/chat/types';
import { FriendChatPanelView, type FriendChatPanelViewProps } from './FriendChatPanelView';

// jsdom has no IntersectionObserver — useInfiniteScrollSentinel (used for
// the "load earlier messages" affordance) needs a stub, same pattern
// Feed.test.tsx/GroupChatTabView.test.tsx already use for the same hook.
class FakeIntersectionObserver {
  observe = vi.fn();
  disconnect = vi.fn();
  unobserve = vi.fn();
}

const currentUserId = 'user-1';

const ownMessage: ChatMessage = {
  id: 1,
  conversationId: 7,
  senderId: currentUserId,
  senderFullName: 'Ben Nyx',
  senderAvatarUrl: null,
  content: 'Pickup game Sunday, you in?',
  createdAt: '2026-07-26T10:15:00Z',
  editedAt: null,
  deletedAt: null,
};

const otherMessage: ChatMessage = {
  id: 2,
  conversationId: 7,
  senderId: 'user-2',
  senderFullName: 'Priya Shah',
  senderAvatarUrl: null,
  content: "I'm in, what time?",
  createdAt: '2026-07-26T10:16:00Z',
  editedAt: null,
  deletedAt: null,
};

function baseProps(overrides: Partial<FriendChatPanelViewProps> = {}): FriendChatPanelViewProps {
  return {
    currentUserId,
    messages: [],
    isLoading: false,
    isError: false,
    sendMessage: vi.fn(),
    isSending: false,
    editMessage: vi.fn(),
    isEditing: false,
    deleteMessage: vi.fn(),
    isDeleting: false,
    hasOlderMessages: false,
    isLoadingOlderMessages: false,
    isLoadOlderMessagesError: false,
    loadOlderMessages: vi.fn(),
    typingUsers: [],
    sendTyping: vi.fn(),
    ...overrides,
  };
}

describe('FriendChatPanelView', () => {
  beforeEach(() => {
    vi.stubGlobal('IntersectionObserver', FakeIntersectionObserver);
  });

  it('shows a loading state while the conversation/history is loading', () => {
    render(<FriendChatPanelView {...baseProps({ isLoading: true })} />);
    expect(screen.getByText('Loading…')).toBeInTheDocument();
  });

  it('shows an error state when opening the conversation failed (e.g. the friends-only gate)', () => {
    render(<FriendChatPanelView {...baseProps({ isError: true })} />);
    expect(screen.getByRole('alert')).toHaveTextContent("Couldn't load this conversation.");
  });

  it('shows an empty state when there are no messages', () => {
    render(<FriendChatPanelView {...baseProps()} />);
    expect(screen.getByText('No messages yet.')).toBeInTheDocument();
  });

  it("renders the other person's name on their bubble but not on the caller's own", () => {
    render(<FriendChatPanelView {...baseProps({ messages: [otherMessage, ownMessage] })} />);
    expect(screen.getByText('Priya Shah')).toBeInTheDocument();
    expect(screen.getByText("I'm in, what time?")).toBeInTheDocument();
    expect(screen.getByText('Pickup game Sunday, you in?')).toBeInTheDocument();
    expect(screen.queryByText('Ben Nyx')).not.toBeInTheDocument();
  });

  it('renders the sender name above the colored bubble, not inside it', () => {
    render(<FriendChatPanelView {...baseProps({ messages: [otherMessage] })} />);
    const name = screen.getByText('Priya Shah');
    const content = screen.getByText("I'm in, what time?");
    const bubble = content.closest('.rounded-lg');
    expect(bubble).not.toBeNull();
    expect(bubble?.contains(name)).toBe(false);
  });

  it("aligns the caller's own messages left and the other person's right (CHAT-13 reversed convention)", () => {
    render(<FriendChatPanelView {...baseProps({ messages: [otherMessage, ownMessage] })} />);
    const ownRow = screen.getByText('Pickup game Sunday, you in?').closest('.flex.flex-col');
    const otherRow = screen.getByText("I'm in, what time?").closest('.flex.flex-col');
    expect(ownRow).toHaveClass('items-start');
    expect(otherRow).toHaveClass('items-end');
  });

  it("shows the other person's name only on the first message of a consecutive run, with extra top margin marking a new run", () => {
    const firstOfRun = otherMessage;
    const secondOfRun: ChatMessage = { ...otherMessage, id: 5, content: 'One more thing' };
    render(
      <FriendChatPanelView {...baseProps({ messages: [ownMessage, firstOfRun, secondOfRun] })} />,
    );

    expect(screen.getAllByText('Priya Shah')).toHaveLength(1); // one name label, not two

    const firstRow = screen.getByText("I'm in, what time?").closest('.flex.flex-col.items-end');
    const secondRow = screen.getByText('One more thing').closest('.flex.flex-col.items-end');
    expect(firstRow).toHaveClass('mt-2'); // starts a new run after the own message
    expect(secondRow).not.toHaveClass('mt-2'); // continues the same run
  });

  it('sends a message and clears the draft', async () => {
    const sendMessage = vi.fn((_content: string, onSuccess?: () => void) => onSuccess?.());
    const user = userEvent.setup();
    render(<FriendChatPanelView {...baseProps({ sendMessage })} />);

    const input = screen.getByLabelText('Message');
    await user.type(input, 'Pickup game Sunday, you in?');
    await user.click(screen.getByRole('button', { name: 'Send' }));

    expect(sendMessage).toHaveBeenCalledWith('Pickup game Sunday, you in?', expect.any(Function));
    expect(input).toHaveValue('');
  });

  it('disables Send while the draft is empty', () => {
    render(<FriendChatPanelView {...baseProps()} />);
    expect(screen.getByRole('button', { name: 'Send' })).toBeDisabled();
  });

  it('disables Send and shows "Sending…" while a send is in flight', () => {
    render(<FriendChatPanelView {...baseProps({ messages: [ownMessage], isSending: true })} />);
    expect(screen.getByRole('button', { name: 'Sending…' })).toBeDisabled();
  });

  it('disables the input and Send while loading or errored', () => {
    const { rerender } = render(<FriendChatPanelView {...baseProps({ isLoading: true })} />);
    expect(screen.getByLabelText('Message')).toBeDisabled();

    rerender(<FriendChatPanelView {...baseProps({ isError: true })} />);
    expect(screen.getByLabelText('Message')).toBeDisabled();
  });

  it('shows "Load earlier messages" when an older page exists, and calls loadOlderMessages on click', async () => {
    const loadOlderMessages = vi.fn();
    const user = userEvent.setup();
    render(
      <FriendChatPanelView
        {...baseProps({
          messages: [otherMessage, ownMessage],
          hasOlderMessages: true,
          loadOlderMessages,
        })}
      />,
    );

    const button = screen.getByRole('button', { name: 'Load earlier messages' });
    await user.click(button);

    expect(loadOlderMessages).toHaveBeenCalled();
  });

  it('does not show "Load earlier messages" when no older page exists', () => {
    render(
      <FriendChatPanelView {...baseProps({ messages: [ownMessage], hasOlderMessages: false })} />,
    );
    expect(screen.queryByRole('button', { name: 'Load earlier messages' })).not.toBeInTheDocument();
  });

  it('shows a disabled "Loading…" affordance while fetching an older page', () => {
    render(
      <FriendChatPanelView
        {...baseProps({
          messages: [ownMessage],
          hasOlderMessages: true,
          isLoadingOlderMessages: true,
        })}
      />,
    );
    const button = screen.getByRole('button', { name: 'Loading…' });
    expect(button).toBeDisabled();
  });

  it('shows a Retry affordance when loading an older page failed', async () => {
    const loadOlderMessages = vi.fn();
    const user = userEvent.setup();
    render(
      <FriendChatPanelView
        {...baseProps({
          messages: [ownMessage],
          hasOlderMessages: true,
          isLoadOlderMessagesError: true,
          loadOlderMessages,
        })}
      />,
    );

    expect(screen.getByText("Couldn't load earlier messages.")).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    expect(loadOlderMessages).toHaveBeenCalled();
  });

  it('draws a web address in a message as a link with the full address, and editing opens the full text (CLIENT-UI-2)', async () => {
    const user = userEvent.setup();
    window.HTMLElement.prototype.scrollIntoView = vi.fn();
    const long = `https://example.com/${'a'.repeat(80)}`;
    render(<FriendChatPanelView {...baseProps({ messages: [{ ...ownMessage, content: `see ${long}` }] })} />);
    const link = screen.getByRole('link');
    expect(link).toHaveAttribute('href', long);
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveTextContent(`${long.slice(0, 50)}…`);
    await user.click(screen.getByRole('button', { name: 'Edit message' }));
    expect(screen.getByLabelText('Edit message content')).toHaveValue(`see ${long}`);
  });

  it('shows a YouTube frame under a YouTube link in a message, and the edit field holds the raw address with no frame (CLIENT-UI-3)', async () => {
    const user = userEvent.setup();
    window.HTMLElement.prototype.scrollIntoView = vi.fn();
    const long = 'https://youtu.be/dQw4w9WgXcQ';
    render(<FriendChatPanelView {...baseProps({ messages: [{ ...ownMessage, content: `see ${long}` }] })} />);
    expect(screen.getByTitle('YouTube video')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Edit message' }));
    expect(screen.getByLabelText('Edit message content')).toHaveValue(`see ${long}`);
    expect(screen.queryByTitle('YouTube video')).toBeNull();
  });

  it("shows edit/delete affordances only on the caller's own messages", () => {
    render(<FriendChatPanelView {...baseProps({ messages: [otherMessage, ownMessage] })} />);
    expect(screen.getAllByRole('button', { name: 'Edit message' })).toHaveLength(1);
    expect(screen.getAllByRole('button', { name: 'Delete message' })).toHaveLength(1);
  });

  it("the edit/delete affordance is hidden until hover/focus, positioned inside the bubble's bottom-right corner with no background of its own", () => {
    render(<FriendChatPanelView {...baseProps({ messages: [ownMessage] })} />);
    const editButton = screen.getByRole('button', { name: 'Edit message' });
    const overlay = editButton.parentElement;
    expect(overlay).toHaveClass('opacity-0');
    expect(overlay).toHaveClass('group-hover:opacity-100');
    expect(overlay).toHaveClass('focus-within:opacity-100');
    expect(overlay).toHaveClass('absolute');
    // Half inside/half outside the colored box — anchored exactly on the
    // bubble's border (bottom-0) then shifted down by half its own height
    // (translate-y-1/2), the standard "straddle an edge" technique (user
    // preference). The hover-reveal version is safe to straddle: it's
    // always present in the DOM (opacity-0 by default), so its protrusion
    // is already baked into the container's scroll height from first
    // render — unlike the edit-mode Save/Cancel below, which only appears
    // once editing starts and needs its own scroll-into-view fix.
    expect(overlay).toHaveClass('bottom-0');
    expect(overlay).toHaveClass('translate-y-1/2');
    expect(overlay).toHaveClass('right-0.5');
    expect(overlay).not.toHaveClass('-bottom-2.5');
    // No pill background/border behind the icons (user request) — they
    // overlay the bubble's own corner directly instead.
    expect(overlay).not.toHaveClass('bg-surface-2');
    expect(overlay).not.toHaveClass('rounded-full');
  });

  it('does not reserve extra bottom padding on own bubbles just to make room for the (hover-only) overlay', () => {
    render(<FriendChatPanelView {...baseProps({ messages: [ownMessage] })} />);
    const bubble = screen.getByText('Pickup game Sunday, you in?').closest('.rounded-lg');
    expect(bubble).toHaveClass('py-1.75');
    expect(bubble).not.toHaveClass('pb-8');
  });

  it("the edit box's Save/Cancel overlay also straddles the bubble's border, and scrolls itself into view when editing starts (guards the last-message clipping bug)", async () => {
    const user = userEvent.setup();
    const scrollIntoViewSpy = vi.fn();
    // jsdom has no real layout, so scrollIntoView is a no-op stub there —
    // spy on it to prove the effect actually calls it, not just that the
    // markup/positioning looks right.
    window.HTMLElement.prototype.scrollIntoView = scrollIntoViewSpy;
    render(<FriendChatPanelView {...baseProps({ messages: [ownMessage] })} />);

    await user.click(screen.getByRole('button', { name: 'Edit message' }));
    const overlay = screen.getByRole('button', { name: 'Save edit' }).parentElement;
    expect(overlay).toHaveClass('bottom-0');
    expect(overlay).toHaveClass('translate-y-1/2');
    expect(overlay).not.toHaveClass('-bottom-2.5');
    expect(scrollIntoViewSpy).toHaveBeenCalledWith({ block: 'nearest' });
    expect(overlay).not.toHaveClass('bg-surface-2');
  });

  it('editing a message shows a prefilled inline input, and Save calls editMessage', async () => {
    const editMessage = vi.fn();
    const user = userEvent.setup();
    render(<FriendChatPanelView {...baseProps({ messages: [ownMessage], editMessage })} />);

    await user.click(screen.getByRole('button', { name: 'Edit message' }));

    const editInput = screen.getByLabelText('Edit message content');
    expect(editInput).toHaveValue('Pickup game Sunday, you in?');

    await user.clear(editInput);
    await user.type(editInput, 'Pickup game Monday, you in?');
    await user.click(screen.getByRole('button', { name: 'Save edit' }));

    expect(editMessage).toHaveBeenCalledWith(1, 'Pickup game Monday, you in?');
    expect(screen.queryByLabelText('Edit message content')).not.toBeInTheDocument();
  });

  it('Cancel restores the original message without calling editMessage', async () => {
    const editMessage = vi.fn();
    const user = userEvent.setup();
    render(<FriendChatPanelView {...baseProps({ messages: [ownMessage], editMessage })} />);

    await user.click(screen.getByRole('button', { name: 'Edit message' }));
    await user.click(screen.getByRole('button', { name: 'Cancel edit' }));

    expect(editMessage).not.toHaveBeenCalled();
    expect(screen.getByText('Pickup game Sunday, you in?')).toBeInTheDocument();
  });

  it('Save/Cancel are icon-only, with the label available on hover via title', async () => {
    const user = userEvent.setup();
    render(<FriendChatPanelView {...baseProps({ messages: [ownMessage] })} />);

    await user.click(screen.getByRole('button', { name: 'Edit message' }));

    expect(screen.queryByText('Save')).not.toBeInTheDocument();
    expect(screen.queryByText('Cancel')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save edit' })).toHaveAttribute('title', 'Save');
    expect(screen.getByRole('button', { name: 'Cancel edit' })).toHaveAttribute('title', 'Cancel');
  });

  it('wraps unbroken long text instead of overflowing, in both the compose box and the edit box', async () => {
    const user = userEvent.setup();
    render(<FriendChatPanelView {...baseProps({ messages: [ownMessage] })} />);

    expect(screen.getByLabelText('Message')).toHaveClass('break-words');

    await user.click(screen.getByRole('button', { name: 'Edit message' }));
    expect(screen.getByLabelText('Edit message content')).toHaveClass('break-words');
  });

  it('clicking Delete calls deleteMessage immediately, with no confirmation step', async () => {
    const deleteMessage = vi.fn();
    const user = userEvent.setup();
    render(<FriendChatPanelView {...baseProps({ messages: [ownMessage], deleteMessage })} />);

    await user.click(screen.getByRole('button', { name: 'Delete message' }));

    expect(deleteMessage).toHaveBeenCalledWith(1);
  });

  it('shows an "(edited)" tag for an edited message', () => {
    const edited = { ...ownMessage, editedAt: '2026-07-26T10:20:00Z' };
    render(<FriendChatPanelView {...baseProps({ messages: [edited] })} />);
    expect(screen.getByText('(edited)')).toBeInTheDocument();
  });

  it('renders a deleted message as a placeholder with no edit/delete affordance', () => {
    const deleted = { ...ownMessage, content: '', deletedAt: '2026-07-26T10:25:00Z' };
    render(<FriendChatPanelView {...baseProps({ messages: [deleted] })} />);

    expect(screen.getByText('Message deleted')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Edit message' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Delete message' })).not.toBeInTheDocument();
  });

  describe('typing indicator (CHAT-15)', () => {
    afterEach(() => {
      vi.useRealTimers();
    });

    it('shows nothing when no one is typing', () => {
      render(<FriendChatPanelView {...baseProps()} />);
      expect(screen.queryByText(/typing/)).not.toBeInTheDocument();
    });

    it('shows the other person is typing', () => {
      render(
        <FriendChatPanelView
          {...baseProps({ typingUsers: [{ userId: 'user-2', displayName: 'Priya Shah' }] })}
        />,
      );
      expect(screen.getByText('Priya Shah is typing…')).toBeInTheDocument();
    });

    it("never shows the caller's own id, even if the (theoretically impossible) server echo happened", () => {
      render(
        <FriendChatPanelView
          {...baseProps({ typingUsers: [{ userId: currentUserId, displayName: 'Ben Nyx' }] })}
        />,
      );
      expect(screen.queryByText(/typing/)).not.toBeInTheDocument();
    });

    it('sends a start signal once per idle→typing transition, then a stop signal after 5s of no further keystrokes', async () => {
      vi.useFakeTimers();
      const sendTyping = vi.fn();
      render(<FriendChatPanelView {...baseProps({ sendTyping })} />);

      const input = screen.getByLabelText('Message');
      fireEvent.change(input, { target: { value: 'a' } });
      expect(sendTyping).toHaveBeenCalledTimes(1);
      expect(sendTyping).toHaveBeenNthCalledWith(1, true);

      fireEvent.change(input, { target: { value: 'ab' } });
      expect(sendTyping).toHaveBeenCalledTimes(1); // still just the one start signal

      await vi.advanceTimersByTimeAsync(5000);
      expect(sendTyping).toHaveBeenCalledTimes(2);
      expect(sendTyping).toHaveBeenNthCalledWith(2, false);
    });

    it('sends a stop signal immediately on send, not waiting for the idle timeout', () => {
      const sendTyping = vi.fn();
      render(<FriendChatPanelView {...baseProps({ sendTyping })} />);

      const input = screen.getByLabelText('Message');
      fireEvent.change(input, { target: { value: 'hi' } });
      expect(sendTyping).toHaveBeenNthCalledWith(1, true);

      fireEvent.click(screen.getByRole('button', { name: 'Send' }));
      expect(sendTyping).toHaveBeenNthCalledWith(2, false);
    });
  });
});


describe('FriendChatPanelView — failures (CLIENT-ERR-9)', () => {
  beforeEach(() => {
    vi.stubGlobal('IntersectionObserver', FakeIntersectionObserver);
  });

  it('shows the unavailable line with no Retry and a disabled composer for a 403/404 open', () => {
    render(<FriendChatPanelView {...baseProps({ isError: true, loadFailure: 'unavailable' })} />);
    expect(screen.getByRole('alert')).toHaveTextContent("You can't chat with this person right now.");
    expect(screen.queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument();
    expect(screen.getByLabelText('Message')).toBeDisabled();
  });

  it('offers Retry for a transient load failure', async () => {
    const retryLoad = vi.fn();
    const user = userEvent.setup();
    render(<FriendChatPanelView {...baseProps({ isError: true, loadFailure: 'transient', retryLoad })} />);
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    expect(retryLoad).toHaveBeenCalledTimes(1);
  });

  it('keeps the draft when the send fails and Retry sends it again', async () => {
    const sendMessage = vi.fn();
    const user = userEvent.setup();
    render(<FriendChatPanelView {...baseProps({ sendMessage, sendFailure: 'transient' })} />);
    const input = screen.getByLabelText('Message');
    await user.type(input, 'still here');
    await user.click(screen.getByRole('button', { name: 'Send' }));
    expect(input).toHaveValue('still here'); // the mock never reports success

    expect(screen.getByRole('alert')).toHaveTextContent("Couldn't send. Your message is still in the box.");
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    expect(sendMessage).toHaveBeenCalledTimes(2);
  });

  it('shows no Retry for a rejected (400) message', () => {
    render(<FriendChatPanelView {...baseProps({ sendFailure: 'invalid' })} />);
    expect(screen.getByRole('alert')).toHaveTextContent("That message can't be sent");
    expect(screen.queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument();
  });

  it('shows a muted Reconnecting line while the WebSocket is down, not while connecting', () => {
    const { rerender } = render(<FriendChatPanelView {...baseProps({ connectionStatus: 'connecting' })} />);
    expect(screen.queryByText('Reconnecting…')).not.toBeInTheDocument();
    rerender(<FriendChatPanelView {...baseProps({ connectionStatus: 'reconnecting' })} />);
    expect(screen.getByText('Reconnecting…')).toBeInTheDocument();
    expect(screen.getByLabelText('Message')).toBeEnabled();
  });

  it.each([
    ['edit', 'failed', "Couldn't edit that message."],
    ['delete', 'failed', "Couldn't delete that message."],
    ['edit', 'notOwner', 'You can only change your own messages.'],
    ['delete', 'gone', 'That message no longer exists.'],
  ] as const)('shows the %s %s line', (action, kind, copy) => {
    render(<FriendChatPanelView {...baseProps({ actionFailure: { action, kind } })} />);
    expect(screen.getByRole('alert')).toHaveTextContent(copy);
  });
});
