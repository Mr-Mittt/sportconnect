package com.sportconnect.notification.consumer;

import java.util.UUID;

/**
 * One deserialized {@code group.*} event (B31 fund task, B21 join request and invitation), normalized to what {@link GroupEventProcessor}
 * needs: the routing key (also the notification type), the group (the notification's entity id), who acted, who to tell, and the optional
 * text that rides on the notification (the invitee's reason for declining).
 */
record ParsedGroupEvent(String type, Long groupId, UUID actorId, UUID recipientId, String message) {
}
