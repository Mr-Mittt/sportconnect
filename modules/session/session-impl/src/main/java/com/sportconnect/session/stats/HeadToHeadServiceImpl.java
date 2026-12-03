package com.sportconnect.session.stats;

import com.sportconnect.common.exception.BadRequestException;
import com.sportconnect.common.exception.ForbiddenException;
import com.sportconnect.group.api.service.GroupService;
import com.sportconnect.session.api.dto.HeadToHeadOpponentsResponse;
import com.sportconnect.session.api.dto.HeadToHeadPairResponse;
import com.sportconnect.session.api.dto.HeadToHeadPairsResponse;
import com.sportconnect.session.api.dto.HeadToHeadPlayerResponse;
import com.sportconnect.session.api.service.HeadToHeadService;
import com.sportconnect.sport.api.service.SportService;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.UUID;

/**
 * SESSION-76: a group's head-to-head reads. Flow of every read: the member gate first (so a non-member learns nothing from a 404), the group's
 * sport, the sport's statistics switch (also the 404 for a missing sport; switched off, the answer is empty and the rows are kept), then one
 * primary-key lookup of the member's {@code group_member_stats.h2h} column (nothing else is loaded) handed to {@link HeadToHeadReader}.
 */
@Service
@RequiredArgsConstructor
public class HeadToHeadServiceImpl implements HeadToHeadService {

    private final GroupService groupService;
    private final SportService sportService;
    private final GroupMemberStatsRepository groupStatsRepository;
    private final HeadToHeadReader reader;

    @Override
    @Transactional(readOnly = true)
    public HeadToHeadOpponentsResponse getOpponents(Long groupId, UUID callerId, UUID userId, int page, int size) {
        Long sportId = gate(groupId, callerId);
        return reader.opponents(groupId, sportId, userId, docOf(groupId, sportId, userId), page, size);
    }

    @Override
    @Transactional(readOnly = true)
    public HeadToHeadPlayerResponse getPlayerAgainst(Long groupId, UUID callerId, UUID userId, UUID opponentId) {
        Long sportId = gate(groupId, callerId);
        return reader.against(groupId, sportId, userId, opponentId, docOf(groupId, sportId, userId));
    }

    @Override
    @Transactional(readOnly = true)
    public HeadToHeadPairsResponse getPairs(Long groupId, UUID callerId, UUID userId, UUID partnerId, int page, int size) {
        Long sportId = gate(groupId, callerId);
        return reader.pairs(groupId, sportId, userId, partnerId, docOf(groupId, sportId, userId), page, size);
    }

    @Override
    @Transactional(readOnly = true)
    public HeadToHeadPairResponse getPairAgainst(Long groupId, UUID callerId, UUID userId, UUID partnerId, UUID opposingA, UUID opposingB) {
        Long sportId = gate(groupId, callerId);
        return reader.pairAgainst(groupId, sportId, userId, partnerId, opposingA, opposingB, docOf(groupId, sportId, userId));
    }

    /** The member gate (one 403 for a non-member and for a missing or inactive group), then the group's sport (400 when it has none). */
    private Long gate(Long groupId, UUID callerId) {
        if (!groupService.isGroupMember(groupId, callerId)) {
            throw new ForbiddenException("SESSION_GROUP_MEMBER_REQUIRED",
                    "Only group members can view this group's statistics", null);
        }
        Long sportId = groupService.getGroup(groupId, callerId).getSportId();
        if (sportId == null) {
            throw new BadRequestException("SESSION_SPORT_REQUIRED", "This group has no sport, so it has no statistics", null);
        }
        return sportId;
    }

    /** The member's head-to-head: empty while the sport's switch is off (also the 404 for a missing sport) or when the member has no row. */
    private MemberH2hDoc docOf(Long groupId, Long sportId, UUID userId) {
        if (!sportService.isStatisticsEnabled(sportId)) {
            return MemberH2hDoc.read(null);
        }
        return groupStatsRepository.findH2hByKey(groupId, userId, sportId)
                .map(column -> MemberH2hDoc.read(column.h2h())).orElseGet(() -> MemberH2hDoc.read(null));
    }
}
