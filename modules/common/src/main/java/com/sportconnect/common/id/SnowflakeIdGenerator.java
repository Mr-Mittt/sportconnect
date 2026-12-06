package com.sportconnect.common.id;

import org.hibernate.engine.spi.SharedSessionContractImplementor;
import org.hibernate.id.IdentifierGenerator;

/**
 * C11: Hibernate's hook for {@link SnowflakeId}: assigns the id before the insert, from the one shared
 * {@link SnowflakeIds} counter of this server instance. An entity that already has an id (an update through
 * {@code save}) is not given a new one, because Hibernate only calls the generator for a new entity.
 */
public class SnowflakeIdGenerator implements IdentifierGenerator {

    @Override
    public Object generate(SharedSessionContractImplementor session, Object object) {
        return SnowflakeIds.shared().next();
    }
}
