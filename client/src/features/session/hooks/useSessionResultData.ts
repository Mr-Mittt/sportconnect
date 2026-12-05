import { useMemo } from 'react';
import { useLocaleStore } from '@/app/localeStore';
import { useResultSchema } from '@/shared/hooks/useResultSchema';
import { useSportCatalog } from '@/shared/hooks/useSportCatalog';
import { getApiError } from '@/shared/lib/apiError';
import { parseRecordSchema, type RecordSchema } from '../recordSchema';
import { getResultAccess, type ResultAccess } from '../resultAccess';
import type { PlayerNames } from '../resultDisplay';
import type { SessionRecord } from '../resultTypes';
import type { Session } from '../types';
import { useSessionRecordPlayers } from './useSessionRecordPlayers';
import { useSessionRecords } from './useSessionRecords';

/** Everything `SessionDetailModal` needs to show the Result section and its dialog. */
export interface SessionResultData {
  /** The sport's parsed record schema; `null` = no (or an unsupported) schema: the section stays hidden. */
  schema: RecordSchema | null;
  access: ResultAccess;
  /** `undefined` while loading. */
  records: SessionRecord[] | undefined;
  isLoading: boolean;
  /** A failure other than 403 (a 403 hides the section instead, like the Discussion section). */
  isError: boolean;
  isForbidden: boolean;
  names: PlayerNames;
  /** The JOINED players, in join order: the scoreboard's rows. */
  playerIds: string[];
  /** CLIENT-SESSION-75: who a game can name: the joined players, then the other selectable group members by name. */
  pickerIds: string[];
  locale: 'en' | 'vi';
  /** CLIENT-SESSION-54: the sport's statistics switch is on, so a game can be ranked (no ranking marks or buttons when off). */
  rankingEnabled: boolean;
}

/**
 * CLIENT-GL-38: the data behind the session detail's Result section: the sport's result schema (parsed;
 * hidden when missing or unsupported), who may see and edit it (`getResultAccess`), and the records,
 * and who they can name, fetched only while the section is visible. Called by `useSessionDetailModalData`.
 */
export function useSessionResultData(
  session: Session | undefined,
  sessionId: number | null,
): SessionResultData {
  const locale = useLocaleStore((state) => state.locale);
  const rawSchema = useResultSchema(session?.sportId);
  const catalog = useSportCatalog();
  const rankingEnabled = catalog.data.find((sport) => sport.id === session?.sportId)?.statisticsEnabled === true;
  const schema = useMemo(() => parseRecordSchema(rawSchema.data), [rawSchema.data]);
  const access: ResultAccess =
    session === undefined ? { visible: false } : getResultAccess(session, schema !== null, new Date(), rankingEnabled);
  const recordsQuery = useSessionRecords(sessionId ?? undefined, access.visible);
  const isForbidden = recordsQuery.isError && getApiError(recordsQuery.error).category === 'FORBIDDEN';
  const playersQuery = useSessionRecordPlayers(sessionId ?? undefined, access.visible);
  const players = playersQuery.data;
  const names = useMemo<PlayerNames>(
    () => new Map((players ?? []).map((player) => [player.userId, { name: player.fullName, avatarUrl: player.avatarUrl }])),
    [players],
  );
  const playerIds = useMemo(() => (players ?? []).filter((player) => player.joined).map((player) => player.userId), [players]);
  const pickerIds = useMemo(() => {
    const others = (players ?? [])
      .filter((player) => !player.joined && player.selectable)
      .sort((a, b) => a.fullName.localeCompare(b.fullName, locale));
    return [...playerIds, ...others.map((player) => player.userId)];
  }, [players, playerIds, locale]);

  return {
    schema,
    access: isForbidden ? { visible: false } : access,
    records: recordsQuery.data,
    isLoading: recordsQuery.isLoading || playersQuery.isLoading,
    isError: (recordsQuery.isError || playersQuery.isError) && !isForbidden,
    isForbidden,
    names,
    playerIds,
    pickerIds,
    locale: locale === 'vi' ? 'vi' : 'en',
    rankingEnabled,
  };
}
