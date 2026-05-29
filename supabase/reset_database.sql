-- ============================================================
-- HyperLink Database Reset Script (v7 - Full Schema Teardown/Setup)
-- WARNING: THIS SCRIPT DROPS ALL DATA AND RECREATES THE SCHEMA.
-- ============================================================

-- ==== STEP 1: DROP ALL TABLES & FUNCTIONS ====
DROP TABLE IF EXISTS public.transfers CASCADE;
DROP TABLE IF EXISTS public.user_profiles CASCADE;
DROP TABLE IF EXISTS public.incidents CASCADE;
DROP TABLE IF EXISTS public.account_deletions CASCADE;
DROP TABLE IF EXISTS public.saved_peers CASCADE;
DROP TABLE IF EXISTS public.receive_requests CASCADE;

DROP FUNCTION IF EXISTS public.notify_transfer_update() CASCADE;
DROP FUNCTION IF EXISTS public.claim_transfer(UUID) CASCADE;
DROP FUNCTION IF EXISTS public.claim_transfer(UUID, UUID) CASCADE;
DROP FUNCTION IF EXISTS public.get_user_transfer_stats() CASCADE;
DROP FUNCTION IF EXISTS public.get_user_transfer_stats(UUID) CASCADE;
DROP FUNCTION IF EXISTS public.get_user_stats(UUID) CASCADE;
DROP FUNCTION IF EXISTS public.update_user_profile_updated_at() CASCADE;
DROP FUNCTION IF EXISTS public.create_default_user_profile() CASCADE;
DROP FUNCTION IF EXISTS public.update_updated_at_column() CASCADE;
DROP FUNCTION IF EXISTS public.make_user_admin(TEXT) CASCADE;
DROP FUNCTION IF EXISTS public.revoke_user_admin(TEXT) CASCADE;
DROP FUNCTION IF EXISTS public.get_peer_presence(UUID) CASCADE;
DROP FUNCTION IF EXISTS public.get_peer_presences(UUID[]) CASCADE;
DROP FUNCTION IF EXISTS public.get_user_display_names(UUID[]) CASCADE;
DROP FUNCTION IF EXISTS public.resolve_peer_presence_by_peer_id(TEXT) CASCADE;
DROP FUNCTION IF EXISTS public.clear_presence_if_session(UUID) CASCADE;
DROP FUNCTION IF EXISTS public.saved_peers_set_updated_at() CASCADE;
DROP FUNCTION IF EXISTS public.upsert_saved_peer(UUID, TEXT, TEXT) CASCADE;
DROP FUNCTION IF EXISTS public.get_saved_peers() CASCADE;
DROP FUNCTION IF EXISTS public.delete_saved_peer(UUID) CASCADE;
DROP FUNCTION IF EXISTS public.clear_saved_peers() CASCADE;
DROP FUNCTION IF EXISTS public.create_receive_request(UUID, TEXT) CASCADE;
DROP FUNCTION IF EXISTS public.respond_receive_request(UUID, BOOLEAN) CASCADE;
DROP FUNCTION IF EXISTS public.get_pending_receive_requests() CASCADE;
DROP FUNCTION IF EXISTS public.cleanup_expired_receive_requests() CASCADE;

-- ─────────────────────────────────────────────────────────────
-- 1. TRANSFERS TABLE
-- ─────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.transfers (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  filename     TEXT NOT NULL,
  file_size    BIGINT NOT NULL,
  sender_id    UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  receiver_id  UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  status       TEXT NOT NULL DEFAULT 'pending',
  created_at   TIMESTAMPTZ DEFAULT NOW(),
  completed_at TIMESTAMPTZ,

  CONSTRAINT valid_status CHECK (
    status IN ('pending', 'connecting', 'transferring', 'complete', 'failed', 'cancelled')
  )
);

