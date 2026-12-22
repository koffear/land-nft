-- Up Migration
CREATE TABLE organizations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind organization_kind NOT NULL,
  name text NOT NULL,
  tax_code text UNIQUE,
  license_no text,
  province_code text,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  display_name text NOT NULL,
  email_enc bytea,
  phone_enc bytea,
  status user_status NOT NULL DEFAULT 'PENDING',
  created_at timestamptz NOT NULL DEFAULT now(),
  last_login_at timestamptz
);

CREATE TABLE documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL,
  storage_uri text NOT NULL,
  content_hash bytes32 NOT NULL,
  salt bytes32 NOT NULL,
  key_id text,
  mime text NOT NULL,
  size_bytes bigint NOT NULL,
  contains_personal_data boolean NOT NULL,
  signature_status signature_status,
  uploaded_by uuid NOT NULL REFERENCES users,
  uploaded_at timestamptz NOT NULL DEFAULT now(),
  retention_until date,
  CONSTRAINT documents_personal_data_encrypted CHECK (NOT contains_personal_data OR key_id IS NOT NULL),
  -- 1 byte to 50 MiB (prompt 7.3 rule 12).
  CONSTRAINT documents_size_limit CHECK (size_bytes BETWEEN 1 AND 52428800)
);

CREATE TABLE parties (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid UNIQUE REFERENCES users,
  kind party_kind NOT NULL,
  -- Random IdentityRegistry id; never derived from personal data.
  identity_ref bytes32 NOT NULL UNIQUE,
  full_name_enc bytea NOT NULL,
  id_number_enc bytea NOT NULL,
  id_number_hmac bytes32 NOT NULL UNIQUE,
  dob_enc bytea,
  address_enc bytea,
  can_receive_land boolean NOT NULL,
  verified_until timestamptz,
  erased_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE identity_verifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  party_id uuid NOT NULL REFERENCES parties,
  method verification_method NOT NULL,
  assurance_level smallint NOT NULL,
  provider_txn_id text NOT NULL,
  result verification_result NOT NULL,
  reviewed_by uuid REFERENCES users,
  verified_at timestamptz NOT NULL,
  CONSTRAINT identity_verifications_provider_txn_unique UNIQUE (method, provider_txn_id)
);

CREATE TABLE wallets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  party_id uuid REFERENCES parties,
  organization_id uuid REFERENCES organizations,
  staff_user_id uuid REFERENCES users,
  address evm_address NOT NULL UNIQUE,
  custody wallet_custody NOT NULL,
  is_current boolean NOT NULL DEFAULT true,
  replaced_by uuid REFERENCES wallets,
  bind_tx hex32,
  bound_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz,
  revoke_reason text,
  CONSTRAINT wallets_owner_is_party_xor_organization CHECK ((party_id IS NULL) <> (organization_id IS NULL)),
  CONSTRAINT wallets_staff_needs_organization CHECK (staff_user_id IS NULL OR organization_id IS NOT NULL)
);
CREATE UNIQUE INDEX wallets_one_current_per_party ON wallets (party_id)
  WHERE is_current AND party_id IS NOT NULL;
CREATE UNIQUE INDEX wallets_one_current_per_staff_in_org ON wallets (organization_id, staff_user_id)
  WHERE is_current AND staff_user_id IS NOT NULL;

CREATE TABLE wallet_recoveries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  party_id uuid NOT NULL REFERENCES parties,
  old_wallet_id uuid NOT NULL REFERENCES wallets,
  new_address evm_address NOT NULL,
  evidence_doc uuid NOT NULL REFERENCES documents,
  status wallet_recovery_status NOT NULL DEFAULT 'WAITING',
  wait_until timestamptz NOT NULL,
  objected_at timestamptz,
  tx_hash hex32,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE roles (
  code text PRIMARY KEY,
  description text NOT NULL,
  -- `Contract.ROLE_NAME` entries; an array because LAND_OFFICER holds several (DECISIONS D07).
  onchain_roles text[] NOT NULL DEFAULT '{}'
);

CREATE TABLE staff_assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users,
  organization_id uuid NOT NULL REFERENCES organizations,
  role_code text NOT NULL REFERENCES roles,
  granted_by uuid REFERENCES users,
  valid_from timestamptz NOT NULL DEFAULT now(),
  valid_to timestamptz
);

-- Down Migration
DROP TABLE staff_assignments, roles, wallet_recoveries, wallets, identity_verifications, parties,
  documents, users, organizations;
