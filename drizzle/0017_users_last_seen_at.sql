ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "last_seen_at" timestamp with time zone;

-- One-time backfill: latest event or session activity, only when newer.
UPDATE "users" AS u
SET "last_seen_at" = src.ts
FROM (
  SELECT user_id, MAX(ts) AS ts
  FROM (
    SELECT actor_id AS user_id, MAX(created_at) AS ts
    FROM session_events
    WHERE actor_id IS NOT NULL
    GROUP BY actor_id
    UNION ALL
    SELECT user_id, MAX(last_active_at)
    FROM session_members
    WHERE last_active_at IS NOT NULL
    GROUP BY user_id
    UNION ALL
    SELECT user_id, MAX(last_seen_at)
    FROM session_members
    WHERE last_seen_at IS NOT NULL
    GROUP BY user_id
  ) AS activity
  GROUP BY user_id
) AS src
WHERE u.id = src.user_id
  AND (u.last_seen_at IS NULL OR u.last_seen_at < src.ts);
