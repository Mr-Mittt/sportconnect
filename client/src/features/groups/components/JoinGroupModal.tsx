import { GroupGeoFields, type GroupGeo } from '@/features/groups/components/GroupGeoFields';
import { SuggestedGroupsList, type SuggestedGroupsViewModel } from '@/features/groups/components/SuggestedGroupsList';
import type { SportKey, SportProfile } from '@/shared/types/sport';
import { Button } from '@/shared/ui/button';
import { useOverridableText } from '@/shared/lib/useOverridableText';
import { Dialog, DialogContent, DialogHeader } from '@/shared/ui/dialog';
import { Input } from '@/shared/ui/input';
import { Label } from '@/shared/ui/label';
import { Select } from '@/shared/ui/select';
import { EmptyHint } from '@/shared/components/EmptyHint';

interface JoinGroupModalProps {
  isOpen: boolean;
  onClose: () => void;
  inputValue: string;
  onInputChange: (value: string) => void;
  onSearch: () => void;
  /** The sport filter: one sport, or `null` for every sport. */
  sport: SportKey | null;
  onSportChange: (sport: SportKey | null) => void;
  /** Every active sport of the catalog (not only the user's own profiles): the Sport select's options. */
  sportOptions: { key: SportKey; label: string }[];
  /** The place filter (the user's own region and country when the dialog opens); clear a select to widen. */
  place: GroupGeo;
  onPlaceChange: (next: GroupGeo) => void;
  suggestions: SuggestedGroupsViewModel;
  /** The sport colour ramps of the cards (the page's `sportsByKey`). */
  sportsByKey: Record<SportKey, SportProfile>;
  isRequestError: boolean;
  /** CLIENT-I18N-7: `"namespace:key.path"` override for the copy (see `useOverridableText`). */
  i18nOverridePrefix?: string;
}

/**
 * The Join Group dialog (FEED-5, GRP-6; CLIENT-GROUP-DISCOVERY-1 rebuilt its body on the suggested-groups endpoint). Presentational and
 * controlled per client/CLAUDE.md: all data and mutations come from the parent's `useJoinGroupModalData()`.
 *
 * It opens on the **suggestions**, the same cards as the Groups page's "Groups you may want to join" section (`SuggestedGroupsList`), with a
 * name search (submit-triggered: Enter or Search) and one row of filters: a **Sport** dropdown (every active sport, the page's sport
 * preselected), then **Country and Region** prefilled with the user's own (clear one to widen). One flat list in the server's order (groups
 * with a broadcast first), Load more for the next page. Joining is by group NAME (`CreateJoinRequestRequest` has no groupId field): "Ask to
 * join" sends the join request (after the page's sport check); the card then leaves the list.
 */
export function JoinGroupModal({
  isOpen,
  onClose,
  inputValue,
  onInputChange,
  onSearch,
  sport,
  onSportChange,
  sportOptions,
  place,
  onPlaceChange,
  suggestions,
  sportsByKey,
  isRequestError,
  i18nOverridePrefix,
}: JoinGroupModalProps) {
  const t = useOverridableText('groups', i18nOverridePrefix);
  const isEmpty = !suggestions.isLoading && !suggestions.isError && suggestions.groups.length === 0;
  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      {/* As wide as the post dialog (`CommentSection`: 35rem), so the three filters fit on one row and the cards read well. */}
      <DialogContent fixedHeight className="max-w-[35rem]">
        <DialogHeader title={t('join.title')} className="border-hairline-b border-border px-4 py-3" />
        <div className="border-hairline-b flex items-center gap-2 border-border px-4 py-3">
          <Input
            value={inputValue}
            onChange={(event) => onInputChange(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') onSearch();
            }}
            placeholder={t('join.searchPlaceholder')}
            aria-label={t('join.searchAria')}
          />
          <Button variant="outline" size="sm" className="shrink-0 cursor-pointer" onClick={onSearch}>
            {t('join.search')}
          </Button>
        </div>
        <div className="border-hairline-b border-border px-4 py-3">
          <GroupGeoFields
            value={place}
            onChange={onPlaceChange}
            idPrefix="join-group"
            layout="row"
            leading={
              <div>
                <Label htmlFor="join-group-sport">{t('join.sport')}</Label>
                <Select
                  id="join-group-sport"
                  value={sport ?? ''}
                  onChange={(event) => onSportChange(event.target.value === '' ? null : (event.target.value as SportKey))}
                >
                  <option value="">{t('join.allSports')}</option>
                  {sportOptions.map((option) => (
                    <option key={option.key} value={option.key}>
                      {option.label}
                    </option>
                  ))}
                </Select>
              </div>
            }
          />
        </div>
        <div className="flex flex-1 flex-col gap-2.5 overflow-y-auto px-4 py-3">
          {isRequestError && (
            <p role="alert" className="text-2sm text-text-danger">
              {t('join.requestError')}
            </p>
          )}
          <SuggestedGroupsList suggestions={suggestions} sportsByKey={sportsByKey} i18nOverridePrefix={i18nOverridePrefix} />
          {isEmpty && <EmptyHint>{t('join.noResults')}</EmptyHint>}
        </div>
      </DialogContent>
    </Dialog>
  );
}
