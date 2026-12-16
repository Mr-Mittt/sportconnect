package com.sportconnect.keycloak.phone

import java.util.stream.Stream

import org.keycloak.models.KeycloakContext
import org.keycloak.models.KeycloakSession
import org.keycloak.models.RealmModel
import org.keycloak.models.UserModel
import org.keycloak.models.UserProvider
import org.keycloak.userprofile.AttributeContext
import org.keycloak.userprofile.Attributes
import org.keycloak.userprofile.UserProfileAttributeValidationContext
import org.keycloak.validate.ValidatorConfig
import spock.lang.Specification

class ValidatorsSpec extends Specification {

    KeycloakSession session = Mock()
    KeycloakContext keycloakContext = Mock()
    RealmModel realm = Mock()
    UserProvider users = Mock()
    Attributes attributes = Mock()

    def setup() {
        session.getContext() >> keycloakContext
        keycloakContext.getRealm() >> realm
        session.users() >> users
    }

    private UserProfileAttributeValidationContext contextFor(UserModel editing) {
        def entry = new AbstractMap.SimpleEntry<String, List<String>>("phoneNumber", ["x"])
        new UserProfileAttributeValidationContext(new AttributeContext(null, session, entry, editing, null, attributes))
    }

    private UserModel user(String id) {
        UserModel u = Mock()
        u.getId() >> id
        u
    }

    def "a phone held by another account is refused, in any spelling"() {
        given:
        def other = user("other")
        def ctx = contextFor(null)

        when:
        def result = new UniquePhoneValidator().validate(typed, "phoneNumber", ctx, ValidatorConfig.EMPTY)

        then:
        1 * users.searchForUserByUserAttributeStream(realm, "phoneNumber", "+84901234567") >> Stream.of(other)
        !result.isValid()
        result.errors.first().message == "phoneNumberAlreadyUsed"

        where:
        typed << ["0901234567", "+84 901 234 567", ["0901234567"]]
    }

    def "the user being edited is not a clash with themself"() {
        given:
        def me = user("me")
        def ctx = contextFor(me)

        when:
        def result = new UniquePhoneValidator().validate("0901234567", "phoneNumber", ctx, ValidatorConfig.EMPTY)

        then:
        1 * users.searchForUserByUserAttributeStream(realm, "phoneNumber", "+84901234567") >> Stream.of(me)
        result.isValid()
    }

    def "a phone that does not parse is refused with phoneNumberInvalid (A41)"() {
        when:
        def result = new ValidPhoneValidator().validate(typed, "phoneNumber", contextFor(null), ValidatorConfig.EMPTY)

        then:
        !result.isValid()
        result.errors.first().message == "phoneNumberInvalid"

        where:
        typed << ["555-0100", "ext-12", "  abc  ", ["12"], "0901"]
    }

    def "a phone that parses, a blank one and none are not refused as invalid (A41)"() {
        when:
        def result = new ValidPhoneValidator().validate(typed, "phoneNumber", contextFor(null), ValidatorConfig.EMPTY)

        then:
        result.isValid()

        where:
        typed << ["0901234567", "+84901234567", " 0901 234 567 ", null, "", "  ", []]
    }

    def "the unique check skips a phone that does not parse, so one bad phone shows one error (A41)"() {
        when:
        def result = new UniquePhoneValidator().validate("  ext-12 ", "phoneNumber", contextFor(null), ValidatorConfig.EMPTY)

        then:
        0 * users._
        result.isValid()
    }

    def "no phone is nothing to compare"() {
        when:
        def result = new UniquePhoneValidator().validate(typed, "phoneNumber", contextFor(null), ValidatorConfig.EMPTY)

        then:
        0 * users._
        result.isValid()

        where:
        typed << [null, "", "  ", []]
    }

    def "email or phone: an email, a usable phone or both pass; an unusable phone alone and nothing fail"() {
        given:
        attributes.getFirst("email") >> email
        attributes.getFirst("phoneNumber") >> phone

        when:
        def result = new EmailOrPhoneValidator().validate(null, "email", contextFor(null), ValidatorConfig.EMPTY)

        then:
        result.isValid() == valid
        valid || result.errors.first().message == "emailOrPhoneRequired"

        where:
        email   | phone        | valid
        "a@b.c" | null         | true
        null    | "0901234567" | true
        "a@b.c" | "0901234567" | true
        "a@b.c" | "ext-12"     | true
        null    | "ext-12"     | false
        null    | null         | false
        ""      | " "          | false
    }
}
