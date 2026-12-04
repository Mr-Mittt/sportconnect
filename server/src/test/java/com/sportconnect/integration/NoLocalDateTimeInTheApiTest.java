package com.sportconnect.integration;

import static org.assertj.core.api.Assertions.assertThat;

import com.sportconnect.common.dto.ApiResponse;
import java.lang.reflect.Field;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.AnnotatedBeanDefinition;
import org.springframework.context.annotation.ClassPathScanningCandidateComponentProvider;
import org.springframework.core.type.filter.RegexPatternTypeFilter;
import org.springframework.util.ClassUtils;

/**
 * C13 tripwire: a time the application stores or sends is an {@code Instant}, never a zone-less {@code LocalDateTime} (which a browser
 * reads as local time: a post made just now showed 7 hours old in UTC+7). This scans every JPA entity and every API DTO under
 * {@code com.sportconnect} for a field of that type, so a new entity or response cannot bring the defect back unnoticed.
 * A wall-clock time that is not a stored instant (for example the day and start time of a recurrence) is a {@code LocalTime} or
 * {@code LocalDate} and is not affected.
 *
 * <p>Not a Spring test on purpose: it scans the class path and needs no context.
 */
class NoLocalDateTimeInTheApiTest {

    @Test
    void noEntityAndNoApiDtoHasALocalDateTimeField() throws Exception {
        ClassPathScanningCandidateComponentProvider scanner = new ClassPathScanningCandidateComponentProvider(false) {
            @Override
            protected boolean isCandidateComponent(AnnotatedBeanDefinition beanDefinition) {
                return true;
            }
        };
        scanner.addIncludeFilter(new RegexPatternTypeFilter(java.util.regex.Pattern.compile(
                "com\\.sportconnect\\..*\\.(entity|dto|outbox)\\..*|com\\.sportconnect\\.common\\.dto\\..*")));

        List<String> offenders = new ArrayList<>();
        int scanned = 0;
        for (var definition : scanner.findCandidateComponents("com.sportconnect")) {
            Class<?> type = ClassUtils.forName(definition.getBeanClassName(), getClass().getClassLoader());
            scanned++;
            for (Field field : type.getDeclaredFields()) {
                if (field.getType() == LocalDateTime.class) {
                    offenders.add(type.getName() + "." + field.getName());
                }
            }
        }

        assertThat(scanned).as("the scan found the entity and DTO classes (a wrong pattern would pass vacuously)").isGreaterThan(100);
        assertThat(ApiResponse.class.getDeclaredField("timestamp").getType()).as("the envelope's timestamp").isEqualTo(java.time.Instant.class);
        assertThat(offenders).as("fields typed LocalDateTime in an entity or an API DTO: use Instant over timestamptz").isEmpty();
    }
}
