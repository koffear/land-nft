-- Up Migration
CREATE TABLE listings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  parcel_id uuid NOT NULL REFERENCES parcels,
  seller_party_id uuid NOT NULL REFERENCES parties,
  ask_price vnd NOT NULL,
  description text,
  broker_org_id uuid REFERENCES organizations,
  planning_disclosed boolean NOT NULL DEFAULT false,
  status listing_status NOT NULL DEFAULT 'OPEN',
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE deals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  onchain_deal_id u256 UNIQUE,
  parcel_id uuid NOT NULL REFERENCES parcels,
  listing_id uuid REFERENCES listings,
  price vnd NOT NULL,
  deposit vnd NOT NULL,
  fund_by timestamptz NOT NULL,
  notarize_by timestamptz NOT NULL,
  terms_doc uuid REFERENCES documents,
  terms_hash bytes32 UNIQUE,
  state deal_state NOT NULL DEFAULT 'DRAFT',
  state_before_dispute deal_state,
  buyer_form holding_form,
  lender_org_id uuid REFERENCES organizations,
  lender_payoff vnd,
  release_doc uuid REFERENCES documents,
  release_tx hex32,
  created_by uuid NOT NULL REFERENCES users,
  created_at timestamptz NOT NULL DEFAULT now(),
  closed_at timestamptz,
  CONSTRAINT deals_deposit_within_price CHECK (deposit > 0 AND deposit <= price),
  CONSTRAINT deals_fund_before_notarize CHECK (fund_by < notarize_by),
  CONSTRAINT deals_terms_after_draft CHECK (state = 'DRAFT' OR (terms_doc IS NOT NULL AND terms_hash IS NOT NULL)),
  -- The mortgage release commitment: payoff, release document and its transaction arrive together.
  CONSTRAINT deals_release_complete CHECK (
    (lender_payoff IS NULL) = (release_doc IS NULL) AND (release_doc IS NULL) = (release_tx IS NULL)
  )
);
-- The parcel stays locked on chain from deposit until the deal closes, also while disputed.
CREATE UNIQUE INDEX deals_one_locked_per_parcel ON deals (parcel_id)
  WHERE state IN ('DEPOSITED', 'FUNDED', 'NOTARIZED', 'TAX_NOTICED', 'TAX_PAID', 'REGISTERING', 'DISPUTED');

CREATE TABLE deal_parties (
  deal_id uuid NOT NULL REFERENCES deals,
  party_id uuid NOT NULL REFERENCES parties,
  role deal_party_role NOT NULL,
  must_consent boolean NOT NULL DEFAULT false,
  consented_at timestamptz,
  consent_signature bytea,
  buyer_share numeric(10, 9),
  PRIMARY KEY (deal_id, party_id, role)
);

CREATE TABLE deal_transitions (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  deal_id uuid NOT NULL REFERENCES deals,
  from_state deal_state,
  to_state deal_state NOT NULL,
  actor_id uuid REFERENCES users,
  evidence_doc uuid REFERENCES documents,
  tx_hash hex32,
  at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE bank_locks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  deal_id uuid NOT NULL REFERENCES deals,
  bank_org_id uuid NOT NULL REFERENCES organizations,
  party_id uuid NOT NULL REFERENCES parties,
  purpose lock_purpose NOT NULL,
  amount vnd NOT NULL,
  bank_ref text NOT NULL,
  account_enc bytea NOT NULL,
  status lock_status NOT NULL DEFAULT 'REQUESTED',
  locked_at timestamptz,
  released_at timestamptz,
  lock_tx hex32,
  CONSTRAINT bank_locks_bank_ref_unique UNIQUE (bank_org_id, bank_ref)
);

CREATE TABLE payouts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  deal_id uuid NOT NULL REFERENCES deals,
  bank_org_id uuid NOT NULL REFERENCES organizations,
  beneficiary payout_beneficiary NOT NULL,
  amount vnd NOT NULL,
  bank_ref text,
  burn_tx hex32,
  status payout_status NOT NULL DEFAULT 'PENDING',
  created_at timestamptz NOT NULL DEFAULT now(),
  confirmed_at timestamptz,
  CONSTRAINT payouts_bank_ref_unique UNIQUE (bank_org_id, bank_ref)
);

CREATE TABLE notarizations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  deal_id uuid NOT NULL REFERENCES deals,
  notary_org_id uuid NOT NULL REFERENCES organizations,
  notary_user_id uuid NOT NULL REFERENCES users,
  kind notarization_kind NOT NULL,
  notarial_no text NOT NULL,
  form notarization_form NOT NULL,
  document_id uuid NOT NULL REFERENCES documents,
  notarized_at timestamptz NOT NULL,
  tx_hash hex32,
  CONSTRAINT notarizations_notarial_no_unique UNIQUE (notary_org_id, notarial_no),
  CONSTRAINT notarizations_one_per_kind UNIQUE (deal_id, kind)
);

