import { IconCheck, IconPencil, IconTrash, IconX } from '@tabler/icons-react';
import { LinkifiedText } from '@/shared/components/LinkifiedText';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { EmojiPickerButton } from '@/features/chat/components/EmojiPickerButton';
import { ChatComposerNotices, ChatLoadFailureNotice, type ChatActionFailure } from '@/features/chat/components/ChatNotices';
import type { ChatLoadFailure, ChatSendFailure } from '@/features/chat/chatErrors';
import type { ConnectionStatus } from '@/features/chat/types';
import type { ChatMessage } from '@/features/chat/types';
import { formatTypingLabel, type TypingUser } from '@/features/chat/typingLabel';
import { useOverridableText } from '@/shared/lib/useOverridableText';
import { useAutoResizeTextarea } from '@/shared/lib/useAutoResizeTextarea';
import { useInfiniteScrollSentinel } from '@/shared/lib/useInfiniteScrollSentinel';
import { Button } from '@/shared/ui/button';
import { Textarea } from '@/shared/ui/textarea';
import { EmptyHint } from '@/shared/components/EmptyHint';

// How long after the last keystroke before a "stopped typing" signal is sent
// automatically (CHAT-15, user decision) — client-driven, no server timer.
const TYPING_STOP_DELAY_MS = 5000;

export interface FriendChatPanelViewProps {
  /** The signed-in user's id — flags their own messages for the accent
   * bubble style and the edit/delete affordance (sender-only, CHAT-13); the
   * other person's messages show their `senderFullName` (resolved
   * server-side, see `useDirectChatData`). No avatar here — unlike group
   * chat, a 1:1 panel has exactly one other person, so an avatar adds
   * little beyond what's already on screen (user decision, CHAT-13). */
  currentUserId: string;
  messages: ChatMessage[] | undefined;
  isLoading: boolean;
  isError: boolean;
  sendMessage: (content: string, onSuccess?: () => void) => void;
  isSending: boolean;
  /** CLIENT-ERR-9 — all optional so a view driven by plain props (stories, tests) needs none of them. */
  connectionStatus?: ConnectionStatus;
  loadFailure?: ChatLoadFailure | null;
  retryLoad?: () => void;
  sendFailure?: ChatSendFailure | null;
  actionFailure?: ChatActionFailure | null;
  editMessage: (messageId: number, content: string) => void;
  isEditing: boolean;
  deleteMessage: (messageId: number) => void;
  isDeleting: boolean;
  hasOlderMessages: boolean;
  isLoadingOlderMessages: boolean;
  isLoadOlderMessagesError: boolean;
  loadOlderMessages: () => void;
  /** The other person, if currently typing (CHAT-15) — will only ever have
   * at most one entry, a 1:1 DM having exactly one other participant. */
  typingUsers: TypingUser[];
  sendTyping: (isTyping: boolean) => void;
  /** CLIENT-I18N-8: `"namespace:key.path"` override for the copy (see `useOverridableText`). */
  i18nOverridePrefix?: string;
}

/**
 * Presentational half of FRIEND-1's chat panel (CHAT-9, edit/delete +
 * layout added CHAT-13) — everything visual and controlled, no data
 * fetching of its own. Split out from `FriendChatPanel` (the thin container
 * that calls `useDirectChatData`) for the same reason `GroupChatTab`/
 * `GroupChatTabView` were split at CHAT-8: `useDirectChatData` owns a real
 * WebSocket tied to mount/unmount, which the container, not this view,
 * needs to be the thing that mounts/unmounts.
 *
 * CHAT-13 layout: own messages align left, the other person's align right
 * (a deliberate reversal of the usual own-on-right convention, user
 * decision) — matches `GroupChatTabView`'s same swap.
 */
