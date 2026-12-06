package com.sportconnect.common.id;

import org.hibernate.annotations.IdGeneratorType;

import java.lang.annotation.Retention;
import java.lang.annotation.Target;

import static java.lang.annotation.ElementType.FIELD;
import static java.lang.annotation.ElementType.METHOD;
import static java.lang.annotation.RetentionPolicy.RUNTIME;

/**
 * C11: put on an entity's {@code @Id} field in place of {@code @GeneratedValue}: the application assigns a
 * {@link SnowflakeIds Snowflake id} before the insert. Existing rows keep their ids (the new ones are far
 * larger, so they sort after). A response that sends such an id to the client must write it as a JSON string
 * (it is above JavaScript's safe integer range): {@code ToStringSerializer}.
 */
@IdGeneratorType(SnowflakeIdGenerator.class)
@Retention(RUNTIME)
@Target({FIELD, METHOD})
public @interface SnowflakeId {
}
