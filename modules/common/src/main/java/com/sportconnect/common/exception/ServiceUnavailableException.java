package com.sportconnect.common.exception;

import java.util.Map;

/**
 * A dependency this request cannot do without (Keycloak, or the store behind a short-lived ticket) is not answering, so
 * the request was neither done nor refused on its merits and may be retried. Mapped to HTTP 503 by
 * {@link GlobalExceptionHandler}; the client treats it like the framework's own 503 ({@code SERVICE_UNAVAILABLE}).
 * Added by A26.
 */
public class ServiceUnavailableException extends RuntimeException implements CodedException {

    public static final String CODE = "SERVICE_UNAVAILABLE";

    private final String errorCode;

    public ServiceUnavailableException(String message) {
        this(CODE, message, null);
    }

    public ServiceUnavailableException(String message, Throwable cause) {
        this(CODE, message, cause);
    }

    /**
     * Coded variant (MEDIA-1): a module that has its own 503 reason (the storage is down, the module is busy) names it, so the client
     * can show its own copy and decide whether to wait. The two constructors above keep the generic {@link #CODE}.
     *
     * @param errorCode registered {@code <DOMAIN>_<REASON>} code, see {@code ERROR_CODES.md}
     * @param message   English fallback text
     * @param cause     the underlying failure; may be {@code null}
     */
    public ServiceUnavailableException(String errorCode, String message, Throwable cause) {
        super(message, cause);
        this.errorCode = errorCode;
    }

    @Override
    public String getErrorCode() {
        return errorCode;
    }

    @Override
    public Map<String, Object> getErrorParams() {
        return null;
    }
}