CREATE INDEX IF NOT EXISTS idx_transfers_sender_id   ON public.transfers(sender_id);
CREATE INDEX IF NOT EXISTS idx_transfers_receiver_id ON public.transfers(receiver_id);
CREATE INDEX IF NOT EXISTS idx_transfers_status      ON public.transfers(status);
CREATE INDEX IF NOT EXISTS idx_transfers_created_at  ON public.transfers(created_at DESC);

ALTER TABLE public.transfers ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename='transfers' AND policyname='Users can view own transfers') THEN
    CREATE POLICY "Users can view own transfers" ON public.transfers FOR SELECT
      USING (auth.uid() = sender_id OR auth.uid() = receiver_id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename='transfers' AND policyname='Authenticated users can create transfers') THEN
    CREATE POLICY "Authenticated users can create transfers" ON public.transfers FOR INSERT
      WITH CHECK (auth.uid() = sender_id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename='transfers' AND policyname='Users can update own transfers') THEN
    CREATE POLICY "Users can update own transfers" ON public.transfers FOR UPDATE
      USING (auth.uid() = sender_id OR auth.uid() = receiver_id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename='transfers' AND policyname='Users can delete own transfers') THEN
    CREATE POLICY "Users can delete own transfers" ON public.transfers FOR DELETE
      USING (auth.uid() = sender_id OR auth.uid() = receiver_id);
  END IF;
END $$;

GRANT ALL ON public.transfers TO authenticated;
-- Revoke anon SELECT (migration 007 fix)
REVOKE SELECT ON public.transfers FROM anon;


-- ─────────────────────────────────────────────────────────────
-- 2. REALTIME
-- ─────────────────────────────────────────────────────────────

-- Add transfers to realtime publication (safe to re-run)
DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND tablename = 'transfers'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.transfers;
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.notify_transfer_update()
RETURNS TRIGGER AS $$
BEGIN
  PERFORM pg_notify(
    'transfer_update',
    json_build_object('id', NEW.id, 'status', NEW.status, 'completed_at', NEW.completed_at)::text
  );
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS transfer_update_trigger ON public.transfers;
CREATE TRIGGER transfer_update_trigger
  AFTER UPDATE ON public.transfers
  FOR EACH ROW EXECUTE FUNCTION public.notify_transfer_update();


-- ─────────────────────────────────────────────────────────────
-- 3. USER PROFILES TABLE
-- ─────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.user_profiles (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id        UUID REFERENCES auth.users(id) ON DELETE CASCADE UNIQUE NOT NULL,
  display_name   TEXT,
  avatar_icon    TEXT DEFAULT 'person',
  avatar_color   TEXT DEFAULT 'bg-primary',
  is_admin       BOOLEAN DEFAULT FALSE,
  active_peer_id TEXT,
  presence_mode  TEXT NOT NULL DEFAULT 'idle' CHECK (presence_mode IN ('idle', 'send', 'receive', 'busy')),
  presence_updated_at TIMESTAMPTZ DEFAULT NOW(),
  presence_session_id UUID,
  created_at     TIMESTAMPTZ DEFAULT NOW(),
  updated_at     TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS user_profiles_user_id_idx       ON public.user_profiles(user_id);
CREATE INDEX IF NOT EXISTS idx_user_profiles_is_admin      ON public.user_profiles(is_admin) WHERE is_admin = true;
CREATE INDEX IF NOT EXISTS user_profiles_active_peer_id_idx ON public.user_profiles(active_peer_id);
CREATE INDEX IF NOT EXISTS user_profiles_presence_mode_idx  ON public.user_profiles(presence_mode);
CREATE INDEX IF NOT EXISTS user_profiles_presence_updated_at_idx ON public.user_profiles(presence_updated_at DESC);
CREATE INDEX IF NOT EXISTS user_profiles_presence_session_id_idx ON public.user_profiles(presence_session_id);

ALTER TABLE public.user_profiles ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename='user_profiles' AND policyname='Users can view own profile') THEN
    CREATE POLICY "Users can view own profile" ON public.user_profiles FOR SELECT
      USING (auth.uid() = user_id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename='user_profiles' AND policyname='Users can insert own profile') THEN
    CREATE POLICY "Users can insert own profile" ON public.user_profiles FOR INSERT
      WITH CHECK (auth.uid() = user_id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename='user_profiles' AND policyname='Users can update own profile') THEN
    CREATE POLICY "Users can update own profile" ON public.user_profiles FOR UPDATE
      USING (auth.uid() = user_id)
      WITH CHECK (auth.uid() = user_id);
  END IF;
