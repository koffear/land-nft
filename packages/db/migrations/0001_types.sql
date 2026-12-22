-- Up Migration
CREATE EXTENSION IF NOT EXISTS btree_gist;

-- Hashes, HMACs and salts. Prompt 7.3 rule 12: every hash column is exactly 32 bytes.
CREATE DOMAIN bytes32 AS bytea CONSTRAINT bytes32_length CHECK (octet_length(VALUE) = 32);
-- `vnd` in prompt 7: whole đồng, never negative.
CREATE DOMAIN vnd AS numeric(18, 0) CONSTRAINT vnd_not_negative CHECK (VALUE >= 0);
-- `u256` in prompt 7: an unsigned 256-bit chain integer.
CREATE DOMAIN u256 AS numeric(78, 0) CONSTRAINT u256_range CHECK (
  VALUE >= 0 AND VALUE < 115792089237316195423570985008687907853269984665640564039457584007913129639936
);
-- `tx` in prompt 7, also used for block hashes: 0x and 64 lowercase hex digits.
CREATE DOMAIN hex32 AS char(66) CONSTRAINT hex32_format CHECK (VALUE ~ '^0x[0-9a-f]{64}$');
CREATE DOMAIN evm_address AS char(42) CONSTRAINT evm_address_lowercase CHECK (VALUE ~ '^0x[0-9a-f]{40}$');

CREATE TYPE organization_kind AS ENUM (
  'LAND_OFFICE', 'NOTARY', 'TAX', 'BANK', 'COURT_ENFORCEMENT', 'ARBITRATION', 'OPERATOR'
);
CREATE TYPE party_kind AS ENUM ('CITIZEN', 'ORGANIZATION', 'OVERSEAS_VN', 'FOREIGN_ORG');
CREATE TYPE user_status AS ENUM ('PENDING', 'ACTIVE', 'SUSPENDED', 'CLOSED');
CREATE TYPE verification_method AS ENUM ('VNEID', 'CCCD_CHIP', 'COUNTER');
CREATE TYPE verification_result AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'EXPIRED');
CREATE TYPE wallet_custody AS ENUM ('SELF', 'MPC', 'HSM');
CREATE TYPE wallet_recovery_status AS ENUM ('WAITING', 'OBJECTED', 'READY', 'COMPLETED', 'CANCELLED');
CREATE TYPE parcel_status AS ENUM ('ACTIVE', 'RETIRED');
CREATE TYPE lineage_change AS ENUM ('SPLIT', 'MERGE');
CREATE TYPE holding_form AS ENUM ('SOLE', 'JOINT', 'SHARED');
CREATE TYPE signature_status AS ENUM ('NONE', 'VALID', 'INVALID');
-- Same order as LandRegistry.ChangeKind (W04).
CREATE TYPE change_kind AS ENUM ('MINT', 'UPDATE_RECORD', 'TRANSFER_NON_SALE', 'WALLET_RECOVERY', 'RETIRE');
CREATE TYPE change_status AS ENUM ('DRAFT', 'SUBMITTED', 'APPROVED', 'REJECTED', 'ONCHAIN_CONFIRMED');
-- The seven LandRegistry flags, in bit order (W04).
CREATE TYPE restriction_kind AS ENUM (
  'DISPUTE', 'SEIZURE', 'INJUNCTION', 'RECOVERY_DECISION', 'MORTGAGE', 'INFO_PLANNING', 'INFO_RECOVERY_NOTICE'
);
CREATE TYPE listing_status AS ENUM ('OPEN', 'PAUSED', 'MATCHED', 'CLOSED');
-- LandEscrow.State with DRAFT in place of NONE (W04).
CREATE TYPE deal_state AS ENUM (
  'DRAFT', 'CREATED', 'DEPOSITED', 'FUNDED', 'NOTARIZED', 'TAX_NOTICED', 'TAX_PAID', 'REGISTERING',
  'SETTLED', 'REFUNDED', 'DISPUTED'
);
CREATE TYPE deal_party_role AS ENUM ('SELLER', 'BUYER', 'CO_HOLDER', 'CO_BUYER');
CREATE TYPE lock_purpose AS ENUM ('DEPOSIT', 'BALANCE', 'SELLER_TAX', 'BUYER_FEE');
CREATE TYPE lock_status AS ENUM ('REQUESTED', 'LOCKED', 'RELEASED', 'FAILED');
CREATE TYPE payout_beneficiary AS ENUM ('SELLER', 'LENDER', 'TREASURY', 'BUYER_REFUND');
CREATE TYPE payout_status AS ENUM ('PENDING', 'SENT', 'CONFIRMED', 'FAILED');
CREATE TYPE notarization_kind AS ENUM ('TRANSFER_CONTRACT', 'CANCELLATION');
CREATE TYPE notarization_form AS ENUM ('PAPER', 'E_DIRECT', 'E_ONLINE');
CREATE TYPE tax_obligation AS ENUM ('PIT', 'REGISTRATION_FEE', 'OTHER');
CREATE TYPE tax_payer_role AS ENUM ('SELLER', 'BUYER');
CREATE TYPE registration_result AS ENUM ('PROCESSING', 'REGISTERED', 'REJECTED');
CREATE TYPE dispute_outcome AS ENUM ('RESUME', 'SPLIT');
CREATE TYPE reconciliation_scope AS ENUM (
  'HOLDER', 'RESTRICTION', 'BANK_BALANCE', 'RECORD_HASH', 'UNMATCHED_EVENT'
);
-- Not listed in prompt 7.2; values recorded in DECISIONS.
CREATE TYPE outbox_status AS ENUM ('PENDING', 'SENT', 'CONFIRMED', 'FAILED');
CREATE TYPE subject_request_kind AS ENUM ('ACCESS', 'CORRECTION', 'DELETION', 'RESTRICTION', 'OBJECTION');
CREATE TYPE subject_request_status AS ENUM ('OPEN', 'IN_PROGRESS', 'COMPLETED', 'REJECTED');
CREATE TYPE aml_alert_status AS ENUM ('OPEN', 'DISMISSED', 'REPORTED');

-- Down Migration
DROP TYPE aml_alert_status, subject_request_status, subject_request_kind, outbox_status,
  reconciliation_scope, dispute_outcome, registration_result, tax_payer_role, tax_obligation,
  notarization_form, notarization_kind, payout_status, payout_beneficiary, lock_status, lock_purpose,
  deal_party_role, deal_state, listing_status, restriction_kind, change_status, change_kind,
  signature_status, holding_form, lineage_change, parcel_status, wallet_recovery_status,
  wallet_custody, verification_result, verification_method, user_status, party_kind,
  organization_kind;
DROP DOMAIN evm_address, hex32, u256, vnd, bytes32;
