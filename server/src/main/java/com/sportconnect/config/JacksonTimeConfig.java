package com.sportconnect.config;

import com.fasterxml.jackson.core.JsonGenerator;
import com.fasterxml.jackson.databind.SerializerProvider;
import com.fasterxml.jackson.databind.ser.std.StdSerializer;
import java.io.IOException;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import org.springframework.boot.autoconfigure.jackson.Jackson2ObjectMapperBuilderCustomizer;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/**
 * C13 slice 1, a stop-gap: every {@link LocalDateTime} the API writes is an instant ({@code "...Z"}).
 *
 * <p>The columns behind these fields are still {@code timestamp without time zone}, but every value in them is UTC
 * (the JVM's default zone is pinned to UTC in {@code SportConnectApplication.main()} and Hibernate's
 * {@code jdbc.time_zone} is UTC). Jackson used to write them as {@code "2026-11-13T07:15:49.68"}, with no zone, which a
 * browser reads as <em>local</em> time: a post made just now showed as 7 hours old in UTC+7. Saying "this is UTC" in the
 * JSON is what the value always was.
 *
 * <p>It is a stop-gap because the columns and the Java types stay zone-less until the later slices of C13 turn each
 * domain's entities and DTOs into {@code Instant} over {@code timestamptz}. The last slice removes this class: a type that
 * is already an {@code Instant} never reaches it. A request body is not touched here (a {@code LocalDateTime} read from a
 * client keeps its own parsing).
 */
@Configuration
public class JacksonTimeConfig {

    @Bean
    public Jackson2ObjectMapperBuilderCustomizer localDateTimeAsUtcInstant() {
        return builder -> builder.serializerByType(LocalDateTime.class, new UtcInstantSerializer());
    }

    /** Writes the local date time as the instant it is in UTC, e.g. {@code 2026-11-13T07:15:49.680Z}. */
    static final class UtcInstantSerializer extends StdSerializer<LocalDateTime> {

        UtcInstantSerializer() {
            super(LocalDateTime.class);
        }

        @Override
        public void serialize(LocalDateTime value, JsonGenerator generator, SerializerProvider provider) throws IOException {
            generator.writeString(DateTimeFormatter.ISO_INSTANT.format(value.toInstant(ZoneOffset.UTC)));
        }
    }
}