END $$;

-- Restrict authenticated users to non-privileged profile columns only.
-- This prevents self-escalation via updates to sensitive fields like is_admin.
REVOKE UPDATE ON public.user_profiles FROM authenticated;
GRANT UPDATE (
  display_name,
  avatar_icon,
  avatar_color,
  active_peer_id,
  presence_mode,
  presence_updated_at,
  presence_session_id
) ON public.user_profiles TO authenticated;

-- peer_discovery view has been deprecated. Use SECURITY DEFINER RPCs
-- get_peer_presence/get_peer_presences instead of querying discovery objects directly.

-- Resolve live presence state for a known user ID.
CREATE OR REPLACE FUNCTION public.get_peer_presence(p_user_id UUID)
RETURNS TABLE(
  user_id UUID,
  active_peer_id TEXT,
  presence_mode TEXT,
  presence_updated_at TIMESTAMPTZ,
  presence_session_id UUID
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    up.user_id,
    up.active_peer_id,
    up.presence_mode,
    up.presence_updated_at,
    up.presence_session_id
  FROM public.user_profiles up
  WHERE up.user_id = p_user_id
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.get_peer_presence(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_peer_presence(UUID) TO authenticated;

-- Resolve live presence state for many users in one query.
CREATE OR REPLACE FUNCTION public.get_peer_presences(p_user_ids UUID[])
RETURNS TABLE(
  user_id UUID,
  active_peer_id TEXT,
  presence_mode TEXT,
  presence_updated_at TIMESTAMPTZ,
  presence_session_id UUID
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    up.user_id,
    up.active_peer_id,
    up.presence_mode,
    up.presence_updated_at,
    up.presence_session_id
  FROM public.user_profiles up
  WHERE p_user_ids IS NOT NULL
    AND up.user_id = ANY(p_user_ids);
$$;

REVOKE ALL ON FUNCTION public.get_peer_presences(UUID[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_peer_presences(UUID[]) TO authenticated;

-- Resolve display names for many users in one query.
CREATE OR REPLACE FUNCTION public.get_user_display_names(p_user_ids UUID[])
RETURNS TABLE(
  user_id UUID,
  display_name TEXT
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    up.user_id,
    NULLIF(TRIM(up.display_name), '') AS display_name
  FROM public.user_profiles up
  WHERE p_user_ids IS NOT NULL
    AND up.user_id = ANY(p_user_ids);
$$;

REVOKE ALL ON FUNCTION public.get_user_display_names(UUID[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_user_display_names(UUID[]) TO authenticated;

-- Resolve the current user/presence tuple from an ephemeral peer code.
CREATE OR REPLACE FUNCTION public.resolve_peer_presence_by_peer_id(p_peer_id TEXT)
RETURNS TABLE(
  user_id UUID,
  active_peer_id TEXT,
  presence_mode TEXT,
  presence_updated_at TIMESTAMPTZ,
  presence_session_id UUID
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    up.user_id,
    up.active_peer_id,
    up.presence_mode,
    up.presence_updated_at,
    up.presence_session_id
  FROM public.user_profiles up
  WHERE up.active_peer_id = p_peer_id
  ORDER BY up.presence_updated_at DESC NULLS LAST
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.resolve_peer_presence_by_peer_id(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.resolve_peer_presence_by_peer_id(TEXT) TO authenticated;

-- Clear presence only if caller still owns the active presence session.
CREATE OR REPLACE FUNCTION public.clear_presence_if_session(p_session_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  updated_rows INTEGER;
BEGIN
  UPDATE public.user_profiles
  SET
    active_peer_id = NULL,
    presence_mode = 'idle',
    presence_updated_at = NOW(),
    presence_session_id = NULL
  WHERE user_id = auth.uid()
    AND presence_session_id = p_session_id;

  GET DIAGNOSTICS updated_rows = ROW_COUNT;
  RETURN updated_rows > 0;
END;
$$;

REVOKE ALL ON FUNCTION public.clear_presence_if_session(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.clear_presence_if_session(UUID) TO authenticated;

-- Harden legacy environments where peer_discovery was created as a table.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relname = 'peer_discovery'
      AND c.relkind = 'v'
  ) THEN
    EXECUTE 'DROP VIEW public.peer_discovery';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relname = 'peer_discovery'
      AND c.relkind = 'r'
  ) THEN
    EXECUTE 'ALTER TABLE public.peer_discovery ENABLE ROW LEVEL SECURITY';

    IF NOT EXISTS (
      SELECT 1
      FROM pg_policies
      WHERE schemaname = 'public'
        AND tablename = 'peer_discovery'
        AND policyname = 'Authenticated can read peer discovery'
    ) THEN
      EXECUTE '
        CREATE POLICY "Authenticated can read peer discovery"
        ON public.peer_discovery
        FOR SELECT
        TO authenticated
        USING (true)
      ';
    END IF;
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.update_user_profile_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS update_user_profile_updated_at ON public.user_profiles;
CREATE TRIGGER update_user_profile_updated_at
  BEFORE UPDATE ON public.user_profiles
  FOR EACH ROW EXECUTE FUNCTION public.update_user_profile_updated_at();

CREATE OR REPLACE FUNCTION public.create_default_user_profile()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO public.user_profiles (user_id, display_name, avatar_icon, avatar_color)
  VALUES (NEW.id, 'User', 'person', 'bg-primary');
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.create_default_user_profile();


-- ─────────────────────────────────────────────────────────────
-- 4. INCIDENTS TABLE
-- ─────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.incidents (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title       TEXT NOT NULL,
  description TEXT NOT NULL,
  status      TEXT NOT NULL CHECK (status IN ('investigating', 'identified', 'monitoring', 'resolved')),
  severity    TEXT NOT NULL CHECK (severity IN ('minor', 'major', 'critical')),
  started_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  resolved_at TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_incidents_started_at ON public.incidents(started_at DESC);
CREATE INDEX IF NOT EXISTS idx_incidents_status     ON public.incidents(status);

ALTER TABLE public.incidents ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename='incidents' AND policyname='Allow public read access to incidents') THEN
    CREATE POLICY "Allow public read access to incidents" ON public.incidents FOR SELECT USING (true);
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS update_incidents_updated_at ON public.incidents;
CREATE TRIGGER update_incidents_updated_at
  BEFORE UPDATE ON public.incidents
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();


-- ─────────────────────────────────────────────────────────────
-- 5. RPC: claim_transfer
-- Final version: uses auth.uid() — no client-supplied receiver_id
-- Supersedes: 005_claim_transfer_rpc.sql (had IDOR via p_receiver_id)
-- ─────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.claim_transfer(p_transfer_id UUID)
RETURNS SETOF public.transfers
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  UPDATE public.transfers
  SET receiver_id = auth.uid()
  WHERE id = p_transfer_id
    AND receiver_id IS NULL
    AND sender_id <> auth.uid()
  RETURNING *;
$$;

REVOKE ALL ON FUNCTION public.claim_transfer(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.claim_transfer(UUID) TO authenticated;


-- ─────────────────────────────────────────────────────────────
-- 6. RPC: get_user_transfer_stats
-- Final version: uses auth.uid() — no IDOR via p_user_id param
-- Supersedes: 008_get_user_transfer_stats_rpc.sql (had IDOR)
-- ─────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.get_user_transfer_stats()
RETURNS TABLE(total_bytes BIGINT, total_transfers BIGINT)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    COALESCE(SUM(file_size), 0)::BIGINT AS total_bytes,
    COUNT(*)::BIGINT                    AS total_transfers
  FROM public.transfers
  WHERE sender_id = auth.uid()
    AND status = 'complete';
$$;

REVOKE ALL ON FUNCTION public.get_user_transfer_stats() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_user_transfer_stats() TO authenticated;


-- ─────────────────────────────────────────────────────────────
-- 7. ADMIN ROLE — incidents write policies
-- ─────────────────────────────────────────────────────────────

-- AUDIT FIX: Added DROP POLICY IF EXISTS for idempotency
DROP POLICY IF EXISTS "Allow admin users to insert incidents" ON public.incidents;
DROP POLICY IF EXISTS "Allow admin users to update incidents" ON public.incidents;
DROP POLICY IF EXISTS "Allow admin users to delete incidents" ON public.incidents;

CREATE POLICY "Allow admin users to insert incidents"
  ON public.incidents FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (SELECT 1 FROM public.user_profiles WHERE user_id = auth.uid() AND is_admin = true)
  );

CREATE POLICY "Allow admin users to update incidents"
  ON public.incidents FOR UPDATE TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public.user_profiles WHERE user_id = auth.uid() AND is_admin = true)
  )
  WITH CHECK (
    EXISTS (SELECT 1 FROM public.user_profiles WHERE user_id = auth.uid() AND is_admin = true)
  );

CREATE POLICY "Allow admin users to delete incidents"
  ON public.incidents FOR DELETE TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public.user_profiles WHERE user_id = auth.uid() AND is_admin = true)
  );

-- Helper functions (call via Supabase dashboard or service role)
CREATE OR REPLACE FUNCTION public.make_user_admin(user_email TEXT)
RETURNS VOID AS $$
BEGIN
  UPDATE public.user_profiles SET is_admin = true
  WHERE user_id = (SELECT id FROM auth.users WHERE email = user_email);
  IF NOT FOUND THEN RAISE NOTICE 'User % not found', user_email;
  ELSE RAISE NOTICE 'User % is now an admin', user_email; END IF;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE OR REPLACE FUNCTION public.revoke_user_admin(user_email TEXT)
RETURNS VOID AS $$
BEGIN
  UPDATE public.user_profiles SET is_admin = false
  WHERE user_id = (SELECT id FROM auth.users WHERE email = user_email);
  IF NOT FOUND THEN RAISE NOTICE 'User % not found', user_email;
  ELSE RAISE NOTICE 'Admin revoked for %', user_email; END IF;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Restrict admin helpers to service_role only (C6 fix)
REVOKE ALL ON FUNCTION public.make_user_admin(TEXT)    FROM PUBLIC;
REVOKE ALL ON FUNCTION public.revoke_user_admin(TEXT)  FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.make_user_admin(TEXT)   TO service_role;
GRANT EXECUTE ON FUNCTION public.revoke_user_admin(TEXT) TO service_role;


-- ─────────────────────────────────────────────────────────────
-- 8. GDPR ACCOUNT DELETIONS
-- ─────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.account_deletions (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    UUID NOT NULL,
  deleted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  reason     TEXT DEFAULT 'user_requested'
);

ALTER TABLE public.account_deletions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Only admins can view deletion log" ON public.account_deletions;
CREATE POLICY "Only admins can view deletion log"
  ON public.account_deletions FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.user_profiles
      WHERE user_id = auth.uid()   -- C4 fix: correct FK column
      AND is_admin = TRUE
    )
  );

DROP POLICY IF EXISTS "Users can log own account deletion" ON public.account_deletions;
CREATE POLICY "Users can log own account deletion"
  ON public.account_deletions FOR INSERT
  WITH CHECK (user_id = auth.uid());

REVOKE ALL ON public.account_deletions FROM PUBLIC;
GRANT INSERT ON public.account_deletions TO authenticated;
GRANT SELECT ON public.account_deletions TO authenticated;

COMMENT ON TABLE public.account_deletions IS
  'GDPR Article 17 compliance log. Records when accounts are deleted and by whom.';


-- ─────────────────────────────────────────────────────────────
-- 9. SAVED PEERS
-- ─────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.saved_peers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  peer_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  last_known_peer_id TEXT,
  last_known_mode TEXT,
  saved_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT saved_peers_user_peer_unique UNIQUE (user_id, peer_user_id),
  CONSTRAINT saved_peers_not_self CHECK (user_id <> peer_user_id),
  CONSTRAINT saved_peers_mode_check CHECK (
    last_known_mode IS NULL OR last_known_mode IN ('idle', 'send', 'receive', 'busy')
  )
);

CREATE INDEX IF NOT EXISTS saved_peers_user_id_idx
  ON public.saved_peers(user_id, updated_at DESC);

ALTER TABLE public.saved_peers ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_policies
    WHERE tablename = 'saved_peers' AND policyname = 'Users can view own saved peers'
  ) THEN
    CREATE POLICY "Users can view own saved peers"
      ON public.saved_peers FOR SELECT
      USING (auth.uid() = user_id);
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_policies
    WHERE tablename = 'saved_peers' AND policyname = 'Users can insert own saved peers'
  ) THEN
    CREATE POLICY "Users can insert own saved peers"
      ON public.saved_peers FOR INSERT
      WITH CHECK (auth.uid() = user_id);
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_policies
    WHERE tablename = 'saved_peers' AND policyname = 'Users can update own saved peers'
  ) THEN
    CREATE POLICY "Users can update own saved peers"
      ON public.saved_peers FOR UPDATE
      USING (auth.uid() = user_id)
      WITH CHECK (auth.uid() = user_id);
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_policies
    WHERE tablename = 'saved_peers' AND policyname = 'Users can delete own saved peers'
  ) THEN
    CREATE POLICY "Users can delete own saved peers"
      ON public.saved_peers FOR DELETE
      USING (auth.uid() = user_id);
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.saved_peers_set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS saved_peers_set_updated_at ON public.saved_peers;
CREATE TRIGGER saved_peers_set_updated_at
  BEFORE UPDATE ON public.saved_peers
  FOR EACH ROW EXECUTE FUNCTION public.saved_peers_set_updated_at();

