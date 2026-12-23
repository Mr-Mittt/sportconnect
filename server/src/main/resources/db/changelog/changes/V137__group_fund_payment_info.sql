-- B37: the group fund Treasurer's payment details (a bank QR picture, bank name, account number, holder, note, and who set them last).
-- Seven nullable columns on group_funds: one set per fund, written by the Treasurer, read with the fund, never queried alone, overwritten
-- or cleared in place (nothing grows, no retention rule). payment_qr_media_id and payment_updated_by are plain ids, no foreign key
-- (media and user are other domains). Nothing is backfilled: a fund starts with no details.
ALTER TABLE group_funds ADD COLUMN payment_qr_media_id UUID;
ALTER TABLE group_funds ADD COLUMN payment_bank_name VARCHAR(100);
ALTER TABLE group_funds ADD COLUMN payment_account_number VARCHAR(50);
ALTER TABLE group_funds ADD COLUMN payment_account_holder VARCHAR(100);
ALTER TABLE group_funds ADD COLUMN payment_note VARCHAR(500);
ALTER TABLE group_funds ADD COLUMN payment_updated_by UUID;
ALTER TABLE group_funds ADD COLUMN payment_updated_at TIMESTAMP WITH TIME ZONE;
