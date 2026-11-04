-- Message search speed. Additive and idempotent: one extension, one index.
-- No table, column, or data changes. session_events stays append-only.
--
-- The search runs `payload->>'content' ILIKE '%word%'` over user and agent
-- messages. On ~500k local events that was p95 285–420 ms with a sequential
-- scan; with this trigram index it was p95 88 ms.
CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE INDEX IF NOT EXISTS "session_events_message_content_trgm_idx"
  ON "session_events"
  USING gin ((payload->>'content') gin_trgm_ops)
  WHERE event_type IN ('user_message', 'agent_message');