export function FriendChatPanelView({
  currentUserId,
  messages,
  isLoading,
  isError,
  sendMessage,
  isSending,
  connectionStatus,
  loadFailure,
  retryLoad,
  sendFailure,
  actionFailure,
  editMessage,
  isEditing,
  deleteMessage,
  isDeleting,
  hasOlderMessages,
  isLoadingOlderMessages,
  isLoadOlderMessagesError,
  loadOlderMessages,
  typingUsers,
  sendTyping,
  i18nOverridePrefix,
}: FriendChatPanelViewProps) {
  const t = useOverridableText('friends', i18nOverridePrefix);
  const [draft, setDraft] = useState('');
  const [editingMessageId, setEditingMessageId] = useState<number | null>(null);
  const [editDraft, setEditDraft] = useState('');
  const composeTextareaRef = useAutoResizeTextarea(draft);
  const editTextareaRef = useAutoResizeTextarea(editDraft);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const previousScrollHeightRef = useRef<number | null>(null);
  const previousOldestIdRef = useRef<number | null>(null);
  const previousNewestIdRef = useRef<number | null>(null);
  const isTypingRef = useRef(false);
  const typingStopTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Sends TYPING_START once per idle→typing transition (not on every
  // keystroke) and restarts a 5s idle timer that sends TYPING_STOP — the
  // client-driven debounce, per CHAT-15's design decision.
  const notifyTyping = () => {
    if (!isTypingRef.current) {
      isTypingRef.current = true;
      sendTyping(true);
    }
    if (typingStopTimerRef.current) clearTimeout(typingStopTimerRef.current);
    typingStopTimerRef.current = setTimeout(() => {
      isTypingRef.current = false;
      sendTyping(false);
    }, TYPING_STOP_DELAY_MS);
  };

  const stopTypingNow = () => {
    if (typingStopTimerRef.current) clearTimeout(typingStopTimerRef.current);
    if (isTypingRef.current) {
      isTypingRef.current = false;
      sendTyping(false);
    }
  };

  // Signal a stop on unmount (switching panels) rather than leaving the
  // other side's indicator to expire only via its own timeout.
  useEffect(() => {
    return () => {
      if (typingStopTimerRef.current) clearTimeout(typingStopTimerRef.current);
      if (isTypingRef.current) {
        isTypingRef.current = false;
        sendTyping(false);
      }
    };
  }, [sendTyping]);

  const canLoadOlder = hasOlderMessages && !isLoadingOlderMessages;
  const sentinelRef = useInfiniteScrollSentinel(loadOlderMessages, canLoadOlder);

  const handleLoadOlderMessages = () => {
    if (containerRef.current) {
      previousScrollHeightRef.current = containerRef.current.scrollHeight;
    }
    loadOlderMessages();
  };

  // Same scroll-anchoring behavior as GroupChatTabView (CHAT-8): initial
  // load and a brand-new message jump to the bottom; prepending an older
  // page preserves the exact scroll offset instead. Only button/sentinel-
  // triggered behavior is asserted in tests; exact pixel scroll behavior
  // needs a real browser (jsdom reports 0 for scrollHeight).
  useLayoutEffect(() => {
    const container = containerRef.current;
    if (!container || !messages) return;

    const oldestId = messages[0]?.id ?? null;
    const newestId = messages.at(-1)?.id ?? null;
    const isInitialLoad = previousNewestIdRef.current === null && newestId !== null;
    const isPrepend =
      previousOldestIdRef.current !== null &&
      oldestId !== previousOldestIdRef.current &&
      newestId === previousNewestIdRef.current;
    const isNewMessage =
      previousNewestIdRef.current !== null && newestId !== previousNewestIdRef.current;

    if (isInitialLoad || isNewMessage) {
      container.scrollTop = container.scrollHeight;
    } else if (isPrepend && previousScrollHeightRef.current !== null) {
      container.scrollTop += container.scrollHeight - previousScrollHeightRef.current;
    }

    previousOldestIdRef.current = oldestId;
    previousNewestIdRef.current = newestId;
    previousScrollHeightRef.current = null;
  }, [messages]);

  // Entering edit mode adds brand-new height (the edit box + its Save/
  // Cancel actions don't exist in the DOM until then) that the scroll
  // effect above has no reason to re-run for (it's keyed on `messages`,
  // not editing state) — scroll the newly-appeared actions into view so
  // editing the last message in a scrolled list doesn't leave them just
  // below the visible area (found live).
  useLayoutEffect(() => {
    if (editingMessageId === null) return;
    containerRef.current
      ?.querySelector('[data-edit-actions]')
      ?.scrollIntoView({ block: 'nearest' });
  }, [editingMessageId]);

  const send = () => {
    const text = draft.trim();
    if (!text) return;
    // The draft is cleared only once the server accepted the message, so a failed send keeps the
    // text (CLIENT-ERR-9); `d.trim() === text` leaves anything typed while the request was in flight.
    sendMessage(text, () => setDraft((d) => (d.trim() === text ? '' : d)));
    stopTypingNow();
  };

  const startEditing = (message: ChatMessage) => {
    setEditingMessageId(message.id);
    setEditDraft(message.content);
  };

  const cancelEditing = () => {
    setEditingMessageId(null);
    setEditDraft('');
  };

  const saveEdit = () => {
    const text = editDraft.trim();
    if (!text || editingMessageId === null) return;
    editMessage(editingMessageId, text);
    setEditingMessageId(null);
    setEditDraft('');
  };

  const inputDisabled = isLoading || isError;
  const typingLabel = formatTypingLabel(typingUsers.filter((u) => u.userId !== currentUserId));

  return (
    <div className="flex h-full flex-col">
      <div className="border-hairline flex flex-1 flex-col overflow-hidden rounded-xl border-border bg-surface-2">
        <div ref={containerRef} className="flex-1 overflow-y-auto p-3.5">
          {isLoading && <p className="text-2sm text-text-muted">{t('chat.loading')}</p>}
          {isError && (
            <ChatLoadFailureNotice failure={loadFailure ?? 'transient'} variant="direct" onRetry={retryLoad} />
          )}
          {!isLoading && !isError && (
            <>
              <div ref={sentinelRef} aria-hidden="true" />
              {hasOlderMessages && isLoadOlderMessagesError && (
                <div className="mb-2.5 flex flex-col items-center gap-1.5">
                  <p className="text-2xs text-text-danger">{t('chat.loadOlderError')}</p>
                  <button
                    type="button"
                    onClick={handleLoadOlderMessages}
                    className="cursor-pointer rounded-lg border-hairline border-border px-3 py-1 text-2xs font-medium text-text-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-accent"
                  >
                    {t('chat.retry')}
                  </button>
                </div>
              )}
              {hasOlderMessages && !isLoadOlderMessagesError && (
                <button
                  type="button"
                  onClick={handleLoadOlderMessages}
                  disabled={isLoadingOlderMessages}
                  className="mb-2.5 w-full cursor-pointer rounded-lg border-hairline border-border py-1 text-2xs font-medium text-text-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-accent disabled:cursor-default disabled:opacity-60"
                >
                  {isLoadingOlderMessages ? t('chat.loading') : t('chat.loadOlder')}
                </button>
              )}
              {(messages?.length ?? 0) === 0 ? (
                <EmptyHint>{t('chat.empty')}</EmptyHint>
              ) : (
                <div className="flex flex-col gap-1">
                  {(() => {
                    const messageList = messages ?? [];
                    return messageList.map((message, index) => {
                      const isOwn = message.senderId === currentUserId;
                      const isDeleted = message.deletedAt !== null;
                      const isEditingThis = editingMessageId === message.id;
                      // Sender name only on the first message of a
                      // consecutive run from the same sender — a DM only
                      // ever has one other participant, so a "run" here
                      // just means "not immediately preceded by another
                      // message from them," same rule as group chat's.
                      const isFirstOfConsecutiveRun =
                        index === 0 || messageList[index - 1].senderId !== message.senderId;

                      return (
                        <div
                          key={message.id}
                          className={`group flex flex-col ${isOwn ? 'items-start' : 'items-end'} ${
                            isFirstOfConsecutiveRun && index !== 0 ? 'mt-2' : ''
                          }`}
                        >
                          {!isOwn && isFirstOfConsecutiveRun && (
                            <div className="mb-0.5 text-2xs font-medium text-text-primary">
                              {message.senderFullName}
                            </div>
                          )}
                          <div
                            className={`relative break-words rounded-lg px-2.75 py-1.75 text-2sm ${
                              isEditingThis ? 'w-[24rem]' : 'max-w-sm'
                            } ${
                              isOwn
                                ? 'bg-bg-accent text-text-primary'
                                : 'bg-surface-1 text-text-primary'
                            }`}
                          >
                            {isEditingThis ? (
                              <div className="flex flex-col gap-1.5">
                                <Textarea
                                  ref={editTextareaRef}
                                  value={editDraft}
                                  onChange={(event) => setEditDraft(event.target.value)}
                                  onKeyDown={(event) => {
                                    if (event.key === 'Enter' && !event.shiftKey) {
                                      event.preventDefault();
                                      saveEdit();
                                    }
                                    if (event.key === 'Escape') cancelEditing();
                                  }}
                                  rows={1}
                                  className="min-h-0 resize-none break-words py-1.5 text-2sm"
                                  aria-label={t('chat.editContentLabel')}
                                />
                                <div
                                  className="absolute bottom-0 right-0.5 z-10 flex translate-y-1/2 gap-0.5"
                                  data-edit-actions
                                >
                                  <button
                                    type="button"
                                    onClick={saveEdit}
                                    disabled={editDraft.trim().length === 0}
                                    aria-label={t('chat.saveEdit')}
                                    title={t('chat.save')}
                                    className="cursor-pointer rounded p-0.5 text-text-accent hover:text-text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-accent disabled:cursor-default disabled:opacity-60"
                                  >
                                    <IconCheck className="size-4.5" aria-hidden="true" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={cancelEditing}
                                    aria-label={t('chat.cancelEdit')}
                                    title={t('chat.cancel')}
                                    className="cursor-pointer rounded p-0.5 text-text-muted hover:text-text-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-accent"
                                  >
                                    <IconX className="size-4.5" aria-hidden="true" />
                                  </button>
                                </div>
                              </div>
                            ) : isDeleted ? (
                              <span className="italic text-text-muted">{t('chat.deleted')}</span>
                            ) : (
                              <>
                                <LinkifiedText text={message.content} />
                                {message.editedAt !== null && (
                                  <span className="ml-1 text-2xs text-text-muted">{t('chat.edited')}</span>
                                )}
                              </>
                            )}
                            {isOwn && !isDeleted && !isEditingThis && (
                              <div className="absolute bottom-0 right-0.5 z-10 flex translate-y-1/2 gap-0.5 opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100">
                                <button
                                  type="button"
                                  onClick={() => startEditing(message)}
                                  disabled={isEditing || isDeleting}
                                  aria-label={t('chat.edit')}
                                  className="cursor-pointer rounded p-0.5 text-text-muted hover:text-text-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-accent disabled:cursor-default disabled:opacity-60"
                                >
                                  <IconPencil className="size-4.5" aria-hidden="true" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => deleteMessage(message.id)}
                                  disabled={isEditing || isDeleting}
                                  aria-label={t('chat.delete')}
                                  className="cursor-pointer rounded p-0.5 text-text-muted hover:text-text-danger focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-accent disabled:cursor-default disabled:opacity-60"
                                >
                                  <IconTrash className="size-4.5" aria-hidden="true" />
                                </button>
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    });
                  })()}
                </div>
              )}
            </>
          )}
        </div>
        <ChatComposerNotices
          connectionStatus={connectionStatus}
          sendFailure={sendFailure}
          actionFailure={actionFailure}
          onRetrySend={send}
        />
        {typingLabel && (
          <p className="px-3.5 pb-1 text-2xs text-text-muted" aria-live="polite">
            {typingLabel}
          </p>
        )}
        <div className="border-hairline-t flex items-end gap-2 border-border p-2.5">
          <div className="relative min-w-0 flex-1">
            <Textarea
              ref={composeTextareaRef}
              value={draft}
              onChange={(event) => {
                setDraft(event.target.value);
                notifyTyping();
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.shiftKey) {
                  event.preventDefault();
                  send();
                }
              }}
              onBlur={stopTypingNow}
              placeholder={t('chat.placeholder')}
              aria-label={t('chat.messageLabel')}
              disabled={inputDisabled}
              rows={1}
              className="min-h-0 resize-none break-words py-2 pr-9"
            />
            <div className="absolute bottom-1.5 right-1.5">
              <EmojiPickerButton
                textareaRef={composeTextareaRef}
                value={draft}
                onChange={setDraft}
                onInsert={notifyTyping}
                disabled={inputDisabled}
              />
            </div>
          </div>
          <Button
            variant="primary"
            size="sm"
            onClick={send}
            disabled={draft.trim().length === 0 || isSending || inputDisabled}
          >
            {isSending ? t('chat.sending') : t('chat.send')}
          </Button>
        </div>
      </div>
    </div>
  );
}
