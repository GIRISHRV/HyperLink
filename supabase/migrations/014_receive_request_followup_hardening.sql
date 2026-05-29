-- 014_receive_request_followup_hardening.sql
-- Follow-up hardening patch for receive-request RPC and peer discovery cleanup.
-- Safe to run repeatedly.

-- Re-runnable safety: drop these functions before re-defining them so
-- signature/return-shape drift from older deployments does not block apply.
DROP FUNCTION IF EXISTS public.get_peer_presences(UUID[]) CASCADE;
DROP FUNCTION IF EXISTS public.get_user_display_names(UUID[]) CASCADE;
DROP FUNCTION IF EXISTS public.get_saved_peers() CASCADE;
DROP FUNCTION IF EXISTS public.create_receive_request(UUID, TEXT) CASCADE;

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

-- Ensure saved peers RPC always includes peer_display_name.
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

REVOKE ALL ON FUNCTION public.get_saved_peers() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_saved_peers() TO authenticated;

-- Fix ambiguous identifier collisions in PL/pgSQL by using prefixed variables
-- and qualified RETURNING columns.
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
  v_existing_request_id UUID;
  v_existing_requested_at TIMESTAMPTZ;
  v_existing_expires_at TIMESTAMPTZ;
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
  INTO v_existing_request_id, v_existing_requested_at, v_existing_expires_at
  FROM public.receive_requests rr
  WHERE rr.requester_user_id = v_requester_user_id
    AND rr.target_user_id = p_target_user_id
    AND rr.status = 'pending'
    AND rr.expires_at > NOW()
  ORDER BY rr.requested_at DESC
  LIMIT 1;

  IF v_existing_request_id IS NOT NULL THEN
    RETURN QUERY
    SELECT v_existing_request_id, p_target_user_id, v_existing_requested_at, v_existing_expires_at;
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

REVOKE ALL ON FUNCTION public.create_receive_request(UUID, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_receive_request(UUID, TEXT) TO authenticated;

-- Remove deprecated unrestricted peer_discovery view when present.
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
END;
$$;

-- Harden legacy peer_discovery table variants (if any).
DO $$
BEGIN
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

    EXECUTE 'REVOKE ALL ON TABLE public.peer_discovery FROM PUBLIC';
    EXECUTE 'GRANT SELECT ON TABLE public.peer_discovery TO authenticated';
  END IF;
END;
$$;
