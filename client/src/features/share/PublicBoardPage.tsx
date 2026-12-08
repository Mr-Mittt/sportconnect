import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { WiderBoardsModal } from '@/features/leaderboard/components/WiderBoardsModal';
import { SharedItemUnavailable } from './SharedItemUnavailable';
import { parseBoardLink } from './boardLink';

/**
 * CLIENT-SHARE-1: `/leaderboards/regions|countries/:id?sportId=` for a signed-out visitor (and, over Home, for a signed-in
 * one): the wider board window for that place and sport. `?countryId=` is optional and only names the place in the title
 * (a region's name is looked up through its country); the board itself needs just the id and the sport. A link with no
 * valid id or `sportId` is the neutral not-available page. The board's own errors (a sport with statistics off) are shown
 * by the window, and the sport's result schema is signed-in only, so a stranger's board opens on Single (both pills stay).
 */
export function PublicBoardPage({ scope }: { scope: 'regions' | 'countries' }) {
  const params = useParams<{ regionId?: string; countryId?: string }>();
  const [search] = useSearchParams();
  const navigate = useNavigate();
  const link = parseBoardLink(scope, scope === 'regions' ? params.regionId : params.countryId, search);
  if (link === null) return <SharedItemUnavailable kind="board" />;
  return <WiderBoardsModal isOpen onClose={() => navigate('/')} sportId={link.sportId} place={link.place} />;
}
