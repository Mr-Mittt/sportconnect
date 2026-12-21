package com.sportconnect.integration;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.config.BeanDefinition;
import org.springframework.context.annotation.ClassPathScanningCandidateComponentProvider;
import org.springframework.core.type.filter.AssignableTypeFilter;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.Repository;

import java.lang.reflect.Method;
import java.util.Set;
import java.util.TreeSet;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * The census of every query in the app that receives a time zone <em>name</em>, kept as a test (production, 2026-12-21: {@code Asia/Saigon}
 * reached {@code AT TIME ZONE ?} and PostgreSQL on Debian 13 answered {@code time zone "Asia/Saigon" not recognized}; H2 knows every name Java does,
 * so only a guard like this one, or a real PostgreSQL, can see it).
 *
 * <p>Rule: a repository method whose SQL takes a zone name (as {@code AT TIME ZONE} or {@code timezone(}) must be fed a name that went through
 * {@code SqlZoneResolver.toSqlZone}, never the raw {@code ZoneId.getId()} of what the client sent. This test fails when a method is added to the list
 * below's complement, so whoever adds one reads this and does the same. Then add the method here.
 */
class TimeZoneQueryCensusTest {

    /** The queries that take a zone name, each fed through {@code SqlZoneResolver} by its one caller in {@code SessionServiceImpl}. */
    private static final Set<String> ROUTED_THROUGH_THE_RESOLVER = Set.of(
            "SessionRepository.findGroupHistoryDateCounts",
            "SessionRepository.findHistoryDateCounts",
            "SessionRepository.findDiscoverDateCounts");

    @Test
    void everyRepositoryQueryThatTakesAZoneNameIsOnTheRoutedList() throws Exception {
        ClassPathScanningCandidateComponentProvider scanner = new ClassPathScanningCandidateComponentProvider(false) {
            @Override
            protected boolean isCandidateComponent(org.springframework.beans.factory.annotation.AnnotatedBeanDefinition definition) {
                return definition.getMetadata().isInterface();
            }
        };
        scanner.addIncludeFilter(new AssignableTypeFilter(Repository.class));

        Set<String> found = new TreeSet<>();
        int repositories = 0;
        for (BeanDefinition definition : scanner.findCandidateComponents("com.sportconnect")) {
            Class<?> repository = Class.forName(definition.getBeanClassName());
            repositories++;
            for (Method method : repository.getDeclaredMethods()) {
                Query query = method.getAnnotation(Query.class);
                if (query == null) {
                    continue;
                }
                String sql = query.value().toLowerCase();
                if (sql.contains("at time zone") || sql.contains("timezone(")) {
                    found.add(repository.getSimpleName() + "." + method.getName());
                }
            }
        }

        assertThat(repositories).as("the scan really found the repositories").isGreaterThan(20);
        assertThat(found)
                .as("A repository query takes a time zone name. Feed it SqlZoneResolver.toSqlZone(zone).getId(), never the raw client zone, "
                        + "then add it to ROUTED_THROUGH_THE_RESOLVER and to the real-database test SqlZoneResolverPostgresTest")
                .isEqualTo(ROUTED_THROUGH_THE_RESOLVER);
    }
}
