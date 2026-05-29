-- Saved peers persistence for cross-device quick-send workflows.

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