CREATE OR REPLACE FUNCTION public.upsert_saved_peer(
  p_peer_user_id UUID,
  p_last_known_peer_id TEXT DEFAULT NULL,
  p_last_known_mode TEXT DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.saved_peers (
    user_id,
    peer_user_id,
    last_known_peer_id,
    last_known_mode,
    saved_at,
    updated_at
  )
  VALUES (
    auth.uid(),
    p_peer_user_id,
    NULLIF(TRIM(p_last_known_peer_id), ''),
    CASE
      WHEN p_last_known_mode IS NULL THEN NULL
      WHEN TRIM(p_last_known_mode) = '' THEN NULL
      ELSE LOWER(TRIM(p_last_known_mode))
    END,
    NOW(),
    NOW()
  )
  ON CONFLICT (user_id, peer_user_id)
  DO UPDATE SET
    last_known_peer_id = EXCLUDED.last_known_peer_id,
    last_known_mode = EXCLUDED.last_known_mode,
    saved_at = NOW(),
    updated_at = NOW();
END;
$$;

CREATE OR REPLACE FUNCTION public.get_saved_peers()
RETURNS TABLE(
  peer_user_id UUID,
  peer_display_name TEXT,
  last_known_peer_id TEXT,
  last_known_mode TEXT,
  saved_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    sp.peer_user_id,
    NULLIF(TRIM(up.display_name), '') AS peer_display_name,
    sp.last_known_peer_id,
    sp.last_known_mode,
    sp.saved_at,
    sp.updated_at
  FROM public.saved_peers sp
  LEFT JOIN public.user_profiles up ON up.user_id = sp.peer_user_id
  WHERE sp.user_id = auth.uid()
  ORDER BY sp.updated_at DESC;
$$;

CREATE OR REPLACE FUNCTION public.delete_saved_peer(p_peer_user_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  deleted_rows INTEGER;
BEGIN
  DELETE FROM public.saved_peers
  WHERE user_id = auth.uid()
    AND peer_user_id = p_peer_user_id;

  GET DIAGNOSTICS deleted_rows = ROW_COUNT;
  RETURN deleted_rows > 0;
END;
$$;

CREATE OR REPLACE FUNCTION public.clear_saved_peers()
RETURNS VOID
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  DELETE FROM public.saved_peers
  WHERE user_id = auth.uid();
$$;

REVOKE ALL ON TABLE public.saved_peers FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.saved_peers TO authenticated;

REVOKE ALL ON FUNCTION public.upsert_saved_peer(UUID, TEXT, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_saved_peers() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.delete_saved_peer(UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.clear_saved_peers() FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.upsert_saved_peer(UUID, TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_saved_peers() TO authenticated;
GRANT EXECUTE ON FUNCTION public.delete_saved_peer(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.clear_saved_peers() TO authenticated;


-- ─────────────────────────────────────────────────────────────
-- 10. RECEIVE REQUESTS
-- ─────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.receive_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  requester_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  target_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'rejected', 'expired', 'cancelled')),
  message TEXT,
  requested_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  responded_at TIMESTAMPTZ,
  expires_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '10 minutes'),
  CONSTRAINT receive_requests_not_self CHECK (requester_user_id <> target_user_id)
);

CREATE INDEX IF NOT EXISTS receive_requests_target_pending_idx
  ON public.receive_requests(target_user_id, requested_at DESC)
  WHERE status = 'pending';

CREATE INDEX IF NOT EXISTS receive_requests_requester_idx
  ON public.receive_requests(requester_user_id, requested_at DESC);

ALTER TABLE public.receive_requests ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_policies
    WHERE tablename = 'receive_requests' AND policyname = 'Users can view related receive requests'
  ) THEN
    CREATE POLICY "Users can view related receive requests"
      ON public.receive_requests FOR SELECT
      USING (auth.uid() = requester_user_id OR auth.uid() = target_user_id);
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_policies
    WHERE tablename = 'receive_requests' AND policyname = 'Users can insert receive requests as requester'
  ) THEN
    CREATE POLICY "Users can insert receive requests as requester"
      ON public.receive_requests FOR INSERT
      WITH CHECK (auth.uid() = requester_user_id);
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_policies
    WHERE tablename = 'receive_requests' AND policyname = 'Targets can update pending receive requests'
  ) THEN
    CREATE POLICY "Targets can update pending receive requests"
      ON public.receive_requests FOR UPDATE
      USING (auth.uid() = target_user_id)
      WITH CHECK (auth.uid() = target_user_id);
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.create_receive_request(
  p_target_user_id UUID,
  p_message TEXT DEFAULT NULL
)
RETURNS TABLE(
  request_id UUID,
  target_user_id UUID,
  requested_at TIMESTAMPTZ,
  expires_at TIMESTAMPTZ
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_requester_user_id UUID := auth.uid();
  existing_request_id UUID;
  existing_requested_at TIMESTAMPTZ;
  existing_expires_at TIMESTAMPTZ;
BEGIN
  IF v_requester_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  IF p_target_user_id IS NULL THEN
    RAISE EXCEPTION 'Target user ID is required' USING ERRCODE = '22023';
  END IF;

  IF v_requester_user_id = p_target_user_id THEN
    RAISE EXCEPTION 'Cannot request yourself' USING ERRCODE = '22023';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM auth.users u
    WHERE u.id = p_target_user_id
  ) THEN
    RAISE EXCEPTION 'Target user not found' USING ERRCODE = '22023';
  END IF;

  SELECT rr.id, rr.requested_at, rr.expires_at
  INTO existing_request_id, existing_requested_at, existing_expires_at
  FROM public.receive_requests rr
  WHERE rr.requester_user_id = v_requester_user_id
    AND rr.target_user_id = p_target_user_id
    AND rr.status = 'pending'
    AND rr.expires_at > NOW()
  ORDER BY rr.requested_at DESC
  LIMIT 1;

  IF existing_request_id IS NOT NULL THEN
    RETURN QUERY
    SELECT existing_request_id, p_target_user_id, existing_requested_at, existing_expires_at;
    RETURN;
  END IF;

  RETURN QUERY
  INSERT INTO public.receive_requests (
    requester_user_id,
    target_user_id,
    status,
    message,
    requested_at,
    expires_at
  )
  VALUES (
    v_requester_user_id,
    p_target_user_id,
    'pending',
    NULLIF(TRIM(p_message), ''),
    NOW(),
    NOW() + INTERVAL '10 minutes'
  )
  RETURNING
    public.receive_requests.id AS request_id,
    public.receive_requests.target_user_id AS target_user_id,
    public.receive_requests.requested_at AS requested_at,
    public.receive_requests.expires_at AS expires_at;
