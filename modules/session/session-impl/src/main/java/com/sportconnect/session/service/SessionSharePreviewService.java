package com.sportconnect.session.service;

import com.sportconnect.common.exception.BadRequestException;
import com.sportconnect.common.exception.ForbiddenException;
import com.sportconnect.common.exception.NotFoundException;
import com.sportconnect.common.share.PublicBaseUrl;
import com.sportconnect.common.share.SharePreviewHtml;
import com.sportconnect.reference.api.dto.CountryResponse;
import com.sportconnect.reference.api.dto.RegionResponse;
import com.sportconnect.reference.api.service.ReferenceService;
import com.sportconnect.session.api.dto.LeaderboardEntryDto;
import com.sportconnect.session.api.dto.LeaderboardResponse;
import com.sportconnect.session.api.dto.SessionResponse;
import com.sportconnect.session.api.service.LeaderboardService;
import com.sportconnect.session.api.service.SessionService;
import com.sportconnect.sport.api.dto.SportResponse;
import com.sportconnect.sport.api.service.SportService;
import java.time.DateTimeException;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.function.Supplier;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

/**
 * SESSION-98: the HTML link-preview cards of a shared session and of a region or country board, the same contract as
 * post-impl's B12 page. A real card only for what the stranger's own read shows: {@code SessionService.getSession} and
 * {@code LeaderboardService.getRegionBoard/getCountryBoard} are called with <b>no caller</b>, so their gates
 * ({@code SessionDetailGate}, the statistics switch) decide and this class holds no rule of its own. Everything else
 * (unknown id, private session, a session of a group, statistics off, an unknown place, a malformed parameter, any
 * failure) is the identical generic card, {@code 200}, so a page never says whether an item exists. The image is the
 * app image for every card (no media is persisted; CLIENT-SHARE-3).
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class SessionSharePreviewService {

    static final String SESSION_FALLBACK_TITLE = "A session on YourSport";
    static final String BOARD_NO_NAMES = "See the ranking on YourSport.";
    static final String DEFAULT_ZONE = "Asia/Ho_Chi_Minh";
    static final int TOP = 3;
    private static final DateTimeFormatter WHEN = DateTimeFormatter.ofPattern("EEE d MMM, HH:mm", Locale.ENGLISH);

    private final SessionService sessionService;
    private final LeaderboardService leaderboardService;
    private final SportService sportService;
    private final ReferenceService referenceService;
    private final PublicBaseUrl publicBaseUrl;

    public String renderSession(String rawSessionId) {
        return guarded("session " + rawSessionId, () -> {
            Long id = parse(rawSessionId);
            return id == null ? null : sessionCard(sessionService.getSession(id, null));
        });
    }

    /** {@code scope} is {@code regions} or {@code countries}. */
    public String renderBoard(String scope, String rawPlaceId, String rawSportId) {
        return guarded("board " + scope + "/" + rawPlaceId, () -> {
            Long placeId = parse(rawPlaceId);
            Long sportId = parse(rawSportId);
            if (placeId == null || sportId == null) {
                return null;
            }
            boolean region = "regions".equals(scope);
            if (!region && !"countries".equals(scope)) {
                return null;
            }
            return boardCard(region, placeId, sportId);
        });
    }

    private String guarded(String what, Supplier<SharePreviewHtml.Card> card) {
        try {
            SharePreviewHtml.Card real = card.get();
            return SharePreviewHtml.render(real == null ? SharePreviewHtml.genericCard(publicBaseUrl) : real);
        } catch (NotFoundException | ForbiddenException | BadRequestException e) {
            return SharePreviewHtml.render(SharePreviewHtml.genericCard(publicBaseUrl));   // not readable by a stranger: expected
        } catch (RuntimeException e) {
            log.warn("Share preview of {} failed, serving the generic card: {}", what, e.toString());
            return SharePreviewHtml.render(SharePreviewHtml.genericCard(publicBaseUrl));
        }
    }

    private SharePreviewHtml.Card sessionCard(SessionResponse session) {
        String title = SharePreviewHtml.excerpt(session.getTitle(), 100);
        List<String> parts = new ArrayList<>();
        if (session.getSportName() != null && !session.getSportName().isBlank()) {
            parts.add(session.getSportName());
        }
        if (session.getScheduledStart() != null) {
            String tz = session.getLocation() == null ? null : session.getLocation().getTimezone();
            parts.add(WHEN.format(session.getScheduledStart().atZone(zoneOf(tz))));
        }
        if (session.getLocation() != null && session.getLocation().getName() != null) {
            parts.add(SharePreviewHtml.excerpt(session.getLocation().getName(), 80));
        }
        if (session.getCapacity() != null && session.getParticipantCount() != null) {
            long left = Math.max(0, session.getCapacity() - session.getParticipantCount());
            parts.add(left == 1 ? "1 spot left" : left + " spots left");
        }
        return new SharePreviewHtml.Card(
                title.isEmpty() ? SESSION_FALLBACK_TITLE : title,
                parts.isEmpty() ? SharePreviewHtml.GENERIC_DESCRIPTION : String.join(" · ", parts),
                publicBaseUrl.absolute("/sessions/" + session.getId()),
                publicBaseUrl.absolute(SharePreviewHtml.IMAGE_PATH));
    }

    private SharePreviewHtml.Card boardCard(boolean region, long placeId, long sportId) {
        LeaderboardResponse board = region
                ? leaderboardService.getRegionBoard(placeId, sportId, null, "SINGLE", null, TOP)
                : leaderboardService.getCountryBoard(placeId, sportId, null, "SINGLE", null, TOP);
        String place = placeName(region, placeId);
        SportResponse sport = sportService.getActiveSportsByIds(List.of(sportId)).get(sportId);
        if (place == null) {   // (an unknown or inactive sport already stopped at the board read)
            return null;
        }
        List<String> names = new ArrayList<>();
        int rank = 1;
        for (LeaderboardEntryDto entry : board.entries()) {
            if (rank > TOP) {
                break;
            }
            String name = entry.players().stream()
                    .map(p -> SharePreviewHtml.excerpt(p.fullName(), 40))
                    .filter(n -> !n.isEmpty())
                    .reduce((a, b) -> a + " & " + b).orElse("");
            if (!name.isEmpty()) {
                names.add(entry.rank() + ". " + name);
            }
            rank++;
        }
        return new SharePreviewHtml.Card(
                SharePreviewHtml.excerpt(sport.getName(), 60) + " · " + SharePreviewHtml.excerpt(place, 60),
                names.isEmpty() ? BOARD_NO_NAMES : "Top players: " + String.join(", ", names),
                publicBaseUrl.absolute("/leaderboards/" + (region ? "regions/" : "countries/") + placeId + "?sportId=" + sportId),
                publicBaseUrl.absolute(SharePreviewHtml.IMAGE_PATH));
    }

    private String placeName(boolean region, long placeId) {
        if (region) {
            RegionResponse r = referenceService.getRegionsByIds(List.of(placeId)).get(placeId);
            return r == null ? null : r.getName();
        }
        CountryResponse c = referenceService.getCountriesByIds(List.of(placeId)).get(placeId);
        return c == null ? null : c.getName();
    }

    private static ZoneId zoneOf(String tz) {
        try {
            return ZoneId.of(tz == null || tz.isBlank() ? DEFAULT_ZONE : tz);
        } catch (DateTimeException e) {
            return ZoneId.of(DEFAULT_ZONE);
        }
    }

    private static Long parse(String raw) {
        if (raw == null || !raw.matches("[0-9]+")) {
            return null;
        }
        try {
            return Long.parseLong(raw);
        } catch (NumberFormatException tooBig) {
            return null;
        }
    }
}
