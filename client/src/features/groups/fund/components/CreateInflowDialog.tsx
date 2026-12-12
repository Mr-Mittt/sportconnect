import { useState } from 'react';
import type { GroupMember } from '@/features/feed/types';
import { EmptyHint } from '@/shared/components/EmptyHint';
import { initialsFor } from '@/shared/lib/initialsFor';
import { matchesName } from '@/shared/lib/nameMatch';
import { useOverridableText } from '@/shared/lib/useOverridableText';
import { Avatar, AvatarFallback, AvatarImage } from '@/shared/ui/avatar';
import { Button } from '@/shared/ui/button';
import { Checkbox } from '@/shared/ui/checkbox';
import { Dialog, DialogContent, DialogHeader } from '@/shared/ui/dialog';
import { Input } from '@/shared/ui/input';
import { Label } from '@/shared/ui/label';
import { Textarea } from '@/shared/ui/textarea';
import { deadlineIso, endOfMonthVietnam, vietnamToday } from '../fundDeadline';
import { MAX_FUND_AMOUNT, MAX_FUND_TEXT } from '../types';
import { AmountField } from './AmountField';

interface CreateInflowDialogProps {
  isOpen: boolean;
  /** Every member of the group (the already-loaded Members query), the Treasurer included. */
  members: GroupMember[];
  isMembersLoading: boolean;
  currentUserId: string | null;
  isPending: boolean;
  errorText?: string;
  onSubmit: (payload: {
    assigneeIds: string[];
    amount: number;
    message: string;
    deadline: string;
  }) => void;
  onClose: () => void;
  i18nOverridePrefix?: string;
}

/**
 * CLIENT-GROUP-FUND-2: the Treasurer's "Create InFlow": who pays (a multi-select over the members already loaded, with search and "select all"),
 * how much, a message and a deadline (default: the end of the month in Vietnam; a past day is refused). One task is created per member.
 */
export function CreateInflowDialog(props: CreateInflowDialogProps) {
  const { isOpen, onClose } = props;
  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent centered className="p-4">
        {isOpen && <CreateInflowForm {...props} />}
      </DialogContent>
    </Dialog>
  );
}

function CreateInflowForm({
  members,
  isMembersLoading,
  currentUserId,
  isPending,
  errorText,
  onSubmit,
  onClose,
  i18nOverridePrefix,
}: CreateInflowDialogProps) {
  const t = useOverridableText('groups', i18nOverridePrefix);
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const [digits, setDigits] = useState('');
  const [message, setMessage] = useState('');
  const [day, setDay] = useState(endOfMonthVietnam());

  const shown = members.filter((member) => matchesName(member.userFullName, query));
  const allShownPicked = shown.length > 0 && shown.every((member) => picked.has(member.userId));
  const amount = digits === '' ? 0 : Number(digits);
  const tooBig = amount > MAX_FUND_AMOUNT;
  const dayInPast = day !== '' && day < vietnamToday();
  const canSubmit =
    picked.size > 0 && amount >= 1 && !tooBig && day !== '' && !dayInPast && !isPending;

  const toggle = (userId: string, checked: boolean) =>
    setPicked((current) => {
      const next = new Set(current);
      if (checked) next.add(userId);
      else next.delete(userId);
      return next;
    });
  const toggleAllShown = (checked: boolean) =>
    setPicked((current) => {
      const next = new Set(current);
      for (const member of shown) {
        if (checked) next.add(member.userId);
        else next.delete(member.userId);
      }
      return next;
    });

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (canSubmit)
          onSubmit({
            assigneeIds: [...picked],
            amount,
            message: message.trim(),
            deadline: deadlineIso(day),
          });
      }}
    >
      <DialogHeader title={t('fund.inflow.title')} className="mb-3" />
      <div className="mb-3 flex flex-col gap-1.5">
        <Label htmlFor="fund-inflow-search">{t('fund.inflow.who')}</Label>
        <Input
          id="fund-inflow-search"
          autoComplete="off"
          placeholder={t('fund.inflow.search')}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <div className="border-hairline max-h-48 overflow-y-auto rounded-md border-border">
          {isMembersLoading && (
            <p className="p-2 text-2xs text-text-muted">{t('members.loading')}</p>
          )}
          {!isMembersLoading && shown.length === 0 && (
            <EmptyHint>{t('fund.inflow.noMatch')}</EmptyHint>
          )}
          {shown.length > 0 && (
            <label className="flex cursor-pointer items-center gap-2.5 border-b border-border px-2 py-1.5 text-2xs font-medium text-text-secondary">
              <Checkbox
                checked={allShownPicked}
                onCheckedChange={toggleAllShown}
                aria-label={t('fund.inflow.selectAll')}
              />
              {t('fund.inflow.selectAll')}
            </label>
          )}
          {shown.map((member) => (
            <label
              key={member.userId}
              className="flex cursor-pointer items-center gap-2.5 px-2 py-1.5 hover:bg-surface-1"
            >
              <Checkbox
                checked={picked.has(member.userId)}
                onCheckedChange={(checked) => toggle(member.userId, checked)}
                aria-label={member.userFullName}
              />
              <Avatar className="size-6 shrink-0" aria-hidden="true">
                {member.userAvatarUrl !== null && <AvatarImage src={member.userAvatarUrl} alt="" />}
                <AvatarFallback className="bg-surface-1 text-2xs text-text-primary">
                  {initialsFor(member.userFullName)}
                </AvatarFallback>
              </Avatar>
              <span className="min-w-0 truncate text-2sm text-text-primary">
                {member.userFullName}
                {member.userId === currentUserId && (
                  <span className="text-text-muted"> {t('members.you')}</span>
                )}
              </span>
            </label>
          ))}
        </div>
        <p className="text-2xs text-text-muted">
          {t('fund.inflow.picked', { count: picked.size })}
        </p>
      </div>
      <div className="mb-3 flex flex-col gap-1.5">
        <Label htmlFor="fund-amount">{t('fund.form.amount')}</Label>
        <AmountField id="fund-amount" digits={digits} onChange={setDigits} invalid={tooBig} />
        {tooBig && <p className="text-2xs text-text-danger">{t('fund.form.amountTooBig')}</p>}
      </div>
      <div className="mb-3 flex flex-col gap-1.5">
        <Label htmlFor="fund-message">{t('fund.form.message')}</Label>
        <Textarea
          id="fund-message"
          rows={2}
          maxLength={MAX_FUND_TEXT}
          value={message}
          onChange={(event) => setMessage(event.target.value)}
        />
      </div>
      <div className="mb-3 flex flex-col gap-1.5">
        <Label htmlFor="fund-deadline">{t('fund.inflow.deadline')}</Label>
        <Input
          id="fund-deadline"
          type="date"
          min={vietnamToday()}
          value={day}
          onChange={(event) => setDay(event.target.value)}
          className="max-w-44"
          aria-invalid={dayInPast}
        />
        {dayInPast && <p className="text-2xs text-text-danger">{t('fund.inflow.deadlinePast')}</p>}
      </div>
      {errorText !== undefined && (
        <p role="alert" className="mb-2 text-2sm text-text-danger">
          {errorText}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" size="sm" onClick={onClose}>
          {t('fund.form.cancel')}
        </Button>
        <Button type="submit" size="sm" disabled={!canSubmit}>
          {t('fund.inflow.submit')}
        </Button>
      </div>
    </form>
  );
}
