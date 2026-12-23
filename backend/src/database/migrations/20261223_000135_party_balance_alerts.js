// Durable balance-alert state and transaction-safe invalidation only.
// Balance calculations and notification policy live in the service layer.
exports.up = async (knex) => {
  await knex.raw(`
CREATE TABLE erp.party_balance_alert (
  id bigserial PRIMARY KEY,
  party_id bigint NOT NULL UNIQUE,
  party_type text NOT NULL,
  balance numeric(20,2) NOT NULL DEFAULT 0,
  active boolean NOT NULL DEFAULT false,
  episode integer NOT NULL DEFAULT 0,
  opened_at timestamptz,
  resolved_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_party_balance_alert_active ON erp.party_balance_alert (active, updated_at DESC);
-- Transaction + party deduplicates a large voucher without blocking unrelated
-- transactions posting to the same party. Rows become visible only on commit.
CREATE TABLE erp.party_balance_alert_pending (
  transaction_id bigint NOT NULL,
  party_id bigint NOT NULL,
  PRIMARY KEY (transaction_id, party_id)
);
ALTER TABLE erp.notification
  ADD COLUMN party_balance_alert_id bigint REFERENCES erp.party_balance_alert(id) ON DELETE SET NULL,
  ADD COLUMN balance_alert_episode integer,
  ADD COLUMN context_json jsonb;
CREATE UNIQUE INDEX uq_notification_balance_episode_user
  ON erp.notification (party_balance_alert_id, balance_alert_episode, user_id);

CREATE FUNCTION erp.queue_party_balance_alert(p_party_id bigint) RETURNS void
LANGUAGE plpgsql AS $$
BEGIN
  IF p_party_id IS NULL THEN RETURN; END IF;
  INSERT INTO erp.party_balance_alert_pending (transaction_id, party_id)
    VALUES (txid_current(), p_party_id) ON CONFLICT DO NOTHING;
  -- PostgreSQL delivers NOTIFY only after COMMIT; rollbacks produce no alert.
  PERFORM pg_notify('erp_party_balance_dirty', '');
END;
$$;

CREATE FUNCTION erp.queue_gl_party_balance_alert() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP <> 'INSERT' THEN PERFORM erp.queue_party_balance_alert(OLD.party_id); END IF;
  IF TG_OP <> 'DELETE' THEN PERFORM erp.queue_party_balance_alert(NEW.party_id); END IF;
  RETURN NULL;
END;
$$;
CREATE TRIGGER trg_gl_party_balance_alert
  AFTER INSERT OR UPDATE OR DELETE ON erp.gl_entry
  FOR EACH ROW EXECUTE FUNCTION erp.queue_gl_party_balance_alert();

CREATE FUNCTION erp.queue_master_party_balance_alert() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    PERFORM erp.queue_party_balance_alert(OLD.id);
  ELSE
    PERFORM erp.queue_party_balance_alert(NEW.id);
  END IF;
  RETURN NULL;
END;
$$;
CREATE TRIGGER trg_master_party_balance_alert
  AFTER INSERT OR UPDATE OR DELETE ON erp.parties
  FOR EACH ROW EXECUTE FUNCTION erp.queue_master_party_balance_alert();

CREATE FUNCTION erp.queue_voucher_party_balance_alert() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE p_id bigint;
BEGIN
  IF NEW.status IS NOT DISTINCT FROM OLD.status THEN RETURN NULL; END IF;
  FOR p_id IN
    SELECT DISTINCT ge.party_id FROM erp.gl_entry ge
    JOIN erp.gl_batch gb ON gb.id = ge.batch_id
    WHERE gb.source_voucher_id = NEW.id AND ge.party_id IS NOT NULL
  LOOP
    PERFORM erp.queue_party_balance_alert(p_id);
  END LOOP;
  RETURN NULL;
END;
$$;
CREATE TRIGGER trg_voucher_party_balance_alert
  AFTER UPDATE OF status ON erp.voucher_header
  FOR EACH ROW EXECUTE FUNCTION erp.queue_voucher_party_balance_alert();

-- Existing reversals are picked up once by the worker on first deployment.
INSERT INTO erp.party_balance_alert_pending (transaction_id, party_id)
  SELECT txid_current(), id FROM erp.parties
  WHERE upper(party_type::text) IN ('SUPPLIER', 'CUSTOMER')
  ON CONFLICT DO NOTHING;
`);
};

exports.down = async (knex) => {
  await knex.raw(`
DROP TRIGGER IF EXISTS trg_voucher_party_balance_alert ON erp.voucher_header;
DROP TRIGGER IF EXISTS trg_master_party_balance_alert ON erp.parties;
DROP TRIGGER IF EXISTS trg_gl_party_balance_alert ON erp.gl_entry;
DROP FUNCTION IF EXISTS erp.queue_voucher_party_balance_alert();
DROP FUNCTION IF EXISTS erp.queue_master_party_balance_alert();
DROP FUNCTION IF EXISTS erp.queue_gl_party_balance_alert();
DROP FUNCTION IF EXISTS erp.queue_party_balance_alert(bigint);
DROP INDEX IF EXISTS erp.uq_notification_balance_episode_user;
DELETE FROM erp.notification WHERE type = 'PARTY_BALANCE_REVERSAL';
ALTER TABLE erp.notification DROP COLUMN context_json,
  DROP COLUMN balance_alert_episode, DROP COLUMN party_balance_alert_id;
DROP TABLE erp.party_balance_alert_pending;
DROP TABLE erp.party_balance_alert;
`);
};
