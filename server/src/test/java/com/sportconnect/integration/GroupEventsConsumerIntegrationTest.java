package com.sportconnect.integration;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.sportconnect.group.api.event.GroupFundEventTypes;
import com.sportconnect.group.api.event.GroupFundTaskEvent;
import com.sportconnect.notification.entity.Notification;
import com.sportconnect.notification.repository.NotificationRepository;
import com.sportconnect.user.entity.User;
import com.sportconnect.user.repository.UserRepository;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.amqp.rabbit.core.RabbitTemplate;
import org.springframework.beans.factory.annotation.Autowired;

import java.util.List;
import java.util.UUID;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.awaitility.Awaitility.await;

/**
 * B31, end to end over a real RabbitMQ broker and the H2 schema: publishes {@code group.fund.task.*} events on
 * {@code sportconnect.events} and asserts the {@code notifications} rows through the real exchange, queue
 * {@code notification.events.group}, binding {@code group.fund.task.*}, listener, processor and service. Proves the wiring (a queue or
 * binding mistake between group-api's routing keys and notification-impl's config is invisible to Spock), the aggregation per group and
 * type, the deactivated-recipient rule and the dedup by message id.
 */
class GroupEventsConsumerIntegrationTest extends RabbitMqTestContainerBase {

    private static final String EXCHANGE = "sportconnect.events";

    @Autowired private RabbitTemplate rabbitTemplate;
    @Autowired private ObjectMapper objectMapper;
    @Autowired private NotificationRepository notificationRepository;
    @Autowired private UserRepository userRepository;

    private UUID actorId;
    private UUID otherActorId;
    private UUID recipientId;

    @BeforeEach
    void setup() {
        actorId = createUser("actor", true);
        otherActorId = createUser("other", true);
        recipientId = createUser("recipient", true);
    }

    @AfterEach
    void cleanup() {
        notificationRepository.deleteAll();
        userRepository.deleteAll();
    }

    private UUID createUser(String label, boolean active) {
        User user = new User();
        user.setUsername(label + "_" + UUID.randomUUID());
        user.setEmail(label + "_" + System.nanoTime() + "@example.com");
        user.setFirstName(label);
        user.setLastName("User");
        user.setIsEmailVerified(false);
        user.setIsActive(active);
        return userRepository.save(user).getId();
    }

    private void publish(String routingKey, GroupFundTaskEvent payload, String messageId) throws Exception {
        String body = objectMapper.writeValueAsString(payload);
        rabbitTemplate.convertAndSend(EXCHANGE, routingKey, body, message -> {
            message.getMessageProperties().setMessageId(messageId);
            return message;
        });
    }

    private GroupFundTaskEvent event(UUID actor, UUID recipient, long groupId) {
        return GroupFundTaskEvent.builder().groupId(groupId).taskId(1L).actorId(actor).recipientUserId(recipient).kind("IN").amount(500L).build();
    }

    private List<Notification> forRecipient(UUID recipient, String type) {
        return notificationRepository.findAll().stream()
                .filter(n -> n.getRecipientUserId().equals(recipient) && n.getType().equals(type)).toList();
    }

    @Test
    void aTaskEvent_becomesOneNotificationOnTheGroup_andTheSameTypeOfTheSameGroupAggregates() throws Exception {
        publish(GroupFundEventTypes.TASK_DONE, event(actorId, recipientId, 7L), UUID.randomUUID().toString());
        await().atMost(10, TimeUnit.SECONDS).untilAsserted(() ->
                assertThat(forRecipient(recipientId, "group.fund.task.done")).hasSize(1));
        publish(GroupFundEventTypes.TASK_DONE, event(otherActorId, recipientId, 7L), UUID.randomUUID().toString());
        await().atMost(10, TimeUnit.SECONDS).untilAsserted(() ->
                assertThat(forRecipient(recipientId, "group.fund.task.done").get(0).getActorCount()).isEqualTo(2));

        Notification row = forRecipient(recipientId, "group.fund.task.done").get(0);
        assertThat(row.getEntityType()).isEqualTo("GROUP");
        assertThat(row.getEntityId()).isEqualTo("7");
        assertThat(row.getActorIds()).containsExactly(otherActorId, actorId);
    }

    @Test
    void aDeactivatedRecipientIsNotNotified_andARedeliveredMessageCountsOnce() throws Exception {
        UUID deactivated = createUser("gone", false);
        publish(GroupFundEventTypes.TASK_ASSIGNED, event(actorId, deactivated, 7L), UUID.randomUUID().toString());

        String sameId = UUID.randomUUID().toString();
        publish(GroupFundEventTypes.TASK_REMINDED, event(actorId, recipientId, 7L), sameId);
        publish(GroupFundEventTypes.TASK_REMINDED, event(actorId, recipientId, 7L), sameId);
        // a later, different message proves the queue has drained past both duplicates
        publish(GroupFundEventTypes.TASK_CANCELLED, event(actorId, recipientId, 8L), UUID.randomUUID().toString());

        await().atMost(10, TimeUnit.SECONDS).untilAsserted(() ->
                assertThat(forRecipient(recipientId, "group.fund.task.cancelled")).hasSize(1));
        assertThat(forRecipient(deactivated, "group.fund.task.assigned")).isEmpty();
        List<Notification> reminded = forRecipient(recipientId, "group.fund.task.reminded");
        assertThat(reminded).hasSize(1);
        assertThat(reminded.get(0).getActorCount()).isEqualTo(1);
    }
}
