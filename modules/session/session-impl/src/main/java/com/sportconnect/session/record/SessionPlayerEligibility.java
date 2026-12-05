package com.sportconnect.session.record;

import com.sportconnect.group.api.service.GroupService;
import com.sportconnect.session.entity.Session;
import com.sportconnect.user.api.service.UserService;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.util.Collection;
import java.util.HashSet;
import java.util.Set;
import java.util.UUID;

/**
 * SESSION-94: who may be a player of a session's game. A {@code JOINED} participant always; in a group session also a member of the group.
 * Saving a game (a new interaction) additionally asks that a member who has not joined has an active account; counting an already saved game
 * asks for membership only. The members are looked up only when someone asked about has not joined.
 */
@Component
@RequiredArgsConstructor
public class SessionPlayerEligibility {

    private final GroupService groupService;
    private final UserService userService;

    /**
     * Of {@code asked}, those a game saved now may name.
     *
     * @param joined the {@code JOINED} participants among (at least) {@code asked}
     */
    public Set<UUID> mayBeNamed(Session session, Collection<UUID> asked, Set<UUID> joined) {
        Set<UUID> members = membersNotJoined(session, asked, joined);
        Set<UUID> eligible = new HashSet<>(joined);
        if (!members.isEmpty()) {
            eligible.addAll(userService.getActiveUserIds(members));
        }
        return eligible;
    }

    /**
     * Of {@code asked}, those whose saved game still counts: membership at the time of counting, deactivated accounts included.
     *
     * @param joined the {@code JOINED} participants of the session
     */
    public Set<UUID> mayBeCounted(Session session, Collection<UUID> asked, Set<UUID> joined) {
        Set<UUID> eligible = new HashSet<>(joined);
        eligible.addAll(membersNotJoined(session, asked, joined));
        return eligible;
    }

    private Set<UUID> membersNotJoined(Session session, Collection<UUID> asked, Set<UUID> joined) {
        Set<UUID> rest = new HashSet<>(asked);
        rest.removeAll(joined);
        if (session.getGroupId() == null || rest.isEmpty()) {
            return Set.of();
        }
        rest.retainAll(new HashSet<>(groupService.getMemberUserIds(session.getGroupId())));
        return rest;
    }
}
