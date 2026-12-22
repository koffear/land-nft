-- Up Migration
-- A treasury payout settles exactly one tax notice; the indexer links them when ObligationPaid arrives
-- and marks the notice paid when FundsPaidOut confirms the payout (prompt 8.3).
ALTER TABLE payouts ADD COLUMN tax_notice_id uuid UNIQUE REFERENCES tax_notices;
ALTER TABLE payouts ADD CONSTRAINT payouts_tax_notice_only_for_treasury
  CHECK ((beneficiary = 'TREASURY') = (tax_notice_id IS NOT NULL));

-- Down Migration
ALTER TABLE payouts DROP COLUMN tax_notice_id;
