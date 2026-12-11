import { IconChevronDown } from '@tabler/icons-react';
import { useId, useState } from 'react';
import type { GroupMember } from '@/features/feed/types';
import { EmptyHint } from '@/shared/components/EmptyHint';
import { isGroupManager } from '@/shared/lib/groupRole';
import { initialsFor } from '@/shared/lib/initialsFor';
import { matchesName } from '@/shared/lib/nameMatch';
import { useOverridableText } from '@/shared/lib/useOverridableText';
import { cn } from '@/shared/lib/utils';
import { Avatar, AvatarFallback, AvatarImage } from '@/shared/ui/avatar';
import { Button } from '@/shared/ui/button';

interface TreasurerPickerProps {
  /** Every member of the group (the already-loaded Members query: one page of 100, which covers every group today; see CLIENT-GROUP-FUND-4). */
  members: GroupMember[];
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
  currentUserId: string | null;
  selectedId: string | null;
  /** A member left out of the list (the current Treasurer, when the Treasurer is being changed). */
  excludeId?: string | null;
  onSelect: (userId: string) => void;
  /** CLIENT-I18N-7: `"namespace:key.path"` override for the copy (see `useOverridableText`). */
  i18nOverridePrefix?: string;
}

/**
 * CLIENT-GROUP-FUND-1: the Treasurer picker of the group fund's settings, a dropdown you can type in (owner, 2026-12-11). One input: it shows the
 * chosen member; focusing or typing opens the list, filtered on the client over the members already loaded (no server search, the app's one name
 * rule: word-start, accent-insensitive). The owner and admins are one section (owner first), the plain members another, the current user included
 * and marked "(you)". Enter picks the first match, Escape closes. The list is drawn in the flow under the input (not floating, not a portal): inside a dialog or a collapsible a floating list is cut off by the border, so the container grows instead.
 * Presentational: the caller owns the choice.
 */
export function TreasurerPicker({
  members,
  isLoading,
  isError,
  onRetry,
  currentUserId,
  selectedId,
  excludeId = null,
  onSelect,
  i18nOverridePrefix,
}: TreasurerPickerProps) {
  const t = useOverridableText('groups', i18nOverridePrefix);
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');

  const selected = members.find((member) => member.userId === selectedId);
  const matching = members.filter((member) => member.userId !== excludeId && matchesName(member.userFullName, query));
  const administrators = matching
    .filter((member) => isGroupManager(member.roleName))
    .sort((a, b) => (a.roleName === 'group_owner' ? -1 : b.roleName === 'group_owner' ? 1 : 0));
  const plainMembers = matching.filter((member) => !isGroupManager(member.roleName));

  const pick = (member: GroupMember) => {
    onSelect(member.userId);
    setOpen(false);
    setQuery('');
  };

  const renderOption = (member: GroupMember) => {
    const isSelected = member.userId === selectedId;
    return (
      <button
        key={member.userId}
        type="button"
        role="option"
        aria-selected={isSelected}
        onClick={() => pick(member)}
        className={cn(
          'flex w-full cursor-pointer items-center gap-2.5 px-2 py-1.5 text-left transition-colors outline-none hover:bg-surface-1 focus-visible:bg-surface-1',
          isSelected && 'bg-bg-accent',
        )}
      >
        <Avatar className="size-6 shrink-0" aria-hidden="true">
          {member.userAvatarUrl !== null && <AvatarImage src={member.userAvatarUrl} alt="" />}
          <AvatarFallback className="bg-surface-1 text-2xs text-text-primary">{initialsFor(member.userFullName)}</AvatarFallback>
        </Avatar>
        <span className="min-w-0 flex-1 truncate text-2sm font-medium text-text-primary">
          {member.userFullName}
          {member.userId === currentUserId && (
            <>
              {' '}
              <span className="font-normal text-text-muted">{t('members.you')}</span>
            </>
          )}
        </span>
        {/* Colour is never the only signal: the chosen one also says so. */}
        {isSelected && <span className="shrink-0 text-2xs font-medium text-text-accent">{t('settings.fund.picked')}</span>}
      </button>
    );
  };

  if (isLoading) return <p className="text-2sm text-text-muted">{t('members.loading')}</p>;
  if (isError) {
    return (
      <div className="flex flex-col items-start gap-1.5">
        <p role="alert" className="text-2sm text-text-danger">
          {t('members.loadError')}
        </p>
        <Button type="button" variant="outline" size="sm" onClick={onRetry}>
          {t('members.retry')}
        </Button>
      </div>
    );
  }

  return (
    <div
      className="relative"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) {
          setOpen(false);
          setQuery('');
        }
      }}
    >
      <input
        type="text"
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-label={t('settings.fund.chooseTreasurer')}
        autoComplete="off"
        value={open ? query : (selected?.userFullName ?? '')}
        placeholder={t('settings.fund.searchPlaceholder')}
        onFocus={() => setOpen(true)}
        onClick={() => setOpen(true)}
        onChange={(event) => {
          setQuery(event.target.value);
          setOpen(true);
        }}
        onKeyDown={(event) => {
          if (event.key === 'Escape' && open) {
            event.stopPropagation();
            setOpen(false);
            setQuery('');
          } else if (event.key === 'Enter' && open) {
            event.preventDefault();
            const first = administrators[0] ?? plainMembers[0];
            if (first !== undefined) pick(first);
          }
        }}
        className="h-8 w-full rounded-lg border-hairline border-border-strong bg-surface-2 pr-8 pl-2.5 text-2sm text-text-primary outline-none placeholder:text-text-muted focus-visible:border-border-accent focus-visible:ring-3 focus-visible:ring-bg-accent"
      />
      <IconChevronDown className="pointer-events-none absolute top-2 right-2.5 size-4 text-text-muted" aria-hidden="true" />
      {open && (
        <div
          id={listId}
          role="listbox"
          aria-label={t('settings.fund.chooseTreasurer')}
          className="mt-1 max-h-56 w-full overflow-y-auto rounded-md border-hairline border-border-strong bg-surface-2 py-0.5 shadow-card"
        >
          {administrators.length > 0 && (
            <div role="group" aria-label={t('members.adminTitle')}>
              <h4 className="px-2 pt-1.5 pb-0.5 text-2xs font-semibold uppercase text-text-muted">{t('members.adminTitle')}</h4>
              {administrators.map(renderOption)}
            </div>
          )}
          {plainMembers.length > 0 && (
            <div role="group" aria-label={t('members.membersTitle')}>
              <h4 className="px-2 pt-1.5 pb-0.5 text-2xs font-semibold uppercase text-text-muted">{t('members.membersTitle')}</h4>
              {plainMembers.map(renderOption)}
            </div>
          )}
          {matching.length === 0 && <EmptyHint>{t('members.noMatches')}</EmptyHint>}
        </div>
      )}
    </div>
  );
}
