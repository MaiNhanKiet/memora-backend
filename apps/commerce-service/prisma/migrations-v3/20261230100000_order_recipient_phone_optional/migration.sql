-- A phone number is optional contact data (docs/plans/active/ordering-v3.md, section 3). NULL: the
-- customer left none. The CHECK that it is not empty stays.
ALTER TABLE ordering.orders ALTER COLUMN recipient_phone DROP NOT NULL;
