-- Up Migration
CREATE TABLE parcels (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  token_id u256 UNIQUE,
  land_code text NOT NULL,
  province_code text NOT NULL,
  commune_code text NOT NULL,
  map_sheet_no text NOT NULL,
  parcel_no text NOT NULL,
  area_m2 numeric(14, 2) NOT NULL,
  land_use_code text NOT NULL,
  term_end date,
  boundary_geojson jsonb,
  status parcel_status NOT NULL DEFAULT 'ACTIVE',
  record_version bigint NOT NULL DEFAULT 0,
  record_hash bytes32,
  record_salt bytes32,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX parcels_one_active_per_land_code ON parcels (land_code) WHERE status = 'ACTIVE';

CREATE TABLE parcel_lineage (
  parent_id uuid NOT NULL REFERENCES parcels,
  child_id uuid NOT NULL REFERENCES parcels,
  change_type lineage_change NOT NULL,
  PRIMARY KEY (parent_id, child_id)
);

CREATE TABLE certificates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  parcel_id uuid NOT NULL REFERENCES parcels,
  serial_enc bytea NOT NULL,
  serial_hmac bytes32 NOT NULL UNIQUE,
  registry_no text NOT NULL,
  issued_on date NOT NULL,
  issued_by uuid NOT NULL REFERENCES organizations,
  cert_hash bytes32 NOT NULL,
  salt bytes32 NOT NULL,
  is_current boolean NOT NULL DEFAULT true,
  superseded_at timestamptz
);
CREATE UNIQUE INDEX certificates_one_current_per_parcel ON certificates (parcel_id) WHERE is_current;

CREATE TABLE holdings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  parcel_id uuid NOT NULL REFERENCES parcels,
  party_id uuid NOT NULL REFERENCES parties,
  is_representative boolean NOT NULL DEFAULT false,
  form holding_form NOT NULL,
  share numeric(10, 9),
  valid_from timestamptz NOT NULL,
  valid_to timestamptz,
  tx_hash hex32,
  CONSTRAINT holdings_share_only_when_shared CHECK ((form = 'SHARED') = (share IS NOT NULL)),
  CONSTRAINT holdings_share_range CHECK (share IS NULL OR (share > 0 AND share <= 1)),
  CONSTRAINT holdings_no_overlap EXCLUDE USING gist (
    parcel_id WITH =, party_id WITH =, tstzrange(valid_from, valid_to) WITH &&
  )
);
CREATE UNIQUE INDEX holdings_one_current_representative ON holdings (parcel_id)
  WHERE is_representative AND valid_to IS NULL;

-- Checked at commit so a transfer can close old holdings and open new ones in any order.
CREATE FUNCTION assert_parcel_holdings(target uuid) RETURNS void LANGUAGE plpgsql AS $$
DECLARE
  forms integer;
  holders integer;
  total numeric;
  current_form holding_form;
BEGIN
  SELECT count(DISTINCT form), count(*), sum(share), min(form)
    INTO forms, holders, total, current_form
    FROM holdings WHERE parcel_id = target AND valid_to IS NULL;
  IF holders = 0 THEN
    RETURN;
  END IF;
  IF forms > 1 THEN
    RAISE EXCEPTION 'Parcel % mixes holding forms', target
      USING ERRCODE = 'check_violation', CONSTRAINT = 'holdings_one_form_per_parcel';
  END IF;
  IF current_form = 'SOLE' AND holders > 1 THEN
    RAISE EXCEPTION 'Parcel % is SOLE but has % holders', target, holders
      USING ERRCODE = 'check_violation', CONSTRAINT = 'holdings_sole_has_one_holder';
  END IF;
  IF current_form = 'SHARED' AND total <> 1 THEN
    RAISE EXCEPTION 'Shares of parcel % sum to %, not 1', target, total
      USING ERRCODE = 'check_violation', CONSTRAINT = 'holdings_shares_sum_to_one';
  END IF;
END $$;

CREATE FUNCTION check_holdings_at_commit() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP <> 'INSERT' THEN
    PERFORM assert_parcel_holdings(OLD.parcel_id);
  END IF;
  IF TG_OP <> 'DELETE' AND (TG_OP = 'INSERT' OR NEW.parcel_id <> OLD.parcel_id) THEN
    PERFORM assert_parcel_holdings(NEW.parcel_id);
  END IF;
  RETURN NULL;
END $$;

CREATE CONSTRAINT TRIGGER holdings_consistent_per_parcel
  AFTER INSERT OR UPDATE OR DELETE ON holdings
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION check_holdings_at_commit();

CREATE TABLE change_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind change_kind NOT NULL,
  parcel_id uuid REFERENCES parcels,
  to_party_id uuid REFERENCES parties,
  payload jsonb NOT NULL,
  legal_basis_doc uuid NOT NULL REFERENCES documents,
  status change_status NOT NULL DEFAULT 'DRAFT',
  proposer_id uuid NOT NULL REFERENCES users,
  approver_id uuid REFERENCES users,
  review_note text,
  onchain_proposal_id u256 UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  decided_at timestamptz,
  CONSTRAINT change_requests_approver_differs CHECK (approver_id IS NULL OR approver_id <> proposer_id)
);

CREATE TABLE restrictions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  parcel_id uuid NOT NULL REFERENCES parcels,
  kind restriction_kind NOT NULL,
  -- The four LandRegistry BLOCKING_FLAGS; MORTGAGE and INFO_* do not block on their own.
  is_blocking boolean NOT NULL GENERATED ALWAYS AS (
    kind IN ('DISPUTE', 'SEIZURE', 'INJUNCTION', 'RECOVERY_DECISION')
  ) STORED,
  mortgagee_org_id uuid REFERENCES organizations,
  secured_amount vnd,
  basis_no text NOT NULL,
  basis_doc uuid NOT NULL REFERENCES documents,
  issued_by uuid NOT NULL REFERENCES organizations,
  imposed_at timestamptz NOT NULL,
  imposed_by uuid NOT NULL REFERENCES users,
  imposed_tx hex32,
  lift_requested_doc uuid REFERENCES documents,
  lift_requested_by uuid REFERENCES users,
  lifted_at timestamptz,
  lifted_by uuid REFERENCES users,
  lift_basis_doc uuid REFERENCES documents,
  lifted_tx hex32,
  CONSTRAINT restrictions_mortgagee_iff_mortgage CHECK ((kind = 'MORTGAGE') = (mortgagee_org_id IS NOT NULL)),
  CONSTRAINT restrictions_lift_has_basis CHECK ((lifted_at IS NULL) = (lift_basis_doc IS NULL))
);
CREATE UNIQUE INDEX restrictions_one_open_per_kind ON restrictions (parcel_id, kind)
  WHERE lifted_at IS NULL;

-- Down Migration
DROP TABLE restrictions, change_requests;
DROP TRIGGER holdings_consistent_per_parcel ON holdings;
DROP FUNCTION check_holdings_at_commit(), assert_parcel_holdings(uuid);
DROP TABLE holdings, certificates, parcel_lineage, parcels;
