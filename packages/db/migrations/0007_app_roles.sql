-- Up Migration
-- Rule 1: only the indexer writes deals.state, holdings, parcels.token_id and parcels.record_version.
-- Each app connects with SET ROLE (createDatabase); roles are cluster-wide, so create them once.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'land_indexer') THEN
    CREATE ROLE land_indexer NOLOGIN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'land_api') THEN
    CREATE ROLE land_api NOLOGIN;
  END IF;
END $$;

GRANT USAGE ON SCHEMA public TO land_indexer, land_api;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO land_indexer;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO land_indexer, land_api;

GRANT SELECT ON ALL TABLES IN SCHEMA public TO land_api;
GRANT INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO land_api;
REVOKE INSERT, UPDATE, DELETE ON holdings, deals, parcels, chain_events, sync_state FROM land_api;

-- Column lists: every column except the ones the indexer owns.
GRANT INSERT (id, parcel_id, listing_id, price, deposit, fund_by, notarize_by, terms_doc, terms_hash,
  buyer_form, lender_org_id, created_by, created_at) ON deals TO land_api;
GRANT UPDATE (listing_id, price, deposit, fund_by, notarize_by, terms_doc, terms_hash, buyer_form,
  lender_org_id) ON deals TO land_api;
GRANT INSERT (id, land_code, province_code, commune_code, map_sheet_no, parcel_no, area_m2, land_use_code,
  term_end, boundary_geojson, record_salt, created_at, updated_at) ON parcels TO land_api;
GRANT UPDATE (province_code, commune_code, map_sheet_no, parcel_no, area_m2, land_use_code, term_end,
  boundary_geojson, record_salt, updated_at) ON parcels TO land_api;

-- Down Migration
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM land_indexer, land_api;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM land_indexer, land_api;
REVOKE USAGE ON SCHEMA public FROM land_indexer, land_api;
