package com.sportconnect.user.api.dto;

/**
 * The one rule for the name shown for a person: the first and last name joined, whichever of the two exists. A person
 * with a first name only (the realm requires the first name, the last name is optional) shows that first name, never
 * their username or email. The callers add their own fallback for "no name at all".
 */
public final class DisplayName {

    private DisplayName() {
    }

    /**
     * @return the trimmed first and last name joined by one space; only the one that is present when the other is
     *         null or blank; {@code null} when neither is
     */
    public static String ofNames(String firstName, String lastName) {
        String first = firstName == null ? "" : firstName.trim();
        String last = lastName == null ? "" : lastName.trim();
        String joined = (first + " " + last).trim();
        return joined.isEmpty() ? null : joined;
    }
}
