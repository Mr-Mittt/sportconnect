package com.sportconnect.group.service;

import com.sportconnect.common.exception.BadRequestException;

import java.util.Map;

/**
 * B37: the pure rules for the Treasurer's text payment details, so they can be tested without a database. A value is trimmed and a
 * blank one is nothing ({@code null}). The three single-line fields turn every run of whitespace (line breaks included) into one
 * space; the note keeps its line breaks (CRLF becomes LF, runs of blank lines are not squeezed). The limit counts the cleaned text.
 */
final class GroupFundPaymentText {

    static final String BANK_NAME = "bankName";
    static final String ACCOUNT_NUMBER = "accountNumber";
    static final String ACCOUNT_HOLDER = "accountHolder";
    static final String NOTE = "note";

    static final int BANK_NAME_MAX = 100;
    static final int ACCOUNT_NUMBER_MAX = 50;
    static final int ACCOUNT_HOLDER_MAX = 100;
    static final int NOTE_MAX = 500;

    private GroupFundPaymentText() {
    }

    /** A single-line field: trimmed, whitespace runs (and line breaks) become one space, blank is null. */
    static String singleLine(String field, String value, int max) {
        if (value == null) {
            return null;
        }
        return limited(field, value.trim().replaceAll("\\s+", " "), max);
    }

    /** The note: trimmed, line endings normalised to LF, blank is null. */
    static String multiLine(String field, String value, int max) {
        if (value == null) {
            return null;
        }
        return limited(field, value.replace("\r\n", "\n").replace('\r', '\n').trim(), max);
    }

    private static String limited(String field, String cleaned, int max) {
        if (cleaned.isEmpty()) {
            return null;
        }
        if (cleaned.length() > max) {
            throw new BadRequestException("GROUP_FUND_PAYMENT_FIELD_TOO_LONG",
                    "The " + field + " is longer than " + max + " characters", Map.of("field", field, "max", max));
        }
        return cleaned;
    }
}
