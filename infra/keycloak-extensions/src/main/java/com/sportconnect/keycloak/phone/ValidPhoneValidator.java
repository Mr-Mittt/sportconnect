package com.sportconnect.keycloak.phone;

import com.sportconnect.keycloak.ValidatorInput;

import org.keycloak.validate.SimpleValidator;
import org.keycloak.validate.ValidationContext;
import org.keycloak.validate.ValidationError;
import org.keycloak.validate.ValidatorConfig;

/**
 * A41: a phone number the user types must parse (libphonenumber, default region VN, the same rule as the backend's
 * {@code PhoneNumbers} and {@link PhoneRules#toE164}). A blank phone is fine (an email may stand alone; the
 * {@code sc-email-or-phone} validator decides whether something identifies the account). Before A41 a text that did
 * not parse was kept as typed and only failed as an identifier; now it is refused on the register page, on "Update
 * Account Information" and through the admin API, which also stops a user whose stored phone does not parse once, at
 * the next sign-in. Error message key: {@code phoneNumberInvalid}.
 */
public class ValidPhoneValidator implements SimpleValidator {

    public static final String ID = "sc-valid-phone";
    public static final String MESSAGE = "phoneNumberInvalid";

    @Override
    public String getId() {
        return ID;
    }

    @Override
    public ValidationContext validate(Object input, String inputHint, ValidationContext context, ValidatorConfig config) {
        String phone = ValidatorInput.first(input);
        if (phone != null && !phone.isBlank() && PhoneRules.toE164(phone) == null) {
            context.addError(new ValidationError(ID, inputHint, MESSAGE));
        }
        return context;
    }
}
