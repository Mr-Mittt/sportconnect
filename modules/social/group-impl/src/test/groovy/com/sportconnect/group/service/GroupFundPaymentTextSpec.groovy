package com.sportconnect.group.service

import com.sportconnect.common.exception.BadRequestException
import spock.lang.Specification

/** B37: the pure rules for the Treasurer's text payment details. */
class GroupFundPaymentTextSpec extends Specification {

    def "a single-line field is trimmed, its whitespace runs and line breaks become one space, and blank is nothing"() {
        expect:
        GroupFundPaymentText.singleLine("bankName", input, 100) == expected

        where:
        input                   | expected
        null                    | null
        ""                      | null
        "   \n\t "              | null
        "  Vietcombank  "       | "Vietcombank"
        "Viet  combank\nHCM"    | "Viet combank HCM"
        "NGUYEN\r\nVAN   A"     | "NGUYEN VAN A"
    }

    def "a single-line field may be exactly its limit and one more is GROUP_FUND_PAYMENT_FIELD_TOO_LONG with the field and the limit"() {
        expect:
        GroupFundPaymentText.singleLine("accountNumber", "1" * 50, 50) == "1" * 50

        when:
        GroupFundPaymentText.singleLine("accountNumber", "1" * 51, 50)

        then:
        def e = thrown(BadRequestException)
        e.errorCode == "GROUP_FUND_PAYMENT_FIELD_TOO_LONG"
        e.errorParams == [field: "accountNumber", max: 50]
    }

    def "the limit counts the cleaned text, not the raw input"() {
        expect: "50 digits padded with spaces and a line break still fit"
        GroupFundPaymentText.singleLine("accountNumber", "  " + "1" * 50 + " \n ", 50) == "1" * 50
    }

    def "the note keeps its line breaks, turns CRLF into LF, is trimmed and blank is nothing"() {
        expect:
        GroupFundPaymentText.multiLine("note", input, 500) == expected

        where:
        input                          | expected
        null                           | null
        "  \n  "                       | null
        "  Transfer message:\r\nGROUP 7\n" | "Transfer message:\nGROUP 7"
        "a\r\n\r\nb"                   | "a\n\nb"
    }

    def "the note limit is 500 and a longer note names the field"() {
        expect:
        GroupFundPaymentText.multiLine("note", "x" * 500, 500) == "x" * 500

        when:
        GroupFundPaymentText.multiLine("note", "x" * 501, 500)

        then:
        def e = thrown(BadRequestException)
        e.errorCode == "GROUP_FUND_PAYMENT_FIELD_TOO_LONG"
        e.errorParams == [field: "note", max: 500]
    }

    def "the published limits are 100, 50, 100 and 500"() {
        expect:
        GroupFundPaymentText.BANK_NAME_MAX == 100
        GroupFundPaymentText.ACCOUNT_NUMBER_MAX == 50
        GroupFundPaymentText.ACCOUNT_HOLDER_MAX == 100
        GroupFundPaymentText.NOTE_MAX == 500
    }
}
