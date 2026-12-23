package com.sportconnect.group.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.UpdateTimestamp;

import java.time.Instant;
import java.util.UUID;

/**
 * B29: a group's fund, one row per group, created by the first enable. {@code balance} is a stored number that only B30's verified
 * tasks move (an atomic SQL update, never read-modify-write in Java); this entity writes it once, from the opening balance.
 */
@Entity
@Table(name = "group_funds")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class GroupFund {

    public static final String VND = "VND";

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "group_id", nullable = false, unique = true, updatable = false)
    private Long groupId;

    @Column(nullable = false)
    private boolean enabled;

    @Column(name = "treasurer_id", nullable = false)
    private UUID treasurerId;

    @Column(nullable = false, updatable = false)
    @Builder.Default
    private String currency = VND;

    @Column(name = "opening_balance", nullable = false, updatable = false)
    private long openingBalance;

    /** Written here only at creation; B30 moves it with an atomic update, so it is never saved back from a stale entity. */
    @Column(nullable = false, updatable = false)
    private long balance;

    /** B37: the Treasurer's payment details. Written only by {@code GroupFundServiceImpl} under the fund row lock. */
    @Column(name = "payment_qr_media_id")
    private UUID paymentQrMediaId;

    @Column(name = "payment_bank_name", length = 100)
    private String paymentBankName;

    @Column(name = "payment_account_number", length = 50)
    private String paymentAccountNumber;

    @Column(name = "payment_account_holder", length = 100)
    private String paymentAccountHolder;

    @Column(name = "payment_note", length = 500)
    private String paymentNote;

    /** Who set the details last (a plain id); the client warns when this is no longer the Treasurer. */
    @Column(name = "payment_updated_by")
    private UUID paymentUpdatedBy;

    @Column(name = "payment_updated_at")
    private Instant paymentUpdatedAt;

    @CreationTimestamp
    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @UpdateTimestamp
    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    @Override
    public boolean equals(Object o) {
        if (this == o) return true;
        if (!(o instanceof GroupFund)) return false;
        GroupFund that = (GroupFund) o;
        return id != null && id.equals(that.getId());
    }

    @Override
    public int hashCode() {
        return getClass().hashCode();
    }
}
