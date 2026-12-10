import { useState } from 'react';
import { getCodedErrorMessage } from '@/shared/lib/codedErrorMessage';
import { cn } from '@/shared/lib/utils';
import { useOverridableText } from '@/shared/lib/useOverridableText';
import { Button } from '@/shared/ui/button';
import { Dialog, DialogContent, DialogTitle } from '@/shared/ui/dialog';
import { useRequestRanking } from '../hooks/useRankingActions';
import { readTeams, validateForSave, winnerFirst, withScore, type TeamIndex } from '../recordData';
import { slotTitle, type RecordSchema } from '../recordSchema';
import { namedPlayers } from '../rankedGame';
import { teamDisplayOrder, type PlayerNames } from '../resultDisplay';
import type { SessionRecord } from '../resultTypes';
import { DigitsOnlyInput } from './DigitsOnlyInput';

interface ProposeRankedDialogProps {
  i18nOverridePrefix?: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  sessionId: number;
  /** The stored NORMAL game being proposed. */
  record: SessionRecord;
  schema: RecordSchema;
  names: PlayerNames;
  locale: 'en' | 'vi';
  /** Called with the server's PROPOSED record once the proposal went through. */
  onProposed?: (record: SessionRecord) => void;
}

/**
 * CLIENT-SESSION-54 (SESSION-88): the confirmation a named player gets before proposing a normal game as a ranked one.
 * The players are read-only (the server refuses a proposal that names others), the score is editable and is saved with
 * the proposal (no version check: the submitted score wins). Everyone named is then asked to confirm; until they all do
 * the game counts as a normal game. A score without a winner (equal scores in a sport with no draws) or a game with no score
 * is refused by the server with a coded error, shown here under the score.
 */
export function ProposeRankedDialog(props: ProposeRankedDialogProps) {
  // Mounted fresh on every open so the score always starts from the stored game.
  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      {props.open && <ProposeBody {...props} />}
    </Dialog>
  );
}

function ProposeBody({
  i18nOverridePrefix,
  onOpenChange,
  sessionId,
  record,
  schema,
  names,
  locale,
  onProposed,
}: ProposeRankedDialogProps) {
  const t = useOverridableText('session', i18nOverridePrefix);
  const propose = useRequestRanking();
  const [data, setData] = useState(record.data);
  const [attempted, setAttempted] = useState(false);

  const read = readTeams(data, schema);
  const nameOf = (id: string) => names.get(id)?.name ?? t('result.formerPlayer');
  const order = teamDisplayOrder(schema);
  const problems = validateForSave(schema, data);
  const noScore =
    read !== null && read.teams.every((team) => team.scores.every((score) => score === null));
  const localError = attempted
    ? noScore
      ? t('result.ranking.propose.noScore')
      : problems.some((problem) => problem.code === 'SCORES_EQUAL')
        ? t('result.problem.SCORES_EQUAL')
        : problems.length > 0
          ? t('result.ranking.propose.scoreInvalid')
          : null
    : null;
  const serverError = propose.isError
    ? (getCodedErrorMessage(propose.error) ?? t('result.ranking.propose.error'))
    : null;
  const error = localError ?? serverError;

  const submit = () => {
    setAttempted(true);
    if (read === null || noScore || problems.length > 0) return;
    propose.mutate(
      {
        sessionId,
        recordId: record.id,
        body: { playerIds: namedPlayers({ data }, schema), data: winnerFirst(schema, data) },
      },
      {
        onSuccess: (proposed) => {
          onProposed?.(proposed);
          onOpenChange(false);
        },
      },
    );
  };

  const side = (team: TeamIndex) => (
    <div className="flex min-w-0 flex-col items-center justify-center gap-y-0.5 text-2sm font-medium">
      {(read?.teams[team].players ?? []).map((id) => (
        <span key={id} data-testid="propose-player" className="truncate">
          {nameOf(id)}
        </span>
      ))}
    </div>
  );

  const scores = (team: TeamIndex) => (
    <div className="flex flex-col gap-1">
      {schema.slots.map((slot, index) => {
        const title = slotTitle(slot, index, locale);
        const label = team === 0 ? t('result.teamWinner') : t('result.teamLoser');
        return (
          <DigitsOnlyInput
            key={index}
            inputMode="numeric"
            min={0}
            value={read?.teams[team].scores[index] ?? ''}
            disabled={propose.isPending}
            title={title}
            aria-label={t('result.score.label', { team: label, slot: title })}
            aria-invalid={error !== null || undefined}
            className={cn(
              'h-8 w-14 min-w-0 bg-surface-2 px-1 text-center text-2xs',
              error !== null && 'border-2 border-text-danger',
            )}
            onChange={(event) => {
              const raw = event.target.value;
              setData(withScore(data, schema, team, index, raw === '' ? null : Number(raw)));
              propose.reset();
            }}
          />
        );
      })}
    </div>
  );

  return (
    <DialogContent
      centered
      // CLIENT-SESSION-79: as wide as the record dialog (its width and its steps at 768 and 1280); a double game stacks its players.
      className="w-[calc(100%-2rem-6px)] max-w-[calc(35rem-6px)] p-4 md:max-w-[calc(38.5rem-6px)] min-[1281px]:max-w-[calc(35rem-6px)]"
      aria-describedby={undefined}
    >
      <DialogTitle className="mb-2 text-center text-2sm font-semibold">
        {t('result.ranking.propose.title')}
      </DialogTitle>
      <p className="mb-3 text-center text-2xs text-text-secondary">
        {t('result.ranking.propose.intro')}
      </p>
      <div className="mb-1 grid grid-cols-[minmax(0,1fr)_auto_auto_auto_minmax(0,1fr)] items-center gap-2 rounded-lg border-hairline border-border p-2">
        {side(order[0])}
        {scores(order[0])}
        <span className="text-text-muted" aria-hidden="true">
          –
        </span>
        {scores(order[1])}
        {side(order[1])}
      </div>
      <p className="mb-2 text-center text-2xs text-text-muted">
        {t('result.ranking.propose.readOnly')}
      </p>
      {error !== null && (
        <p
          role="alert"
          className="mb-2 rounded-lg border-hairline border-text-danger bg-bg-danger px-2 py-1.5 text-2xs text-text-danger"
        >
          {error}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Button
          variant="outline"
          size="sm"
          onClick={() => onOpenChange(false)}
          disabled={propose.isPending}
        >
          {t('result.ranking.propose.cancel')}
        </Button>
        <Button variant="primary" size="sm" onClick={submit} disabled={propose.isPending}>
          {propose.isPending
            ? t('result.ranking.propose.proposing')
            : t('result.ranking.propose.submit')}
        </Button>
      </div>
    </DialogContent>
  );
}
