package com.sportconnect.feedback.service;

import com.sportconnect.common.exception.BadRequestException;
import com.sportconnect.common.exception.TooManyRequestsException;
import com.sportconnect.common.exception.UnauthorizedException;
import com.sportconnect.feedback.FeedbackErrorCodes;
import com.sportconnect.feedback.api.dto.FeedbackAdminResponse;
import com.sportconnect.feedback.api.dto.FeedbackCreatedResponse;
import com.sportconnect.feedback.api.dto.SubmitFeedbackRequest;
import com.sportconnect.feedback.api.service.FeedbackService;
import com.sportconnect.feedback.entity.Feedback;
import com.sportconnect.feedback.repository.FeedbackListRow;
import com.sportconnect.feedback.repository.FeedbackRepository;
import com.sportconnect.user.api.dto.UserSummaryResponse;
import com.sportconnect.user.api.service.UserService;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Slf4j
@Service
@RequiredArgsConstructor
public class FeedbackServiceImpl implements FeedbackService {

    static final int MAX_MESSAGE = 2000;
    static final int MAX_PATH = 200;
    static final int LIMIT = 5;
    static final Duration WINDOW = Duration.ofHours(1);
    static final int DEFAULT_PAGE_SIZE = 20;
    static final int MAX_PAGE_SIZE = 50;

    private final FeedbackRepository repository;
    private final UserService userService;

    private Clock clock = Clock.systemUTC();

    /** For tests: a fixed clock. */
    void setClock(Clock clock) {
        this.clock = clock;
    }

    @Override
    @Transactional
    public FeedbackCreatedResponse submit(UUID userId, SubmitFeedbackRequest request) {
        requireActive(userId);
        String message = request.message() == null ? "" : request.message().strip();
        if (message.isEmpty()) {
            throw new BadRequestException(FeedbackErrorCodes.MESSAGE_REQUIRED, "Feedback message is required", null);
        }
        if (message.length() > MAX_MESSAGE) {
            throw new BadRequestException(FeedbackErrorCodes.MESSAGE_TOO_LONG, "Feedback message is too long",
                    Map.of("max", MAX_MESSAGE));
        }
        String path = request.pagePath() == null ? "" : request.pagePath().strip();
        if (path.length() > MAX_PATH) {
            path = path.substring(0, MAX_PATH);
        }

        Instant now = clock.instant();
        List<Instant> recent = repository.findCreatedAtSince(userId, now.minus(WINDOW));
        if (recent.size() >= LIMIT) {
            // the message that must expire before one more fits: with n rows in the window, the (n - LIMIT + 1)th oldest
            Instant frees = recent.get(recent.size() - LIMIT).plus(WINDOW);
            long seconds = Math.max(1, Duration.between(now, frees).plusMillis(999).toSeconds());
            log.warn("Feedback rate limit hit by user {} ({} in the last hour)", userId, recent.size());
            throw new TooManyRequestsException(FeedbackErrorCodes.RATE_LIMITED, "Too much feedback sent, try again later",
                    Map.of("seconds", seconds));
        }

        Feedback feedback = new Feedback();
        feedback.setId(UUID.randomUUID());
        feedback.setUserId(userId);
        feedback.setMessage(message);
        feedback.setPagePath(path);
        feedback.setCreatedAt(now);
        repository.save(feedback);
        log.info("Feedback {} submitted by user {}", feedback.getId(), userId);
        return new FeedbackCreatedResponse(feedback.getId());
    }

    @Override
    @Transactional(readOnly = true)
    public Page<FeedbackAdminResponse> listForAdmin(int page, Integer size) {
        int pageSize = size == null || size < 1 ? DEFAULT_PAGE_SIZE : Math.min(size, MAX_PAGE_SIZE);
        Page<FeedbackListRow> rows = repository.findAdminRows(PageRequest.of(Math.max(page, 0), pageSize));
        List<UUID> senderIds = rows.getContent().stream().map(FeedbackListRow::userId).distinct().toList();
        // display lookup: deactivated senders keep their real name (CLAUDE.md, SESSION-66 rule)
        Map<UUID, UserSummaryResponse> senders = senderIds.isEmpty() ? Map.of() : userService.getUserSummariesByIds(senderIds);
        return rows.map(row -> {
            UserSummaryResponse sender = senders.get(row.userId());
            return new FeedbackAdminResponse(row.id(), row.userId(), sender == null ? null : sender.getFullName(),
                    sender == null ? null : sender.getAvatarUrl(), row.message(), row.pagePath(), row.createdAt());
        });
    }

    private void requireActive(UUID userId) {
        boolean active = userService.getAccessState(userId).map(state -> state.isActive()).orElse(false);
        if (!active) {
            throw new UnauthorizedException("Account is deactivated");
        }
    }
}