CREATE TABLE legal_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL,
  citation text NOT NULL,
  params jsonb NOT NULL,
  effective daterange NOT NULL,
  reviewed_by uuid REFERENCES users,
  CONSTRAINT legal_rules_no_overlap EXCLUDE USING gist (code WITH =, effective WITH &&)
);

CREATE TABLE tax_notices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  deal_id uuid NOT NULL REFERENCES deals,
  tax_org_id uuid NOT NULL REFERENCES organizations,
  obligation tax_obligation NOT NULL,
  payer_role tax_payer_role NOT NULL,
  estimate vnd,
  amount vnd NOT NULL,
  exemption_reason text,
  rule_id uuid REFERENCES legal_rules,
  notice_no text NOT NULL,
  document_id uuid NOT NULL REFERENCES documents,
  due_date date NOT NULL,
  paid_at timestamptz,
  receipt_no text,
  CONSTRAINT tax_notices_notice_no_unique UNIQUE (tax_org_id, notice_no, obligation),
  CONSTRAINT tax_notices_one_per_obligation UNIQUE (deal_id, obligation),
  CONSTRAINT tax_notices_zero_needs_exemption CHECK (amount > 0 OR exemption_reason IS NOT NULL),
  CONSTRAINT tax_notices_payment_complete CHECK ((paid_at IS NULL) = (receipt_no IS NULL))
);

CREATE TABLE registrations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  deal_id uuid NOT NULL UNIQUE REFERENCES deals,
  land_office_id uuid NOT NULL REFERENCES organizations,
  dossier_no text NOT NULL,
  submitted_at timestamptz NOT NULL,
  officer_id uuid NOT NULL REFERENCES users,
  approver_id uuid REFERENCES users,
  result registration_result NOT NULL DEFAULT 'PROCESSING',
  cadastral_entry_no text,
  registered_at timestamptz,
  registry_ref bytes32,
  registry_ref_salt bytes32,
  new_certificate_id uuid REFERENCES certificates,
  reject_reason text,
  reject_doc uuid REFERENCES documents,
  settle_tx hex32,
  CONSTRAINT registrations_dossier_no_unique UNIQUE (land_office_id, dossier_no),
  CONSTRAINT registrations_approver_differs CHECK (approver_id IS NULL OR approver_id <> officer_id),
  CONSTRAINT registrations_registered_complete CHECK (
    result <> 'REGISTERED'
    OR (approver_id IS NOT NULL AND cadastral_entry_no IS NOT NULL AND registered_at IS NOT NULL)
  ),
  CONSTRAINT registrations_rejected_has_reason CHECK (result <> 'REJECTED' OR reject_reason IS NOT NULL)
);

CREATE TABLE disputes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  deal_id uuid NOT NULL REFERENCES deals,
  opened_by uuid NOT NULL REFERENCES parties,
  claim_doc uuid NOT NULL REFERENCES documents,
  opened_at timestamptz NOT NULL,
  pending_ruling_doc uuid REFERENCES documents,
  ruling_doc uuid REFERENCES documents,
  ruling_org uuid REFERENCES organizations,
  outcome dispute_outcome,
  seller_share vnd,
  ruling_tx hex32,
  closed_at timestamptz
);

-- Allowed moves: the LandEscrow table in prompt 6.4 plus DRAFT -> CREATED. Leaving DISPUTED is
-- checked separately because it depends on the state the dispute interrupted.
CREATE FUNCTION is_allowed_deal_transition(from_state deal_state, to_state deal_state)
RETURNS boolean LANGUAGE sql IMMUTABLE AS $$
  SELECT (from_state, to_state) IN (
    ('DRAFT', 'CREATED'),
    ('CREATED', 'DEPOSITED'), ('CREATED', 'REFUNDED'),
    ('DEPOSITED', 'FUNDED'), ('DEPOSITED', 'REFUNDED'), ('DEPOSITED', 'DISPUTED'),
    ('FUNDED', 'NOTARIZED'), ('FUNDED', 'REFUNDED'), ('FUNDED', 'DISPUTED'),
    ('NOTARIZED', 'TAX_NOTICED'), ('NOTARIZED', 'TAX_PAID'), ('NOTARIZED', 'REFUNDED'),
    ('NOTARIZED', 'DISPUTED'),
    ('TAX_NOTICED', 'TAX_PAID'), ('TAX_NOTICED', 'REFUNDED'), ('TAX_NOTICED', 'DISPUTED'),
    ('TAX_PAID', 'REGISTERING'), ('TAX_PAID', 'REFUNDED'), ('TAX_PAID', 'DISPUTED'),
    ('REGISTERING', 'SETTLED'), ('REGISTERING', 'REFUNDED')
  )
