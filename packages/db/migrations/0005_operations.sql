-- Up Migration
CREATE TABLE chain_outbox (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  idempotency_key text NOT NULL UNIQUE,
  contract text NOT NULL,
  method text NOT NULL,
  args jsonb NOT NULL,
  status outbox_status NOT NULL DEFAULT 'PENDING',
  tx_hash hex32 UNIQUE,
  attempts integer NOT NULL DEFAULT 0,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE chain_events (
  chain_id bigint NOT NULL,
  tx_hash hex32 NOT NULL,
  log_index integer NOT NULL,
  contract evm_address NOT NULL,
  event_name text NOT NULL,
  args jsonb NOT NULL,
  block_number bigint NOT NULL,
  block_hash hex32 NOT NULL,
  block_time timestamptz NOT NULL,
  processed_at timestamptz,
  PRIMARY KEY (chain_id, tx_hash, log_index)
);

CREATE TABLE sync_state (
  chain_id bigint NOT NULL,
  contract evm_address NOT NULL,
  last_block bigint NOT NULL,
  last_block_hash hex32 NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (chain_id, contract)
);

CREATE TABLE reconciliations (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  scope reconciliation_scope NOT NULL,
  entity_id text,
  db_value text,
  source_value text,
  matched boolean NOT NULL,
  checked_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz,
  resolution text
);

CREATE TABLE data_consents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  party_id uuid NOT NULL REFERENCES parties,
  purpose text NOT NULL,
  recipient text NOT NULL,
  notice_version text NOT NULL,
  granted_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz,
  withdrawn_at timestamptz
);

CREATE TABLE share_grants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  consent_id uuid NOT NULL REFERENCES data_consents,
  parcel_id uuid NOT NULL REFERENCES parcels,
  token_hash bytes32 NOT NULL UNIQUE,
  fields text[] NOT NULL,
  max_views integer NOT NULL,
  views integer NOT NULL DEFAULT 0,
  expires_at timestamptz NOT NULL,
  CONSTRAINT share_grants_views_within_limit CHECK (views >= 0 AND views <= max_views)
);

CREATE TABLE data_subject_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  party_id uuid NOT NULL REFERENCES parties,
  kind subject_request_kind NOT NULL,
  status subject_request_status NOT NULL DEFAULT 'OPEN',
  legal_reason text,
  due_at timestamptz NOT NULL,
  closed_at timestamptz,
  CONSTRAINT data_subject_requests_rejection_has_reason CHECK (status <> 'REJECTED' OR legal_reason IS NOT NULL)
);

CREATE TABLE aml_alerts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  deal_id uuid REFERENCES deals,
  party_id uuid REFERENCES parties,
  rule_code text NOT NULL,
  severity smallint NOT NULL CONSTRAINT aml_alerts_severity_range CHECK (severity BETWEEN 1 AND 3),
  status aml_alert_status NOT NULL DEFAULT 'OPEN',
  handled_by uuid REFERENCES users,
  note text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users,
  template text NOT NULL,
  payload jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  read_at timestamptz
);

-- actor_id and organization_id have no foreign key: the log must outlive the rows it mentions.
CREATE TABLE audit_logs (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  at timestamptz NOT NULL DEFAULT now(),
  actor_id uuid,
  organization_id uuid,
  action text NOT NULL,
  entity text NOT NULL,
  entity_id text NOT NULL,
  purpose text,
  ip inet,
  detail jsonb,
  prev_hash bytes32,
  -- Placeholder only: audit_logs_chain always overwrites it before the row is stored.
  row_hash bytes32 NOT NULL DEFAULT decode(repeat('00', 32), 'hex'),
  -- Only the first row has no predecessor and no row is the predecessor of two: the chain never forks.
  CONSTRAINT audit_logs_linear_chain UNIQUE NULLS NOT DISTINCT (prev_hash)
);

-- UTC text for `at`, so the digest does not depend on the session time zone.
CREATE FUNCTION audit_log_digest(prev bytea, entry audit_logs) RETURNS bytea LANGUAGE sql STABLE AS $$
  SELECT sha256(coalesce(prev, ''::bytea) || convert_to(jsonb_build_object(
    'id', entry.id,
    'at', to_char(entry.at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
    'actor_id', entry.actor_id,
    'organization_id', entry.organization_id,
    'action', entry.action,
    'entity', entry.entity,
    'entity_id', entry.entity_id,
    'purpose', entry.purpose,
    'ip', entry.ip,
    'detail', entry.detail
  )::text, 'UTF8'))
$$;

CREATE FUNCTION chain_audit_log() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  -- Held until commit: the next writer waits, then sees this row as the chain tip.
  PERFORM pg_advisory_xact_lock(hashtext('audit_logs'));
  -- Renumber after the lock: ids taken before it could be out of order, and the tip is found by id.
  NEW.id := nextval(pg_get_serial_sequence('audit_logs', 'id'));
  SELECT row_hash INTO NEW.prev_hash FROM audit_logs ORDER BY id DESC LIMIT 1;
  NEW.row_hash := audit_log_digest(NEW.prev_hash, NEW);
  RETURN NEW;
END $$;

CREATE TRIGGER audit_logs_chain BEFORE INSERT ON audit_logs
  FOR EACH ROW EXECUTE FUNCTION chain_audit_log();
CREATE TRIGGER audit_logs_append_only BEFORE UPDATE OR DELETE ON audit_logs
  FOR EACH ROW EXECUTE FUNCTION reject_append_only_change();
CREATE TRIGGER audit_logs_no_truncate BEFORE TRUNCATE ON audit_logs
  FOR EACH STATEMENT EXECUTE FUNCTION reject_append_only_change();

CREATE TABLE sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users,
  token_hash bytes32 NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz
);

CREATE TABLE auth_nonces (
  nonce_hash bytes32 PRIMARY KEY,
  address evm_address NOT NULL,
  expires_at timestamptz NOT NULL,
  used_at timestamptz
);

CREATE TABLE idempotency_keys (
  actor_id uuid NOT NULL,
  key text NOT NULL,
  request_hash bytes32 NOT NULL,
  response jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  PRIMARY KEY (actor_id, key)
);

-- Public lookup: no names, wallets, prices or restriction kinds. Mortgages stay private;
-- INFO_* entries are warnings the buyer must read (rule 4).
CREATE VIEW public_parcels AS
SELECT
  p.land_code,
  p.province_code,
  p.commune_code,
  p.map_sheet_no,
  p.parcel_no,
  p.area_m2,
  p.land_use_code,
  p.term_end,
  p.record_hash,
  EXISTS (
    SELECT 1 FROM restrictions r WHERE r.parcel_id = p.id AND r.is_blocking AND r.lifted_at IS NULL
  ) AS transfer_blocked,
  ARRAY(
    SELECT r.kind::text FROM restrictions r
    WHERE r.parcel_id = p.id AND r.lifted_at IS NULL
      AND r.kind IN ('INFO_PLANNING', 'INFO_RECOVERY_NOTICE')
    ORDER BY r.kind
  ) AS warnings
FROM parcels p
WHERE p.status = 'ACTIVE';

-- Down Migration
DROP VIEW public_parcels;
DROP TABLE idempotency_keys, auth_nonces, sessions;
DROP TABLE audit_logs;
DROP FUNCTION chain_audit_log(), audit_log_digest(bytea, audit_logs);
DROP TABLE notifications, aml_alerts, data_subject_requests, share_grants, data_consents,
  reconciliations, sync_state, chain_events, chain_outbox;
