import { useNavigate, useParams } from 'react-router-dom';
import { useSession } from '@/features/session/hooks/useSession';
import { useSessionParticipants } from '@/features/session/hooks/useSessionParticipants';
import { SessionDetailModal } from '@/features/session/components/SessionDetailModal';
import { useAuthGate } from '@/shared/auth/useAuthGate';
import { getApiError } from '@/shared/lib/apiError';
import { SharedItemUnavailable } from './SharedItemUnavailable';
import { PUBLIC_SESSION_STUBS } from './publicSessionProps';

/**
 * CLIENT-SHARE-1: `/sessions/:sessionId` for a signed-out visitor: the session detail window over the public shell, fed
 * only by `GET /sessions/{id}` and its JOINED player list (both public for a public standalone session). Join, Leave and
 * the like heart open the login gate; the discussion, results and management stay out (see `PUBLIC_SESSION_STUBS`).
 */
export function PublicSessionPage() {
  const params = useParams<{ sessionId: string }>();
  const sessionId = /^[0-9]+$/.test(params.sessionId ?? '') ? Number(params.sessionId) : undefined;
  const navigate = useNavigate();
  const gate = useAuthGate();
  const sessionQuery = useSession(sessionId, true);
  const participantsQuery = useSessionParticipants(sessionId, true);

  const category = sessionQuery.isError ? getApiError(sessionQuery.error).category : undefined;
  if (sessionId === undefined || category === 'FORBIDDEN' || category === 'NOT_FOUND') {
    return <SharedItemUnavailable kind="session" />;
  }

  return (
    <SessionDetailModal
      {...PUBLIC_SESSION_STUBS}
      isOpen
      onClose={() => navigate('/')}
      session={sessionQuery.data}
      sportsByKey={{}}
      isLoading={sessionQuery.isLoading}
      isError={sessionQuery.isError}
      loadError={sessionQuery.error}
      participants={participantsQuery.data?.content ?? []}
      isParticipantsLoading={participantsQuery.isLoading}
      isParticipantsError={participantsQuery.isError}
      onJoin={gate.requireLogin}
      onLeave={gate.requireLogin}
      onToggleLike={gate.requireLogin}
    />
  );
}