END;
$$;

CREATE OR REPLACE FUNCTION public.respond_receive_request(
  p_request_id UUID,
  p_accept BOOLEAN
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  updated_rows INTEGER;
BEGIN
  UPDATE public.receive_requests
  SET
    status = CASE WHEN p_accept THEN 'accepted' ELSE 'rejected' END,
    responded_at = NOW()
  WHERE id = p_request_id
    AND target_user_id = auth.uid()
    AND status = 'pending'
    AND expires_at > NOW();

  GET DIAGNOSTICS updated_rows = ROW_COUNT;
  RETURN updated_rows > 0;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_pending_receive_requests()
RETURNS TABLE(
  id UUID,
  requester_user_id UUID,
  requester_display_name TEXT,
  message TEXT,
  requested_at TIMESTAMPTZ,
  expires_at TIMESTAMPTZ
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    rr.id,
    rr.requester_user_id,
    COALESCE(NULLIF(TRIM(up.display_name), ''), 'Unknown sender') AS requester_display_name,
    rr.message,
    rr.requested_at,
    rr.expires_at
  FROM public.receive_requests rr
  LEFT JOIN public.user_profiles up ON up.user_id = rr.requester_user_id
  WHERE rr.target_user_id = auth.uid()
    AND rr.status = 'pending'
    AND rr.expires_at > NOW()
  ORDER BY rr.requested_at DESC;
$$;

CREATE OR REPLACE FUNCTION public.cleanup_expired_receive_requests()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  updated_rows INTEGER;
BEGIN
  UPDATE public.receive_requests
  SET status = 'expired', responded_at = NOW()
  WHERE status = 'pending'
    AND expires_at <= NOW();

  GET DIAGNOSTICS updated_rows = ROW_COUNT;
  RETURN updated_rows;
END;
$$;

REVOKE ALL ON TABLE public.receive_requests FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE ON TABLE public.receive_requests TO authenticated;

REVOKE ALL ON FUNCTION public.create_receive_request(UUID, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.respond_receive_request(UUID, BOOLEAN) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_pending_receive_requests() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.cleanup_expired_receive_requests() FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.create_receive_request(UUID, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.respond_receive_request(UUID, BOOLEAN) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_pending_receive_requests() TO authenticated;
GRANT EXECUTE ON FUNCTION public.cleanup_expired_receive_requests() TO authenticated;

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND tablename = 'receive_requests'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.receive_requests;
  END IF;
END $$;

-- ==== DONE! ====
SELECT 'Database reset and complete schema redeployment successful!' as status;
