package com.sportconnect.group.access;

import com.sportconnect.common.access.ResourceGate;
import com.sportconnect.group.entity.GroupFundTask;
import com.sportconnect.group.repository.GroupFundRepository;
import com.sportconnect.group.repository.GroupRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.util.UUID;

/**
 * B30: availability and visibility of one fund task (see {@code documentation/md/adr/RESOURCE_ACCESS_GATE_ADR.md}). <b>Available</b>: the
 * group is still active and its fund is switched on. <b>Visible</b>: the caller is the task's author or its assignee, nobody else (an
 * owner or admin who is neither does not see it). Whether the caller may do a given <em>action</em> is a separate question,
 * answered by {@code GroupFundTaskRules}.
 */
@Component
@RequiredArgsConstructor
public class GroupFundTaskGate implements ResourceGate<GroupFundTask> {

    private final GroupRepository groupRepository;
    private final GroupFundRepository groupFundRepository;

    @Override
    public boolean isAvailable(GroupFundTask task) {
        return groupRepository.existsByIdAndIsActiveTrue(task.getGroupId())
                && groupFundRepository.existsByGroupIdAndEnabledTrue(task.getGroupId());
    }

    @Override
    public boolean isVisibleTo(GroupFundTask task, UUID viewerId) {
        return viewerId != null && (viewerId.equals(task.getAuthorId()) || viewerId.equals(task.getAssigneeId()));
    }
}