$$;

CREATE FUNCTION raise_deal_rule(rule text, deal uuid) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Deal % violates %', deal, rule USING ERRCODE = 'check_violation', CONSTRAINT = rule;
END $$;

CREATE FUNCTION enforce_deal_state() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.state = OLD.state THEN
    RETURN NEW;
  END IF;
  -- Every state after DRAFT comes from a LandEscrow event, written by the indexer with its tx.
  IF NEW.state <> 'DRAFT' AND nullif(current_setting('app.tx_hash', true), '') IS NULL THEN
    PERFORM raise_deal_rule('deals_state_needs_tx', NEW.id);
  END IF;
  IF TG_OP = 'INSERT' THEN
    IF NEW.state NOT IN ('DRAFT', 'CREATED') THEN
      PERFORM raise_deal_rule('deals_state_transition', NEW.id);
    END IF;
  ELSIF OLD.state = 'DISPUTED' THEN
    IF NEW.state <> 'REFUNDED' AND NEW.state IS DISTINCT FROM OLD.state_before_dispute THEN
      PERFORM raise_deal_rule('deals_dispute_resolution', NEW.id);
    END IF;
    NEW.state_before_dispute := NULL;
  ELSIF NOT is_allowed_deal_transition(OLD.state, NEW.state) THEN
    PERFORM raise_deal_rule('deals_state_transition', NEW.id);
  END IF;
  IF NEW.state = 'DISPUTED' THEN
    NEW.state_before_dispute := OLD.state;
  END IF;
  IF NEW.state = 'DEPOSITED' THEN
    IF EXISTS (
      SELECT 1 FROM deal_parties WHERE deal_id = NEW.id AND must_consent AND consented_at IS NULL
    ) THEN
      PERFORM raise_deal_rule('deals_deposit_needs_consent', NEW.id);
    END IF;
    IF EXISTS (
      SELECT 1 FROM restrictions WHERE parcel_id = NEW.parcel_id AND is_blocking AND lifted_at IS NULL
    ) THEN
      PERFORM raise_deal_rule('deals_deposit_on_blocked_parcel', NEW.id);
    END IF;
  END IF;
  IF NEW.state = 'SETTLED' AND NOT EXISTS (
    SELECT 1 FROM registrations WHERE deal_id = NEW.id AND result = 'REGISTERED'
  ) THEN
    PERFORM raise_deal_rule('deals_settle_needs_registration', NEW.id);
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER deals_enforce_state BEFORE INSERT OR UPDATE OF state ON deals
  FOR EACH ROW EXECUTE FUNCTION enforce_deal_state();

-- deal_transitions cannot be edited later, so tx, actor and evidence are read from settings the
-- indexer sets in the same transaction (prompt 7.3).
CREATE FUNCTION record_deal_transition() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.state = OLD.state THEN
    RETURN NULL;
  END IF;
  INSERT INTO deal_transitions (deal_id, from_state, to_state, actor_id, evidence_doc, tx_hash)
  VALUES (
    NEW.id,
    CASE WHEN TG_OP = 'UPDATE' THEN OLD.state END,
    NEW.state,
    nullif(current_setting('app.actor_id', true), '')::uuid,
    nullif(current_setting('app.evidence_doc', true), '')::uuid,
    nullif(current_setting('app.tx_hash', true), '')
  );
  RETURN NULL;
END $$;

CREATE TRIGGER deals_record_transition AFTER INSERT OR UPDATE OF state ON deals
  FOR EACH ROW EXECUTE FUNCTION record_deal_transition();

CREATE FUNCTION reject_append_only_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '% is append-only', TG_TABLE_NAME
    USING ERRCODE = 'check_violation', CONSTRAINT = TG_TABLE_NAME || '_append_only';
END $$;

CREATE TRIGGER deal_transitions_append_only BEFORE UPDATE OR DELETE ON deal_transitions
  FOR EACH ROW EXECUTE FUNCTION reject_append_only_change();
CREATE TRIGGER deal_transitions_no_truncate BEFORE TRUNCATE ON deal_transitions
  FOR EACH STATEMENT EXECUTE FUNCTION reject_append_only_change();

-- Down Migration
DROP TABLE disputes, registrations, tax_notices, legal_rules, notarizations, payouts, bank_locks;
DROP TABLE deal_transitions, deal_parties, deals, listings;
DROP FUNCTION reject_append_only_change(), record_deal_transition(), enforce_deal_state(),
  raise_deal_rule(text, uuid), is_allowed_deal_transition(deal_state, deal_state);
