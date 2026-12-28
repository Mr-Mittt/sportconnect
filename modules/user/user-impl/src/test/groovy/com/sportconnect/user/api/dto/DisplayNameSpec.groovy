package com.sportconnect.user.api.dto

import spock.lang.Specification
import spock.lang.Unroll

class DisplayNameSpec extends Specification {

    @Unroll
    def "ofNames(#first, #last) is #expected"() {
        expect:
        DisplayName.ofNames(first, last) == expected

        where:
        first   | last  || expected
        "Jane"  | "Doe" || "Jane Doe"
        "Jane"  | null  || "Jane"
        "Jane"  | ""    || "Jane"
        "Jane"  | "  "  || "Jane"
        null    | "Doe" || "Doe"
        " Jane "| " Doe "|| "Jane Doe"
        null    | null  || null
        ""      | "  "  || null
    }

    def "UserResponse shows the first name alone, not the username or email, when there is no last name"() {
        given:
        def user = UserResponse.builder().firstName("Jane").username("jane@example.com").email("jane@example.com").build()

        expect:
        user.getFullName() == "Jane"
    }

    def "UserResponse falls back to username, then email, when there is no name at all"() {
        expect:
        UserResponse.builder().username("jane").email("jane@example.com").build().getFullName() == "jane"
        UserResponse.builder().email("jane@example.com").build().getFullName() == "jane@example.com"
    }
}
